'use strict';

const fs = require('fs-extra');
const path = require('path');
const paths = require('../lib/paths');
const { ErrorManager, ERROR_TYPES } = require('../lib/error-manager');
const statusRepo = require('../lib/repositories/tweet-status');
const { processBatch } = require('../lib/batch');

const BATCH_SIZE = 1000;
const downloadsDir = paths.DOWNLOADS_DIR;
const errorManager = new ErrorManager();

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
        console.log(`削除: ${tweetId}`);
      } catch (e) {
        console.log(`削除失敗: ${tweetId} (${e.message})`);
      }
      statusRepo.removeStatus(tweetId);
      errorManager.addError(tweetId, ERROR_TYPES.NOT_FOUND, {
        message: 'tweet-data.json または {TweetID}.json が存在しません',
      });
    } else if (errorManager.hasError(tweetId)) {
      errorManager.clearError(tweetId);
    }
  }
  return notFound;
}

function validateNewTweets(tweetIds) {
  const added = [];
  for (const tweetId of tweetIds) {
    if (existsTweetJson(tweetId) && !statusRepo.getStatus(tweetId)) {
      statusRepo.setStatus(tweetId, 'successful');
      added.push(tweetId);
      console.log(`追加: ${tweetId}`);
      if (errorManager.hasError(tweetId)) errorManager.clearError(tweetId);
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

async function main() {
  const counts = statusRepo.getStatusCounts();
  const successfulRows = statusRepo.loadProcessedSnapshot().successful;
  const successfulIds = Object.keys(successfulRows);
  const allDownloadIds = getDownloadIds();

  console.log('=== ツイート検証処理開始 ===');
  console.log(`成功ツイート数: ${successfulIds.length}`);
  console.log(`ダウンロードディレクトリ数: ${allDownloadIds.length}`);

  errorManager.setBatchMode(true);

  console.log('\n成功ツイートの検証中...');
  const notFound = processBatch(successfulIds, validateSuccessfulTweets);

  console.log('\n新規ツイートの検証中...');
  const newlyAdded = processBatch(allDownloadIds, validateNewTweets);

  errorManager.saveErrors();

  console.log('\n=== 処理結果 ===');
  if (notFound.length === 0) {
    console.log('全ての成功ツイートに tweet-data.json が存在します。');
  } else {
    console.log(`JSON 欠落の成功記録: ${notFound.length} 件`);
  }
  if (newlyAdded.length > 0) {
    console.log(`新規追加: ${newlyAdded.length} 件`);
  }
  const after = statusRepo.getStatusCounts();
  console.log(`\nDB 状態: successful=${after.successful} failed=${after.failed} no_media=${after.no_media}`);
  console.log('\n=== 処理完了 ===');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
