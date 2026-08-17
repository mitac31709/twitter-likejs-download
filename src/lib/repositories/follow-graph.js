'use strict';

const { getDb } = require('../db');

function createFollowGraphRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function hasColumn(table, column) {
    return db()
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((c) => c.name === column);
  }

  function hasTable(name) {
    return !!db().prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(name);
  }

  function applyUserFields(cur, row) {
    if (!row) return;
    if (!cur.username && row.username) cur.username = row.username;
    if (!cur.name && row.name) cur.name = row.name;
    if (!cur.profile_image_url && row.profile_image_url) cur.profile_image_url = row.profile_image_url;
  }

  function fillLabelsFromUsers(labels) {
    if (!hasTable('users')) return;
    const rows = db()
      .prepare(
        `SELECT username, name, author_id, profile_image_url
         FROM users
         WHERE author_id IS NOT NULL OR IFNULL(trim(username), '') != ''`
      )
      .all();
    const byId = new Map();
    const byUsername = new Map();
    for (const row of rows) {
      if (row.author_id) byId.set(String(row.author_id), row);
      if (row.username) byUsername.set(String(row.username).toLowerCase(), row);
    }
    for (const [id, cur] of labels) {
      applyUserFields(cur, byId.get(id));
      if (cur.username) applyUserFields(cur, byUsername.get(String(cur.username).toLowerCase()));
    }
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
    const hasImage = hasColumn('follow_graph_known_followers', 'follower_profile_image_url');
    const hasTargetImage = hasColumn('follow_graph_targets', 'profile_image_url');
    const ins = conn.prepare(
      hasImage
        ? `INSERT INTO follow_graph_known_followers (
             target_id, follower_id, follower_username, follower_name, follower_profile_image_url
           )
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(target_id, follower_id) DO UPDATE SET
             follower_username = COALESCE(excluded.follower_username, follow_graph_known_followers.follower_username),
             follower_name = COALESCE(excluded.follower_name, follow_graph_known_followers.follower_name),
             follower_profile_image_url = COALESCE(
               excluded.follower_profile_image_url,
               follow_graph_known_followers.follower_profile_image_url
             )`
        : `INSERT INTO follow_graph_known_followers (target_id, follower_id, follower_username, follower_name)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(target_id, follower_id) DO UPDATE SET
             follower_username = COALESCE(excluded.follower_username, follow_graph_known_followers.follower_username),
             follower_name = COALESCE(excluded.follower_name, follow_graph_known_followers.follower_name)`
    );
    const touchTarget = conn.prepare(
      hasTargetImage
        ? `UPDATE follow_graph_targets
           SET username = COALESCE(?, username),
               name = COALESCE(?, name),
               profile_image_url = COALESCE(?, profile_image_url)
           WHERE account_id = ?`
        : `UPDATE follow_graph_targets
           SET username = COALESCE(?, username),
               name = COALESCE(?, name)
           WHERE account_id = ?`
    );
    const tx = conn.transaction((list) => {
      for (const u of list) {
        if (!u || !u.accountId) continue;
        const image = u.profileImageUrl || u.profile_image_url || null;
        if (hasImage) {
          ins.run(String(targetId), String(u.accountId), u.username || null, u.name || null, image);
        } else {
          ins.run(String(targetId), String(u.accountId), u.username || null, u.name || null);
        }
        if (hasTargetImage) {
          touchTarget.run(u.username || null, u.name || null, image, String(u.accountId));
        } else {
          touchTarget.run(u.username || null, u.name || null, String(u.accountId));
        }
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

  function network({ mutual = true, limit = 180, minDegree = 1, q = '', includeDirected = false } = {}) {
    const lim = Math.min(800, Math.max(10, Number.parseInt(limit, 10) || 180));
    const minDeg = Math.min(50, Math.max(1, Number.parseInt(minDegree, 10) || 1));
    const query = String(q || '').trim().toLowerCase();
    const stats = counts();
    const directedCount = db().prepare('SELECT COUNT(*) AS c FROM follow_graph_known_followers').get().c;
    const mutualCount = db()
      .prepare(
        `SELECT COUNT(*) AS c
         FROM follow_graph_known_followers a
         JOIN follow_graph_known_followers b
           ON b.follower_id = a.target_id AND b.target_id = a.follower_id
         WHERE a.follower_id < a.target_id`
      )
      .get().c;

    const wantMutual = mutual !== false && mutual !== '0' && mutual !== 'directed';
    let usedMutual = wantMutual;
    let raw = wantMutual
      ? db()
          .prepare(
            `SELECT a.follower_id AS source, a.target_id AS target
             FROM follow_graph_known_followers a
             JOIN follow_graph_known_followers b
               ON b.follower_id = a.target_id AND b.target_id = a.follower_id
             WHERE a.follower_id < a.target_id`
          )
          .all()
      : db()
          .prepare(
            `SELECT follower_id AS source, target_id AS target
             FROM follow_graph_known_followers`
          )
          .all();

    let fallback = false;
    if (wantMutual && raw.length === 0 && directedCount > 0) {
      usedMutual = false;
      fallback = true;
      raw = db()
        .prepare(
          `SELECT follower_id AS source, target_id AS target
           FROM follow_graph_known_followers`
        )
        .all();
    }

    const labels = new Map();
    const targetImageCol = hasColumn('follow_graph_targets', 'profile_image_url');
    const followerImageCol = hasColumn('follow_graph_known_followers', 'follower_profile_image_url');
    for (const row of db()
      .prepare(
        targetImageCol
          ? `SELECT account_id, username, name, known_count, status, profile_image_url FROM follow_graph_targets`
          : `SELECT account_id, username, name, known_count, status FROM follow_graph_targets`
      )
      .all()) {
      labels.set(String(row.account_id), {
        username: row.username || null,
        name: row.name || null,
        known_count: row.known_count || 0,
        status: row.status,
        profile_image_url: row.profile_image_url || null,
      });
    }
    for (const row of db()
      .prepare(
        followerImageCol
          ? `SELECT follower_id, follower_username, follower_name, follower_profile_image_url
             FROM follow_graph_known_followers`
          : `SELECT follower_id, follower_username, follower_name FROM follow_graph_known_followers`
      )
      .all()) {
      const id = String(row.follower_id);
      const cur = labels.get(id) || {
        username: null,
        name: null,
        known_count: 0,
        status: null,
        profile_image_url: null,
      };
      if (!cur.username && row.follower_username) cur.username = row.follower_username;
      if (!cur.name && row.follower_name) cur.name = row.follower_name;
      if (!cur.profile_image_url && row.follower_profile_image_url) {
        cur.profile_image_url = row.follower_profile_image_url;
      }
      labels.set(id, cur);
    }
    if (hasColumn('tweets', 'author_id')) {
      for (const row of db()
        .prepare(
          `SELECT t.author_id AS id,
                  MAX(t.author_username) AS username,
                  MAX(t.author_name) AS name,
                  MAX(COALESCE(
                    json_extract(t.details_json, '$.author.profileImageUrl'),
                    json_extract(t.details_json, '$.author.profile_image_url'),
                    json_extract(t.details_json, '$.author.profileImageURL')
                  )) AS profile_image_url
           FROM tweets t
           WHERE t.author_id IS NOT NULL AND t.author_id != ''
           GROUP BY t.author_id`
        )
        .all()) {
        const id = String(row.id);
        const cur = labels.get(id) || {
          username: null,
          name: null,
          known_count: 0,
          status: null,
          profile_image_url: null,
        };
        if (!cur.username && row.username) cur.username = row.username;
        if (!cur.name && row.name) cur.name = row.name;
        if (!cur.profile_image_url && row.profile_image_url) cur.profile_image_url = row.profile_image_url;
        labels.set(id, cur);
      }
    }
    fillLabelsFromUsers(labels);

    const degree = new Map();
    const bump = (id) => degree.set(id, (degree.get(id) || 0) + 1);
    for (const e of raw) {
      bump(String(e.source));
      bump(String(e.target));
    }

    const matchesQuery = (id) => {
      if (!query) return true;
      const meta = labels.get(id) || {};
      return (
        id.toLowerCase().includes(query) ||
        String(meta.username || '').toLowerCase().includes(query) ||
        String(meta.name || '').toLowerCase().includes(query)
      );
    };

    let nodeIds = [...degree.keys()].filter((id) => (degree.get(id) || 0) >= minDeg);
    if (query) {
      const hit = new Set(nodeIds.filter(matchesQuery));
      const keep = new Set(hit);
      for (const e of raw) {
        const s = String(e.source);
        const t = String(e.target);
        if (hit.has(s)) keep.add(t);
        if (hit.has(t)) keep.add(s);
      }
      nodeIds = nodeIds.filter((id) => keep.has(id));
    }
    nodeIds.sort((a, b) => {
      if (query) {
        const hb = matchesQuery(b) ? 1 : 0;
        const ha = matchesQuery(a) ? 1 : 0;
        if (hb !== ha) return hb - ha;
      }
      return (degree.get(b) || 0) - (degree.get(a) || 0) || a.localeCompare(b);
    });
    const wantOverlay =
      usedMutual &&
      (includeDirected === true || includeDirected === 1 || includeDirected === '1' || includeDirected === 'true');
    const truncated = nodeIds.length > lim;
    nodeIds = nodeIds.slice(0, lim);
    const keep = new Set(nodeIds);
    let edges;
    if (wantOverlay) {
      const directedRaw = db()
        .prepare(
          `SELECT follower_id AS source, target_id AS target
           FROM follow_graph_known_followers`
        )
        .all();
      const pair = new Set();
      for (const e of directedRaw) pair.add(`${e.source}\t${e.target}`);
      const mutualSeen = new Set();
      edges = [];
      for (const e of directedRaw) {
        const s = String(e.source);
        const t = String(e.target);
        if (!keep.has(s) || !keep.has(t) || s === t) continue;
        if (pair.has(`${t}\t${s}`)) {
          const a = s < t ? s : t;
          const b = s < t ? t : s;
          const k = `${a}\t${b}`;
          if (mutualSeen.has(k)) continue;
          mutualSeen.add(k);
          edges.push({ source: a, target: b, mutual: true });
        } else {
          edges.push({ source: s, target: t, mutual: false });
        }
      }
    } else {
      edges = raw
        .filter((e) => keep.has(String(e.source)) && keep.has(String(e.target)))
        .map((e) => ({
          source: String(e.source),
          target: String(e.target),
          mutual: usedMutual || false,
        }));
      if (!usedMutual) {
        const pair = new Set();
        for (const e of raw) pair.add(`${e.source}\t${e.target}`);
        for (const e of edges) {
          e.mutual = pair.has(`${e.target}\t${e.source}`);
        }
      }
    }

    const nodes = nodeIds.map((id) => {
      const meta = labels.get(id) || {};
      return {
        id,
        username: meta.username || null,
        name: meta.name || null,
        profile_image_url: meta.profile_image_url || null,
        degree: degree.get(id) || 0,
        known_count: meta.known_count || 0,
        status: meta.status || null,
      };
    });

    return {
      ready: true,
      mutual: usedMutual,
      include_directed: wantOverlay,
      fallback,
      truncated,
      nodes,
      edges,
      stats: {
        targets: stats.total,
        done: stats.done,
        pending: stats.pending,
        directed_edges: directedCount,
        mutual_edges: mutualCount,
        shown_nodes: nodes.length,
        shown_edges: edges.length,
      },
    };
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
    network,
  };
}

module.exports = {
  createFollowGraphRepo,
};
