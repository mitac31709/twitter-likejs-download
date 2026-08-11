const fs = require('fs-extra');
const path = require('path');
const { ErrorManager, ERROR_TYPES, determineErrorType } = require('../lib/error-manager');
const paths = require('../lib/paths');
const statusRepo = require('../lib/repositories/tweet-status');
const tweetsRepo = require('../lib/repositories/tweets');
const mediaRepo = require('../lib/repositories/media');
const {
  ConcurrencyLimiter,
  downloadFile,
  downloadImageWithFallback,
  getFilenameFromUrl,
  pickBestVideoEntry,
  isPermanentMediaFailure,
  MAX_CONCURRENT_DOWNLOADS,
  envPositiveInt,
} = require('../lib/media-download');

const downloadsDir = paths.DOWNLOADS_DIR;
const BATCH_SIZE = envPositiveInt('MEDIA_DOWNLOAD_BATCH_SIZE', 24);
const BATCH_DELAY_MS = 0;
const IMAGE_REQUEST_GAP_MS = (() => {
  if (process.env.MEDIA_DOWNLOAD_GAP_MS === undefined || process.env.MEDIA_DOWNLOAD_GAP_MS === '') return 0;
  const v = parseInt(process.env.MEDIA_DOWNLOAD_GAP_MS, 10);
  return Number.isFinite(v) && v >= 0 ? v : 0;
})();
const FAILED_MEDIA_SAVE_EVERY_N_BATCHES = Math.max(1, envPositiveInt('MEDIA_DOWNLOAD_SAVE_FAILED_EVERY', 5));
const VERBOSE_FILE_LOGS = process.env.MEDIA_DOWNLOAD_VERBOSE === '1';

function vlog(...args) {
  if (VERBOSE_FILE_LOGS) console.log(...args);
}

const errorManager = new ErrorManager();
const limiter = new ConcurrencyLimiter(MAX_CONCURRENT_DOWNLOADS);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mediaFailureKey(tweetId, filename) {
  return `${tweetId}|${filename}`;
}

async function loadFailedMedia() {
  const failures = mediaRepo.loadAllFailures();
  const failed = {};
  const success = {};
  for (const [key, val] of Object.entries(failures)) {
    const k = key.replace('/', '|');
    const reason = String(val.reason || 'failed');
    // 一時失敗はスキップ対象に載せない
    if (reason === '429' || reason === 'timeout' || reason === 'network' || reason === '307') {
      continue;
    }
    failed[k] = { updated_at: val.updated_at, reason };
  }
  return { failed, success };
}

async function saveFailedMedia() {
  /* SQLite に即時反映 */
}

function getRecordedMediaSkipReason(failedMedia, key) {
  if (failedMedia.failed[key]) return 'failed';
  if (failedMedia.success[key]) return 'success';
  const parts = key.split('|');
  if (parts.length >= 2) {
    const row = mediaRepo.getFailure(parts[0], parts.slice(1).join('|'));
    if (row) {
      const reason = String(row.reason || 'failed');
      if (reason === '429' || reason === 'timeout' || reason === 'network' || reason === '307') {
        return null;
      }
      return 'failed';
    }
  }
  return null;
}

function getTweetIds() {
  const fromDb = statusRepo.getSuccessfulIdsWithMedia();
  if (fromDb.length > 0) return fromDb;
  const ids = [];
  try {
    for (const d of fs.readdirSync(downloadsDir, { withFileTypes: true })) {
      if (d.isDirectory()) ids.push(d.name);
    }
  } catch (e) {
    console.error(`downloads 読み込みエラー: ${e.message}`);
  }
  return ids;
}

/* --- removed duplicate download helpers; see ../lib/media-download.js --- */

// バッチ処理でメモリ使用量を制限
// failedMedia を渡した場合、バッチ完了後に各ツイートが返した failedMediaEntries をマージする。
// ディスク保存は N バッチごと＋最終バッチで行い I/O を抑える。
function processBatch(items, processor, batchSize = BATCH_SIZE, failedMedia = null) {
  return new Promise(async (resolve) => {
    const results = [];
    let batchIndex = 0;
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      console.log(`バッチ処理中: ${i + 1}-${Math.min(i + batchSize, items.length)}/${items.length}`);
      
      const batchResults = await Promise.all(batch.map(processor));
      batchIndex++;
      if (failedMedia) {
        for (const r of batchResults) {
          if (r.successMediaEntries && typeof r.successMediaEntries === 'object') {
            Object.assign(failedMedia.success, r.successMediaEntries);
            for (const k of Object.keys(r.successMediaEntries)) {
              delete failedMedia.failed[k];
            }
          }
          if (r.failedMediaEntries && typeof r.failedMediaEntries === 'object') {
            Object.assign(failedMedia.failed, r.failedMediaEntries);
            for (const k of Object.keys(r.failedMediaEntries)) {
              delete failedMedia.success[k];
            }
          }
        }
        const isLast = i + batchSize >= items.length;
        if (isLast || batchIndex % FAILED_MEDIA_SAVE_EVERY_N_BATCHES === 0) {
          await saveFailedMedia(failedMedia);
        }
      }
      results.push(...batchResults);

      const batchHadNetwork = batchResults.some((r) => r.networkTouched === true);
      
      // 進捗表示
      const progress = Math.min(i + batchSize, items.length);
      console.log(`処理進捗: ${progress}/${items.length} (${Math.round(progress/items.length*100)}%)`);

      // 既存ファイルのみでスキップしたバッチは遅延なし（高速に次へ）
      if (BATCH_DELAY_MS > 0 && progress < items.length && batchHadNetwork) {
        await sleep(BATCH_DELAY_MS);
      }
    }
    resolve(results);
  });
}

async function processTweetDir(tweetId, failedMedia) {
  const failedMediaEntries = {};
  const successMediaEntries = {};

  function recordMediaDownloadFailure(filename, error) {
    // 一時的な失敗はスキップ記録に残さない（次回 npm run media で再試行）
    if (error && !isPermanentMediaFailure(error)) {
      return;
    }
    const reason = error?.isDmca ? 'dmca' : String(error?.statusCode || 'failed');
    failedMediaEntries[mediaFailureKey(tweetId, filename)] = new Date().toISOString();
    mediaRepo.recordFailure(tweetId, filename, reason);
  }

  function recordMediaDownloadSuccess(filename) {
    successMediaEntries[mediaFailureKey(tweetId, filename)] = new Date().toISOString();
    mediaRepo.clearFailure(tweetId, filename);
    delete failedMedia.failed[mediaFailureKey(tweetId, filename)];
  }

  // エラーが発生しているツイートの処理
  if (errorManager.hasError(tweetId)) {
    const error = errorManager.getError(tweetId);
    const retryCount = error.retry_count || 0;
    
    // 再試行回数が3回未満の場合は再試行、それ以上はスキップ
    if (retryCount < 3) {
      console.log(`エラーが発生したツイートを再試行: ${tweetId} (${error.type}, 再試行回数: ${retryCount})`);
    } else {
      console.log(`エラーが発生したツイートをスキップ: ${tweetId} (${error.type}, 再試行回数上限: ${retryCount})`);
      return { tweetId, status: 'skipped', reason: 'max_retry_exceeded', retryCount, networkTouched: false };
    }
  }

  const tweetDir = path.join(downloadsDir, tweetId);
  let data = tweetsRepo.getTweetRecord(tweetId);
  if (!data) {
    const tweetDataPath = path.join(tweetDir, 'tweet-data.json');
    const tweetIdJsonPath = path.join(tweetDir, `${tweetId}.json`);
    let jsonPath = null;
    if (fs.existsSync(tweetDataPath)) jsonPath = tweetDataPath;
    else if (fs.existsSync(tweetIdJsonPath)) jsonPath = tweetIdJsonPath;
    if (!jsonPath) {
      errorManager.addError(tweetId, ERROR_TYPES.JSON_PARSE_ERROR, {
        message: 'JSON file not found',
        tweetId,
      });
      return { tweetId, status: 'error', reason: 'json_not_found', networkTouched: false };
    }
    try {
      data = fs.readJSONSync(jsonPath);
    } catch (e) {
      errorManager.addError(tweetId, ERROR_TYPES.JSON_PARSE_ERROR, { message: e.message, tweetId });
      return { tweetId, status: 'error', reason: 'json_parse_error', networkTouched: false };
    }
  }
  
  if (!data.media || !Array.isArray(data.media)) {
    return { tweetId, status: 'skipped', reason: 'no_media', networkTouched: false };
  }
  
  const downloadTasks = [];
  let downloadCount = 0;
  let errorCount = 0;
  let successCount = 0;
  let skipCount = 0;
  
  for (const media of data.media) {
    if (media.type === 'photo' && media.image) {
      const filename = getFilenameFromUrl(media.image);
      if (!filename) {
        console.log(`ファイル名を取得できません: ${media.image}`);
        skipCount++;
        continue;
      }
      const filePath = path.join(tweetDir, filename);
      if (!fs.existsSync(filePath)) {
        const failKey = mediaFailureKey(tweetId, filename);
        const recordedSkip = getRecordedMediaSkipReason(failedMedia, failKey);
        if (recordedSkip) {
          vlog(
            recordedSkip === 'failed'
              ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${filename}`
              : `取得済み記録 (success) のためスキップ: ${tweetId} / ${filename}`
          );
          skipCount++;
          continue;
        }
        // 画像は :orig / 素 URL / name=orig を順に試す
        console.log(`ダウンロード: ${media.image} → ${filePath}`);
        downloadTasks.push(
          limiter.run(() => downloadImageWithFallback(media.image, filePath, 0, IMAGE_REQUEST_GAP_MS))
            .then((usedUrl) => {
              vlog(`成功: ${usedUrl || media.image}`);
              downloadCount++;
              successCount++;
              recordMediaDownloadSuccess(filename);
              // 成功した場合はエラーを削除（もし存在すれば）
              errorManager.removeError(tweetId);
            })
            .catch(e => {
              console.log(`失敗: ${media.image} - ${e.message}`);
              errorCount++;
              recordMediaDownloadFailure(filename, e);
              // エラーを記録
              const errorType = determineErrorType(e);
              const errorDetails = { 
                url: media.image,
                message: e.message,
                mediaType: 'photo',
                filename: filename,
                filePath: filePath,
                tweetId: tweetId
              };
              
              // HTTPステータスコードの情報を追加
              if (e.statusCode) {
                errorDetails.statusCode = e.statusCode;
                errorDetails.isHttpError = e.isHttpError;
              }
              
              // タイムアウト情報を追加
              if (e.isTimeout) {
                errorDetails.isTimeout = true;
              }
              
              errorManager.addError(tweetId, errorType, errorDetails);
              // 失敗時はファイルを削除（念のため）
              if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
              }
            })
        );
      } else {
        vlog(`既に存在: ${filePath}`);
        recordMediaDownloadSuccess(filename);
        skipCount++;
      }
    } else if (
      (media.type === 'video' || media.type === 'animated_gif') &&
      Array.isArray(media.videos)
    ) {
      const bestVideo = pickBestVideoEntry(media.videos);
      if (bestVideo && bestVideo.url) {
        const url = bestVideo.url;
        const filename = getFilenameFromUrl(url);
        if (!filename) {
          console.log(`動画ファイル名を取得できません: ${url}`);
          skipCount++;
          continue;
        }
        const filePath = path.join(tweetDir, filename);
        if (!fs.existsSync(filePath)) {
          const failKey = mediaFailureKey(tweetId, filename);
          const recordedSkip = getRecordedMediaSkipReason(failedMedia, failKey);
          if (recordedSkip) {
            vlog(
              recordedSkip === 'failed'
                ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${filename}`
                : `取得済み記録 (success) のためスキップ: ${tweetId} / ${filename}`
            );
            skipCount++;
          } else {
          console.log(`ダウンロード: ${url} → ${filePath}`);
          downloadTasks.push(
            limiter.run(() => downloadFile(url, filePath, 0, IMAGE_REQUEST_GAP_MS))
              .then(() => {
                vlog(`成功: ${url}`);
                downloadCount++;
                successCount++;
                recordMediaDownloadSuccess(filename);
                // 成功した場合はエラーを削除（もし存在すれば）
                errorManager.removeError(tweetId);
              })
              .catch(e => {
                console.log(`失敗: ${url} - ${e.message}`);
                errorCount++;
                recordMediaDownloadFailure(filename, e);
                // エラーを記録
                const errorType = determineErrorType(e);
                const errorDetails = {
                  url: url,
                  message: e.message,
                  mediaType: media.type,
                  filename: filename,
                  filePath: filePath,
                  bitrate: bestVideo.bitrate,
                  tweetId: tweetId
                };
                
                // HTTPステータスコードの情報を追加
                if (e.statusCode) {
                  errorDetails.statusCode = e.statusCode;
                  errorDetails.isHttpError = e.isHttpError;
                }
                
                // タイムアウト情報を追加
                if (e.isTimeout) {
                  errorDetails.isTimeout = true;
                }
                
                errorManager.addError(tweetId, errorType, errorDetails);
                // 失敗時はファイルを削除（念のため）
                if (fs.existsSync(filePath)) {
                  fs.unlinkSync(filePath);
                }
              })
          );
          }
        } else {
          vlog(`既に存在: ${filePath}`);
          recordMediaDownloadSuccess(filename);
          skipCount++;
        }
      } else {
        console.log(`動画URLが見つかりません: ${tweetId}`);
        skipCount++;
      }
      // サムネイルも保存
      if (media.cover) {
        const coverName = getFilenameFromUrl(media.cover);
        if (coverName) {
          const coverPath = path.join(tweetDir, coverName);
          if (!fs.existsSync(coverPath)) {
            const coverFailKey = mediaFailureKey(tweetId, coverName);
            const coverRecordedSkip = getRecordedMediaSkipReason(failedMedia, coverFailKey);
            if (coverRecordedSkip) {
              vlog(
                coverRecordedSkip === 'failed'
                  ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${coverName}`
                  : `取得済み記録 (success) のためスキップ: ${tweetId} / ${coverName}`
              );
              skipCount++;
            } else {
            console.log(`ダウンロード: ${media.cover} → ${coverPath}`);
            downloadTasks.push(
              limiter.run(() => downloadImageWithFallback(media.cover, coverPath, 0, IMAGE_REQUEST_GAP_MS))
                .then((usedUrl) => {
                  vlog(`成功: ${usedUrl || media.cover}`);
                  downloadCount++;
                  successCount++;
                  recordMediaDownloadSuccess(coverName);
                  // 成功した場合はエラーを削除（もし存在すれば）
                  errorManager.removeError(tweetId);
                })
                .catch(e => {
                  console.log(`失敗: ${media.cover} - ${e.message}`);
                  errorCount++;
                  recordMediaDownloadFailure(coverName, e);
                  // エラーを記録
                  const errorType = determineErrorType(e);
                  const errorDetails = {
                    url: media.cover,
                    message: e.message,
                    mediaType: 'video_cover',
                    filename: coverName,
                    filePath: coverPath,
                    tweetId: tweetId
                  };
                  
                  // HTTPステータスコードの情報を追加
                  if (e.statusCode) {
                    errorDetails.statusCode = e.statusCode;
                    errorDetails.isHttpError = e.isHttpError;
                  }
                  
                  // タイムアウト情報を追加
                  if (e.isTimeout) {
                    errorDetails.isTimeout = true;
                  }
                  
                  errorManager.addError(tweetId, errorType, errorDetails);
                  // 失敗時はファイルを削除（念のため）
                  if (fs.existsSync(coverPath)) {
                    fs.unlinkSync(coverPath);
                  }
                })
            );
            }
          } else {
            vlog(`既に存在: ${coverPath}`);
            recordMediaDownloadSuccess(coverName);
            skipCount++;
          }
        } else {
          console.log(`サムネイルファイル名を取得できません: ${media.cover}`);
          skipCount++;
        }
      }
    } else {
      console.log(`未対応のメディアタイプ: ${media.type}`);
      skipCount++;
    }
  }
  
  if (downloadTasks.length > 0) {
    await Promise.all(downloadTasks);
  }
  
  const networkTouched = downloadTasks.length > 0;

  return {
    tweetId,
    status: 'completed',
    downloads: downloadCount,
    errors: errorCount,
    successes: successCount,
    skips: skipCount,
    networkTouched,
    failedMediaEntries: Object.keys(failedMediaEntries).length > 0 ? failedMediaEntries : undefined,
    successMediaEntries: Object.keys(successMediaEntries).length > 0 ? successMediaEntries : undefined,
  };
}

async function main() {
  console.log('=== メディアチェック・ダウンロード処理開始 ===');
  if (!VERBOSE_FILE_LOGS) {
    console.log('（ヒント: ファイル単位ログを出すには MEDIA_DOWNLOAD_VERBOSE=1）');
  }
  console.log(
    `設定: 同時DL=${MAX_CONCURRENT_DOWNLOADS}, バッチ=${BATCH_SIZE}, 画像ギャップ=${IMAGE_REQUEST_GAP_MS}ms, 失敗記録保存=1/${FAILED_MEDIA_SAVE_EVERY_N_BATCHES}バッチ`
  );

  // バッチモードを有効化
  errorManager.setBatchMode(true);

  const failedMedia = await loadFailedMedia();
  const cleared = mediaRepo.clearRetryableFailures();
  if (cleared > 0) {
    console.log(`再試行可能だった失敗記録をクリア: ${cleared} 件（307 など）`);
    // メモリ上のスキップ用マップも同期
    for (const key of Object.keys(failedMedia.failed)) {
      const [tid, ...rest] = key.split('|');
      const fn = rest.join('|');
      if (!mediaRepo.getFailure(tid, fn)) delete failedMedia.failed[key];
    }
  }
  const recordedFailures = Object.keys(failedMedia.failed).length;
  const recordedSuccess = Object.keys(failedMedia.success || {}).length;
  if (recordedFailures > 0) {
    console.log(`過去に失敗したメディアの記録: ${recordedFailures} 件（該当キーはダウンロードをスキップします）`);
  }
  if (recordedSuccess > 0) {
    console.log(`取得済みメディアの記録 (success): ${recordedSuccess} 件（該当キーはダウンロードをスキップします）`);
  }
  
  const tweetIds = getTweetIds();
  console.log(`処理対象ツイート数: ${tweetIds.length}`);
  
  if (tweetIds.length === 0) {
    console.log('処理対象のツイートがありません。');
    return;
  }
  
  // バッチ処理でツイートを処理
  let results;
  try {
    results = await processBatch(
      tweetIds,
      (tweetId) => processTweetDir(tweetId, failedMedia),
      BATCH_SIZE,
      failedMedia
    );
  } finally {
    await saveFailedMedia(failedMedia);
  }

  // エラーファイルを保存
  console.log('\nエラーファイルを保存中...');
  errorManager.saveErrors();
  
  // 結果統計
  const stats = {
    total: results.length,
    completed: results.filter(r => r.status === 'completed').length,
    skipped: results.filter(r => r.status === 'skipped').length,
    error: results.filter(r => r.status === 'error').length,
    totalDownloads: results.reduce((sum, r) => sum + (r.downloads || 0), 0),
    totalErrors: results.reduce((sum, r) => sum + (r.errors || 0), 0),
    totalSuccesses: results.reduce((sum, r) => sum + (r.successes || 0), 0),
    totalSkips: results.reduce((sum, r) => sum + (r.skips || 0), 0)
  };
  
  console.log('\n=== 処理結果 ===');
  console.log(`総処理数: ${stats.total}`);
  console.log(`完了: ${stats.completed}`);
  console.log(`スキップ: ${stats.skipped}`);
  console.log(`エラー: ${stats.error}`);
  console.log(`ダウンロード成功: ${stats.totalSuccesses}`);
  console.log(`ダウンロード失敗: ${stats.totalErrors}`);
  console.log(`ファイルスキップ: ${stats.totalSkips}`);
  console.log(`総ダウンロード試行: ${stats.totalDownloads}`);
  
  // エラー統計の表示
  errorManager.printSummary();
  
  // エラーがある場合の対処法を表示
  const errorStats = errorManager.getStatistics();
  if (errorStats.total_errors > 0) {
    console.log('\n=== エラー対処法 ===');
    console.log('エラーが発生したツイートの再試行:');
    console.log('  npm run errors -- retry <tweetId>');
    console.log('エラーリストの確認:');
    console.log('  npm run errors -- list');
    console.log('エラータイプ別の確認:');
    console.log('  npm run errors -- type <errorType>');
    console.log('全エラーのクリア:');
    console.log('  npm run errors -- clear-all');
  }
  
  console.log('\n=== 処理完了 ===');
}

// エラーハンドリング付きで実行
main().catch(error => {
  console.error('処理中にエラーが発生しました:', error);
  process.exit(1);
}); 