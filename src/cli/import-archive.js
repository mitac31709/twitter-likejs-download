'use strict';

const fs = require('fs');
const path = require('path');
const { createAppContext } = require('../lib/app-context');
const paths = require('../lib/paths');
const {
  discoverArchiveDir,
  findArchiveDataDir,
  loadYtdAccountIds,
  loadYtdFirstObject,
} = require('../lib/archive-ytd');
const { extractAuthorIdFromDetailsJson } = require('../lib/author-id');

function replaceAccountIds(db, table, ids) {
  const del = db.prepare(`DELETE FROM ${table}`);
  const ins = db.prepare(`INSERT OR IGNORE INTO ${table} (account_id) VALUES (?)`);
  const tx = db.transaction((list) => {
    del.run();
    for (const id of list) ins.run(String(id));
  });
  tx(ids);
}

function setMeta(db, key, value) {
  db.prepare(
    `INSERT INTO archive_meta (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

function backfillAuthorIds(db) {
  const rows = db.prepare('SELECT tweet_id, details_json, author_id FROM tweets').all();
  const upd = db.prepare('UPDATE tweets SET author_id = ? WHERE tweet_id = ?');
  let filled = 0;
  let kept = 0;
  let missing = 0;
  const tx = db.transaction(() => {
    for (const row of rows) {
      if (row.author_id) {
        kept += 1;
        continue;
      }
      const id = extractAuthorIdFromDetailsJson(row.details_json);
      if (id) {
        upd.run(id, row.tweet_id);
        filled += 1;
      } else {
        missing += 1;
      }
    }
  });
  tx();
  return { total: rows.length, filled, kept, missing };
}

function importArchive(archiveDir, db) {
  const dataDir = findArchiveDataDir(archiveDir);
  if (!dataDir) throw new Error(`アーカイブ data が見つかりません: ${archiveDir}`);

  const files = {
    following: path.join(dataDir, 'following.js'),
    follower: path.join(dataDir, 'follower.js'),
    block: path.join(dataDir, 'block.js'),
    mute: path.join(dataDir, 'mute.js'),
    account: path.join(dataDir, 'account.js'),
    profile: path.join(dataDir, 'profile.js'),
  };

  const summary = {
    archiveDir: path.resolve(archiveDir),
    dataDir,
    following: 0,
    followers: 0,
    blocks: 0,
    mutes: 0,
    authorIds: null,
  };

  if (fs.existsSync(files.following)) {
    const ids = loadYtdAccountIds(files.following, 'following');
    replaceAccountIds(db, 'archive_following', ids);
    summary.following = ids.length;
  }
  if (fs.existsSync(files.follower)) {
    const ids = loadYtdAccountIds(files.follower, 'follower');
    replaceAccountIds(db, 'archive_followers', ids);
    summary.followers = ids.length;
  }
  if (fs.existsSync(files.block)) {
    const ids = loadYtdAccountIds(files.block, 'blocking');
    replaceAccountIds(db, 'archive_blocks', ids);
    summary.blocks = ids.length;
  }
  if (fs.existsSync(files.mute)) {
    const ids = loadYtdAccountIds(files.mute, 'muting');
    replaceAccountIds(db, 'archive_mutes', ids);
    summary.mutes = ids.length;
  }

  const account = fs.existsSync(files.account) ? loadYtdFirstObject(files.account, 'account') : null;
  const profile = fs.existsSync(files.profile) ? loadYtdFirstObject(files.profile, 'profile') : null;
  setMeta(db, 'archive', {
    imported_at: new Date().toISOString(),
    archive_dir: summary.archiveDir,
    account,
    profile,
    counts: {
      following: summary.following,
      followers: summary.followers,
      blocks: summary.blocks,
      mutes: summary.mutes,
    },
  });

  summary.authorIds = backfillAuthorIds(db);
  return summary;
}

function main() {
  const argDir = process.argv[2] || null;
  const archiveDir = argDir
    ? path.resolve(argDir)
    : discoverArchiveDir(paths.ROOT);
  if (!archiveDir) {
    console.error(
      'Twitter アーカイブが見つかりません。\n' +
        '  npm run archive:import -- path/to/twitter-YYYY-...\n' +
        '  または TWITTER_ARCHIVE_DIR を設定してください。'
    );
    process.exit(1);
  }

  const ctx = createAppContext({ warnLegacy: false });
  try {
    const summary = importArchive(archiveDir, ctx.db);
    console.log('アーカイブを取り込みました:');
    console.log(`  場所: ${summary.archiveDir}`);
    console.log(`  フォロー: ${summary.following.toLocaleString()}`);
    console.log(`  フォロワー: ${summary.followers.toLocaleString()}`);
    console.log(`  ブロック: ${summary.blocks.toLocaleString()}`);
    console.log(`  ミュート: ${summary.mutes.toLocaleString()}`);
    console.log(
      `  author_id 補完: +${summary.authorIds.filled.toLocaleString()} / 既存 ${summary.authorIds.kept.toLocaleString()} / 不明 ${summary.authorIds.missing.toLocaleString()}`
    );
  } finally {
    ctx.close();
  }
}

module.exports = {
  importArchive,
  backfillAuthorIds,
};

if (require.main === module) {
  main();
}
