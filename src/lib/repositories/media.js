'use strict';

const { getDb } = require('../db');

function createMediaRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function recordFailure(tweetId, filename, reason) {
    const now = new Date().toISOString();
    db()
      .prepare(
        `INSERT INTO media_download_failures (tweet_id, filename, reason, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(tweet_id, filename) DO UPDATE SET reason = excluded.reason, updated_at = excluded.updated_at`
      )
      .run(String(tweetId), filename, reason, now);
  }

  function getFailure(tweetId, filename) {
    return db()
      .prepare('SELECT * FROM media_download_failures WHERE tweet_id = ? AND filename = ?')
      .get(String(tweetId), filename);
  }

  function clearFailure(tweetId, filename) {
    db()
      .prepare('DELETE FROM media_download_failures WHERE tweet_id = ? AND filename = ?')
      .run(String(tweetId), filename);
  }

  function clearFailuresForTweet(tweetId) {
    db().prepare('DELETE FROM media_download_failures WHERE tweet_id = ?').run(String(tweetId));
  }

  /** 307 など、リダイレクト追従修正後に再試行すべき失敗記録を削除する */
  function clearRetryableFailures() {
    const result = db()
      .prepare(
        `DELETE FROM media_download_failures
         WHERE reason IN ('307', '429', 'timeout', 'network')
            OR (tweet_id, filename) IN (
              SELECT f.tweet_id, f.filename
              FROM media_download_failures f
              JOIN tweet_errors te ON te.tweet_id = f.tweet_id
              WHERE te.details_json LIKE '%HTTP 307%'
                 OR te.details_json LIKE '%Too many redirects%'
            )`
      )
      .run();
    return result.changes || 0;
  }

  function loadAllFailures() {
    const rows = db().prepare('SELECT * FROM media_download_failures').all();
    const out = {};
    for (const r of rows) {
      const key = `${r.tweet_id}/${r.filename}`;
      out[key] = { reason: r.reason, updated_at: r.updated_at };
    }
    return out;
  }

  function setMediaDownloadStatus(tweetId, position, status, localFilename = null) {
    const fields = ['download_status = ?'];
    const params = [status];
    if (localFilename != null) {
      fields.push('local_filename = ?');
      params.push(localFilename);
    }
    params.push(String(tweetId), position);
    db()
      .prepare(`UPDATE media_items SET ${fields.join(', ')} WHERE tweet_id = ? AND position = ?`)
      .run(...params);
  }

  function importFailuresFromJson(data) {
    const conn = db();
    const insert = conn.prepare(
      `INSERT OR REPLACE INTO media_download_failures (tweet_id, filename, reason, updated_at)
       VALUES (?, ?, ?, ?)`
    );
    const tx = conn.transaction((obj) => {
      for (const [key, val] of Object.entries(obj)) {
        const slash = key.indexOf('/');
        if (slash < 0) continue;
        const tweetId = key.slice(0, slash);
        const filename = key.slice(slash + 1);
        insert.run(
          tweetId,
          filename,
          val.reason || val.status || 'failed',
          val.updated_at || val.timestamp || new Date().toISOString()
        );
      }
    });
    tx(data);
  }

  return {
    recordFailure,
    getFailure,
    clearFailure,
    clearFailuresForTweet,
    clearRetryableFailures,
    loadAllFailures,
    setMediaDownloadStatus,
    importFailuresFromJson,
  };
}

module.exports = {
  ...createMediaRepo(),
  createMediaRepo,
};
