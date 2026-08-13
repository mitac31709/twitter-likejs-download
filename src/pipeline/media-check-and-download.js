'use strict';

const fs = require('fs-extra');
const path = require('path');
const { createAppContext } = require('../lib/app-context');
const { ERROR_TYPES, determineErrorType } = require('../lib/error-types');
const { renderStatusLines, clearStatusPanel, logSticky } = require('../lib/status-panel');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mediaFailureKey(tweetId, filename) {
  return `${tweetId}|${filename}`;
}

function loadFailedMedia(mediaRepo) {
  const failures = mediaRepo.loadAllFailures();
  const failed = {};
  const success = {};
  for (const [key, val] of Object.entries(failures)) {
    const k = key.replace('/', '|');
    const reason = String(val.reason || 'failed');
    if (reason === '429' || reason === 'timeout' || reason === 'network' || reason === '307') {
      continue;
    }
    failed[k] = { updated_at: val.updated_at, reason };
  }
  return { failed, success };
}

function getRecordedMediaSkipReason(mediaRepo, failedMedia, key) {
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

function getTweetIds(ctx) {
  const fromDb = ctx.state.status.getSuccessfulIdsWithMedia();
  if (fromDb.length > 0) return fromDb;
  const ids = [];
  const downloadsDir = ctx.config.paths.downloadsDir;
  try {
    for (const d of fs.readdirSync(downloadsDir, { withFileTypes: true })) {
      if (d.isDirectory()) ids.push(d.name);
    }
  } catch (e) {
    console.error(`downloads 読み込みエラー: ${e.message}`);
  }
  return ids;
}

function processBatch(items, processor, batchSize, failedMedia, saveEvery, progressState) {
  return new Promise(async (resolve) => {
    const results = [];
    let batchIndex = 0;
    const started = Date.now();

    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const batchLabel = `${i + 1}-${Math.min(i + batchSize, items.length)}/${items.length}`;

      const batchResults = await Promise.all(batch.map(processor));
      batchIndex++;
      for (const r of batchResults) {
        if (failedMedia) {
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
        if (progressState) {
          progressState.downloads += r.downloads || 0;
          progressState.errors += r.errors || 0;
          progressState.successes += r.successes || 0;
          progressState.skips += r.skips || 0;
          if (r.status === 'completed') progressState.completed++;
          else if (r.status === 'skipped') progressState.skipped++;
          else if (r.status === 'error') progressState.error++;
          if (r.tweetId) progressState.lastTweetId = r.tweetId;
        }
      }
      results.push(...batchResults);

      const progress = Math.min(i + batchSize, items.length);
      const pct = Math.round((progress / items.length) * 100);
      const barWidth = 28;
      const filled = Math.min(barWidth, Math.floor((progress / items.length) * barWidth));
      const bar = '[' + '='.repeat(filled) + ' '.repeat(barWidth - filled) + ']';
      const elapsedSec = Math.floor((Date.now() - started) / 1000);
      const lines = [
        '── メディアチェック・ダウンロード ──',
        `${bar}  ${pct}%`,
        `処理 ${progress} / ${items.length}  (バッチ ${batchLabel})`,
        `成功DL ${progressState?.successes || 0}  ·  失敗 ${progressState?.errors || 0}  ·  スキップ ${progressState?.skips || 0}`,
        `経過 ${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`,
      ];
      if (progressState?.lastTweetId) {
        lines.push(`直近ツイート: ${progressState.lastTweetId}`);
      }
      renderStatusLines(lines);
    }
    clearStatusPanel();
    resolve(results);
  });
}

async function processTweetDir(ctx, tweetId, failedMedia) {
  const { state, mediaDownloader, config } = ctx;
  const {
    limiter,
    downloadFile,
    downloadImageWithFallback,
    getFilenameFromUrl,
    pickBestVideoEntry,
    isPermanentMediaFailure,
  } = mediaDownloader;
  const downloadsDir = config.paths.downloadsDir;
  const IMAGE_REQUEST_GAP_MS = config.media.gapMs;
  const VERBOSE = config.media.verbose;
  const vlog = (...args) => {
    if (VERBOSE) console.log(...args);
  };

  const failedMediaEntries = {};
  const successMediaEntries = {};

  function recordMediaDownloadFailure(filename, error) {
    if (error && !isPermanentMediaFailure(error)) {
      return;
    }
    const reason = error?.isDmca ? 'dmca' : String(error?.statusCode || 'failed');
    failedMediaEntries[mediaFailureKey(tweetId, filename)] = new Date().toISOString();
    state.media.recordFailure(tweetId, filename, reason);
  }

  function recordMediaDownloadSuccess(filename) {
    successMediaEntries[mediaFailureKey(tweetId, filename)] = new Date().toISOString();
    state.media.clearFailure(tweetId, filename);
    delete failedMedia.failed[mediaFailureKey(tweetId, filename)];
  }

  if (state.hasError(tweetId)) {
    const error = state.getError(tweetId);
    const retryCount = error.retry_count || 0;
    if (retryCount < 3) {
      vlog(`エラーが発生したツイートを再試行: ${tweetId} (${error.type}, 再試行回数: ${retryCount})`);
    } else {
      vlog(
        `エラーが発生したツイートをスキップ: ${tweetId} (${error.type}, 再試行回数上限: ${retryCount})`
      );
      return { tweetId, status: 'skipped', reason: 'max_retry_exceeded', retryCount, networkTouched: false };
    }
  }

  const tweetDir = path.join(downloadsDir, tweetId);
  let data = state.tweets.getTweetRecord(tweetId);
  if (!data) {
    const tweetDataPath = path.join(tweetDir, 'tweet-data.json');
    const tweetIdJsonPath = path.join(tweetDir, `${tweetId}.json`);
    let jsonPath = null;
    if (fs.existsSync(tweetDataPath)) jsonPath = tweetDataPath;
    else if (fs.existsSync(tweetIdJsonPath)) jsonPath = tweetIdJsonPath;
    if (!jsonPath) {
      state.addError(tweetId, ERROR_TYPES.JSON_PARSE_ERROR, {
        message: 'JSON file not found',
        tweetId,
      });
      return { tweetId, status: 'error', reason: 'json_not_found', networkTouched: false };
    }
    try {
      data = fs.readJSONSync(jsonPath);
    } catch (e) {
      state.addError(tweetId, ERROR_TYPES.JSON_PARSE_ERROR, { message: e.message, tweetId });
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
        vlog(`ファイル名を取得できません: ${media.image}`);
        skipCount++;
        continue;
      }
      const filePath = path.join(tweetDir, filename);
      if (!fs.existsSync(filePath)) {
        const failKey = mediaFailureKey(tweetId, filename);
        const recordedSkip = getRecordedMediaSkipReason(state.media, failedMedia, failKey);
        if (recordedSkip) {
          vlog(
            recordedSkip === 'failed'
              ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${filename}`
              : `取得済み記録 (success) のためスキップ: ${tweetId} / ${filename}`
          );
          skipCount++;
          continue;
        }
        vlog(`ダウンロード: ${media.image} → ${filePath}`);
        downloadTasks.push(
          limiter
            .run(() => downloadImageWithFallback(media.image, filePath, 0, IMAGE_REQUEST_GAP_MS))
            .then((usedUrl) => {
              vlog(`成功: ${usedUrl || media.image}`);
              downloadCount++;
              successCount++;
              recordMediaDownloadSuccess(filename);
              state.removeError(tweetId);
            })
            .catch((e) => {
              vlog(`失敗: ${media.image} - ${e.message}`);
              errorCount++;
              recordMediaDownloadFailure(filename, e);
              const errorType = determineErrorType(e, '', 'media');
              const errorDetails = {
                url: media.image,
                message: e.message,
                mediaType: 'photo',
                filename,
                filePath,
                tweetId,
              };
              if (e.statusCode) {
                errorDetails.statusCode = e.statusCode;
                errorDetails.isHttpError = e.isHttpError;
              }
              if (e.isTimeout) errorDetails.isTimeout = true;
              state.addError(tweetId, errorType, errorDetails);
              if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
            })
        );
      } else {
        vlog(`既に存在: ${filePath}`);
        recordMediaDownloadSuccess(filename);
        skipCount++;
      }
    } else if ((media.type === 'video' || media.type === 'animated_gif') && Array.isArray(media.videos)) {
      const bestVideo = pickBestVideoEntry(media.videos);
      if (bestVideo && bestVideo.url) {
        const url = bestVideo.url;
        const filename = getFilenameFromUrl(url);
        if (!filename) {
          vlog(`動画ファイル名を取得できません: ${url}`);
          skipCount++;
          continue;
        }
        const filePath = path.join(tweetDir, filename);
        if (!fs.existsSync(filePath)) {
          const failKey = mediaFailureKey(tweetId, filename);
          const recordedSkip = getRecordedMediaSkipReason(state.media, failedMedia, failKey);
          if (recordedSkip) {
            vlog(
              recordedSkip === 'failed'
                ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${filename}`
                : `取得済み記録 (success) のためスキップ: ${tweetId} / ${filename}`
            );
            skipCount++;
          } else {
            vlog(`ダウンロード: ${url} → ${filePath}`);
            downloadTasks.push(
              limiter
                .run(() => downloadFile(url, filePath, 0, IMAGE_REQUEST_GAP_MS))
                .then(() => {
                  vlog(`成功: ${url}`);
                  downloadCount++;
                  successCount++;
                  recordMediaDownloadSuccess(filename);
                  state.removeError(tweetId);
                })
                .catch((e) => {
                  vlog(`失敗: ${url} - ${e.message}`);
                  errorCount++;
                  recordMediaDownloadFailure(filename, e);
                  const errorType = determineErrorType(e, '', 'media');
                  const errorDetails = {
                    url,
                    message: e.message,
                    mediaType: media.type,
                    filename,
                    filePath,
                    bitrate: bestVideo.bitrate,
                    tweetId,
                  };
                  if (e.statusCode) {
                    errorDetails.statusCode = e.statusCode;
                    errorDetails.isHttpError = e.isHttpError;
                  }
                  if (e.isTimeout) errorDetails.isTimeout = true;
                  state.addError(tweetId, errorType, errorDetails);
                  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                })
            );
          }
        } else {
          vlog(`既に存在: ${filePath}`);
          recordMediaDownloadSuccess(filename);
          skipCount++;
        }
      } else {
        vlog(`動画URLが見つかりません: ${tweetId}`);
        skipCount++;
      }
      if (media.cover) {
        const coverName = getFilenameFromUrl(media.cover);
        if (coverName) {
          const coverPath = path.join(tweetDir, coverName);
          if (!fs.existsSync(coverPath)) {
            const coverFailKey = mediaFailureKey(tweetId, coverName);
            const coverRecordedSkip = getRecordedMediaSkipReason(state.media, failedMedia, coverFailKey);
            if (coverRecordedSkip) {
              vlog(
                coverRecordedSkip === 'failed'
                  ? `過去に失敗したメディアのためスキップ: ${tweetId} / ${coverName}`
                  : `取得済み記録 (success) のためスキップ: ${tweetId} / ${coverName}`
              );
              skipCount++;
            } else {
              vlog(`ダウンロード: ${media.cover} → ${coverPath}`);
              downloadTasks.push(
                limiter
                  .run(() => downloadImageWithFallback(media.cover, coverPath, 0, IMAGE_REQUEST_GAP_MS))
                  .then((usedUrl) => {
                    vlog(`成功: ${usedUrl || media.cover}`);
                    downloadCount++;
                    successCount++;
                    recordMediaDownloadSuccess(coverName);
                    state.removeError(tweetId);
                  })
                  .catch((e) => {
                    vlog(`失敗: ${media.cover} - ${e.message}`);
                    errorCount++;
                    recordMediaDownloadFailure(coverName, e);
                    const errorType = determineErrorType(e, '', 'media');
                    const errorDetails = {
                      url: media.cover,
                      message: e.message,
                      mediaType: 'video_cover',
                      filename: coverName,
                      filePath: coverPath,
                      tweetId,
                    };
                    if (e.statusCode) {
                      errorDetails.statusCode = e.statusCode;
                      errorDetails.isHttpError = e.isHttpError;
                    }
                    if (e.isTimeout) errorDetails.isTimeout = true;
                    state.addError(tweetId, errorType, errorDetails);
                    if (fs.existsSync(coverPath)) fs.unlinkSync(coverPath);
                  })
              );
            }
          } else {
            vlog(`既に存在: ${coverPath}`);
            recordMediaDownloadSuccess(coverName);
            skipCount++;
          }
        } else {
          vlog(`サムネイルファイル名を取得できません: ${media.cover}`);
          skipCount++;
        }
      }
    } else {
      vlog(`未対応のメディアタイプ: ${media.type}`);
      skipCount++;
    }
  }

  if (downloadTasks.length > 0) {
    await Promise.all(downloadTasks);
  }

  return {
    tweetId,
    status: 'completed',
    downloads: downloadCount,
    errors: errorCount,
    successes: successCount,
    skips: skipCount,
    networkTouched: downloadTasks.length > 0,
    failedMediaEntries: Object.keys(failedMediaEntries).length > 0 ? failedMediaEntries : undefined,
    successMediaEntries: Object.keys(successMediaEntries).length > 0 ? successMediaEntries : undefined,
  };
}

async function main() {
  const ctx = createAppContext();
  const { config, state } = ctx;
  const BATCH_SIZE = config.media.batchSize;
  const VERBOSE = config.media.verbose;

  try {
    logSticky('=== メディアチェック・ダウンロード処理開始 ===');
    if (!VERBOSE) {
      logSticky('（ヒント: ファイル単位ログを出すには MEDIA_DOWNLOAD_VERBOSE=1）');
    }
    logSticky(
      `設定: 同時DL=${config.media.concurrency}, バッチ=${BATCH_SIZE}, 画像ギャップ=${config.media.gapMs}ms, 失敗記録保存=1/${config.media.saveFailedEvery}バッチ`
    );

    const failedMedia = loadFailedMedia(state.media);
    const cleared = state.media.clearRetryableFailures();
    if (cleared > 0) {
      logSticky(`再試行可能だった失敗記録をクリア: ${cleared} 件（307 など）`);
      for (const key of Object.keys(failedMedia.failed)) {
        const [tid, ...rest] = key.split('|');
        const fn = rest.join('|');
        if (!state.media.getFailure(tid, fn)) delete failedMedia.failed[key];
      }
    }
    const recordedFailures = Object.keys(failedMedia.failed).length;
    const recordedSuccess = Object.keys(failedMedia.success || {}).length;
    if (recordedFailures > 0) {
      logSticky(
        `過去に失敗したメディアの記録: ${recordedFailures} 件（該当キーはダウンロードをスキップします）`
      );
    }
    if (recordedSuccess > 0) {
      logSticky(
        `取得済みメディアの記録 (success): ${recordedSuccess} 件（該当キーはダウンロードをスキップします）`
      );
    }

    const tweetIds = getTweetIds(ctx);
    logSticky(`処理対象ツイート数: ${tweetIds.length}`);

    if (tweetIds.length === 0) {
      logSticky('処理対象のツイートがありません。');
      return;
    }

    const progressState = {
      downloads: 0,
      errors: 0,
      successes: 0,
      skips: 0,
      completed: 0,
      skipped: 0,
      error: 0,
      lastTweetId: null,
    };

    const results = await processBatch(
      tweetIds,
      (tweetId) => processTweetDir(ctx, tweetId, failedMedia),
      BATCH_SIZE,
      failedMedia,
      config.media.saveFailedEvery,
      progressState
    );

    logSticky('エラーファイルを保存中...');

    const stats = {
      total: results.length,
      completed: results.filter((r) => r.status === 'completed').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      error: results.filter((r) => r.status === 'error').length,
      totalDownloads: results.reduce((sum, r) => sum + (r.downloads || 0), 0),
      totalErrors: results.reduce((sum, r) => sum + (r.errors || 0), 0),
      totalSuccesses: results.reduce((sum, r) => sum + (r.successes || 0), 0),
      totalSkips: results.reduce((sum, r) => sum + (r.skips || 0), 0),
    };

    logSticky('=== 処理結果 ===');
    logSticky(`総処理数: ${stats.total}`);
    logSticky(`完了: ${stats.completed}`);
    logSticky(`スキップ: ${stats.skipped}`);
    logSticky(`エラー: ${stats.error}`);
    logSticky(`ダウンロード成功: ${stats.totalSuccesses}`);
    logSticky(`ダウンロード失敗: ${stats.totalErrors}`);
    logSticky(`ファイルスキップ: ${stats.totalSkips}`);
    logSticky(`総ダウンロード試行: ${stats.totalDownloads}`);

    clearStatusPanel();
    state.printErrorSummary();

    const errorStats = state.getErrorStatistics();
    if (errorStats.total_errors > 0) {
      logSticky('=== エラー対処法 ===');
      logSticky('エラーが発生したツイートの再試行:');
      logSticky('  npm run errors -- retry <tweetId>');
      logSticky('  npm run errors -- retry-all');
      logSticky('エラーリストの確認:');
      logSticky('  npm run errors -- list');
      logSticky('エラータイプ別の確認:');
      logSticky('  npm run errors -- type <errorType>');
      logSticky('全エラー詳細のクリア（failed ステータスは残る）:');
      logSticky('  npm run errors -- clear-all');
    }

    logSticky('=== 処理完了 ===');
  } finally {
    clearStatusPanel();
    ctx.close();
  }
}

main().catch((error) => {
  clearStatusPanel();
  console.error('処理中にエラーが発生しました:', error);
  process.exit(1);
});
