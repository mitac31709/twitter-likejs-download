'use strict';

const { getDb } = require('../db');

function createFollowGraphRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  // Cache PRAGMA table_info / sqlite_master lookups per db instance so they
  // are not re-queried on every call (schema does not change during a run).
  const schemaCache = new WeakMap();

  function schemaCacheFor(conn) {
    let cache = schemaCache.get(conn);
    if (!cache) {
      cache = new Map();
      schemaCache.set(conn, cache);
    }
    return cache;
  }

  function hasColumn(table, column) {
    const conn = db();
    if (!conn || typeof conn !== 'object') {
      return conn
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .some((c) => c.name === column);
    }
    const cache = schemaCacheFor(conn);
    const key = `column:${table}.${column}`;
    if (cache.has(key)) return cache.get(key);
    const result = conn
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((c) => c.name === column);
    cache.set(key, result);
    return result;
  }

  function hasTable(name) {
    const conn = db();
    if (!conn || typeof conn !== 'object') {
      return !!conn.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(name);
    }
    const cache = schemaCacheFor(conn);
    const key = `table:${name}`;
    if (cache.has(key)) return cache.get(key);
    const result = !!conn.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(name);
    cache.set(key, result);
    return result;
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

  function chunkIds(ids, size = 500) {
    const arr = [...ids];
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }

  function placeholders(ids) {
    return ids.map(() => '?').join(',');
  }

  function labelFor(labels, id) {
    let cur = labels.get(id);
    if (!cur) {
      cur = { username: null, name: null, known_count: 0, status: null, profile_image_url: null };
      labels.set(id, cur);
    }
    return cur;
  }

  function fillLabelsFromTargets(labels, ids) {
    if (!ids.length) return;
    const targetImageCol = hasColumn('follow_graph_targets', 'profile_image_url');
    const sql = targetImageCol
      ? `SELECT account_id, username, name, known_count, status, profile_image_url
         FROM follow_graph_targets WHERE account_id IN (%PLACEHOLDERS%)`
      : `SELECT account_id, username, name, known_count, status
         FROM follow_graph_targets WHERE account_id IN (%PLACEHOLDERS%)`;
    for (const chunk of chunkIds(ids)) {
      const rows = db()
        .prepare(sql.replace('%PLACEHOLDERS%', placeholders(chunk)))
        .all(...chunk);
      for (const row of rows) {
        labels.set(String(row.account_id), {
          username: row.username || null,
          name: row.name || null,
          known_count: row.known_count || 0,
          status: row.status,
          profile_image_url: row.profile_image_url || null,
        });
      }
    }
  }

  function fillLabelsFromKnownFollowers(labels, ids) {
    if (!ids.length) return;
    const followerImageCol = hasColumn('follow_graph_known_followers', 'follower_profile_image_url');
    const sql = followerImageCol
      ? `SELECT follower_id, follower_username, follower_name, follower_profile_image_url
         FROM follow_graph_known_followers WHERE follower_id IN (%PLACEHOLDERS%)`
      : `SELECT follower_id, follower_username, follower_name
         FROM follow_graph_known_followers WHERE follower_id IN (%PLACEHOLDERS%)`;
    for (const chunk of chunkIds(ids)) {
      const rows = db()
        .prepare(sql.replace('%PLACEHOLDERS%', placeholders(chunk)))
        .all(...chunk);
      for (const row of rows) {
        const id = String(row.follower_id);
        const cur = labelFor(labels, id);
        if (!cur.username && row.follower_username) cur.username = row.follower_username;
        if (!cur.name && row.follower_name) cur.name = row.follower_name;
        if (!cur.profile_image_url && row.follower_profile_image_url) {
          cur.profile_image_url = row.follower_profile_image_url;
        }
      }
    }
  }

  function fillLabelsFromTweets(labels, ids, { withProfileImage = false } = {}) {
    if (!ids.length || !hasColumn('tweets', 'author_id')) return;
    const sql = withProfileImage
      ? `SELECT t.author_id AS id,
                MAX(t.author_username) AS username,
                MAX(t.author_name) AS name,
                MAX(COALESCE(
                  json_extract(t.details_json, '$.author.profileImageUrl'),
                  json_extract(t.details_json, '$.author.profile_image_url'),
                  json_extract(t.details_json, '$.author.profileImageURL')
                )) AS profile_image_url
         FROM tweets t
         WHERE t.author_id IN (%PLACEHOLDERS%)
         GROUP BY t.author_id`
      : `SELECT t.author_id AS id,
                MAX(t.author_username) AS username,
                MAX(t.author_name) AS name
         FROM tweets t
         WHERE t.author_id IN (%PLACEHOLDERS%)
         GROUP BY t.author_id`;
    for (const chunk of chunkIds(ids)) {
      const rows = db()
        .prepare(sql.replace('%PLACEHOLDERS%', placeholders(chunk)))
        .all(...chunk);
      for (const row of rows) {
        const id = String(row.id);
        const cur = labelFor(labels, id);
        if (!cur.username && row.username) cur.username = row.username;
        if (!cur.name && row.name) cur.name = row.name;
        if (!cur.profile_image_url && row.profile_image_url) cur.profile_image_url = row.profile_image_url;
      }
    }
  }

  // Targeted label lookup for an explicit id list only (chunked IN clauses),
  // preserving the original precedence: targets > known followers > tweets > users.
  function buildLabelsForIds(ids, { withTweetProfileImage = false } = {}) {
    const idList = [...new Set([...ids].map((id) => String(id)))];
    const labels = new Map();
    fillLabelsFromTargets(labels, idList);
    fillLabelsFromKnownFollowers(labels, idList);
    fillLabelsFromTweets(labels, idList, { withProfileImage: withTweetProfileImage });
    fillLabelsFromUsers(labels);
    return labels;
  }

  // Directed edges with BOTH endpoints in `ids`, via chunked IN clauses.
  // Chunk both sides at 250 so a query stays well under SQLite variable limits.
  function directedEdgesWithin(ids) {
    const idList = [...new Set([...ids].map((id) => String(id)))];
    if (!idList.length) return [];
    const rows = [];
    for (const a of chunkIds(idList, 250)) {
      for (const b of chunkIds(idList, 250)) {
        rows.push(
          ...db()
            .prepare(
              `SELECT follower_id AS source, target_id AS target
               FROM follow_graph_known_followers
               WHERE follower_id IN (${placeholders(a)}) AND target_id IN (${placeholders(b)})`
            )
            .all(...a, ...b)
        );
      }
    }
    return rows;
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

  function ranking({ limit = 50, by = 'followers' } = {}) {
    const lim = Math.max(1, Math.min(5000, Number(limit) || 50));
    if (by === 'following') {
      return db()
        .prepare(
          `SELECT
             k.follower_id AS account_id,
             COALESCE(MAX(t.username), MAX(k.follower_username)) AS username,
             COALESCE(MAX(t.name), MAX(k.follower_name)) AS name,
             COUNT(*) AS following_count,
             MAX(t.status) AS status,
             MAX(t.fetched_at) AS fetched_at
           FROM follow_graph_known_followers k
           LEFT JOIN follow_graph_targets t ON t.account_id = k.follower_id
           GROUP BY k.follower_id
           ORDER BY following_count DESC, username COLLATE NOCASE ASC, k.follower_id ASC
           LIMIT ?`
        )
        .all(lim);
    }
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

  function readSelfAccount() {
    if (!hasTable('archive_meta')) return null;
    const row = db().prepare(`SELECT value_json FROM archive_meta WHERE key = 'archive'`).get();
    if (!row || !row.value_json) return null;
    let meta;
    try {
      meta = JSON.parse(row.value_json);
    } catch {
      return null;
    }
    const account = (meta && meta.account) || {};
    const profile = (meta && meta.profile) || {};
    const id = String(account.accountId || account.account_id || '').trim();
    if (!id) return null;
    return {
      id,
      username: account.username || null,
      name: account.accountDisplayName || account.displayName || account.username || null,
      profile_image_url: profile.avatarMediaUrl || profile.avatar_media_url || null,
    };
  }

  function accountIdSet(table) {
    if (!hasTable(table)) return new Set();
    return new Set(db().prepare(`SELECT account_id FROM ${table}`).all().map((r) => String(r.account_id)));
  }

  function attachSelfNode(nodes, edges) {
    const self = readSelfAccount();
    if (!self) return { nodes, edges, self: null };
    let selfNode = nodes.find((n) => n.id === self.id);
    if (!selfNode) {
      selfNode = {
        id: self.id,
        username: self.username,
        name: self.name,
        profile_image_url: self.profile_image_url,
        degree: 0,
        known_count: 0,
        status: null,
        is_self: true,
      };
      nodes = [selfNode, ...nodes];
    } else {
      selfNode.is_self = true;
      if (!selfNode.username && self.username) selfNode.username = self.username;
      if (!selfNode.name && self.name) selfNode.name = self.name;
      if (!selfNode.profile_image_url && self.profile_image_url) {
        selfNode.profile_image_url = self.profile_image_url;
      }
    }
    const following = accountIdSet('archive_following');
    const followers = accountIdSet('archive_followers');
    const pairKeys = new Set();
    for (const e of edges) {
      pairKeys.add(`${e.source}\t${e.target}`);
      pairKeys.add(`${e.target}\t${e.source}`);
    }
    let egoCount = 0;
    for (const n of nodes) {
      if (n.id === self.id) continue;
      const iFollow = following.has(n.id);
      const theyFollow = followers.has(n.id);
      if (!iFollow && !theyFollow) continue;
      if (pairKeys.has(`${self.id}\t${n.id}`)) {
        egoCount += 1;
        continue;
      }
      const mutual = iFollow && theyFollow;
      if (mutual) {
        edges.push({ source: self.id, target: n.id, mutual: true, ego: true });
      } else if (iFollow) {
        edges.push({ source: self.id, target: n.id, mutual: false, ego: true });
      } else {
        edges.push({ source: n.id, target: self.id, mutual: false, ego: true });
      }
      pairKeys.add(`${self.id}\t${n.id}`);
      egoCount += 1;
    }
    selfNode.degree = Math.max(selfNode.degree || 0, egoCount);
    return { nodes, edges, self };
  }

  function network({ mutual = true, limit = 180, minDegree = 1, q = '', includeDirected = false } = {}) {
    const lim = Math.min(800, Math.max(10, Number.parseInt(limit, 10) || 180));
    const minDeg = Math.min(50, Math.max(1, Number.parseInt(minDegree, 10) || 1));
    const query = String(q || '').trim().toLowerCase();
    const stats = counts();
    const directedCount = db().prepare('SELECT COUNT(*) AS c FROM follow_graph_known_followers').get().c;

    const wantMutual = mutual !== false && mutual !== '0' && mutual !== 'directed';
    let usedMutual = wantMutual;
    // Run the expensive mutual self-join ONCE: when wantMutual, mutualCount is
    // raw.length (no separate COUNT(*) self-join). Only in directed mode is a
    // separate mutual count needed.
    let mutualCount;
    let raw;
    if (wantMutual) {
      raw = db()
        .prepare(
          `SELECT a.follower_id AS source, a.target_id AS target
           FROM follow_graph_known_followers a
           JOIN follow_graph_known_followers b
             ON b.follower_id = a.target_id AND b.target_id = a.follower_id
           WHERE a.follower_id < a.target_id`
        )
        .all();
      mutualCount = raw.length;
    } else {
      mutualCount = db()
        .prepare(
          `SELECT COUNT(*) AS c
           FROM follow_graph_known_followers a
           JOIN follow_graph_known_followers b
             ON b.follower_id = a.target_id AND b.target_id = a.follower_id
             WHERE a.follower_id < a.target_id`
        )
        .get().c;
      raw = db()
        .prepare(
          `SELECT follower_id AS source, target_id AS target
           FROM follow_graph_known_followers`
        )
        .all();
    }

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

    // Labels are built lazily (below): for query candidates only when `q` is
    // set (so follower usernames/names from known_followers, targets, tweets
    // and users still match accurately), otherwise only for the selected keep
    // nodes (<= lim). This avoids loading every follow_graph_known_followers
    // row into JS and scanning every tweet with json_extract on each call.
    let labels = new Map();
    let hit = null;

    const degree = new Map();
    const bump = (id) => degree.set(id, (degree.get(id) || 0) + 1);
    for (const e of raw) {
      bump(String(e.source));
      bump(String(e.target));
    }

    let nodeIds = [...degree.keys()].filter((id) => (degree.get(id) || 0) >= minDeg);

    if (query) {
      // Only in this branch are labels needed before truncation: build them
      // for the candidate nodeIds (chunked IN, not full-table loads) so that
      // `q` still matches follower usernames/names accurately.
      labels = buildLabelsForIds(nodeIds, { withTweetProfileImage: false });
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

    if (query) {
      hit = new Set(nodeIds.filter(matchesQuery));
      const queryKeep = new Set(hit);
      for (const e of raw) {
        const s = String(e.source);
        const t = String(e.target);
        if (hit.has(s)) queryKeep.add(t);
        if (hit.has(t)) queryKeep.add(s);
      }
      nodeIds = nodeIds.filter((id) => queryKeep.has(id));
    }
    nodeIds.sort((a, b) => {
      if (hit) {
        const hb = hit.has(b) ? 1 : 0;
        const ha = hit.has(a) ? 1 : 0;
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
      // Only edges with BOTH endpoints in keep (<= lim nodes), not a full scan.
      const directedRaw = directedEdgesWithin(keep);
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
        // Pair set from the filtered keep-to-keep edges only (a reverse edge
        // between two keep nodes is itself in `edges`), not all raw rows.
        const pair = new Set();
        for (const e of edges) pair.add(`${e.source}\t${e.target}`);
        for (const e of edges) {
          e.mutual = pair.has(`${e.target}\t${e.source}`);
        }
      }
    }

    // Build labels for the selected keep nodes only (<= lim): targeted chunked
    // lookups in targets / known followers / tweets / users instead of
    // scanning all tweets and followers into JS. In query mode this replaces
    // the candidate labels (used only for matching) so the original source
    // precedence (tweets profile images before users, etc.) is preserved.
    labels = buildLabelsForIds(nodeIds, { withTweetProfileImage: true });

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

    const attached = attachSelfNode(nodes, edges);

    return {
      ready: true,
      mutual: usedMutual,
      include_directed: wantOverlay,
      self: attached.self
        ? { id: attached.self.id, username: attached.self.username, name: attached.self.name }
        : null,
      fallback,
      truncated,
      nodes: attached.nodes,
      edges: attached.edges,
      stats: {
        targets: stats.total,
        done: stats.done,
        pending: stats.pending,
        directed_edges: directedCount,
        mutual_edges: mutualCount,
        shown_nodes: attached.nodes.length,
        shown_edges: attached.edges.length,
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
