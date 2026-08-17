'use strict';

const { getDb } = require('../db');
const { extractAuthorId } = require('../author-id');
const { refreshUser, extrasFromAuthor } = require('./users');

function toCount(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

function engagementCounts(record) {
  const s = record && record.statistics ? record.statistics : {};
  return {
    favorite_count: toCount(s.favoriteCount ?? s.likes),
    retweet_count: toCount(s.retweetCount ?? s.retweets),
    reply_count: toCount(s.replieCount ?? s.replyCount ?? s.replies),
    view_count: toCount(s.viewCount ?? s.views),
  };
}

function createTweetsRepo(dbFactory = getDb) {
  function db() {
    return typeof dbFactory === 'function' ? dbFactory() : dbFactory;
  }

  function saveTweetRecord(record) {
    const conn = db();
    const now = new Date().toISOString();
    const hasMedia = Array.isArray(record.media) && record.media.length > 0 ? 1 : 0;
    const authorId = extractAuthorId(record.author);
    const counts = engagementCounts(record);
    const username = record.author?.username || null;
    const tx = conn.transaction(() => {
      const prev = conn
        .prepare('SELECT author_username FROM tweets WHERE tweet_id = ?')
        .get(String(record.id));
      conn
        .prepare(
          `INSERT INTO tweets (
             tweet_id, author_username, author_name, author_id, text, created_at, fetched_at, has_media,
             favorite_count, retweet_count, reply_count, view_count, details_json
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tweet_id) DO UPDATE SET
             author_username = excluded.author_username,
             author_name = excluded.author_name,
             author_id = COALESCE(excluded.author_id, tweets.author_id),
             text = excluded.text,
             created_at = excluded.created_at,
             fetched_at = excluded.fetched_at,
             has_media = excluded.has_media,
             favorite_count = excluded.favorite_count,
             retweet_count = excluded.retweet_count,
             reply_count = excluded.reply_count,
             view_count = excluded.view_count,
             details_json = excluded.details_json`
        )
        .run(
          String(record.id),
          username,
          record.author?.name || record.author?.username || null,
          authorId,
          record.description || record.text || record.full_text || null,
          record.createdAt || null,
          now,
          hasMedia,
          counts.favorite_count,
          counts.retweet_count,
          counts.reply_count,
          counts.view_count,
          JSON.stringify(record)
        );

      conn.prepare('DELETE FROM media_items WHERE tweet_id = ?').run(String(record.id));
      const insertMedia = conn.prepare(
        `INSERT INTO media_items (tweet_id, position, media_type, remote_url, local_filename, download_status)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      if (Array.isArray(record.media)) {
        record.media.forEach((m, i) => {
          const url = m.image || (m.videos && m.videos[0]?.url) || m.expandedUrl || null;
          insertMedia.run(String(record.id), i, m.type || 'unknown', url, null, 'pending');
        });
      }

      refreshUser(conn, username, extrasFromAuthor(record.author));
      if (prev?.author_username && prev.author_username !== username) {
        refreshUser(conn, prev.author_username);
      }
    });
    tx();
  }

  function getTweetRecord(tweetId) {
    const row = db().prepare('SELECT details_json FROM tweets WHERE tweet_id = ?').get(String(tweetId));
    if (!row?.details_json) return null;
    try {
      return JSON.parse(row.details_json);
    } catch {
      return null;
    }
  }

  function hasTweetRecord(tweetId) {
    return !!db().prepare('SELECT 1 FROM tweets WHERE tweet_id = ?').get(String(tweetId));
  }

  function getMediaItems(tweetId) {
    return db()
      .prepare('SELECT * FROM media_items WHERE tweet_id = ? ORDER BY position ASC')
      .all(String(tweetId));
  }

  return {
    saveTweetRecord,
    getTweetRecord,
    hasTweetRecord,
    getMediaItems,
  };
}

module.exports = {
  ...createTweetsRepo(),
  createTweetsRepo,
  engagementCounts,
};
