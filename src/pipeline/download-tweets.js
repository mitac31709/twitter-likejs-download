'use strict';

const fs = require('fs-extra');
const path = require('path');
const { createAppContext } = require('../lib/app-context');
const { ERROR_TYPES, determineErrorType } = require('../lib/error-types');
const { toTweetDataJson } = require('../lib/twitter/normalize');
const { syncLikedTweetsFromLikeJs } = require('../lib/like-js');

async function loadPlaywrightDiffTweetIds(likesDiffJson) {
  try {
    if (!(await fs.pathExists(likesDiffJson))) return [];
    const data = await fs.readJSON(likesDiffJson);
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

function getPendingTweetIds(ctx) {
  const { state, pipeline } = ctx;
  const allIds = state.liked.getAllLikedTweetIds();
  const fresh = [];
  const failedRetry = [];
  const maxRetries = pipeline.maxDownloadRetries;
  const failedLimit = pipeline.failedRetryLimit;

  for (const tweetId of allIds) {
    const st = state.status.getStatus(tweetId);
    if (st === 'successful' || st === 'no_media') continue;
    if (st && st !== 'failed') continue;

    const err = state.getError(tweetId);
    if (err && (err.retry_count || 0) >= maxRetries) continue;

    if (!st) fresh.push(tweetId);
    else failedRetry.push(tweetId);
  }

  const failedSlice = failedRetry.slice(0, failedLimit);
  return fresh.concat(failedSlice);
}

async function downloadTweet(ctx, tweetId, retryCount = 0) {
  const { pipeline, state, twitter } = ctx;
  const tweetUrl = `https://twitter.com/i/web/status/${tweetId}`;
  const outputPath = path.join(pipeline.outputDir, tweetId);

  try {
    const res = await twitter.fetchTweetById(tweetId);

    if (!res.ok) {
      const message = res.error || 'Unknown error';
      const isRateLimit =
        message.includes('429') || message.includes('Rate limit') || message.includes('Too Many Requests');

      if (isRateLimit && retryCount < pipeline.maxRateLimitRetries) {
        return {
          success: false,
          noMedia: false,
          rateLimit: true,
          retryCount: retryCount + 1,
          output: message,
        };
      }

      state.addError(
        tweetId,
        determineErrorType(new Error(message), message, 'tweet') || ERROR_TYPES.DOWNLOAD_FAILED,
        {
          message,
          tweetId,
          tweetUrl,
          provider: res.provider,
        }
      );

      return {
        success: false,
        noMedia: false,
        rateLimit: false,
        authError: message.includes('認証'),
        output: message,
      };
    }

    const record = res.record;
    const tweetData = toTweetDataJson(record);
    await fs.ensureDir(outputPath);
    await fs.writeJSON(path.join(outputPath, 'tweet-data.json'), tweetData, { spaces: 2 });
    state.tweets.saveTweetRecord(tweetData);

    const hasMedia = Array.isArray(tweetData.media) && tweetData.media.length > 0;
    state.removeError(tweetId);

    return { success: hasMedia, noMedia: !hasMedia, rateLimit: false, authError: false, output: '' };
  } catch (e) {
    const message = e.message || String(e);
    state.addError(tweetId, determineErrorType(e, '', 'tweet') || ERROR_TYPES.DOWNLOAD_FAILED, {
      message,
      tweetId,
      tweetUrl,
    });
    return { success: false, noMedia: false, rateLimit: false, authError: false, output: message };
  }
}

async function main() {
  const ctx = createAppContext();
  const { pipeline, state, statusPanel } = ctx;
  const progressInfo = {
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

  function fileLog(message) {
    const timestamp = new Date().toISOString();
    fs.appendFileSync(pipeline.logFile, `[${timestamp}] ${message}\n`);
  }

  function log(message) {
    fileLog(message);
    statusPanel.logSticky(message);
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
    statusPanel.renderStatusLines(lines);
  }

  try {
    await fs.ensureDir(pipeline.outputDir);
    log(
      `待機設定: 認証=${pipeline.authMode || (pipeline.cookie ? 'cookie' : 'guest')} / 件間隔=${pipeline.requestDelayMs}ms / バッチ間隔=${pipeline.batchDelay}ms / 429待機基準=${pipeline.rateLimitWaitTime}ms`
    );

    const likeJsSync = await syncLikedTweetsFromLikeJs();
    if (likeJsSync.missingFile) {
      log(
        'like.js がありません（スキップ）。Twitter エクスポートの like.js をプロジェクトルートに置いてください。'
      );
    } else {
      log(
        `like.js 同期: ファイル内 ${likeJsSync.parsed} 件 / liked_tweets へ新規追加 ${likeJsSync.added} 件`
      );
    }

    const fromPlaywright = await loadPlaywrightDiffTweetIds(ctx.config.paths.likesDiffJson);
    if (fromPlaywright.length > 0) {
      const added = state.liked.insertLikedTweets(fromPlaywright, 'playwright-diff');
      log(
        `likes-playwright-diff.json から liked_tweets へ登録: 新規 ${added} 件（差分ファイル ${fromPlaywright.length} 件）`
      );
    }

    const counts = state.status.getStatusCounts();
    const tweetIds = getPendingTweetIds(ctx);
    const retryFailed = tweetIds.filter((id) => state.status.getStatus(id) === 'failed').length;
    const freshCount = tweetIds.length - retryFailed;

    log(
      `未処理のツイート: ${tweetIds.length}件（新規 ${freshCount} / failed再試行 ${retryFailed}、liked_tweets 総数: ${state.liked.getLikedCount()}）`
    );

    progressInfo.total = tweetIds.length;
    progressInfo.successful = counts.successful;
    progressInfo.failed = counts.failed;
    progressInfo.noMedia = counts.no_media;
    progressInfo.startTime = Date.now();
    progressInfo.lastResult = null;
    progressInfo.batchLabel = null;
    statusPanel.resetStatusPanel();
    updateProgress(0, tweetIds.length);

    for (let i = 0; i < tweetIds.length; i += pipeline.batchSize) {
      const batch = tweetIds.slice(i, i + pipeline.batchSize);
      progressInfo.batchLabel = `${i + 1}～${Math.min(i + pipeline.batchSize, tweetIds.length)}/${tweetIds.length}`;
      fileLog(`バッチ処理開始: ${progressInfo.batchLabel}`);

      for (let j = 0; j < batch.length; j++) {
        const tweetId = batch[j];
        const currentIndex = i + j + 1;
        updateProgress(currentIndex - 1, tweetIds.length, tweetId);

        try {
          const result = await downloadTweet(ctx, tweetId);

          if (result.success) {
            state.status.setStatus(tweetId, 'successful');
            progressInfo.successful++;
            progressInfo.lastResult = `成功 ${tweetId}`;
            fileLog(`成功: ${tweetId}`);
          } else if (result.noMedia) {
            state.status.setStatus(tweetId, 'no_media');
            progressInfo.noMedia++;
            progressInfo.lastResult = `メディアなし ${tweetId}`;
            fileLog(`メディアなし: ${tweetId}`);
          } else if (result.authError) {
            progressInfo.lastResult = `認証エラー ${tweetId}`;
            fileLog(`認証エラー: ${tweetId} - ${result.output}`);
            statusPanel.clearStatusPanel();
            log(`認証エラー: ${tweetId} - ${result.output}`);
            log('.env の TWITTER_COOKIE を確認してください');
            state.status.setStatus(tweetId, 'failed');
            progressInfo.failed++;
            return;
          } else if (result.rateLimit) {
            const backoffMs = Math.min(
              pipeline.rateLimitWaitTime * (1 + result.retryCount),
              20 * 60 * 1000
            );
            progressInfo.lastResult = `レート制限 待機 ${backoffMs}ms`;
            fileLog(`レート制限: ${tweetId} - 待機 ${backoffMs}ms`);
            updateProgress(currentIndex - 1, tweetIds.length, tweetId);
            await new Promise((r) => setTimeout(r, backoffMs));
            const retryResult = await downloadTweet(ctx, tweetId, result.retryCount);
            if (retryResult.success) {
              state.status.setStatus(tweetId, 'successful');
              progressInfo.successful++;
              progressInfo.lastResult = `成功 ${tweetId}（レート制限後）`;
              fileLog(`成功: ${tweetId}`);
            } else if (retryResult.noMedia) {
              state.status.setStatus(tweetId, 'no_media');
              progressInfo.noMedia++;
              progressInfo.lastResult = `メディアなし ${tweetId}（レート制限後）`;
              fileLog(`メディアなし: ${tweetId}`);
            } else {
              state.status.setStatus(tweetId, 'failed');
              progressInfo.failed++;
              const detail = formatErrorOutput(retryResult.output);
              progressInfo.lastResult = `失敗 ${tweetId}${detail ? ` - ${detail.slice(0, 80)}` : ''}`;
              fileLog(`失敗: ${tweetId} - ${detail}`);
            }
          } else {
            state.status.setStatus(tweetId, 'failed');
            progressInfo.failed++;
            const detail = formatErrorOutput(result.output);
            progressInfo.lastResult = `失敗 ${tweetId}${detail ? ` - ${detail.slice(0, 80)}` : ''}`;
            fileLog(`失敗: ${tweetId} - ${detail}`);
          }
        } catch (error) {
          state.status.setStatus(tweetId, 'failed');
          progressInfo.failed++;
          progressInfo.lastResult = `エラー ${tweetId} - ${String(error.message || error).slice(0, 80)}`;
          fileLog(`エラー: ${tweetId} - ${error.message}`);
        }

        if (pipeline.requestDelayMs > 0) {
          await new Promise((r) => setTimeout(r, pipeline.requestDelayMs));
        }
        updateProgress(currentIndex, tweetIds.length);
      }

      if (i + pipeline.batchSize < tweetIds.length) {
        progressInfo.lastResult = `バッチ待機 ${pipeline.batchDelay}ms`;
        fileLog(`次のバッチまで${pipeline.batchDelay}ミリ秒待機します...`);
        updateProgress(Math.min(i + pipeline.batchSize, tweetIds.length), tweetIds.length);
        await new Promise((r) => setTimeout(r, pipeline.batchDelay));
      }
    }

    statusPanel.clearStatusPanel();
    updateProgress(tweetIds.length, tweetIds.length);
    statusPanel.clearStatusPanel();
    const final = state.status.getStatusCounts();
    log('処理完了:');
    log(`- 成功: ${final.successful}件`);
    log(`- 失敗: ${final.failed}件`);
    log(`- メディアなし: ${final.no_media}件`);
    state.printErrorSummary();
  } catch (error) {
    statusPanel.clearStatusPanel();
    log(`予期せぬエラー: ${error.message}`);
    process.exitCode = 1;
  } finally {
    ctx.close();
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
