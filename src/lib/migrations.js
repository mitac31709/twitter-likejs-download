'use strict';

const SCHEMA_VERSION = 1;

const DDL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS liked_tweets (
  tweet_id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  source TEXT,
  added_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_liked_tweets_sort ON liked_tweets(sort_order);

CREATE TABLE IF NOT EXISTS tweet_status (
  tweet_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tweet_status_status ON tweet_status(status);

CREATE TABLE IF NOT EXISTS tweet_errors (
  tweet_id TEXT PRIMARY KEY,
  error_type TEXT,
  details_json TEXT,
  retry_count INTEGER DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS tweets (
  tweet_id TEXT PRIMARY KEY,
  author_username TEXT,
  author_name TEXT,
  text TEXT,
  created_at TEXT,
  fetched_at TEXT,
  has_media INTEGER DEFAULT 0,
  details_json TEXT
);

CREATE TABLE IF NOT EXISTS media_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tweet_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  media_type TEXT,
  remote_url TEXT,
  local_filename TEXT,
  download_status TEXT DEFAULT 'pending',
  FOREIGN KEY (tweet_id) REFERENCES tweets(tweet_id)
);

CREATE INDEX IF NOT EXISTS idx_media_items_tweet ON media_items(tweet_id);

CREATE TABLE IF NOT EXISTS media_download_failures (
  tweet_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  reason TEXT,
  updated_at TEXT,
  PRIMARY KEY (tweet_id, filename)
);

CREATE TABLE IF NOT EXISTS likes_checkpoint (
  key TEXT PRIMARY KEY,
  value_json TEXT,
  updated_at TEXT
);
`;

function runMigrations(db) {
  db.exec(DDL);
  const row = db.prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1').get();
  if (!row) {
    db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(SCHEMA_VERSION);
  }
}

module.exports = {
  SCHEMA_VERSION,
  runMigrations,
};
