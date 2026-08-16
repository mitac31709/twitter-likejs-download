'use strict';

const { getDb } = require('../db');

function createFollowGraphRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function seedFromIds(ids) {
    const conn = db();
    const now = new Date().toISOString();
    const ins = conn.prepare(
      `INSERT OR IGNORE INTO follow_graph_targets (account_id, status, updated_at)
       VALUES (?, 'pending', ?)`
    );
    const tx = conn.transaction((list) => {
      for (const id of list) {
        if (id) ins.run(String(id), now);
      }
    });
    tx(ids);
    return ids.length;
  }

  function seedFromFollowing() {
    const ids = db()
      .prepare('SELECT account_id FROM archive_following')
      .all()
      .map((row) => row.account_id);
    return seedFromIds(ids);
  }

  function hydrateUsernamesFromTweets() {
    return db()
      .prepare(
        `UPDATE follow_graph_targets
         SET username = (
           SELECT t.author_username FROM tweets t
           WHERE t.author_id = follow_graph_targets.account_id
             AND IFNULL(trim(t.author_username), '') != ''
           ORDER BY CAST(t.tweet_id AS INTEGER) DESC
           LIMIT 1
         ),
         name = COALESCE(name, (
           SELECT t.author_name FROM tweets t
           WHERE t.author_id = follow_graph_targets.account_id
             AND IFNULL(trim(t.author_name), '') != ''
           ORDER BY CAST(t.tweet_id AS INTEGER) DESC
           LIMIT 1
         ))
         WHERE username IS NULL`
      )
      .run().changes;
  }

  function counts() {
    const row = db()
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
           SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done,
           SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS error
         FROM follow_graph_targets`
      )
      .get();
    return {
      total: row.total || 0,
      pending: row.pending || 0,
      in_progress: row.in_progress || 0,
      done: row.done || 0,
      error: row.error || 0,
    };
  }

  function nextTargets({ limit = 1, retryErrors = false, userId = null } = {}) {
    if (userId) {
      const row = db().prepare('SELECT * FROM follow_graph_targets WHERE account_id = ?').get(String(userId));
      return row ? [row] : [];
    }
    const lim = Math.max(1, Math.min(5000, Number(limit) || 1));
    if (retryErrors) {
      return db()
        .prepare(
          `SELECT * FROM follow_graph_targets
           WHERE status IN ('pending', 'in_progress', 'error')
           ORDER BY CASE status WHEN 'in_progress' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, account_id
           LIMIT ?`
        )
        .all(lim);
    }
    return db()
      .prepare(
        `SELECT * FROM follow_graph_targets
         WHERE status IN ('pending', 'in_progress')
         ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END, account_id
         LIMIT ?`
      )
      .all(lim);
  }

  function markInProgress(accountId, { reset = false } = {}) {
    const now = new Date().toISOString();
    const conn = db();
    if (reset) {
      conn
        .prepare('DELETE FROM follow_graph_known_followers WHERE target_id = ?')
        .run(String(accountId));
      conn
        .prepare(
          `UPDATE follow_graph_targets
           SET status = 'in_progress', cursor = NULL, page_count = 0, known_count = 0,
               error = NULL, updated_at = ?
           WHERE account_id = ?`
        )
        .run(now, String(accountId));
      return;
    }
    conn
      .prepare(
        `UPDATE follow_graph_targets
         SET status = 'in_progress', error = NULL, updated_at = ?
         WHERE account_id = ?`
      )
      .run(now, String(accountId));
  }

  function addFollowers(targetId, users) {
    const conn = db();
    const ins = conn.prepare(
      `INSERT INTO follow_graph_known_followers (target_id, follower_id, follower_username, follower_name)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(target_id, follower_id) DO UPDATE SET
         follower_username = COALESCE(excluded.follower_username, follow_graph_known_followers.follower_username),
         follower_name = COALESCE(excluded.follower_name, follow_graph_known_followers.follower_name)`
    );
    const tx = conn.transaction((list) => {
      for (const u of list) {
        if (!u || !u.accountId) continue;
        ins.run(String(targetId), String(u.accountId), u.username || null, u.name || null);
      }
    });
    tx(users);
  }

  function savePageProgress(accountId, { cursor, pageCount }) {
    const now = new Date().toISOString();
    const known = db()
      .prepare('SELECT COUNT(*) AS c FROM follow_graph_known_followers WHERE target_id = ?')
      .get(String(accountId)).c;
    db()
      .prepare(
        `UPDATE follow_graph_targets
         SET cursor = ?, page_count = ?, known_count = ?, updated_at = ?
         WHERE account_id = ?`
      )
      .run(cursor || null, pageCount, known, now, String(accountId));
    return known;
  }

  function markDone(accountId) {
    const now = new Date().toISOString();
    const known = db()
      .prepare('SELECT COUNT(*) AS c FROM follow_graph_known_followers WHERE target_id = ?')
      .get(String(accountId)).c;
    db()
      .prepare(
        `UPDATE follow_graph_targets
         SET status = 'done', cursor = NULL, known_count = ?, error = NULL,
             fetched_at = ?, updated_at = ?
         WHERE account_id = ?`
      )
      .run(known, now, now, String(accountId));
    return known;
  }

  function markError(accountId, message) {
    const now = new Date().toISOString();
    db()
      .prepare(
        `UPDATE follow_graph_targets
         SET status = 'error', error = ?, updated_at = ?
         WHERE account_id = ?`
      )
      .run(String(message || 'error').slice(0, 500), now, String(accountId));
  }

  function ranking({ limit = 50 } = {}) {
    const lim = Math.max(1, Math.min(5000, Number(limit) || 50));
    return db()
      .prepare(
        `SELECT account_id, username, name, known_count, status, fetched_at
         FROM follow_graph_targets
         WHERE status = 'done'
         ORDER BY known_count DESC, username COLLATE NOCASE ASC
         LIMIT ?`
      )
      .all(lim);
  }

  function listKnownFollowers(targetId) {
    return db()
      .prepare(
        `SELECT follower_id, follower_username, follower_name
         FROM follow_graph_known_followers
         WHERE target_id = ?
         ORDER BY follower_username COLLATE NOCASE ASC`
      )
      .all(String(targetId));
  }

  return {
    seedFromIds,
    seedFromFollowing,
    hydrateUsernamesFromTweets,
    counts,
    nextTargets,
    markInProgress,
    addFollowers,
    savePageProgress,
    markDone,
    markError,
    ranking,
    listKnownFollowers,
  };
}

module.exports = {
  createFollowGraphRepo,
};
