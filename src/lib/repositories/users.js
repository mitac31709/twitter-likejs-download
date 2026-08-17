'use strict';

const { getDb } = require('../db');
const { extractAuthorId, extractProfileImageUrl } = require('../author-id');

const PROFILE_IMAGE_SQL = `COALESCE(
  json_extract(details_json, '$.author.profileImageUrl'),
  json_extract(details_json, '$.author.profile_image_url'),
  json_extract(details_json, '$.author.profileImageURL')
)`;

function normalizeUsername(username) {
  if (username == null) return '';
  const uname = String(username);
  return uname.trim() ? uname : '';
}

function rebuildUsers(conn) {
  const now = new Date().toISOString();
  conn.exec('DELETE FROM users');
  conn
    .prepare(
      `INSERT INTO users (
         username, name, author_id, profile_image_url,
         tweet_count, with_media, oldest_tweet_id, newest_tweet_id, updated_at
       )
       SELECT
         author_username,
         MAX(author_name),
         MAX(author_id),
         MAX(${PROFILE_IMAGE_SQL}),
         COUNT(*),
         SUM(CASE WHEN has_media = 1 THEN 1 ELSE 0 END),
         CAST(MIN(CAST(tweet_id AS INTEGER)) AS TEXT),
         CAST(MAX(CAST(tweet_id AS INTEGER)) AS TEXT),
         ?
       FROM tweets
       WHERE author_username IS NOT NULL AND trim(author_username) != ''
       GROUP BY author_username`
    )
    .run(now);
}

function refreshUser(conn, username, extras = {}) {
  const uname = normalizeUsername(username);
  if (!uname) return;

  const stats = conn
    .prepare(
      `SELECT
         COUNT(*) AS tweet_count,
         SUM(CASE WHEN has_media = 1 THEN 1 ELSE 0 END) AS with_media,
         MAX(author_name) AS name,
         MAX(author_id) AS author_id,
         CAST(MIN(CAST(tweet_id AS INTEGER)) AS TEXT) AS oldest_tweet_id,
         CAST(MAX(CAST(tweet_id AS INTEGER)) AS TEXT) AS newest_tweet_id
       FROM tweets
       WHERE author_username = ?`
    )
    .get(uname);

  if (!stats || !stats.tweet_count) {
    conn.prepare('DELETE FROM users WHERE username = ?').run(uname);
    return;
  }

  const now = new Date().toISOString();
  const name = extras.name || stats.name || uname;
  const authorId = extras.authorId || stats.author_id || null;
  const profileImageUrl = extras.profileImageUrl || null;

  conn
    .prepare(
      `INSERT INTO users (
         username, name, author_id, profile_image_url,
         tweet_count, with_media, oldest_tweet_id, newest_tweet_id, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET
         name = COALESCE(excluded.name, users.name),
         author_id = COALESCE(excluded.author_id, users.author_id),
         profile_image_url = COALESCE(excluded.profile_image_url, users.profile_image_url),
         tweet_count = excluded.tweet_count,
         with_media = excluded.with_media,
         oldest_tweet_id = excluded.oldest_tweet_id,
         newest_tweet_id = excluded.newest_tweet_id,
         updated_at = excluded.updated_at`
    )
    .run(
      uname,
      name,
      authorId,
      profileImageUrl,
      stats.tweet_count,
      stats.with_media || 0,
      stats.oldest_tweet_id,
      stats.newest_tweet_id,
      now
    );
}

function extrasFromAuthor(author) {
  if (!author || typeof author !== 'object') return {};
  return {
    name: author.name || author.username || null,
    authorId: extractAuthorId(author),
    profileImageUrl: extractProfileImageUrl(author),
  };
}

function createUsersRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  return {
    rebuild: () => rebuildUsers(db()),
    refreshUser: (username, extras) => refreshUser(db(), username, extras),
    get: (username) => {
      const uname = normalizeUsername(username);
      if (!uname) return null;
      return db().prepare('SELECT * FROM users WHERE username = ?').get(uname) || null;
    },
  };
}

module.exports = {
  ...createUsersRepo(),
  createUsersRepo,
  rebuildUsers,
  refreshUser,
  extrasFromAuthor,
  PROFILE_IMAGE_SQL,
};
