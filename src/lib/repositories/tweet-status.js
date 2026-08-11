'use strict';

const { getDb } = require('../db');

function createTweetStatusRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function loadProcessedSnapshot() {
    const rows = db().prepare('SELECT tweet_id, status, updated_at FROM tweet_status').all();
    const out = { successful: {}, failed: {}, noMedia: {} };
    for (const r of rows) {
      if (r.status === 'successful') out.successful[r.tweet_id] = r.updated_at;
      else if (r.status === 'failed') out.failed[r.tweet_id] = r.updated_at;
      else if (r.status === 'no_media') out.noMedia[r.tweet_id] = r.updated_at;
    }
    return out;
  }

  function setStatus(tweetId, status) {
    const now = new Date().toISOString();
    db()
      .prepare(
        `INSERT INTO tweet_status (tweet_id, status, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(tweet_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
      )
      .run(String(tweetId), status, now);
  }

  function removeStatus(tweetId) {
    db().prepare('DELETE FROM tweet_status WHERE tweet_id = ?').run(String(tweetId));
  }

  function getStatusCounts() {
    const rows = db().prepare('SELECT status, COUNT(*) AS c FROM tweet_status GROUP BY status').all();
    const out = { successful: 0, failed: 0, no_media: 0 };
    for (const r of rows) {
      if (r.status === 'successful') out.successful = r.c;
      else if (r.status === 'failed') out.failed = r.c;
      else if (r.status === 'no_media') out.no_media = r.c;
    }
    return out;
  }

  function getSuccessfulIdsWithMedia() {
    return db()
      .prepare(
        `SELECT ts.tweet_id FROM tweet_status ts
         INNER JOIN tweets t ON t.tweet_id = ts.tweet_id
         WHERE ts.status = 'successful' AND t.has_media = 1`
      )
      .all()
      .map((r) => r.tweet_id);
  }

  function isProcessed(tweetId) {
    return !!db().prepare('SELECT 1 FROM tweet_status WHERE tweet_id = ?').get(String(tweetId));
  }

  function getStatus(tweetId) {
    const row = db().prepare('SELECT status FROM tweet_status WHERE tweet_id = ?').get(String(tweetId));
    return row ? row.status : null;
  }

  function importFromJsonSnapshot(snapshot) {
    const conn = db();
    const insert = conn.prepare(
      `INSERT OR IGNORE INTO tweet_status (tweet_id, status, updated_at) VALUES (?, ?, ?)`
    );
    const tx = conn.transaction((data) => {
      for (const [id, ts] of Object.entries(data.successful || {})) {
        insert.run(id, 'successful', ts);
      }
      for (const [id, ts] of Object.entries(data.failed || {})) {
        insert.run(id, 'failed', ts);
      }
      for (const [id, ts] of Object.entries(data.noMedia || {})) {
        insert.run(id, 'no_media', ts);
      }
    });
    tx(snapshot);
  }

  return {
    loadProcessedSnapshot,
    setStatus,
    removeStatus,
    getStatusCounts,
    getSuccessfulIdsWithMedia,
    isProcessed,
    getStatus,
    importFromJsonSnapshot,
  };
}

module.exports = {
  ...createTweetStatusRepo(),
  createTweetStatusRepo,
};
