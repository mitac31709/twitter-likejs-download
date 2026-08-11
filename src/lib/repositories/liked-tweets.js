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

  function getMinSortOrder() {
    const row = db().prepare('SELECT MIN(sort_order) AS m FROM liked_tweets').get();
    return row.m ?? 0;
  }

  function insertLikedTweets(tweetIds, source = 'manual') {
    if (!tweetIds.length) return 0;
    const conn = db();
    let minOrder = getMinSortOrder();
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
    const toAdd = tweetIds.filter((id) => !existing.has(String(id)));
    if (!toAdd.length) return 0;

    const insert = conn.prepare(
      'INSERT OR IGNORE INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)'
    );
    const tx = conn.transaction((ids) => {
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
