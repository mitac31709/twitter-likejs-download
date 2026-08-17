'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/lib/db');
const { createStateStore } = require('../src/lib/state-store');
const { createViewerQueries } = require('../src/viewer/queries');
const { rebuildUsers } = require('../src/lib/repositories/users');

describe('users table', () => {
  let tmpDir;
  let db;
  let state;
  let queries;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-users-'));
    db = openDatabase(path.join(tmpDir, 'test.db'));
    state = createStateStore(() => db);
    queries = createViewerQueries(db);
  });

  afterEach(async () => {
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  function saveAlice(id, extra = {}) {
    state.tweets.saveTweetRecord({
      id: String(id),
      createdAt: '2024-06-01T12:00:00.000Z',
      description: extra.description || 'hello',
      author: {
        username: 'alice',
        name: extra.name || 'Alice',
        profileImageUrl: extra.profileImageUrl || 'https://pbs.twimg.com/profile_images/1/alice.jpg',
        ...(extra.authorId ? { id: extra.authorId } : {}),
      },
      media: extra.media || [],
    });
  }

  it('creates the users table on migrate', () => {
    const row = db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'`).get();
    assert.ok(row);
  });

  it('upserts aggregated user rows when tweets are saved', () => {
    saveAlice('100', { media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/A.jpg' }] });
    saveAlice('200');
    const user = state.users.get('alice');
    assert.equal(user.username, 'alice');
    assert.equal(user.name, 'Alice');
    assert.equal(user.tweet_count, 2);
    assert.equal(user.with_media, 1);
    assert.equal(user.oldest_tweet_id, '100');
    assert.equal(user.newest_tweet_id, '200');
    assert.equal(user.profile_image_url, 'https://pbs.twimg.com/profile_images/1/alice.jpg');
  });

  it('lists authors from the users table without grouping tweets', () => {
    saveAlice('100', { media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/A.jpg' }] });
    state.tweets.saveTweetRecord({
      id: '200',
      createdAt: '2024-06-02T12:00:00.000Z',
      description: 'bob tweet',
      author: { username: 'bob', name: 'Bob' },
      media: [],
    });
    const listed = queries.listAuthors({ limit: 10 });
    assert.equal(listed.total, 2);
    assert.equal(listed.items[0].username, 'alice');
    assert.equal(listed.items[0].c, 1);
    assert.equal(listed.items[0].with_media, 1);
    assert.equal(listed.items[0].profile_image_url, 'https://pbs.twimg.com/profile_images/1/alice.jpg');
    const searched = queries.listAuthors({ q: 'bo', limit: 10 });
    assert.equal(searched.total, 1);
    assert.equal(searched.items[0].username, 'bob');
    assert.equal(queries.getStats().authors, 2);
  });

  it('rebuilds users from existing tweets', () => {
    db.prepare(
      `INSERT INTO tweets (tweet_id, author_username, author_name, author_id, has_media, details_json)
       VALUES ('9', 'carol', 'Carol', '333', 1, ?)`
    ).run(JSON.stringify({ author: { profileImageUrl: 'https://pbs.twimg.com/profile_images/3/c.jpg' } }));
    rebuildUsers(db);
    queries = createViewerQueries(db);
    const listed = queries.listAuthors({ limit: 10 });
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0].username, 'carol');
    assert.equal(listed.items[0].c, 1);
    assert.equal(listed.items[0].with_media, 1);
    assert.equal(listed.items[0].author_id, '333');
    assert.equal(listed.items[0].profile_image_url, 'https://pbs.twimg.com/profile_images/3/c.jpg');
  });

  it('moves the aggregate when a tweet author changes', () => {
    saveAlice('100');
    state.tweets.saveTweetRecord({
      id: '100',
      createdAt: '2024-06-01T12:00:00.000Z',
      description: 'now bob',
      author: { username: 'bob', name: 'Bob' },
      media: [],
    });
    assert.equal(state.users.get('alice'), null);
    const bob = state.users.get('bob');
    assert.equal(bob.tweet_count, 1);
    assert.equal(queries.listAuthors({ limit: 10 }).total, 1);
  });

  it('uses users rows for author profile summaries', () => {
    saveAlice('100', { media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/A.jpg' }] });
    const author = queries.getAuthor('alice');
    assert.equal(author.tweets, 1);
    assert.equal(author.with_media, 1);
    assert.equal(author.newest.tweet_id, '100');
    assert.equal(author.profile_image_url, 'https://pbs.twimg.com/profile_images/1/alice.jpg');
  });
});
