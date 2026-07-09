'use strict';

const { getDb } = require('../db');

function getTopLikedTweetIds(n) {
  const db = getDb();
  return db
    .prepare('SELECT tweet_id FROM liked_tweets ORDER BY sort_order ASC LIMIT ?')
    .all(n)
    .map((r) => r.tweet_id);
}

function getAllLikedTweetIds() {
  const db = getDb();
  return db
    .prepare('SELECT tweet_id FROM liked_tweets ORDER BY sort_order ASC')
    .all()
    .map((r) => r.tweet_id);
}

function getLikedCount() {
  const db = getDb();
  return db.prepare('SELECT COUNT(*) AS c FROM liked_tweets').get().c;
}

function getMinSortOrder() {
  const db = getDb();
  const row = db.prepare('SELECT MIN(sort_order) AS m FROM liked_tweets').get();
  return row.m ?? 0;
}

function insertLikedTweets(tweetIds, source = 'manual') {
  if (!tweetIds.length) return 0;
  const db = getDb();
  let minOrder = getMinSortOrder();
  const now = new Date().toISOString();
  const existing = new Set(
    db.prepare('SELECT tweet_id FROM liked_tweets WHERE tweet_id IN (' +
      tweetIds.map(() => '?').join(',') + ')').all(...tweetIds).map((r) => r.tweet_id)
  );
  const toAdd = tweetIds.filter((id) => !existing.has(String(id)));
  if (!toAdd.length) return 0;

  const insert = db.prepare(
    'INSERT OR IGNORE INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)'
  );
  const tx = db.transaction((ids) => {
    let added = 0;
    for (const id of ids) {
      minOrder -= 1;
      const r = insert.run(String(id), minOrder, source, now);
      if (r.changes) added++;
    }
    return added;
  });
  return tx(toAdd);
}

function bulkInsertLikedTweetsFromExport(tweetIds, source = 'export') {
  if (!tweetIds.length) return;
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)'
  );
  const tx = db.transaction((ids) => {
    let order = 0;
    for (const id of ids) {
      insert.run(String(id), order, source, now);
      order += 1;
    }
  });
  tx(tweetIds);
}

module.exports = {
  getTopLikedTweetIds,
  getAllLikedTweetIds,
  getLikedCount,
  insertLikedTweets,
  bulkInsertLikedTweetsFromExport,
};
