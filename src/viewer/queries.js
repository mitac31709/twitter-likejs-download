'use strict';

const { assertReadOnlySql } = require('./sql-guard');
const { filenameFromUrl } = require('./files');
const { extractAuthorId, extractProfileImageUrl } = require('../lib/author-id');
const { createFollowGraphRepo } = require('../lib/repositories/follow-graph');

const LIST_LIMIT_MAX = 100;
const SQL_ROW_MAX = 500;
const TABLE_ROW_MAX = 200;

function clampInt(value, fallback, min, max) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function escapeLike(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function tableExists(db, name) {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(name);
}

function columnExists(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

function createViewerQueries(db) {
  const hasAuthorId = columnExists(db, 'tweets', 'author_id');
  const hasUsers = tableExists(db, 'users');
  const hasFollowing = tableExists(db, 'archive_following');
  const hasFollowers = tableExists(db, 'archive_followers');
  const hasBlocks = tableExists(db, 'archive_blocks');
  const hasMutes = tableExists(db, 'archive_mutes');
  const hasArchiveMeta = tableExists(db, 'archive_meta');
  const followReady = hasAuthorId && hasFollowing;
  const profileImageExpr = `COALESCE(
    json_extract(t.details_json, '$.author.profileImageUrl'),
    json_extract(t.details_json, '$.author.profile_image_url'),
    json_extract(t.details_json, '$.author.profileImageURL')
  )`;
  const feedProfileExpr = hasUsers
    ? `COALESCE(${profileImageExpr}, u.profile_image_url)`
    : profileImageExpr;

  const TWITTER_EPOCH_MS = 1288834974657;
  const TWITTER_EPOCH_BIG = 1288834974657n;
  const TWEET_MS = `((CAST(lt.tweet_id AS INTEGER) >> 22) + ${TWITTER_EPOCH_MS})`;
  const TWEET_DT = `datetime(${TWEET_MS} / 1000, 'unixepoch', '+9 hours')`;
  const TWEET_DAY = `date(${TWEET_DT})`;
  const POST_DAY = `date(datetime(
    CASE
      WHEN t.created_at GLOB '????-??-??T*' THEN t.created_at
      ELSE ${TWEET_DT}
    END,
    '+9 hours'
  ))`;

  // --- performance: read-only detection / caching / Snowflake helpers ---
  let isReadOnly = false;
  try {
    isReadOnly = !!db.readonly || db.pragma('query_only', { simple: true }) === 1;
  } catch {
    try {
      isReadOnly = !!db.readonly;
    } catch {
      isReadOnly = false;
    }
  }
  let cachedStats = null;
  let cachedArchiveCounts = null;
  let cachedArchiveMeta;
  let hasCachedArchiveMeta = false;
  let cachedDateBounds = null;
  let cachedDefaultListTotal = null;
  const dashboardCache = new Map();

  function castTweetIdToBigInt(value) {
    if (value == null) return null;
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number') return BigInt(Math.trunc(value));
    const s = String(value);
    try {
      return BigInt(s);
    } catch {
      const m = s.match(/^\s*[+-]?\d+/);
      if (!m) return 0n;
      try {
        return BigInt(m[0].trim());
      } catch {
        return 0n;
      }
    }
  }

  function snowflakeToJstDate(id) {
    if (id == null) return null;
    const idBig = castTweetIdToBigInt(id);
    if (idBig == null) return null;
    const ms = Number((idBig >> 22n) + TWITTER_EPOCH_BIG);
    const jst = new Date(ms + 9 * 3600000);
    if (Number.isNaN(jst.getTime())) return null;
    return jst.toISOString().slice(0, 10);
  }

  function snowflakeBoundsForJstDay(day) {
    const startMs = Date.parse(`${day}T00:00:00+09:00`);
    if (!Number.isFinite(startMs)) return null;
    const marginMs = 86400000;
    const loMs = startMs - marginMs;
    const hiMs = startMs + 86400000 + marginMs - 1;
    let lo = BigInt(Math.trunc(loMs - TWITTER_EPOCH_MS)) << 22n;
    let hi = (BigInt(Math.trunc(hiMs - TWITTER_EPOCH_MS)) << 22n) | ((1n << 22n) - 1n);
    const SQLITE_MAX_I64 = 9223372036854775807n;
    if (lo < 0n) lo = 0n;
    if (lo > SQLITE_MAX_I64) lo = SQLITE_MAX_I64;
    if (hi < 0n) hi = 0n;
    if (hi > SQLITE_MAX_I64) hi = SQLITE_MAX_I64;
    if (hi < lo) hi = lo;
    return [lo, hi];
  }

  // civil_from_days (Howard Hinnant): days since 1970-01-01 -> [year, month, day].
  // Pure arithmetic avoids a Date allocation per row in the dashboard pass.
  function civilFromDays(dayNumber) {
    const z = dayNumber + 719468;
    const era = Math.floor(z / 146097);
    const doe = z - era * 146097;
    const yoe = Math.floor(
      (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
    );
    let y = yoe + era * 400;
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp < 10 ? mp + 3 : mp - 9;
    if (m <= 2) y += 1;
    return [y, m, d];
  }

  function getDateBounds() {
    if (isReadOnly && cachedDateBounds) return cachedDateBounds;
    const row = db
      .prepare(
        `SELECT MIN(CAST(tweet_id AS INTEGER)) AS min_id, MAX(CAST(tweet_id AS INTEGER)) AS max_id FROM liked_tweets`
      )
      .get();
    const result = {
      first_date: snowflakeToJstDate(row?.min_id),
      last_date: snowflakeToJstDate(row?.max_id),
    };
    if (isReadOnly) cachedDateBounds = result;
    return result;
  }

  let hasRealSnowflakeIds = false;
  try {
    const minRow = db
      .prepare(`SELECT MIN(CAST(tweet_id AS INTEGER)) AS min_id FROM liked_tweets`)
      .get();
    hasRealSnowflakeIds = minRow?.min_id != null && Number(minRow.min_id) >= 1000000000000000;
    if (!hasRealSnowflakeIds && minRow?.min_id != null) {
      // The real archive contains a handful of pre-Snowflake IDs (e.g. 2008-2010
      // sequential ids < 1e15) which would make the MIN check fail for the
      // whole DB. Their POST_DAY also derives from the epoch fallback, so the
      // +/-1 day Snowflake range stays a correct superset for them. Treat the
      // DB as real-Snowflake when such ids are only a tiny minority; synthetic
      // test DBs (ids like '100') are overwhelmingly below the threshold.
      const counts = db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN CAST(tweet_id AS INTEGER) < 1000000000000000 THEN 1 ELSE 0 END) AS below
           FROM liked_tweets`
        )
        .get();
      const totalIds = Number(counts?.total || 0);
      const below = Number(counts?.below || 0);
      hasRealSnowflakeIds =
        totalIds > 0 && below < totalIds && below <= Math.max(10, Math.floor(totalIds * 0.001));
    }
  } catch {
    hasRealSnowflakeIds = false;
  }

  const authorsCountSql = hasUsers
    ? `(SELECT COUNT(*) FROM users) AS authors`
    : `(SELECT COUNT(DISTINCT author_username) FROM tweets WHERE author_username IS NOT NULL AND author_username != '') AS authors`;

  const stmtStats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM liked_tweets) AS liked,
      (SELECT COUNT(*) FROM tweets) AS tweets,
      (SELECT COUNT(*) FROM tweets WHERE has_media = 1) AS with_media,
      (SELECT COUNT(*) FROM media_items) AS media_items,
      (SELECT COUNT(*) FROM tweet_errors) AS errors,
      ${authorsCountSql}
  `);

  const stmtStatusCounts = db.prepare(
    `SELECT status, COUNT(*) AS c FROM tweet_status GROUP BY status`
  );

  const stmtPending = db.prepare(`
    SELECT COUNT(*) AS c
    FROM liked_tweets lt
    LEFT JOIN tweet_status ts ON ts.tweet_id = lt.tweet_id
    WHERE ts.status IS NULL
  `);

  const stmtMediaTypes = db.prepare(
    `SELECT COALESCE(media_type, 'unknown') AS media_type, COUNT(*) AS c
     FROM media_items GROUP BY media_type ORDER BY c DESC`
  );

  const stmtErrorTypes = db.prepare(
    `SELECT COALESCE(error_type, 'unknown') AS error_type, COUNT(*) AS c
     FROM tweet_errors GROUP BY error_type ORDER BY c DESC`
  );

  const authorSelectExtra = followReady
    ? `, MAX(t.author_id) AS author_id,
       MAX(CASE WHEN af.account_id IS NOT NULL THEN 1 ELSE 0 END) AS is_following`
    : `, NULL AS author_id, NULL AS is_following`;
  const authorFromExtra = followReady
    ? `LEFT JOIN archive_following af ON af.account_id = t.author_id`
    : '';

  const stmtAuthors = db.prepare(`
    SELECT t.author_username AS username, MAX(t.author_name) AS name, COUNT(*) AS c,
           SUM(CASE WHEN t.has_media = 1 THEN 1 ELSE 0 END) AS with_media,
           MAX(${profileImageExpr}) AS profile_image_url
           ${authorSelectExtra}
    FROM tweets t
    ${authorFromExtra}
    WHERE t.author_username IS NOT NULL AND trim(t.author_username) != ''
    GROUP BY t.author_username
    ORDER BY c DESC, username ASC
    LIMIT ? OFFSET ?
  `);

  const stmtAuthorSearch = db.prepare(`
    SELECT t.author_username AS username, MAX(t.author_name) AS name, COUNT(*) AS c,
           SUM(CASE WHEN t.has_media = 1 THEN 1 ELSE 0 END) AS with_media,
           MAX(${profileImageExpr}) AS profile_image_url
           ${authorSelectExtra}
    FROM tweets t
    ${authorFromExtra}
    WHERE t.author_username IS NOT NULL AND trim(t.author_username) != ''
      AND (t.author_username LIKE ? ESCAPE '\\' OR t.author_name LIKE ? ESCAPE '\\')
    GROUP BY t.author_username
    ORDER BY c DESC, username ASC
    LIMIT ? OFFSET ?
  `);

  const stmtTables = db.prepare(`
    SELECT name, type
    FROM sqlite_master
    WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `);

  function computeArchiveCounts() {
    return {
      following: hasFollowing ? db.prepare('SELECT COUNT(*) AS c FROM archive_following').get().c : 0,
      followers: hasFollowers ? db.prepare('SELECT COUNT(*) AS c FROM archive_followers').get().c : 0,
      blocks: hasBlocks ? db.prepare('SELECT COUNT(*) AS c FROM archive_blocks').get().c : 0,
      mutes: hasMutes ? db.prepare('SELECT COUNT(*) AS c FROM archive_mutes').get().c : 0,
      authors_with_id: hasUsers
        ? db.prepare(`SELECT COUNT(*) AS c FROM users WHERE author_id IS NOT NULL`).get().c
        : hasAuthorId
          ? db.prepare(`SELECT COUNT(DISTINCT author_id) AS c FROM tweets WHERE author_id IS NOT NULL`).get().c
          : 0,
      follow_ready: followReady,
    };
  }

  function archiveCounts() {
    if (isReadOnly && cachedArchiveCounts) return cachedArchiveCounts;
    const result = computeArchiveCounts();
    if (isReadOnly) cachedArchiveCounts = result;
    return result;
  }

  function computeArchiveMeta() {
    if (!hasArchiveMeta) return null;
    const row = db.prepare(`SELECT value_json FROM archive_meta WHERE key = 'archive'`).get();
    if (!row?.value_json) return null;
    try {
      return JSON.parse(row.value_json);
    } catch {
      return null;
    }
  }

  function getArchiveMeta() {
    if (isReadOnly && hasCachedArchiveMeta) return cachedArchiveMeta;
    const result = computeArchiveMeta();
    if (isReadOnly) {
      cachedArchiveMeta = result;
      hasCachedArchiveMeta = true;
    }
    return result;
  }

  function relationFlags(authorId) {
    if (!authorId) {
      return { is_following: null, is_follower: null, is_blocked: null, is_muted: null };
    }
    return {
      is_following: hasFollowing
        ? !!db.prepare('SELECT 1 FROM archive_following WHERE account_id = ?').get(authorId)
        : null,
      is_follower: hasFollowers
        ? !!db.prepare('SELECT 1 FROM archive_followers WHERE account_id = ?').get(authorId)
        : null,
      is_blocked: hasBlocks
        ? !!db.prepare('SELECT 1 FROM archive_blocks WHERE account_id = ?').get(authorId)
        : null,
      is_muted: hasMutes
        ? !!db.prepare('SELECT 1 FROM archive_mutes WHERE account_id = ?').get(authorId)
        : null,
    };
  }

  function computeStats() {
    const row = stmtStats.get();
    const status = { successful: 0, failed: 0, no_media: 0 };
    for (const r of stmtStatusCounts.all()) {
      if (Object.prototype.hasOwnProperty.call(status, r.status)) status[r.status] = r.c;
    }
    return {
      liked: row.liked,
      tweets: row.tweets,
      with_media: row.with_media,
      media_items: row.media_items,
      errors: row.errors,
      authors: row.authors,
      pending: stmtPending.get().c,
      status,
      media_types: stmtMediaTypes.all(),
      error_types: stmtErrorTypes.all(),
      archive: archiveCounts(),
    };
  }

  function getStats() {
    if (isReadOnly && cachedStats) return cachedStats;
    const result = computeStats();
    if (isReadOnly) cachedStats = result;
    return result;
  }

  function listAuthorsFromUsers({ query, lim, off, followFilter }) {
    const where = [`u.username IS NOT NULL`, `trim(u.username) != ''`];
    const params = [];
    if (followReady && followFilter) {
      if (followFilter === '1' || followFilter === 'following') {
        where.push('af.account_id IS NOT NULL');
      } else if (followFilter === '0' || followFilter === 'not_following') {
        where.push('u.author_id IS NOT NULL');
        where.push('af.account_id IS NULL');
      } else if (followFilter === 'unknown') {
        where.push('u.author_id IS NULL');
      }
    }
    if (query) {
      where.push(`(u.username LIKE ? ESCAPE '\\' OR IFNULL(u.name, '') LIKE ? ESCAPE '\\')`);
      const like = `%${escapeLike(query)}%`;
      params.push(like, like);
    }
    const fromSql = followReady
      ? `FROM users u LEFT JOIN archive_following af ON af.account_id = u.author_id`
      : `FROM users u`;
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const followingCol = followReady
      ? `(CASE WHEN af.account_id IS NOT NULL THEN 1 ELSE 0 END) AS is_following`
      : `NULL AS is_following`;
    const total = db.prepare(`SELECT COUNT(*) AS c ${fromSql} ${whereSql}`).get(...params).c;
    const items = db
      .prepare(
        `SELECT
           u.username,
           u.name,
           u.tweet_count AS c,
           u.with_media,
           u.profile_image_url,
           u.author_id,
           ${followingCol}
         ${fromSql}
         ${whereSql}
         ORDER BY u.tweet_count DESC, u.username ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, lim, off);
    return { total, limit: lim, offset: off, items, follow_ready: followReady };
  }

  function listAuthors({ q = '', limit = 80, offset = 0, following = '' } = {}) {
    const lim = clampInt(limit, 80, 1, 400);
    const off = clampInt(offset, 0, 0, 1_000_000);
    const query = String(q || '').trim();
    const followFilter = String(following || '');

    if (hasUsers) {
      return listAuthorsFromUsers({ query, lim, off, followFilter });
    }

    if (!followReady || !followFilter) {
      if (!query) {
        const total = db
          .prepare(
            `SELECT COUNT(*) AS c FROM (
               SELECT 1 FROM tweets
               WHERE author_username IS NOT NULL AND trim(author_username) != ''
               GROUP BY author_username
             )`
          )
          .get().c;
        return { total, limit: lim, offset: off, items: stmtAuthors.all(lim, off), follow_ready: followReady };
      }
      const like = `%${escapeLike(query)}%`;
      const total = db
        .prepare(
          `SELECT COUNT(*) AS c FROM (
             SELECT 1 FROM tweets
             WHERE author_username IS NOT NULL AND trim(author_username) != ''
               AND (author_username LIKE ? ESCAPE '\\' OR author_name LIKE ? ESCAPE '\\')
             GROUP BY author_username
           )`
        )
        .get(like, like).c;
      return {
        total,
        limit: lim,
        offset: off,
        items: stmtAuthorSearch.all(like, like, lim, off),
        follow_ready: followReady,
      };
    }

    const where = [`t.author_username IS NOT NULL`, `trim(t.author_username) != ''`];
    const params = [];
    if (followFilter === '1' || followFilter === 'following') {
      where.push('af.account_id IS NOT NULL');
    } else if (followFilter === '0' || followFilter === 'not_following') {
      where.push('t.author_id IS NOT NULL');
      where.push('af.account_id IS NULL');
    } else if (followFilter === 'unknown') {
      where.push('t.author_id IS NULL');
    }
    if (query) {
      where.push(`(t.author_username LIKE ? ESCAPE '\\' OR t.author_name LIKE ? ESCAPE '\\')`);
      const like = `%${escapeLike(query)}%`;
      params.push(like, like);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const fromSql = `
      FROM tweets t
      LEFT JOIN archive_following af ON af.account_id = t.author_id
      ${whereSql}
    `;
    const total = db
      .prepare(
        `SELECT COUNT(*) AS c FROM (
           SELECT 1 ${fromSql} GROUP BY t.author_username
         )`
      )
      .get(...params).c;
    const items = db
      .prepare(
        `SELECT t.author_username AS username, MAX(t.author_name) AS name, COUNT(*) AS c,
                SUM(CASE WHEN t.has_media = 1 THEN 1 ELSE 0 END) AS with_media,
                MAX(${profileImageExpr}) AS profile_image_url,
                MAX(t.author_id) AS author_id,
                MAX(CASE WHEN af.account_id IS NOT NULL THEN 1 ELSE 0 END) AS is_following
         ${fromSql}
         GROUP BY t.author_username
         ORDER BY c DESC, username ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, lim, off);
    return { total, limit: lim, offset: off, items, follow_ready: followReady };
  }

  function parseAuthorFromJson(detailsJson) {
    if (!detailsJson) return null;
    try {
      const rec = JSON.parse(detailsJson);
      return rec.author && typeof rec.author === 'object' ? rec.author : null;
    } catch {
      return null;
    }
  }

  function getAuthorSummaryFromTweets(uname) {
    return db
      .prepare(
        `SELECT
           author_username AS username,
           MAX(author_name) AS name,
           ${hasAuthorId ? 'MAX(author_id) AS author_id,' : 'NULL AS author_id,'}
           COUNT(*) AS tweets,
           SUM(CASE WHEN has_media = 1 THEN 1 ELSE 0 END) AS with_media,
           CAST(MIN(CAST(tweet_id AS INTEGER)) AS TEXT) AS oldest_id,
           CAST(MAX(CAST(tweet_id AS INTEGER)) AS TEXT) AS newest_id,
           NULL AS profile_image_url
         FROM tweets
         WHERE author_username = ?
         GROUP BY author_username`
      )
      .get(uname);
  }

  function getAuthor(username) {
    const uname = String(username || '')
      .replace(/^@/, '')
      .trim();
    if (!uname) return null;
    let summary = hasUsers
      ? db
          .prepare(
            `SELECT
               username,
               name,
               author_id,
               tweet_count AS tweets,
               with_media,
               oldest_tweet_id AS oldest_id,
               newest_tweet_id AS newest_id,
               profile_image_url
             FROM users
             WHERE username = ?`
          )
          .get(uname)
      : null;
    if (!summary) summary = getAuthorSummaryFromTweets(uname);
    if (!summary) return null;

    const oldest = db
      .prepare(`SELECT tweet_id, created_at, text FROM tweets WHERE tweet_id = ?`)
      .get(String(summary.oldest_id));
    const newest = db
      .prepare(`SELECT tweet_id, created_at, text, details_json FROM tweets WHERE tweet_id = ?`)
      .get(String(summary.newest_id));

    let profile = parseAuthorFromJson(newest?.details_json);
    if (!profile || !profile.bio) {
      const withBio = db
        .prepare(
          `SELECT details_json FROM tweets
           WHERE author_username = ? AND details_json LIKE '%"bio"%'
           ORDER BY CAST(tweet_id AS INTEGER) DESC LIMIT 1`
        )
        .get(uname);
      profile = parseAuthorFromJson(withBio?.details_json) || profile;
    }

    let profileImageUrl = summary.profile_image_url || extractProfileImageUrl(profile);
    if (!profileImageUrl) {
      const withAvatar = db
        .prepare(
          `SELECT details_json FROM tweets
           WHERE author_username = ?
             AND (
               json_extract(details_json, '$.author.profileImageUrl') IS NOT NULL
               OR json_extract(details_json, '$.author.profile_image_url') IS NOT NULL
             )
           ORDER BY CAST(tweet_id AS INTEGER) DESC LIMIT 1`
        )
        .get(uname);
      const avatarProfile = parseAuthorFromJson(withAvatar?.details_json);
      profileImageUrl = extractProfileImageUrl(avatarProfile);
      if (avatarProfile) {
        profile = profile
          ? { ...profile, profileImageUrl: profileImageUrl || profile.profileImageUrl }
          : avatarProfile;
      }
    }

    const status = { successful: 0, failed: 0, no_media: 0, pending: 0 };
    const statusRows = db
      .prepare(
        `SELECT COALESCE(ts.status, 'pending') AS status, COUNT(*) AS c
         FROM tweets t
         LEFT JOIN tweet_status ts ON ts.tweet_id = t.tweet_id
         WHERE t.author_username = ?
         GROUP BY COALESCE(ts.status, 'pending')`
      )
      .all(uname);
    for (const r of statusRows) {
      if (Object.prototype.hasOwnProperty.call(status, r.status)) status[r.status] = r.c;
      else status[r.status] = r.c;
    }

    const media_types = db
      .prepare(
        `SELECT COALESCE(m.media_type, 'unknown') AS media_type, COUNT(*) AS c
         FROM media_items m
         JOIN tweets t ON t.tweet_id = m.tweet_id
         WHERE t.author_username = ?
         GROUP BY m.media_type
         ORDER BY c DESC`
      )
      .all(uname);

    const media_items = db
      .prepare(
        `SELECT COUNT(*) AS c FROM media_items m
         JOIN tweets t ON t.tweet_id = m.tweet_id
         WHERE t.author_username = ?`
      )
      .get(uname).c;

    const errors = db
      .prepare(
        `SELECT COUNT(*) AS c FROM tweet_errors te
         JOIN tweets t ON t.tweet_id = te.tweet_id
         WHERE t.author_username = ?`
      )
      .get(uname).c;

    const recent_media = listMedia({ author: uname, sort: 'newest', limit: 8 }).items;
    const authorId = summary.author_id || extractAuthorId(profile);
    const relations = relationFlags(authorId);

    return {
      username: summary.username,
      name: summary.name || profile?.name || summary.username,
      bio: profile?.bio || null,
      profile,
      profile_image_url: profileImageUrl,
      author_id: authorId,
      ...relations,
      tweets: summary.tweets,
      with_media: summary.with_media || 0,
      media_items,
      errors,
      status,
      media_types,
      oldest: oldest
        ? { tweet_id: oldest.tweet_id, created_at: oldest.created_at, text: oldest.text }
        : null,
      newest: newest
        ? { tweet_id: newest.tweet_id, created_at: newest.created_at, text: newest.text }
        : null,
      recent_media,
      follow_ready: followReady,
    };
  }

  function buildTweetWhere(filters) {
    const where = [];
    const params = [];
    const status = filters.status || '';
    if (status === 'pending') {
      where.push('ts.status IS NULL');
    } else if (status === 'error') {
      where.push('te.tweet_id IS NOT NULL');
    } else if (status === 'successful' || status === 'failed' || status === 'no_media') {
      where.push('ts.status = ?');
      params.push(status);
    }

    if (filters.author) {
      where.push('t.author_username = ?');
      params.push(String(filters.author));
    }

    // Hide incomplete / empty shells unless browsing pending/failed/error explicitly.
    if (!status || status === 'successful' || status === 'no_media') {
      where.push('t.tweet_id IS NOT NULL');
      where.push(`(IFNULL(trim(t.author_username), '') != '' OR IFNULL(trim(t.text), '') != '')`);
    }

    if (filters.hasMedia === '1' || filters.hasMedia === 1 || filters.hasMedia === true) {
      where.push('t.has_media = 1');
    } else if (filters.hasMedia === '0' || filters.hasMedia === 0) {
      where.push('(t.has_media = 0 OR t.has_media IS NULL)');
    }

    if (filters.mediaType) {
      where.push(
        `EXISTS (SELECT 1 FROM media_items m WHERE m.tweet_id = lt.tweet_id AND m.media_type = ?)`
      );
      params.push(String(filters.mediaType));
    }

    const follow = String(filters.following || '');
    if (followReady && follow) {
      if (follow === '1' || follow === 'following') {
        where.push(
          `EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id)`
        );
      } else if (follow === '0' || follow === 'not_following') {
        where.push(`t.author_id IS NOT NULL`);
        where.push(
          `NOT EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id)`
        );
      } else if (follow === 'unknown') {
        where.push(`t.author_id IS NULL`);
      }
    }

    const day = normalizeDashboardDate(filters.date);
    if (day) {
      if (hasRealSnowflakeIds) {
        const bounds = snowflakeBoundsForJstDay(day);
        if (bounds) {
          where.push(`CAST(lt.tweet_id AS INTEGER) BETWEEN ? AND ?`);
          params.push(bounds[0], bounds[1]);
        }
      }
      where.push(`${POST_DAY} = ?`);
      params.push(day);
    }

    const q = String(filters.q || '').trim();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean).slice(0, 8);
      for (const token of tokens) {
        where.push(`(
          lt.tweet_id LIKE ? ESCAPE '\\'
          OR IFNULL(t.author_username, '') LIKE ? ESCAPE '\\'
          OR IFNULL(t.author_name, '') LIKE ? ESCAPE '\\'
          OR IFNULL(t.text, '') LIKE ? ESCAPE '\\'
        )`);
        const like = `%${escapeLike(token)}%`;
        params.push(like, like, like, like);
      }
    }

    return { where, params };
  }

  function tweetFromSql(
    whereSql,
    {
      includeTweets = true,
      includeUsers = hasUsers,
      includeStatus = true,
      includeErrors = true,
    } = {}
  ) {
    const joins = [];
    if (includeTweets) joins.push('LEFT JOIN tweets t ON t.tweet_id = lt.tweet_id');
    if (includeUsers && hasUsers && includeTweets) {
      joins.push('LEFT JOIN users u ON u.username = t.author_username');
    }
    if (includeStatus) joins.push('LEFT JOIN tweet_status ts ON ts.tweet_id = lt.tweet_id');
    if (includeErrors) joins.push('LEFT JOIN tweet_errors te ON te.tweet_id = lt.tweet_id');
    return `
      FROM liked_tweets lt
      ${joins.join('\n      ')}
      ${whereSql}
    `;
  }

  /**
   * created_at は ISO と Twitter 旧形式 ("Tue May 29 06:02:21 +0000 2018") が混在し、
   * 文字列ソートでは時系列にならない。Snowflake の tweet_id が投稿時刻順。
   */
  function orderClause(sort, { idAlias = 'lt', extra = '' } = {}) {
    const byId = (dir) => `CAST(${idAlias}.tweet_id AS INTEGER) ${dir}${extra}`;
    const byCount = (col) => `IFNULL(t.${col}, -1) DESC, ${byId('DESC')}`;
    switch (sort) {
      case 'newest':
        return byId('DESC');
      case 'oldest':
        return byId('ASC');
      case 'author':
        return `(IFNULL(trim(t.author_username), '') = '') ASC, t.author_username COLLATE NOCASE ASC, ${byId('DESC')}`;
      case 'fetched':
        return `t.fetched_at DESC, ${byId('DESC')}`;
      case 'likes':
      case 'likes_desc':
      case 'favorite_count':
        return byCount('favorite_count');
      case 'retweets':
      case 'retweet_count':
        return byCount('retweet_count');
      case 'replies':
      case 'reply_count':
        return byCount('reply_count');
      case 'views':
      case 'view_count':
        return byCount('view_count');
      case 'liked':
      default:
        return `lt.sort_order ASC${extra}`;
    }
  }

  function listTweets(filters = {}) {
    const limit = clampInt(filters.limit, 40, 1, LIST_LIMIT_MAX);
    const offset = clampInt(filters.offset, 0, 0, 1_000_000);
    const { where, params } = buildTweetWhere(filters);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const order = orderClause(filters.sort);
    const status = filters.status || '';

    const needStatus =
      status === 'pending' ||
      status === 'successful' ||
      status === 'failed' ||
      status === 'no_media';
    const needErrors = status === 'error';

    const hasMediaFilter =
      filters.hasMedia === '1' ||
      filters.hasMedia === 1 ||
      filters.hasMedia === true ||
      filters.hasMedia === '0' ||
      filters.hasMedia === 0;
    const followVal = String(filters.following || '');
    const followFilterActive =
      followReady &&
      (followVal === '1' ||
        followVal === 'following' ||
        followVal === '0' ||
        followVal === 'not_following' ||
        followVal === 'unknown');
    const qActive = !!String(filters.q || '').trim();
    const dayActive = !!normalizeDashboardDate(filters.date);
    const implicitHideTweets = !status || status === 'successful' || status === 'no_media';
    const whereNeedsTweets =
      !!filters.author || hasMediaFilter || followFilterActive || qActive || dayActive || implicitHideTweets;

    const sortNeedsTweets = [
      'author',
      'fetched',
      'likes',
      'likes_desc',
      'favorite_count',
      'retweets',
      'retweet_count',
      'replies',
      'reply_count',
      'views',
      'view_count',
    ].includes(filters.sort);

    const isDefaultUnfiltered =
      !status &&
      !filters.author &&
      !hasMediaFilter &&
      !filters.mediaType &&
      !followVal &&
      !dayActive &&
      !qActive;

    let total;
    if (isReadOnly && isDefaultUnfiltered && cachedDefaultListTotal !== null) {
      total = cachedDefaultListTotal;
    } else {
      const countFromSql = tweetFromSql(whereSql, {
        includeTweets: whereNeedsTweets,
        includeUsers: false,
        includeStatus: needStatus,
        includeErrors: needErrors,
      });
      total = db.prepare(`SELECT COUNT(*) AS c ${countFromSql}`).get(...params).c;
      if (isReadOnly && isDefaultUnfiltered) cachedDefaultListTotal = total;
    }

    // Stage 1: page of tweet_ids with minimal joins.
    const stage1FromSql = tweetFromSql(whereSql, {
      includeTweets: whereNeedsTweets || sortNeedsTweets,
      includeUsers: false,
      includeStatus: needStatus,
      includeErrors: needErrors,
    });
    const stage1Rows = db
      .prepare(
        `SELECT lt.tweet_id AS tweet_id ${stage1FromSql}
         ORDER BY ${order}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    if (!stage1Rows.length) {
      return { total, limit, offset, items: [], follow_ready: followReady };
    }

    // Stage 2: full columns for only the <=100 ids on this page.
    const ids = stage1Rows.map((r) => r.tweet_id);
    const placeholders = ids.map(() => '?').join(',');
    const authorIdCol = hasAuthorId ? 't.author_id' : 'NULL AS author_id';
    const followingCol = followReady
      ? `(CASE
           WHEN t.author_id IS NULL THEN NULL
           WHEN EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id) THEN 1
           ELSE 0
         END) AS is_following`
      : 'NULL AS is_following';
    const usersJoin = hasUsers ? 'LEFT JOIN users u ON u.username = t.author_username' : '';

    const rows = db
      .prepare(
        `SELECT
           lt.tweet_id,
           lt.sort_order,
           t.author_username,
           t.author_name,
           ${authorIdCol},
           ${followingCol},
           ${feedProfileExpr} AS profile_image_url,
           t.text,
           t.created_at,
           t.fetched_at,
           t.has_media,
           t.favorite_count,
           t.retweet_count,
           t.reply_count,
           t.view_count,
           ts.status,
           te.error_type,
           te.retry_count,
           (SELECT COUNT(*) FROM media_items m WHERE m.tweet_id = lt.tweet_id) AS media_count
         FROM liked_tweets lt
         LEFT JOIN tweets t ON t.tweet_id = lt.tweet_id
         ${usersJoin}
         LEFT JOIN tweet_status ts ON ts.tweet_id = lt.tweet_id
         LEFT JOIN tweet_errors te ON te.tweet_id = lt.tweet_id
         WHERE lt.tweet_id IN (${placeholders})`
      )
      .all(...ids);

    const byTweetId = new Map(rows.map((r) => [String(r.tweet_id), r]));
    const items = [];
    for (const id of ids) {
      const row = byTweetId.get(String(id));
      if (row) items.push(row);
    }

    return { total, limit, offset, items, follow_ready: followReady };
  }

  function getTweet(tweetId) {
    const id = String(tweetId);
    const authorIdSelect = hasAuthorId ? 't.author_id' : 'NULL AS author_id';
    const row = db
      .prepare(
        `SELECT
           lt.tweet_id AS liked_id,
           lt.sort_order,
           lt.source AS liked_source,
           lt.added_at,
           t.tweet_id,
           t.author_username,
           t.author_name,
           ${authorIdSelect},
           t.text,
           t.created_at,
           t.fetched_at,
           t.has_media,
           t.details_json,
           ts.status,
           ts.updated_at AS status_updated_at,
           te.error_type,
           te.details_json AS error_json,
           te.retry_count,
           te.updated_at AS error_updated_at
         FROM liked_tweets lt
         LEFT JOIN tweets t ON t.tweet_id = lt.tweet_id
         LEFT JOIN tweet_status ts ON ts.tweet_id = lt.tweet_id
         LEFT JOIN tweet_errors te ON te.tweet_id = lt.tweet_id
         WHERE lt.tweet_id = ?
         UNION ALL
         SELECT
           NULL, NULL, NULL, NULL,
           t.tweet_id,
           t.author_username,
           t.author_name,
           ${authorIdSelect},
           t.text,
           t.created_at,
           t.fetched_at,
           t.has_media,
           t.details_json,
           ts.status,
           ts.updated_at,
           te.error_type,
           te.details_json,
           te.retry_count,
           te.updated_at
         FROM tweets t
         LEFT JOIN tweet_status ts ON ts.tweet_id = t.tweet_id
         LEFT JOIN tweet_errors te ON te.tweet_id = t.tweet_id
         WHERE t.tweet_id = ?
           AND NOT EXISTS (SELECT 1 FROM liked_tweets lt2 WHERE lt2.tweet_id = t.tweet_id)
         LIMIT 1`
      )
      .get(id, id);

    if (!row) return null;

    let record = null;
    if (row.details_json) {
      try {
        record = JSON.parse(row.details_json);
      } catch {
        record = null;
      }
    }
    let errorDetails = null;
    if (row.error_json) {
      try {
        errorDetails = JSON.parse(row.error_json);
      } catch {
        errorDetails = { raw: row.error_json };
      }
    }

    const mediaItems = db
      .prepare(
        `SELECT id, position, media_type, remote_url, local_filename, download_status
         FROM media_items WHERE tweet_id = ? ORDER BY position ASC`
      )
      .all(id)
      .map((m) => ({
        ...m,
        guessed_filename: m.local_filename || filenameFromUrl(m.remote_url),
      }));

    const failures = db
      .prepare(
        `SELECT filename, reason, updated_at FROM media_download_failures WHERE tweet_id = ? ORDER BY filename`
      )
      .all(id);

    let profileImageUrl = extractProfileImageUrl(record && record.author);
    if (!profileImageUrl && hasUsers && row.author_username) {
      const user = db
        .prepare('SELECT profile_image_url FROM users WHERE username = ?')
        .get(row.author_username);
      profileImageUrl = user?.profile_image_url || null;
    }

    return {
      tweet_id: row.tweet_id || row.liked_id || id,
      sort_order: row.sort_order,
      liked_source: row.liked_source,
      added_at: row.added_at,
      author_username: row.author_username,
      author_name: row.author_name,
      author_id: hasAuthorId
        ? row.author_id || extractAuthorId(record && record.author)
        : extractAuthorId(record && record.author),
      profile_image_url: profileImageUrl,
      text: row.text,
      created_at: row.created_at,
      fetched_at: row.fetched_at,
      has_media: row.has_media,
      status: row.status,
      status_updated_at: row.status_updated_at,
      error_type: row.error_type,
      retry_count: row.retry_count,
      error_updated_at: row.error_updated_at,
      error_details: errorDetails,
      record,
      author: record && record.author ? record.author : null,
      media_items: mediaItems,
      media_failures: failures,
      follow_ready: followReady,
      ...relationFlags(
        hasAuthorId
          ? row.author_id || extractAuthorId(record && record.author)
          : extractAuthorId(record && record.author)
      ),
    };
  }

  function listMedia(filters = {}) {
    const limit = clampInt(filters.limit, 60, 1, LIST_LIMIT_MAX);
    const offset = clampInt(filters.offset, 0, 0, 1_000_000);
    const where = [];
    const params = [];

    if (filters.mediaType) {
      where.push('m.media_type = ?');
      params.push(String(filters.mediaType));
    }
    if (filters.author) {
      where.push('t.author_username = ?');
      params.push(String(filters.author));
    }
    const follow = String(filters.following || '');
    if (followReady && follow) {
      if (follow === '1' || follow === 'following') {
        where.push(
          `EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id)`
        );
      } else if (follow === '0' || follow === 'not_following') {
        where.push(`t.author_id IS NOT NULL`);
        where.push(
          `NOT EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id)`
        );
      } else if (follow === 'unknown') {
        where.push(`t.author_id IS NULL`);
      }
    }
    const q = String(filters.q || '').trim();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean).slice(0, 8);
      for (const token of tokens) {
        where.push(`(
          m.tweet_id LIKE ? ESCAPE '\\'
          OR IFNULL(t.author_username, '') LIKE ? ESCAPE '\\'
          OR IFNULL(t.text, '') LIKE ? ESCAPE '\\'
          OR IFNULL(m.local_filename, '') LIKE ? ESCAPE '\\'
        )`);
        const like = `%${escapeLike(token)}%`;
        params.push(like, like, like, like);
      }
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const fromSql = `
      FROM media_items m
      JOIN tweets t ON t.tweet_id = m.tweet_id
      LEFT JOIN tweet_status ts ON ts.tweet_id = m.tweet_id
      LEFT JOIN liked_tweets lt ON lt.tweet_id = m.tweet_id
      ${whereSql}
    `;
    const authorIdCol = hasAuthorId ? 't.author_id' : 'NULL AS author_id';
    const followingCol = followReady
      ? `(CASE
           WHEN t.author_id IS NULL THEN NULL
           WHEN EXISTS (SELECT 1 FROM archive_following af WHERE af.account_id = t.author_id) THEN 1
           ELSE 0
         END) AS is_following`
      : 'NULL AS is_following';
    const total = db.prepare(`SELECT COUNT(*) AS c ${fromSql}`).get(...params).c;
    const items = db
      .prepare(
        `SELECT
           m.id,
           m.tweet_id,
           m.position,
           m.media_type,
           m.remote_url,
           m.local_filename,
           m.download_status,
           t.author_username,
           t.author_name,
           ${authorIdCol},
           ${followingCol},
           t.text,
           t.created_at,
           t.favorite_count,
           t.retweet_count,
           t.reply_count,
           t.view_count,
           ts.status
         ${fromSql}
         ORDER BY ${orderClause(filters.sort, { idAlias: 'm', extra: ', m.position ASC' })}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset)
      .map((row) => ({
        ...row,
        guessed_filename: row.local_filename || filenameFromUrl(row.remote_url),
      }));

    return { total, limit, offset, items, follow_ready: followReady };
  }

  function listErrors(filters = {}) {
    const limit = clampInt(filters.limit, 50, 1, LIST_LIMIT_MAX);
    const offset = clampInt(filters.offset, 0, 0, 1_000_000);
    const where = [];
    const params = [];
    if (filters.errorType) {
      where.push('te.error_type = ?');
      params.push(String(filters.errorType));
    }
    const q = String(filters.q || '').trim();
    if (q) {
      const like = `%${escapeLike(q)}%`;
      where.push(`(
        te.tweet_id LIKE ? ESCAPE '\\'
        OR IFNULL(te.error_type, '') LIKE ? ESCAPE '\\'
        OR IFNULL(te.details_json, '') LIKE ? ESCAPE '\\'
        OR IFNULL(t.author_username, '') LIKE ? ESCAPE '\\'
        OR IFNULL(t.text, '') LIKE ? ESCAPE '\\'
      )`);
      params.push(like, like, like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const fromSql = `
      FROM tweet_errors te
      LEFT JOIN tweets t ON t.tweet_id = te.tweet_id
      LEFT JOIN tweet_status ts ON ts.tweet_id = te.tweet_id
      ${whereSql}
    `;
    const total = db.prepare(`SELECT COUNT(*) AS c ${fromSql}`).get(...params).c;
    const items = db
      .prepare(
        `SELECT
           te.tweet_id,
           te.error_type,
           te.details_json,
           te.retry_count,
           te.updated_at,
           t.author_username,
           t.author_name,
           t.text,
           ts.status
         ${fromSql}
         ORDER BY te.updated_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset)
      .map((row) => {
        let details = null;
        if (row.details_json) {
          try {
            details = JSON.parse(row.details_json);
          } catch {
            details = { raw: row.details_json };
          }
        }
        const { details_json, ...rest } = row;
        return { ...rest, details };
      });
    return { total, limit, offset, items };
  }

  function listTables() {
    return stmtTables.all().map((t) => {
      const cols = db.prepare(`PRAGMA table_info(${quoteIdent(t.name)})`).all();
      const countRow = db.prepare(`SELECT COUNT(*) AS c FROM ${quoteIdent(t.name)}`).get();
      return {
        name: t.name,
        type: t.type,
        rows: countRow.c,
        columns: cols.map((c) => ({
          name: c.name,
          type: c.type,
          pk: c.pk,
          notnull: c.notnull,
        })),
      };
    });
  }

  function browseTable(name, { offset = 0, limit = 50, q = '' } = {}) {
    const tables = new Set(stmtTables.all().map((t) => t.name));
    if (!tables.has(name)) throw new Error(`テーブルが見つかりません: ${name}`);
    const ident = quoteIdent(name);
    const lim = clampInt(limit, 50, 1, TABLE_ROW_MAX);
    const off = clampInt(offset, 0, 0, 1_000_000);
    const cols = db.prepare(`PRAGMA table_info(${ident})`).all();
    const query = String(q || '').trim();
    let whereSql = '';
    const params = [];
    if (query) {
      const textCols = cols.filter((c) => /TEXT|CHAR|CLOB/i.test(c.type || 'TEXT') || !c.type);
      if (textCols.length) {
        const like = `%${escapeLike(query)}%`;
        whereSql = `WHERE ${textCols.map((c) => `${quoteIdent(c.name)} LIKE ? ESCAPE '\\'`).join(' OR ')}`;
        for (let i = 0; i < textCols.length; i++) params.push(like);
      }
    }
    const total = db.prepare(`SELECT COUNT(*) AS c FROM ${ident} ${whereSql}`).get(...params).c;
    const rows = db
      .prepare(`SELECT * FROM ${ident} ${whereSql} LIMIT ? OFFSET ?`)
      .all(...params, lim, off);
    return {
      name,
      columns: cols.map((c) => c.name),
      total,
      limit: lim,
      offset: off,
      rows,
    };
  }

  function runSelect(sql) {
    const safe = assertReadOnlySql(sql);
    const stmt = db.prepare(safe);
    if (stmt.reader === false) {
      throw new Error('読み取り専用のため実行できません');
    }
    const rows = stmt.all();
    if (rows.length > SQL_ROW_MAX) {
      return {
        truncated: true,
        columns: rows[0] ? Object.keys(rows[0]) : [],
        rows: rows.slice(0, SQL_ROW_MAX),
        total: rows.length,
      };
    }
    return {
      truncated: false,
      columns: rows[0] ? Object.keys(rows[0]) : [],
      rows,
      total: rows.length,
    };
  }

  const LIKE_MS = TWEET_MS;
  const LIKE_DT = TWEET_DT;
  const LIKE_DAY = TWEET_DAY;
  const LIKE_MONTH = `strftime('%Y-%m', ${LIKE_DT})`;
  const LIKE_WEEK = `strftime('%Y-W%W', ${LIKE_DT})`;
  const LIKE_YEAR = `strftime('%Y', ${LIKE_DT})`;
  const LIKE_HOUR = `CAST(strftime('%H', ${LIKE_DT}) AS INTEGER)`;
  const LIKE_DOW = `CAST(strftime('%w', ${LIKE_DT}) AS INTEGER)`;

  function longestDailyStreak(dailyRows) {
    if (!dailyRows.length) return 0;
    const dates = dailyRows.map((r) => r.d).sort();
    let max = 1;
    let cur = 1;
    for (let i = 1; i < dates.length; i++) {
      const prev = Date.parse(`${dates[i - 1]}T00:00:00+09:00`);
      const curr = Date.parse(`${dates[i]}T00:00:00+09:00`);
      const diff = Math.round((curr - prev) / 86_400_000);
      if (diff === 1) cur += 1;
      else cur = 1;
      if (cur > max) max = cur;
    }
    return max;
  }

  function normalizeDashboardDate(value) {
    const s = String(value || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  }

  function buildDashboardDateFilter(from, to) {
    let start = normalizeDashboardDate(from);
    let end = normalizeDashboardDate(to);
    if (start && end && start > end) {
      const tmp = start;
      start = end;
      end = tmp;
    }
    const clauses = [];
    const params = [];
    if (start) {
      clauses.push(`${LIKE_DAY} >= ?`);
      params.push(start);
    }
    if (end) {
      clauses.push(`${LIKE_DAY} <= ?`);
      params.push(end);
    }
    return { from: start, to: end, clauses, params, sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '' };
  }

  function dashboardWhere(dateFilter, extraClauses = [], extraParams = []) {
    const clauses = [...extraClauses, ...dateFilter.clauses];
    const params = [...extraParams, ...dateFilter.params];
    return {
      sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
      params,
    };
  }

  function computeDashboard(opts = {}) {
    const dateFilter = buildDashboardDateFilter(opts.from, opts.to);
    const fromDay = dateFilter.from;
    const toDay = dateFilter.to;

    const sqlPrefilterActive = hasRealSnowflakeIds && !!(fromDay || toDay);
    const prefilterClauses = [];
    const prefilterParams = [];
    if (sqlPrefilterActive) {
      if (fromDay) {
        const b = snowflakeBoundsForJstDay(fromDay);
        if (b) {
          prefilterClauses.push(`CAST(lt.tweet_id AS INTEGER) >= ?`);
          prefilterParams.push(b[0]);
        }
      }
      if (toDay) {
        const b = snowflakeBoundsForJstDay(toDay);
        if (b) {
          prefilterClauses.push(`CAST(lt.tweet_id AS INTEGER) <= ?`);
          prefilterParams.push(b[1]);
        }
      }
    }
    const prefilterSql = prefilterClauses.length ? `WHERE ${prefilterClauses.join(' AND ')}` : '';

    let followingSet = null;
    if (followReady) {
      followingSet = new Set();
      for (const r of db.prepare(`SELECT account_id FROM archive_following`).all()) {
        if (r.account_id != null) followingSet.add(String(r.account_id));
      }
    }

    const authorIdSelect = hasAuthorId ? 't.author_id' : 'NULL AS author_id';
    const stmt = db.prepare(`
      SELECT lt.tweet_id AS tweet_id,
             t.author_username AS author_username,
             t.author_name AS author_name,
             ${authorIdSelect},
             t.has_media AS has_media
      FROM liked_tweets lt
      LEFT JOIN tweets t ON t.tweet_id = lt.tweet_id
      ${prefilterSql}
    `);

    let total = 0;
    let globalFirst = null;
    let globalLast = null;
    let filteredFirst = null;
    let filteredLast = null;
    let withMedia = 0;
    let followingLikes = followReady ? 0 : null;
    const monthlyMap = new Map();
    const weeklyMap = new Map();
    const yearlyMap = new Map();
    const dailyMap = new Map();
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
    const hourCounts = new Array(24).fill(0);
    const authorMap = new Map();
    const yearInfoCache = new Map();
    const inc = (map, key) => map.set(key, (map.get(key) || 0) + 1);

    const rows = prefilterParams.length ? stmt.all(...prefilterParams) : stmt.all();
    for (const row of rows) {
      const idBig = castTweetIdToBigInt(row.tweet_id);
      if (idBig === null) continue;
      const ms = Number((idBig >> 22n) + TWITTER_EPOCH_BIG);
      const jstMs = ms + 32400000;
      const dayNumber = Math.floor(jstMs / 86400000);
      const hour = Math.floor((jstMs - dayNumber * 86400000) / 3600000);
      const dow = (((dayNumber + 4) % 7) + 7) % 7;
      const [year, monthNum, dayNum] = civilFromDays(dayNumber);
      const yearStr = String(year).padStart(4, '0');
      const dateStr = `${yearStr}-${monthNum < 10 ? '0' : ''}${monthNum}-${dayNum < 10 ? '0' : ''}${dayNum}`;
      if (!sqlPrefilterActive) {
        if (globalFirst === null || dateStr < globalFirst) globalFirst = dateStr;
        if (globalLast === null || dateStr > globalLast) globalLast = dateStr;
      }
      if (fromDay && dateStr < fromDay) continue;
      if (toDay && dateStr > toDay) continue;

      total += 1;
      if (filteredFirst === null || dateStr < filteredFirst) filteredFirst = dateStr;
      if (filteredLast === null || dateStr > filteredLast) filteredLast = dateStr;
      inc(monthlyMap, dateStr.slice(0, 7));
      inc(yearlyMap, yearStr);
      inc(dailyMap, dateStr);

      let yInfo = yearInfoCache.get(year);
      if (!yInfo) {
        const jan1Day = Math.floor(Date.UTC(year, 0, 1) / 86400000);
        const jan1Dow = (((jan1Day + 4) % 7) + 7) % 7;
        const jan1Mon = (jan1Dow + 6) % 7;
        yInfo = { jan1Day, firstMondayDoy: 1 + ((7 - jan1Mon) % 7) };
        yearInfoCache.set(year, yInfo);
      }
      const doy = dayNumber - yInfo.jan1Day + 1;
      const weekNum = doy < yInfo.firstMondayDoy ? 0 : 1 + Math.floor((doy - yInfo.firstMondayDoy) / 7);
      inc(weeklyMap, `${yearStr}-W${weekNum < 10 ? '0' : ''}${weekNum}`);

      weekdayCounts[dow] += 1;
      hourCounts[hour] += 1;
      if (row.has_media === 1) withMedia += 1;

      const username = row.author_username;
      if (username != null && String(username).replace(/^ +| +$/g, '') !== '') {
        let entry = authorMap.get(username);
        if (!entry) {
          entry = { username, name: row.author_name != null ? row.author_name : null, c: 0 };
          authorMap.set(username, entry);
        }
        if (
          row.author_name != null &&
          (entry.name == null || String(row.author_name) > String(entry.name))
        ) {
          entry.name = row.author_name;
        }
        entry.c += 1;
      }
      if (followingSet && row.author_id != null && followingSet.has(String(row.author_id))) {
        followingLikes += 1;
      }
    }

    const globalBounds = sqlPrefilterActive
      ? getDateBounds()
      : { first_date: globalFirst, last_date: globalLast };

    if (!total) {
      return {
        total_likes: 0,
        days_span: 0,
        daily_average: 0,
        unique_authors: 0,
        with_media: 0,
        with_media_pct: 0,
        first_date: null,
        last_date: null,
        bounds: globalBounds,
        period: { from: dateFilter.from, to: dateFilter.to },
        timezone: 'Asia/Tokyo',
        monthly: [],
        weekly: [],
        yearly: [],
        daily: [],
        by_weekday: [],
        by_hour: [],
        highlights: {},
        top_authors: [],
        media_types: [],
        following_likes: null,
      };
    }

    const bounds = { first_date: filteredFirst, last_date: filteredLast };
    const firstMs = Date.parse(`${bounds.first_date}T00:00:00+09:00`);
    const lastMs = Date.parse(`${bounds.last_date}T00:00:00+09:00`);
    const daysSpan = Math.max(1, Math.round((lastMs - firstMs) / 86_400_000) + 1);
    const dailyAverage = Math.round((total / daysSpan) * 10) / 10;
    const uniqueAuthors = authorMap.size;
    const withMediaPct = Math.round((withMedia / total) * 1000) / 10;
    const byKeyAsc = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    const monthly = [...monthlyMap.entries()].sort(byKeyAsc).map(([month, c]) => ({ month, c }));
    const weekly = [...weeklyMap.entries()].sort(byKeyAsc).map(([week, c]) => ({ week, c }));
    const yearly = [...yearlyMap.entries()].sort(byKeyAsc).map(([year, c]) => ({ year, c }));
    const daily = [...dailyMap.entries()].sort(byKeyAsc).map(([d, c]) => ({ d, c }));
    const byWeekday = weekdayCounts.map((c, dow) => ({ dow, c }));
    const byHour = hourCounts.map((c, hour) => ({ hour, c }));
    const topAuthors = [...authorMap.values()]
      .sort((a, b) => b.c - a.c || (a.username < b.username ? -1 : a.username > b.username ? 1 : 0))
      .slice(0, 12)
      .map((e) => ({ username: e.username, name: e.name, c: e.c }));

    let mediaTypes;
    if (dateFilter.sql) {
      const mediaClauses = [];
      const mediaParams = [];
      if (hasRealSnowflakeIds) {
        if (fromDay) {
          const b = snowflakeBoundsForJstDay(fromDay);
          if (b) {
            mediaClauses.push(`CAST(lt.tweet_id AS INTEGER) >= ?`);
            mediaParams.push(b[0]);
          }
        }
        if (toDay) {
          const b = snowflakeBoundsForJstDay(toDay);
          if (b) {
            mediaClauses.push(`CAST(lt.tweet_id AS INTEGER) <= ?`);
            mediaParams.push(b[1]);
          }
        }
      }
      mediaClauses.push(...dateFilter.clauses);
      mediaParams.push(...dateFilter.params);
      mediaTypes = db
        .prepare(
          `SELECT COALESCE(mi.media_type, 'unknown') AS media_type, COUNT(*) AS c
           FROM media_items mi
           INNER JOIN liked_tweets lt ON lt.tweet_id = mi.tweet_id
           WHERE ${mediaClauses.join(' AND ')}
           GROUP BY media_type
           ORDER BY c DESC`
        )
        .all(...mediaParams);
    } else {
      mediaTypes = stmtMediaTypes.all();
    }

    const busiest = daily.reduce((best, row) => (row.c > (best?.c || 0) ? row : best), null);
    const weekdayLabels = ['日', '月', '火', '水', '木', '金', '土'];
    const weekdayTotal = byWeekday.reduce((s, r) => s + r.c, 0);
    const favWeekday = byWeekday.reduce(
      (best, row) => (row.c > (best?.c || 0) ? row : best),
      null
    );
    const peakMonth = monthly.reduce((best, row) => (row.c > (best?.c || 0) ? row : best), null);
    const hourPeak = byHour.reduce((best, row) => (row.c > (best?.c || 0) ? row : best), null);

    const weekend = byWeekday
      .filter((r) => r.dow === 0 || r.dow === 6)
      .reduce((s, r) => s + r.c, 0);
    const weekendPct = weekdayTotal ? Math.round((weekend / weekdayTotal) * 1000) / 10 : 0;

    return {
      total_likes: total,
      days_span: daysSpan,
      daily_average: dailyAverage,
      unique_authors: uniqueAuthors,
      with_media: withMedia,
      with_media_pct: withMediaPct,
      first_date: bounds.first_date,
      last_date: bounds.last_date,
      bounds: globalBounds,
      period: { from: dateFilter.from, to: dateFilter.to },
      timezone: 'Asia/Tokyo',
      monthly,
      weekly,
      yearly,
      daily,
      by_weekday: byWeekday.map((r) => ({
        dow: r.dow,
        label: weekdayLabels[r.dow] || String(r.dow),
        count: r.c,
        pct: weekdayTotal ? Math.round((r.c / weekdayTotal) * 1000) / 10 : 0,
      })),
      by_hour: byHour,
      highlights: {
        longest_streak_days: longestDailyStreak(daily),
        busiest_day: busiest ? { date: busiest.d, count: busiest.c } : null,
        favorite_weekday: favWeekday
          ? {
              dow: favWeekday.dow,
              label: weekdayLabels[favWeekday.dow] || String(favWeekday.dow),
              pct: weekdayTotal ? Math.round((favWeekday.c / weekdayTotal) * 1000) / 10 : 0,
            }
          : null,
        peak_month: peakMonth ? { month: peakMonth.month, count: peakMonth.c } : null,
        peak_hour: hourPeak != null ? { hour: hourPeak.hour, count: hourPeak.c } : null,
        weekend_pct: weekendPct,
        top_author: topAuthors[0]
          ? {
              username: topAuthors[0].username,
              name: topAuthors[0].name,
              count: topAuthors[0].c,
            }
          : null,
      },
      top_authors: topAuthors,
      media_types: mediaTypes,
      following_likes: followingLikes,
    };
  }

  function getDashboard(opts = {}) {
    let start = normalizeDashboardDate(opts?.from);
    let end = normalizeDashboardDate(opts?.to);
    if (start && end && start > end) {
      const tmp = start;
      start = end;
      end = tmp;
    }
    const key = `${start || ''}|${end || ''}`;
    if (isReadOnly) {
      const hit = dashboardCache.get(key);
      if (hit !== undefined) {
        dashboardCache.delete(key);
        dashboardCache.set(key, hit);
        return hit;
      }
    }
    const result = computeDashboard(opts || {});
    if (isReadOnly) {
      dashboardCache.set(key, result);
      while (dashboardCache.size > 20) {
        const oldest = dashboardCache.keys().next().value;
        dashboardCache.delete(oldest);
      }
    }
    return result;
  }

  function getFollowGraphNetwork(opts = {}) {
    if (!tableExists(db, 'follow_graph_targets') || !tableExists(db, 'follow_graph_known_followers')) {
      return {
        ready: false,
        mutual: true,
        include_directed: false,
        self: null,
        fallback: false,
        truncated: false,
        nodes: [],
        edges: [],
        stats: {
          targets: 0,
          done: 0,
          pending: 0,
          directed_edges: 0,
          mutual_edges: 0,
          shown_nodes: 0,
          shown_edges: 0,
        },
      };
    }
    return createFollowGraphRepo(() => db).network(opts);
  }

  function getAdjacentTweetDate(filters = {}, date, dir) {
    const day = normalizeDashboardDate(date);
    if (!day) return null;
    const direction = dir === 'next' || dir === 'newer' ? 'next' : 'prev';
    const { where, params } = buildTweetWhere({ ...filters, date: undefined });
    const clauses = [...where];
    const adjacentParams = [...params];
    if (hasRealSnowflakeIds) {
      const bounds = snowflakeBoundsForJstDay(day);
      if (bounds) {
        if (direction === 'next') {
          clauses.push(`CAST(lt.tweet_id AS INTEGER) >= ?`);
          adjacentParams.push(bounds[0]);
        } else {
          clauses.push(`CAST(lt.tweet_id AS INTEGER) <= ?`);
          adjacentParams.push(bounds[1]);
        }
      }
    }
    clauses.push(`${POST_DAY} ${direction === 'next' ? '>' : '<'} ?`);
    adjacentParams.push(day);
    const whereSql = `WHERE ${clauses.join(' AND ')}`;
    const status = filters.status || '';
    const needStatus =
      status === 'pending' ||
      status === 'successful' ||
      status === 'failed' ||
      status === 'no_media';
    const needErrors = status === 'error';
    const fromSql = tweetFromSql(whereSql, {
      includeTweets: true,
      includeUsers: false,
      includeStatus: needStatus,
      includeErrors: needErrors,
    });
    const order = direction === 'next' ? 'ASC' : 'DESC';
    const row = db.prepare(`SELECT ${POST_DAY} AS d ${fromSql} ORDER BY d ${order} LIMIT 1`).get(
      ...adjacentParams
    );
    return row?.d || null;
  }

  return {
    getStats,
    getDashboard,
    archiveCounts,
    getDateBounds,
    getArchiveMeta,
    listAuthors,
    getAuthor,
    listTweets,
    getAdjacentTweetDate,
    getTweet,
    listMedia,
    listErrors,
    listTables,
    browseTable,
    runSelect,
    followReady,
    getFollowGraphNetwork,
  };
}

function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`不正な識別子です: ${name}`);
  }
  return `"${name}"`;
}

module.exports = {
  createViewerQueries,
  clampInt,
  escapeLike,
  LIST_LIMIT_MAX,
  SQL_ROW_MAX,
};
