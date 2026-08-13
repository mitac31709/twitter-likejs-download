'use strict';

const fs = require('fs-extra');
const path = require('path');
const { createAppContext } = require('../lib/app-context');
const { ERROR_TYPES } = require('../lib/error-types');
const { processBatch } = require('../lib/batch');
const { logSticky, clearStatusPanel } = require('../lib/status-panel');

const BATCH_SIZE = 1000;

async function main() {
  const ctx = createAppContext();
  const { state, config } = ctx;
  const downloadsDir = config.paths.downloadsDir;

  function existsTweetJson(tweetId) {
    const tweetDir = path.join(downloadsDir, tweetId);
    return (
      fs.existsSync(path.join(tweetDir, 'tweet-data.json')) ||
      fs.existsSync(path.join(tweetDir, `${tweetId}.json`))
    );
  }

  function validateSuccessfulTweets(tweetIds) {
    const notFound = [];
    for (const tweetId of tweetIds) {
      if (!existsTweetJson(tweetId)) {
        notFound.push(tweetId);
        try {
          fs.removeSync(path.join(downloadsDir, tweetId));
        } catch (e) {
          /* keep going; counted in notFound */
        }
        state.status.removeStatus(tweetId);
        state.addError(tweetId, ERROR_TYPES.NOT_FOUND, {
          message: 'tweet-data.json または {TweetID}.json が存在しません',
        });
      } else if (state.hasError(tweetId)) {
        state.clearError(tweetId);
      }
    }
    return notFound;
  }

  function validateNewTweets(tweetIds) {
    const added = [];
    for (const tweetId of tweetIds) {
      if (existsTweetJson(tweetId) && !state.status.getStatus(tweetId)) {
        state.status.setStatus(tweetId, 'successful');
        added.push(tweetId);
        if (state.hasError(tweetId)) state.clearError(tweetId);
      }
    }
    return added;
  }

  function getDownloadIds() {
    const ids = [];
    try {
      for (const entry of fs.readdirSync(downloadsDir)) {
        const fullPath = path.join(downloadsDir, entry);
        if (fs.statSync(fullPath).isDirectory()) ids.push(entry);
      }
    } catch (e) {
      console.error(`downloads 読み込みエラー: ${e.message}`);
    }
    return ids;
  }

  try {
    const successfulRows = state.status.loadProcessedSnapshot().successful;
    const successfulIds = Object.keys(successfulRows);
    const allDownloadIds = getDownloadIds();

    logSticky('=== ツイート検証処理開始 ===');
    logSticky(`成功ツイート数: ${successfulIds.length}`);
    logSticky(`ダウンロードディレクトリ数: ${allDownloadIds.length}`);

    logSticky('成功ツイートの検証中...');
    const notFound = processBatch(successfulIds, validateSuccessfulTweets, BATCH_SIZE, {
      title: '── 検証: 成功ツイート ──',
    });

    logSticky('新規ツイートの検証中...');
    const newlyAdded = processBatch(allDownloadIds, validateNewTweets, BATCH_SIZE, {
      title: '── 検証: 新規ディレクトリ ──',
    });

    clearStatusPanel();
    logSticky('=== 処理結果 ===');
    if (notFound.length === 0) {
      logSticky('全ての成功ツイートに tweet-data.json が存在します。');
    } else {
      logSticky(`JSON 欠落の成功記録: ${notFound.length} 件`);
    }
    if (newlyAdded.length > 0) {
      logSticky(`新規追加: ${newlyAdded.length} 件`);
    }
    const after = state.status.getStatusCounts();
    logSticky(
      `DB 状態: successful=${after.successful} failed=${after.failed} no_media=${after.no_media}`
    );
    logSticky('=== 処理完了 ===');
  } finally {
    clearStatusPanel();
    ctx.close();
  }
}

main().catch((e) => {
  clearStatusPanel();
  console.error(e);
  process.exit(1);
});
