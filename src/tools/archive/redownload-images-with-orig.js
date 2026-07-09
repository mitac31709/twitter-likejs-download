const fs = require('fs-extra');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');
const paths = require('../../lib/paths');
const { ErrorManager, ERROR_TYPES, determineErrorType } = require('../../lib/error-manager');

const downloadsDir = paths.DOWNLOADS_DIR;
const MAX_CONCURRENT_DOWNLOADS = 2;
const BATCH_SIZE = 20;
const BATCH_DELAY_MS = 5500;
const IMAGE_REQUEST_GAP_MS = 700;
const DOWNLOAD_429_MAX_RETRIES = 4;

// 画像ファイルの拡張子
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

// エラー管理インスタンス
const errorManager = new ErrorManager();

// 並列制御用のクラス
class ConcurrencyLimiter {
  constructor(maxConcurrency) {
    this.maxConcurrency = maxConcurrency;
    this.running = 0;
    this.queue = [];
  }

  async run(fn) {
    if (this.running >= this.maxConcurrency) {
      await new Promise(resolve => this.queue.push(resolve));
    }
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      if (this.queue.length > 0) {
        this.queue.shift()();
      }
    }
  }
}

const limiter = new ConcurrencyLimiter(MAX_CONCURRENT_DOWNLOADS);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterSeconds(headers) {
  const ra = headers && headers['retry-after'];
  if (!ra) return null;
  const n = parseInt(ra, 10);
  return Number.isNaN(n) ? null : n;
}

function downloadFileOnce(url, dest) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const file = fs.createWriteStream(dest);
    
    const request = mod.get(url, (response) => {
      if (response.statusCode === 404) {
        const error = new Error(`HTTP 404 Not Found: ${url}`);
        error.statusCode = 404;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode === 403) {
        const error = new Error(`HTTP 403 Forbidden: ${url}`);
        error.statusCode = 403;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode === 429) {
        const error = new Error(`HTTP 429 Too Many Requests: ${url}`);
        error.statusCode = 429;
        error.isHttpError = true;
        const sec = parseRetryAfterSeconds(response.headers);
        error.retryAfterSeconds = sec != null ? sec : 45;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode === 401) {
        const error = new Error(`HTTP 401 Unauthorized: ${url}`);
        error.statusCode = 401;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode >= 400 && response.statusCode < 500) {
        const error = new Error(`HTTP ${response.statusCode} Client Error: ${url}`);
        error.statusCode = response.statusCode;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode >= 500) {
        const error = new Error(`HTTP ${response.statusCode} Server Error: ${url}`);
        error.statusCode = response.statusCode;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      if (response.statusCode !== 200) {
        const error = new Error(`HTTP ${response.statusCode} Unknown Error: ${url}`);
        error.statusCode = response.statusCode;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      
      // 成功時はファイルに書き込み
      response.pipe(file);
      file.on('finish', () => file.close(resolve));
    });
    
    // ネットワークエラーの処理
    request.on('error', (err) => {
      // エラー時はファイルを削除
      fs.unlink(dest, () => reject(err));
    });
    
    // タイムアウトの設定（30秒）
    request.setTimeout(30000, () => {
      const error = new Error(`Request timeout: ${url}`);
      error.isTimeout = true;
      request.destroy();
      fs.unlink(dest, () => reject(error));
    });
  });
}

async function downloadFile(url, dest, attempt = 0) {
  if (IMAGE_REQUEST_GAP_MS > 0) {
    await sleep(IMAGE_REQUEST_GAP_MS);
  }
  try {
    await downloadFileOnce(url, dest);
  } catch (e) {
    if (e.statusCode === 429 && attempt < DOWNLOAD_429_MAX_RETRIES - 1) {
      const sec = e.retryAfterSeconds != null ? e.retryAfterSeconds : 45;
      const waitMs = sec * 1000 + attempt * 2000;
      console.log(`429のため ${Math.round(waitMs / 1000)} 秒待って再試行 (${attempt + 1}/${DOWNLOAD_429_MAX_RETRIES}): ${url}`);
      await sleep(waitMs);
      return downloadFile(url, dest, attempt + 1);
    }
    throw e;
  }
}

// メディアURLから保存ファイル名を推測
function getFilenameFromUrl(url) {
  try {
    const u = new URL(url);
    return path.basename(u.pathname);
  } catch {
    return null;
  }
}

// 画像URLに:origを追加（既に付いている場合はそのまま）
function addOrigToImageUrl(url) {
  if (!url) return url;
  // 既に:origが付いている場合はそのまま返す
  if (url.includes(':orig')) return url;
  // 画像拡張子の後に:origを追加
  return url + ':orig';
}

// ファイルが画像ファイルかどうかを判定
function isImageFile(filename) {
  const ext = path.extname(filename).toLowerCase();
  return IMAGE_EXTENSIONS.includes(ext);
}

// ディレクトリ一覧を取得（メモリ効率化）
function getTweetIds() {
  const ids = [];
  try {
    const entries = fs.readdirSync(downloadsDir);
    for (const entry of entries) {
      const fullPath = path.join(downloadsDir, entry);
      if (fs.statSync(fullPath).isDirectory()) {
        ids.push(entry);
      }
    }
  } catch (error) {
    console.error(`downloadsディレクトリの読み込みエラー: ${error.message}`);
  }
  return ids;
}

// バッチ処理でメモリ使用量を制限
function processBatch(items, processor, batchSize = BATCH_SIZE) {
  return new Promise(async (resolve) => {
    const results = [];
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      console.log(`バッチ処理中: ${i + 1}-${Math.min(i + batchSize, items.length)}/${items.length}`);
      
      const batchResults = await Promise.all(batch.map(processor));
      results.push(...batchResults);
      
      // ガベージコレクションを促す
      if (global.gc) {
        global.gc();
      }
      
      // 進捗表示
      const progress = Math.min(i + batchSize, items.length);
      console.log(`処理進捗: ${progress}/${items.length} (${Math.round(progress/items.length*100)}%)`);

      if (BATCH_DELAY_MS > 0 && progress < items.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }
    resolve(results);
  });
}

// JSONファイルから画像URLを取得
function findImageUrlInMedia(mediaArray, filename) {
  if (!mediaArray || !Array.isArray(mediaArray)) {
    return null;
  }
  
  for (const media of mediaArray) {
    if (media.type === 'photo' && media.image) {
      const mediaFilename = getFilenameFromUrl(media.image);
      if (mediaFilename === filename) {
        return media.image;
      }
    }
  }
  
  return null;
}

async function processTweetDir(tweetId) {
  const tweetDir = path.join(downloadsDir, tweetId);
  const tweetDataPath = path.join(tweetDir, 'tweet-data.json');
  const tweetIdJsonPath = path.join(tweetDir, tweetId + '.json');
  let jsonPath = null;
  
  if (fs.existsSync(tweetDataPath)) {
    jsonPath = tweetDataPath;
  } else if (fs.existsSync(tweetIdJsonPath)) {
    jsonPath = tweetIdJsonPath;
  } else {
    console.log(`JSONファイルが見つかりません: ${tweetId}`);
    return { tweetId, status: 'error', reason: 'json_not_found', redownloads: 0, errors: 0, skips: 0 };
  }
  
  let data;
  try {
    data = fs.readJSONSync(jsonPath);
  } catch (e) {
    console.log(`JSON読み込み失敗: ${jsonPath}`);
    return { tweetId, status: 'error', reason: 'json_parse_error', redownloads: 0, errors: 0, skips: 0 };
  }
  
  if (!data.media || !Array.isArray(data.media)) {
    return { tweetId, status: 'skipped', reason: 'no_media', redownloads: 0, errors: 0, skips: 0 };
  }
  
  // ディレクトリ内のすべてのファイルを取得
  let files;
  try {
    files = fs.readdirSync(tweetDir);
  } catch (e) {
    console.log(`ディレクトリ読み込み失敗: ${tweetDir}`);
    return { tweetId, status: 'error', reason: 'dir_read_error', redownloads: 0, errors: 0, skips: 0 };
  }
  
  // 画像ファイルのみをフィルタリング
  const imageFiles = files.filter(file => {
    const filePath = path.join(tweetDir, file);
    return fs.statSync(filePath).isFile() && isImageFile(file);
  });
  
  if (imageFiles.length === 0) {
    return { tweetId, status: 'skipped', reason: 'no_images', redownloads: 0, errors: 0, skips: 0 };
  }
  
  const downloadTasks = [];
  let redownloadCount = 0;
  let errorCount = 0;
  let successCount = 0;
  let skipCount = 0;
  
  for (const filename of imageFiles) {
    const filePath = path.join(tweetDir, filename);
    
    // JSONから元のURLを取得
    const originalUrl = findImageUrlInMedia(data.media, filename);
    
    if (!originalUrl) {
      console.log(`URLが見つかりません: ${tweetId}/${filename}`);
      skipCount++;
      continue;
    }
    
    // :origを付けたURLを作成
    const urlWithOrig = addOrigToImageUrl(originalUrl);
    
    // 既に:origが付いているURLの場合はスキップ（オプション）
    if (originalUrl === urlWithOrig && originalUrl.includes(':orig')) {
      console.log(`既に:origが付いています: ${tweetId}/${filename}`);
      skipCount++;
      continue;
    }
    
    console.log(`再ダウンロード: ${urlWithOrig} → ${filePath}`);
    redownloadCount++;
    
    // 既存ファイルをバックアップ（オプション：必要に応じてコメントアウト）
    // const backupPath = filePath + '.backup';
    // if (fs.existsSync(filePath)) {
    //   fs.copySync(filePath, backupPath);
    // }
    
    downloadTasks.push(
      limiter.run(() => downloadFile(urlWithOrig, filePath))
        .then(() => {
          console.log(`成功: ${urlWithOrig}`);
          successCount++;
        })
        .catch(e => {
          console.log(`失敗: ${urlWithOrig} - ${e.message}`);
          errorCount++;
          // エラーを記録
          const errorType = determineErrorType(e);
          const errorDetails = { 
            url: urlWithOrig,
            originalUrl: originalUrl,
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
        })
    );
  }
  
  if (downloadTasks.length > 0) {
    await Promise.all(downloadTasks);
  }
  
  return { 
    tweetId, 
    status: 'completed', 
    redownloads: redownloadCount,
    errors: errorCount,
    successes: successCount,
    skips: skipCount
  };
}

async function main() {
  console.log('=== 画像ファイル:orig再ダウンロード処理開始 ===');
  
  // バッチモードを有効化
  errorManager.setBatchMode(true);
  
  const tweetIds = getTweetIds();
  console.log(`処理対象ツイート数: ${tweetIds.length}`);
  
  if (tweetIds.length === 0) {
    console.log('処理対象のツイートがありません。');
    return;
  }
  
  // バッチ処理でツイートを処理
  const results = await processBatch(tweetIds, processTweetDir);
  
  // エラーファイルを保存
  console.log('\nエラーファイルを保存中...');
  errorManager.saveErrors();
  
  // 結果統計
  const stats = {
    total: results.length,
    completed: results.filter(r => r.status === 'completed').length,
    skipped: results.filter(r => r.status === 'skipped').length,
    error: results.filter(r => r.status === 'error').length,
    totalRedownloads: results.reduce((sum, r) => sum + (r.redownloads || 0), 0),
    totalErrors: results.reduce((sum, r) => sum + (r.errors || 0), 0),
    totalSuccesses: results.reduce((sum, r) => sum + (r.successes || 0), 0),
    totalSkips: results.reduce((sum, r) => sum + (r.skips || 0), 0)
  };
  
  console.log('\n=== 処理結果 ===');
  console.log(`総処理数: ${stats.total}`);
  console.log(`完了: ${stats.completed}`);
  console.log(`スキップ: ${stats.skipped}`);
  console.log(`エラー: ${stats.error}`);
  console.log(`再ダウンロード成功: ${stats.totalSuccesses}`);
  console.log(`再ダウンロード失敗: ${stats.totalErrors}`);
  console.log(`ファイルスキップ: ${stats.totalSkips}`);
  console.log(`総再ダウンロード試行: ${stats.totalRedownloads}`);
  
  // エラー統計の表示
  errorManager.printSummary();
  
  // エラーがある場合の対処法を表示
  const errorStats = errorManager.getStatistics();
  if (errorStats.total_errors > 0) {
    console.log('\n=== エラー対処法 ===');
    console.log('エラーが発生したツイートの再試行:');
    console.log('  node error-utils.js retry <tweetId>');
    console.log('エラーリストの確認:');
    console.log('  node error-utils.js list');
    console.log('エラータイプ別の確認:');
    console.log('  node error-utils.js type <errorType>');
    console.log('全エラーのクリア:');
    console.log('  node error-utils.js clear-all');
  }
  
  console.log('\n=== 処理完了 ===');
}

// エラーハンドリング付きで実行
main().catch(error => {
  console.error('処理中にエラーが発生しました:', error);
  process.exit(1);
});





