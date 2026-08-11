'use strict';

const fs = require('fs-extra');
const path = require('path');
const paths = require('../lib/paths');
const { getPipelineConfig, warnIfLegacyConfig } = require('../lib/config');
const { ErrorManager, ERROR_TYPES, determineErrorType } = require('../lib/error-manager');
const { renderStatusLines, resetStatusPanel, clearStatusPanel, logSticky } = require('../lib/status-panel');
const { fetchTweetById } = require('../lib/twitter/client');
const { toTweetDataJson } = require('../lib/twitter/normalize');
const likedRepo = require('../lib/repositories/liked-tweets');
const statusRepo = require('../lib/repositories/tweet-status');
const tweetsRepo = require('../lib/repositories/tweets');
const { insertLikedTweets } = require('../lib/likes-sync');
const { syncLikedTweetsFromLikeJs } = require('../lib/like-js');

let CONFIG = null;
const errorManager = new ErrorManager();
let progressInfo = {
  total: 0,
  processed: 0,
  successful: 0,
  failed: 0,
  noMedia: 0,
  currentTweetId: null,
  startTime: null,
  lastResult: null,
  batchLabel: null,
};

function initConfig() {
  warnIfLegacyConfig();
  CONFIG = getPipelineConfig();
}

/** ファイルのみ（ターミナルを汚さない） */
function fileLog(message) {
  const timestamp = new Date().toISOString();
  fs.appendFileSync(CONFIG.logFile, `[${timestamp}] ${message}\n`);
}

/** ファイル + パネル外の通常ログ（開始/終了/致命的エラー向け） */
function log(message) {
  fileLog(message);
  logSticky(message);
}

function updateProgress(currentIndex, total, tweetId = null) {
  progressInfo.processed = currentIndex;
  progressInfo.currentTweetId = tweetId;
  const percentage = total > 0 ? ((currentIndex / total) * 100).toFixed(1) : '0.0';
  const remaining = Math.max(0, total - currentIndex);
  const elapsed = progressInfo.startTime ? Date.now() - progressInfo.startTime : 0;
  const avgTimePerTweet = currentIndex > 0 ? elapsed / currentIndex : 0;
  const estimatedRemaining = remaining * avgTimePerTweet;
  const elapsedMinutes = Math.floor(elapsed / 60000);
  const elapsedSeconds = Math.floor((elapsed % 60000) / 1000);
  const remainingMinutes = Math.floor(estimatedRemaining / 60000);
  const remainingSeconds = Math.floor((estimatedRemaining % 60000) / 1000);
  const barWidth = 28;
  const filled = total > 0 ? Math.min(barWidth, Math.floor((currentIndex / total) * barWidth)) : 0;
  const progressBar = '[' + '='.repeat(filled) + ' '.repeat(barWidth - filled) + ']';
  const es = String(elapsedSeconds).padStart(2, '0');
  const rs = String(remainingSeconds).padStart(2, '0');
  const lines = [
    '── ダウンロード進捗 ──',
    `${progressBar}  ${percentage}%`,
    `処理 ${currentIndex} / ${total} 件  (残り ${remaining} 件)`,
    `成功 ${progressInfo.successful}  ·  失敗 ${progressInfo.failed}  ·  メディアなし ${progressInfo.noMedia}`,
    `経過 ${elapsedMinutes}:${es}  ·  推定残り ${remainingMinutes}:${rs}`,
    tweetId ? `いま処理中の ID: ${tweetId}` : 'いま処理中の ID: —',
  ];
  if (progressInfo.batchLabel) {
    lines.push(`バッチ: ${progressInfo.batchLabel}`);
  }
  if (progressInfo.lastResult) {
    lines.push(`直近: ${progressInfo.lastResult}`);
  }
  renderStatusLines(lines);
}

function formatErrorOutput(rawOutput) {
  if (!rawOutput) return '';
  const lines = rawOutput
    .toString()
    .split(/\r?\n/)
    .filter((line) => line.trim() && /[a-zA-Z0-9ぁ-んァ-ン一-龠]/.test(line));
  if (!lines.length) return '';
  const sliced = lines.slice(0, 5);
  if (lines.length > 5) sliced.push(`... (${lines.length - 5} 行 省略)`);
  return sliced.join(' / ');
}

async function loadPlaywrightDiffTweetIds() {
  try {
    if (!(await fs.pathExists(paths.LIKES_DIFF_JSON))) return [];
    const data = await fs.readJSON(paths.LIKES_DIFF_JSON);
    const ids = [];
    if (Array.isArray(data)) {
      for (const item of data) {
        const id = item?.like?.tweetId;
        if (id) ids.push(String(id));
      }
    }
    return ids;
  } catch {
    return [];
  }
}

/** メタデータ取得の最大再試行回数（tweet_errors.retry_count） */
const MAX_DOWNLOAD_RETRIES = 3;
/** 1 回の download 実行で再試行する failed の上限（新規は常に全部） */
const FAILED_RETRY_LIMIT_PER_RUN = (() => {
  const v = parseInt(process.env.DOWNLOAD_FAILED_RETRY_LIMIT, 10);
  return Number.isFinite(v) && v >= 0 ? v : 200;
})();

/**
 * 未処理 = ステータスなし、または failed で再試行上限未満。
 * successful / no_media は完了扱い。エラー記録があるだけではスキップしない
 * （以前は failed + error で永久に止まっていた）。
 */
function getPendingTweetIds() {
  const allIds = likedRepo.getAllLikedTweetIds();
  const fresh = [];
  const failedRetry = [];

  for (const tweetId of allIds) {
    const st = statusRepo.getStatus(tweetId);
    if (st === 'successful' || st === 'no_media') continue;
    if (st && st !== 'failed') continue;

    const err = errorManager.getError(tweetId);
    if (err && (err.retry_count || 0) >= MAX_DOWNLOAD_RETRIES) continue;

    if (!st) fresh.push(tweetId);
    else failedRetry.push(tweetId);
  }

  const failedSlice = failedRetry.slice(0, FAILED_RETRY_LIMIT_PER_RUN);
  return fresh.concat(failedSlice);
}

async function downloadTweet(tweetId, retryCount = 0) {
  const tweetUrl = `https://twitter.com/i/web/status/${tweetId}`;
  const outputPath = path.join(CONFIG.outputDir, tweetId);

  try {
    const res = await fetchTweetById(tweetId);

    if (!res.ok) {
      const message = res.error || 'Unknown error';
      const isRateLimit =
        message.includes('429') || message.includes('Rate limit') || message.includes('Too Many Requests');

      if (isRateLimit && retryCount < CONFIG.maxRateLimitRetries) {
        return {
          success: false,
          noMedia: false,
          rateLimit: true,
          retryCount: retryCount + 1,
          output: message,
        };
      }

      errorManager.addError(tweetId, determineErrorType(new Error(message), message) || ERROR_TYPES.DOWNLOAD_FAILED, {
        message,
        tweetId,
        tweetUrl,
        provider: res.provider,
      });

      return { success: false, noMedia: false, rateLimit: false, authError: message.includes('認証'), output: message };
    }

    const record = res.record;
    const tweetData = toTweetDataJson(record);
    await fs.ensureDir(outputPath);
    await fs.writeJSON(path.join(outputPath, 'tweet-data.json'), tweetData, { spaces: 2 });
    tweetsRepo.saveTweetRecord(tweetData);

    const hasMedia = Array.isArray(tweetData.media) && tweetData.media.length > 0;
    errorManager.removeError(tweetId);

    return { success: hasMedia, noMedia: !hasMedia, rateLimit: false, authError: false, output: '' };
  } catch (e) {
    const message = e.message || String(e);
    errorManager.addError(tweetId, determineErrorType(e) || ERROR_TYPES.DOWNLOAD_FAILED, {
      message,
      tweetId,
      tweetUrl,
    });
    return { success: false, noMedia: false, rateLimit: false, authError: false, output: message };
  }
}

async function main() {
  try {
    initConfig();
    await fs.ensureDir(CONFIG.outputDir);
    log(
      `待機設定: 認証=${CONFIG.authMode || (CONFIG.cookie ? 'cookie' : 'guest')} / 件間隔=${CONFIG.requestDelayMs}ms / バッチ間隔=${CONFIG.batchDelay}ms / 429待機基準=${CONFIG.rateLimitWaitTime}ms`
    );

    // 手動で更新した Twitter エクスポート like.js から新規 ID を取り込む
    const likeJsSync = await syncLikedTweetsFromLikeJs();
    if (likeJsSync.missingFile) {
      log('like.js がありません（スキップ）。Twitter エクスポートの like.js をプロジェクトルートに置いてください。');
    } else {
      log(
        `like.js 同期: ファイル内 ${likeJsSync.parsed} 件 / liked_tweets へ新規追加 ${likeJsSync.added} 件`
      );
    }

    const fromPlaywright = await loadPlaywrightDiffTweetIds();
    if (fromPlaywright.length > 0) {
      const added = await insertLikedTweets(fromPlaywright, 'playwright-diff');
      log(
        `likes-playwright-diff.json から liked_tweets へ登録: 新規 ${added} 件（差分ファイル ${fromPlaywright.length} 件）`
      );
    }

    const counts = statusRepo.getStatusCounts();
    const tweetIds = getPendingTweetIds();
    const retryFailed = tweetIds.filter((id) => statusRepo.getStatus(id) === 'failed').length;
    const freshCount = tweetIds.length - retryFailed;

    log(
      `未処理のツイート: ${tweetIds.length}件（新規 ${freshCount} / failed再試行 ${retryFailed}、liked_tweets 総数: ${likedRepo.getLikedCount()}）`
    );

    progressInfo.total = tweetIds.length;
    progressInfo.successful = counts.successful;
    progressInfo.failed = counts.failed;
    progressInfo.noMedia = counts.no_media;
    progressInfo.startTime = Date.now();
    progressInfo.lastResult = null;
    progressInfo.batchLabel = null;
    resetStatusPanel();
    updateProgress(0, tweetIds.length);

    for (let i = 0; i < tweetIds.length; i += CONFIG.batchSize) {
      const batch = tweetIds.slice(i, i + CONFIG.batchSize);
      progressInfo.batchLabel = `${i + 1}～${Math.min(i + CONFIG.batchSize, tweetIds.length)}/${tweetIds.length}`;
      fileLog(`バッチ処理開始: ${progressInfo.batchLabel}`);

      for (let j = 0; j < batch.length; j++) {
        const tweetId = batch[j];
        const currentIndex = i + j + 1;
        updateProgress(currentIndex - 1, tweetIds.length, tweetId);

        try {
          const result = await downloadTweet(tweetId);

          if (result.success) {
            statusRepo.setStatus(tweetId, 'successful');
            progressInfo.successful++;
            progressInfo.lastResult = `成功 ${tweetId}`;
            fileLog(`成功: ${tweetId}`);
          } else if (result.noMedia) {
            statusRepo.setStatus(tweetId, 'no_media');
            progressInfo.noMedia++;
            progressInfo.lastResult = `メディアなし ${tweetId}`;
            fileLog(`メディアなし: ${tweetId}`);
          } else if (result.authError) {
            progressInfo.lastResult = `認証エラー ${tweetId}`;
            fileLog(`認証エラー: ${tweetId} - ${result.output}`);
            clearStatusPanel();
            log(`認証エラー: ${tweetId} - ${result.output}`);
            log('.env の TWITTER_COOKIE を確認してください');
            statusRepo.setStatus(tweetId, 'failed');
            progressInfo.failed++;
            return;
          } else if (result.rateLimit) {
            const backoffMs = Math.min(CONFIG.rateLimitWaitTime * (1 + result.retryCount), 20 * 60 * 1000);
            progressInfo.lastResult = `レート制限 待機 ${backoffMs}ms`;
            fileLog(`レート制限: ${tweetId} - 待機 ${backoffMs}ms`);
            updateProgress(currentIndex - 1, tweetIds.length, tweetId);
            await new Promise((r) => setTimeout(r, backoffMs));
            const retryResult = await downloadTweet(tweetId, result.retryCount);
            if (retryResult.success) {
              statusRepo.setStatus(tweetId, 'successful');
              progressInfo.successful++;
              progressInfo.lastResult = `成功 ${tweetId}（レート制限後）`;
              fileLog(`成功: ${tweetId}`);
            } else if (retryResult.noMedia) {
              statusRepo.setStatus(tweetId, 'no_media');
              progressInfo.noMedia++;
              progressInfo.lastResult = `メディアなし ${tweetId}（レート制限後）`;
              fileLog(`メディアなし: ${tweetId}`);
            } else {
              statusRepo.setStatus(tweetId, 'failed');
              progressInfo.failed++;
              const detail = formatErrorOutput(retryResult.output);
              progressInfo.lastResult = `失敗 ${tweetId}${detail ? ` - ${detail.slice(0, 80)}` : ''}`;
              fileLog(`失敗: ${tweetId} - ${detail}`);
            }
          } else {
            statusRepo.setStatus(tweetId, 'failed');
            progressInfo.failed++;
            const detail = formatErrorOutput(result.output);
            progressInfo.lastResult = `失敗 ${tweetId}${detail ? ` - ${detail.slice(0, 80)}` : ''}`;
            fileLog(`失敗: ${tweetId} - ${detail}`);
          }
        } catch (error) {
          statusRepo.setStatus(tweetId, 'failed');
          progressInfo.failed++;
          progressInfo.lastResult = `エラー ${tweetId} - ${String(error.message || error).slice(0, 80)}`;
          fileLog(`エラー: ${tweetId} - ${error.message}`);
        }

        if (CONFIG.requestDelayMs > 0) {
          await new Promise((r) => setTimeout(r, CONFIG.requestDelayMs));
        }
        updateProgress(currentIndex, tweetIds.length);
      }

      if (i + CONFIG.batchSize < tweetIds.length) {
        progressInfo.lastResult = `バッチ待機 ${CONFIG.batchDelay}ms`;
        fileLog(`次のバッチまで${CONFIG.batchDelay}ミリ秒待機します...`);
        updateProgress(Math.min(i + CONFIG.batchSize, tweetIds.length), tweetIds.length);
        await new Promise((r) => setTimeout(r, CONFIG.batchDelay));
      }
    }

    clearStatusPanel();
    updateProgress(tweetIds.length, tweetIds.length);
    clearStatusPanel();
    const final = statusRepo.getStatusCounts();
    log('処理完了:');
    log(`- 成功: ${final.successful}件`);
    log(`- 失敗: ${final.failed}件`);
    log(`- メディアなし: ${final.no_media}件`);
    errorManager.printSummary();
  } catch (error) {
    clearStatusPanel();
    log(`予期せぬエラー: ${error.message}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
