'use strict';

const { getDb } = require('../db');

function createLikedTweetsRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function getTopLikedTweetIds(n) {
    return db()
      .prepare('SELECT tweet_id FROM liked_tweets ORDER BY sort_order ASC LIMIT ?')
      .all(n)
      .map((r) => r.tweet_id);
  }

  function getAllLikedTweetIds() {
    return db()
      .prepare('SELECT tweet_id FROM liked_tweets ORDER BY sort_order ASC')
      .all()
      .map((r) => r.tweet_id);
  }

  function getLikedCount() {
    return db().prepare('SELECT COUNT(*) AS c FROM liked_tweets').get().c;
  }

  function insertLikedTweets(tweetIds, source = 'manual') {
    if (!tweetIds.length) return 0;
    const conn = db();
    const now = new Date().toISOString();
    const existing = new Set(
      conn
        .prepare(
          'SELECT tweet_id FROM liked_tweets WHERE tweet_id IN (' +
            tweetIds.map(() => '?').join(',') +
            ')'
        )
        .all(...tweetIds)
        .map((r) => r.tweet_id)
    );
    const toAdd = [];
    for (const id of tweetIds) {
      const key = String(id);
      if (existing.has(key)) continue;
      existing.add(key);
      toAdd.push(key);
    }
    if (!toAdd.length) return 0;

    const minRow = conn.prepare('SELECT MIN(sort_order) AS m FROM liked_tweets').get();
    const insert = conn.prepare(
      'INSERT OR IGNORE INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)'
    );
    const tx = conn.transaction((ids) => {
      // ids は新しいいいね順。小さい sort_order が browse の先頭になる。
      let order = minRow.m == null ? 0 : minRow.m - ids.length;
      let added = 0;
      for (const id of ids) {
        const r = insert.run(id, order, source, now);
        if (r.changes) {
          added++;
          order += 1;
        }
      }
      return added;
    });
    return tx(toAdd);
  }

  function bulkInsertLikedTweetsFromExport(tweetIds, source = 'export') {
    if (!tweetIds.length) return;
    const conn = db();
    const now = new Date().toISOString();
    const insert = conn.prepare(
      'INSERT OR IGNORE INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)'
    );
    const tx = conn.transaction((ids) => {
      let order = 0;
      for (const id of ids) {
        insert.run(String(id), order, source, now);
        order += 1;
      }
    });
    tx(tweetIds);
  }

  return {
    getTopLikedTweetIds,
    getAllLikedTweetIds,
    getLikedCount,
    insertLikedTweets,
    bulkInsertLikedTweetsFromExport,
  };
}

module.exports = {
  ...createLikedTweetsRepo(),
  createLikedTweetsRepo,
};
