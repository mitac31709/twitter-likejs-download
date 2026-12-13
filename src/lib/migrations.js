'use strict';

const SCHEMA_VERSION = 8;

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

function currentVersion(db) {
  try {
    const row = db.prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1').get();
    return row ? Number(row.version) : 0;
  } catch {
    return 0;
  }
}

function tableHasColumn(db, table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === column);
}

function migrateToV2(db) {
  if (!tableHasColumn(db, 'tweets', 'author_id')) {
    db.exec('ALTER TABLE tweets ADD COLUMN author_id TEXT');
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tweets_author_username ON tweets(author_username);
    CREATE INDEX IF NOT EXISTS idx_tweets_author_id ON tweets(author_id);
    CREATE TABLE IF NOT EXISTS archive_following (
      account_id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS archive_followers (
      account_id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS archive_blocks (
      account_id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS archive_mutes (
      account_id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS archive_meta (
      key TEXT PRIMARY KEY,
      value_json TEXT,
      updated_at TEXT
    );
  `);
}

function ensureV3Schema(db) {
  const cols = [
    ['favorite_count', 'INTEGER'],
    ['retweet_count', 'INTEGER'],
    ['reply_count', 'INTEGER'],
    ['view_count', 'INTEGER'],
  ];
  for (const [name, type] of cols) {
    if (!tableHasColumn(db, 'tweets', name)) {
      db.exec(`ALTER TABLE tweets ADD COLUMN ${name} ${type}`);
    }
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tweets_favorite_count ON tweets(favorite_count);
    CREATE INDEX IF NOT EXISTS idx_tweets_retweet_count ON tweets(retweet_count);
    CREATE INDEX IF NOT EXISTS idx_tweets_reply_count ON tweets(reply_count);
    CREATE INDEX IF NOT EXISTS idx_tweets_view_count ON tweets(view_count);
  `);
}

function backfillV3Counts(db) {
  db.exec(`
    UPDATE tweets SET
      favorite_count = CAST(json_extract(details_json, '$.statistics.favoriteCount') AS INTEGER),
      retweet_count = CAST(json_extract(details_json, '$.statistics.retweetCount') AS INTEGER),
      reply_count = CAST(json_extract(details_json, '$.statistics.replieCount') AS INTEGER),
      view_count = CAST(json_extract(details_json, '$.statistics.viewCount') AS INTEGER)
    WHERE details_json IS NOT NULL
      AND (
        favorite_count IS NULL
        OR retweet_count IS NULL
        OR reply_count IS NULL
        OR view_count IS NULL
      );
  `);
}

function migrateToV3(db) {
  ensureV3Schema(db);
  backfillV3Counts(db);
}

function migrateToV4(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS follow_graph_targets (
      account_id TEXT PRIMARY KEY,
      username TEXT,
      name TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      cursor TEXT,
      page_count INTEGER NOT NULL DEFAULT 0,
      known_count INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      fetched_at TEXT,
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_follow_graph_targets_status ON follow_graph_targets(status);
    CREATE INDEX IF NOT EXISTS idx_follow_graph_targets_known ON follow_graph_targets(known_count DESC);
    CREATE TABLE IF NOT EXISTS follow_graph_known_followers (
      target_id TEXT NOT NULL,
      follower_id TEXT NOT NULL,
      follower_username TEXT,
      follower_name TEXT,
      PRIMARY KEY (target_id, follower_id)
    );
    CREATE INDEX IF NOT EXISTS idx_follow_graph_followers_follower
      ON follow_graph_known_followers(follower_id);
  `);
}

function migrateToV5(db) {
  if (!tableHasColumn(db, 'follow_graph_targets', 'profile_image_url')) {
    db.exec('ALTER TABLE follow_graph_targets ADD COLUMN profile_image_url TEXT');
  }
  if (!tableHasColumn(db, 'follow_graph_known_followers', 'follower_profile_image_url')) {
    db.exec('ALTER TABLE follow_graph_known_followers ADD COLUMN follower_profile_image_url TEXT');
  }
}

function migrateToV6(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY,
      name TEXT,
      author_id TEXT,
      profile_image_url TEXT,
      tweet_count INTEGER NOT NULL DEFAULT 0,
      with_media INTEGER NOT NULL DEFAULT 0,
      oldest_tweet_id TEXT,
      newest_tweet_id TEXT,
      updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_tweet_count ON users(tweet_count DESC, username ASC);
    CREATE INDEX IF NOT EXISTS idx_users_author_id ON users(author_id);
  `);
}

/**
 * insertLikedTweets は一時期、新しい順の配列を歩きながら sort_order を減らしていた。
 * そのバッチは browse（sort_order 昇順）で逆に出る。
 * 一括取り込みは sort_order 0 以上なので触らない。前置されたバッチだけ、同じ added_at 内で番号を反転する。
 */
function repairReversedPrependedLikes(db) {
  const groups = db
    .prepare(
      `SELECT source, added_at, MIN(sort_order) AS min_o, MAX(sort_order) AS max_o
       FROM liked_tweets
       GROUP BY source, added_at
       HAVING MAX(sort_order) < 0`
    )
    .all();
  const update = db.prepare(
    `UPDATE liked_tweets
     SET sort_order = ? - sort_order
     WHERE source IS ? AND added_at IS ?`
  );
  const tx = db.transaction(() => {
    for (const g of groups) {
      update.run(g.min_o + g.max_o, g.source, g.added_at);
    }
  });
  tx();
  return groups.length;
}

function migrateToV7(db) {
  repairReversedPrependedLikes(db);
}

function migrateToV8(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tweets_has_media ON tweets(has_media) WHERE has_media = 1;
    CREATE INDEX IF NOT EXISTS idx_media_items_type ON media_items(media_type);
    CREATE INDEX IF NOT EXISTS idx_liked_tweets_id_int ON liked_tweets(CAST(tweet_id AS INTEGER));
    CREATE INDEX IF NOT EXISTS idx_tweets_id_int ON tweets(CAST(tweet_id AS INTEGER));
    CREATE INDEX IF NOT EXISTS idx_media_items_id_int ON media_items(CAST(tweet_id AS INTEGER), position);
  `);
}

function runMigrations(db) {
  db.exec(DDL);
  let version = currentVersion(db);
  if (!version) {
    db.prepare('INSERT INTO schema_migrations (version) VALUES (1)').run();
    version = 1;
  }
  if (version < 2) {
    migrateToV2(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (2)').run();
    version = 2;
  } else {
    // Idempotent ensure for DBs that already claim v2 but were partially migrated.
    migrateToV2(db);
  }
  if (version < 3) {
    migrateToV3(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (3)').run();
    version = 3;
  } else {
    // Schema/index ensure only: the expensive full-table backfill (json_extract
    // over every tweet) must not re-run on every open once version >= 3.
    ensureV3Schema(db);
  }
  if (version < 4) {
    migrateToV4(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (4)').run();
    version = 4;
  } else {
    migrateToV4(db);
  }
  if (version < 5) {
    migrateToV5(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (5)').run();
    version = 5;
  } else {
    migrateToV5(db);
  }
  if (version < 6) {
    migrateToV6(db);
    require('./repositories/users').rebuildUsers(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (6)').run();
    version = 6;
  } else {
    migrateToV6(db);
  }
  if (version < 7) {
    migrateToV7(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (7)').run();
    version = 7;
  }
  if (version < 8) {
    migrateToV8(db);
    db.prepare('INSERT OR REPLACE INTO schema_migrations (version) VALUES (8)').run();
    version = 8;
  } else {
    // Idempotent ensure only (CREATE INDEX IF NOT EXISTS is a cheap no-op when present).
    migrateToV8(db);
  }
}

module.exports = {
  SCHEMA_VERSION,
  runMigrations,
  repairReversedPrependedLikes,
};
