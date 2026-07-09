'use strict';

const { getDb } = require('../db');

function recordFailure(tweetId, filename, reason) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO media_download_failures (tweet_id, filename, reason, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(tweet_id, filename) DO UPDATE SET reason = excluded.reason, updated_at = excluded.updated_at`
  ).run(String(tweetId), filename, reason, now);
}

function getFailure(tweetId, filename) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM media_download_failures WHERE tweet_id = ? AND filename = ?')
    .get(String(tweetId), filename);
}

function loadAllFailures() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM media_download_failures').all();
  const out = {};
  for (const r of rows) {
    const key = `${r.tweet_id}/${r.filename}`;
    out[key] = { reason: r.reason, updated_at: r.updated_at };
  }
  return out;
}

function setMediaDownloadStatus(tweetId, position, status, localFilename = null) {
  const db = getDb();
  const fields = ['download_status = ?'];
  const params = [status];
  if (localFilename != null) {
    fields.push('local_filename = ?');
    params.push(localFilename);
  }
  params.push(String(tweetId), position);
  db.prepare(
    `UPDATE media_items SET ${fields.join(', ')} WHERE tweet_id = ? AND position = ?`
  ).run(...params);
}

function importFailuresFromJson(data) {
  const db = getDb();
  const insert = db.prepare(
    `INSERT OR REPLACE INTO media_download_failures (tweet_id, filename, reason, updated_at)
     VALUES (?, ?, ?, ?)`
  );
  const tx = db.transaction((obj) => {
    for (const [key, val] of Object.entries(obj)) {
      const slash = key.indexOf('/');
      if (slash < 0) continue;
      const tweetId = key.slice(0, slash);
      const filename = key.slice(slash + 1);
      insert.run(tweetId, filename, val.reason || val.status || 'failed', val.updated_at || val.timestamp || new Date().toISOString());
    }
  });
  tx(data);
}

module.exports = {
  recordFailure,
  getFailure,
  loadAllFailures,
  setMediaDownloadStatus,
  importFailuresFromJson,
};
