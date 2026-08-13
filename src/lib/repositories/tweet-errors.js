'use strict';

const { getDb } = require('../db');

function createTweetErrorsRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function getAllErrors() {
    return db().prepare('SELECT * FROM tweet_errors').all();
  }

  function getError(tweetId) {
    const row = db().prepare('SELECT * FROM tweet_errors WHERE tweet_id = ?').get(String(tweetId));
    if (!row) return null;
    return {
      type: row.error_type,
      timestamp: row.updated_at,
      details: row.details_json ? JSON.parse(row.details_json) : {},
      retry_count: row.retry_count,
    };
  }

  function hasError(tweetId) {
    return !!db().prepare('SELECT 1 FROM tweet_errors WHERE tweet_id = ?').get(String(tweetId));
  }

  function upsertError(tweetId, errorType, details, retryCount) {
    const now = new Date().toISOString();
    db()
      .prepare(
        `INSERT INTO tweet_errors (tweet_id, error_type, details_json, retry_count, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(tweet_id) DO UPDATE SET
           error_type = excluded.error_type,
           details_json = excluded.details_json,
           retry_count = excluded.retry_count,
           updated_at = excluded.updated_at`
      )
      .run(String(tweetId), errorType, JSON.stringify(details || {}), retryCount, now);
  }

  function removeError(tweetId) {
    db().prepare('DELETE FROM tweet_errors WHERE tweet_id = ?').run(String(tweetId));
  }

  function clearAllErrors() {
    db().prepare('DELETE FROM tweet_errors').run();
  }

  function updateErrorType(tweetId, errorType) {
    db()
      .prepare('UPDATE tweet_errors SET error_type = ? WHERE tweet_id = ?')
      .run(errorType, String(tweetId));
  }

  function getStatistics() {
    const rows = db().prepare('SELECT error_type, updated_at FROM tweet_errors').all();
    const stats = { total_errors: rows.length, by_type: {}, by_date: {} };
    for (const r of rows) {
      stats.by_type[r.error_type] = (stats.by_type[r.error_type] || 0) + 1;
      const date = (r.updated_at || '').split('T')[0];
      if (date) stats.by_date[date] = (stats.by_date[date] || 0) + 1;
    }
    return stats;
  }

  function importFromJsonFile(data) {
    const conn = db();
    const errors = data.errors || {};
    const insert = conn.prepare(
      `INSERT OR REPLACE INTO tweet_errors (tweet_id, error_type, details_json, retry_count, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    const tx = conn.transaction((errMap) => {
      for (const [tweetId, err] of Object.entries(errMap)) {
        insert.run(
          tweetId,
          err.type,
          JSON.stringify(err.details || {}),
          err.retry_count || 0,
          err.timestamp || new Date().toISOString()
        );
      }
    });
    tx(errors);
  }

  return {
    getAllErrors,
    getError,
    hasError,
    upsertError,
    removeError,
    clearAllErrors,
    updateErrorType,
    getStatistics,
    importFromJsonFile,
  };
}

module.exports = {
  ...createTweetErrorsRepo(),
  createTweetErrorsRepo,
};
