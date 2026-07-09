'use strict';

const fs = require('fs-extra');
const fsp = require('fs/promises');
const fsNative = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const paths = require('./paths');
const { getDb } = require('./db');
const likedRepo = require('./repositories/liked-tweets');
const statusRepo = require('./repositories/tweet-status');
const errorsRepo = require('./repositories/tweet-errors');
const mediaRepo = require('./repositories/media');
const checkpointRepo = require('./repositories/checkpoint');
const tweetsRepo = require('./repositories/tweets');

async function streamParseLikeJs(filePath, onId) {
  if (!(await fs.pathExists(filePath))) return 0;
  const content = await fsp.readFile(filePath, 'utf8');
  const match = content.match(/^window\.YTD\.like\.part0\s*=\s*(.+)/s);
  if (!match) {
    const re = /"tweetId"\s*:\s*"(\d{10,22})"/g;
    let m;
    let count = 0;
    const ids = [];
    while ((m = re.exec(content))) ids.push(m[1]);
    if (ids.length) {
      likedRepo.bulkInsertLikedTweetsFromExport(ids, 'export');
      return ids.length;
    }
    return 0;
  }
  let jsonContent = match[1].trim();
  if (jsonContent.endsWith(';')) jsonContent = jsonContent.slice(0, -1);
  const data = JSON.parse(jsonContent);
  const ids = [];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item?.like?.tweetId) ids.push(String(item.like.tweetId));
    }
  }
  if (ids.length) {
    likedRepo.bulkInsertLikedTweetsFromExport(ids, 'export');
  }
  return ids.length;
}

async function migrateDownloadsTweets() {
  const downloadsDir = paths.DOWNLOADS_DIR;
  if (!(await fs.pathExists(downloadsDir))) return 0;
  const entries = await fsp.readdir(downloadsDir);
  let count = 0;
  for (const entry of entries) {
    const tweetDir = path.join(downloadsDir, entry);
    const stat = await fsp.stat(tweetDir).catch(() => null);
    if (!stat?.isDirectory()) continue;
    const tweetDataPath = path.join(tweetDir, 'tweet-data.json');
    const altPath = path.join(tweetDir, `${entry}.json`);
    const jsonPath = (await fs.pathExists(tweetDataPath))
      ? tweetDataPath
      : (await fs.pathExists(altPath))
        ? altPath
        : null;
    if (!jsonPath) continue;
    try {
      const data = await fs.readJson(jsonPath);
      if (data?.id || entry) {
        if (!data.id) data.id = entry;
        tweetsRepo.saveTweetRecord(data);
        count++;
      }
    } catch {
      /* skip */
    }
    if (count % 5000 === 0 && count > 0) {
      console.log(`  tweets 取り込み: ${count} 件...`);
    }
  }
  return count;
}

async function migrateFromJson(options = {}) {
  const { skipLikeJs = false } = options;
  getDb();
  console.log('SQLite マイグレーション開始...');

  if (await fs.pathExists(paths.PROCESSED_JSON)) {
    const data = await fs.readJson(paths.PROCESSED_JSON);
    statusRepo.importFromJsonSnapshot(data);
    console.log('  processed-tweets.json → tweet_status');
  }

  if (await fs.pathExists(paths.ERROR_JSON)) {
    const data = await fs.readJson(paths.ERROR_JSON);
    errorsRepo.importFromJsonFile(data);
    console.log('  error-tweets.json → tweet_errors');
  }

  if (await fs.pathExists(paths.MEDIA_FAILED_JSON)) {
    const data = await fs.readJson(paths.MEDIA_FAILED_JSON);
    mediaRepo.importFailuresFromJson(data);
    console.log('  media-download-failed.json → media_download_failures');
  }

  if (await fs.pathExists(paths.LIKES_CHECKPOINT_JSON)) {
    const data = await fs.readJson(paths.LIKES_CHECKPOINT_JSON);
    checkpointRepo.importFromJson(data);
    console.log('  likes-playwright-checkpoint.json → likes_checkpoint');
  }

  if (!skipLikeJs && (await fs.pathExists(paths.LIKE_JS))) {
    console.log('  like.js → liked_tweets（読み込み中...）');
    const n = await streamParseLikeJs(paths.LIKE_JS);
    console.log(`  like.js: ${n} 件`);
  }

  console.log('  downloads/*/tweet-data.json → tweets + media_items');
  const tweetCount = await migrateDownloadsTweets();
  console.log(`  downloads: ${tweetCount} 件`);

  const counts = statusRepo.getStatusCounts();
  const liked = likedRepo.getLikedCount();
  console.log('\nマイグレーション完了:');
  console.log(`  liked_tweets: ${liked}`);
  console.log(`  tweet_status: successful=${counts.successful} failed=${counts.failed} no_media=${counts.no_media}`);
  console.log(`  DB: ${paths.getDbPath()}`);
}

module.exports = {
  migrateFromJson,
  streamParseLikeJs,
  migrateDownloadsTweets,
};
