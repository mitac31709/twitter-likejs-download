'use strict';

const fs = require('fs-extra');
const paths = require('./paths');
const likedRepo = require('./repositories/liked-tweets');

/**
 * Twitter データアーカイブの like.js（window.YTD.like.part0 = [...]）から
 * tweetId を出現順で抽出する。文字列 ID を正規表現で取るため Number 精度損失を避ける。
 * @param {string} [filePath]
 * @returns {Promise<string[]>}
 */
async function parseLikeJsTweetIds(filePath = paths.LIKE_JS) {
  if (!(await fs.pathExists(filePath))) return [];
  const content = await fs.readFile(filePath, 'utf8');
  const ids = [];
  const seen = new Set();
  const re = /"tweetId"\s*:\s*"(\d{10,22})"/g;
  let m;
  while ((m = re.exec(content))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * 手動更新された like.js の新規 ID だけを liked_tweets 先頭に追加する。
 * （Twitter エクスポートは新しいいいねが先頭）
 * @param {string} [filePath]
 * @returns {Promise<{ parsed: number, added: number, missingFile: boolean }>}
 */
async function syncLikedTweetsFromLikeJs(filePath = paths.LIKE_JS) {
  if (!(await fs.pathExists(filePath))) {
    return { parsed: 0, added: 0, missingFile: true };
  }
  const ids = await parseLikeJsTweetIds(filePath);
  if (!ids.length) return { parsed: 0, added: 0, missingFile: false };

  const existing = new Set(likedRepo.getAllLikedTweetIds());
  const toAdd = ids.filter((id) => !existing.has(id));
  if (!toAdd.length) return { parsed: ids.length, added: 0, missingFile: false };

  const added = likedRepo.insertLikedTweets(toAdd, 'export');
  return { parsed: ids.length, added, missingFile: false };
}

module.exports = {
  parseLikeJsTweetIds,
  syncLikedTweetsFromLikeJs,
};
