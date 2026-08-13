'use strict';

const { assertReadOnlySql } = require('./sql-guard');
const { filenameFromUrl } = require('./files');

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

function createViewerQueries(db) {
  const stmtStats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM liked_tweets) AS liked,
      (SELECT COUNT(*) FROM tweets) AS tweets,
      (SELECT COUNT(*) FROM tweets WHERE has_media = 1) AS with_media,
      (SELECT COUNT(*) FROM media_items) AS media_items,
      (SELECT COUNT(*) FROM tweet_errors) AS errors,
      (SELECT COUNT(DISTINCT author_username) FROM tweets WHERE author_username IS NOT NULL AND author_username != '') AS authors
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

  const stmtAuthors = db.prepare(`
    SELECT author_username AS username, MAX(author_name) AS name, COUNT(*) AS c
    FROM tweets
    WHERE author_username IS NOT NULL AND author_username != ''
    GROUP BY author_username
    ORDER BY c DESC, username ASC
    LIMIT ?
  `);

  const stmtAuthorSearch = db.prepare(`
    SELECT author_username AS username, MAX(author_name) AS name, COUNT(*) AS c
    FROM tweets
    WHERE author_username IS NOT NULL AND author_username != ''
      AND (author_username LIKE ? ESCAPE '\\' OR author_name LIKE ? ESCAPE '\\')
    GROUP BY author_username
    ORDER BY c DESC, username ASC
    LIMIT ?
  `);

  const stmtTables = db.prepare(`
    SELECT name, type
    FROM sqlite_master
    WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `);

  function getStats() {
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
    };
  }

  function listAuthors({ q = '', limit = 80 } = {}) {
    const lim = clampInt(limit, 80, 1, 400);
    const query = String(q || '').trim();
    if (!query) return stmtAuthors.all(lim);
    const like = `%${escapeLike(query)}%`;
    return stmtAuthorSearch.all(like, like, lim);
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

  /**
   * created_at は ISO と Twitter 旧形式 ("Tue May 29 06:02:21 +0000 2018") が混在し、
   * 文字列ソートでは時系列にならない。Snowflake の tweet_id が投稿時刻順。
   */
  function orderClause(sort, { idAlias = 'lt', extra = '' } = {}) {
    const byId = (dir) => `CAST(${idAlias}.tweet_id AS INTEGER) ${dir}${extra}`;
    switch (sort) {
      case 'newest':
        return byId('DESC');
      case 'oldest':
        return byId('ASC');
      case 'author':
        return `t.author_username COLLATE NOCASE ASC, ${byId('DESC')}`;
      case 'fetched':
        return `t.fetched_at DESC, ${byId('DESC')}`;
      default:
        return `IFNULL(lt.sort_order, 999999999) ASC${extra}`;
    }
  }

  function listTweets(filters = {}) {
    const limit = clampInt(filters.limit, 40, 1, LIST_LIMIT_MAX);
    const offset = clampInt(filters.offset, 0, 0, 1_000_000);
    const { where, params } = buildTweetWhere(filters);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const order = orderClause(filters.sort);

    const fromSql = `
      FROM liked_tweets lt
      LEFT JOIN tweets t ON t.tweet_id = lt.tweet_id
      LEFT JOIN tweet_status ts ON ts.tweet_id = lt.tweet_id
      LEFT JOIN tweet_errors te ON te.tweet_id = lt.tweet_id
      ${whereSql}
    `;

    const total = db.prepare(`SELECT COUNT(*) AS c ${fromSql}`).get(...params).c;
    const rows = db
      .prepare(
        `SELECT
           lt.tweet_id,
           lt.sort_order,
           t.author_username,
           t.author_name,
           t.text,
           t.created_at,
           t.fetched_at,
           t.has_media,
           ts.status,
           te.error_type,
           te.retry_count,
           (SELECT COUNT(*) FROM media_items m WHERE m.tweet_id = lt.tweet_id) AS media_count
         ${fromSql}
         ORDER BY ${order}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return { total, limit, offset, items: rows };
  }

  function getTweet(tweetId) {
    const id = String(tweetId);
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

    return {
      tweet_id: row.tweet_id || row.liked_id || id,
      sort_order: row.sort_order,
      liked_source: row.liked_source,
      added_at: row.added_at,
      author_username: row.author_username,
      author_name: row.author_name,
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
      media_items: mediaItems,
      media_failures: failures,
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
           t.text,
           t.created_at,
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

    return { total, limit, offset, items };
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

  return {
    getStats,
    listAuthors,
    listTweets,
    getTweet,
    listMedia,
    listErrors,
    listTables,
    browseTable,
    runSelect,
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
