'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/lib/db');
const { createStateStore } = require('../src/lib/state-store');
const { createViewerQueries } = require('../src/viewer/queries');
const { extractAuthorId } = require('../src/lib/author-id');
const { importArchive } = require('../src/cli/import-archive');

describe('author-id', () => {
  it('extracts account id from profile banner url', () => {
    assert.equal(
      extractAuthorId({
        profileBannerUrl: 'https://pbs.twimg.com/profile_banners/844534774404280320/1573973136',
      }),
      '844534774404280320'
    );
    assert.equal(extractAuthorId({ id: '99' }), '99');
    assert.equal(extractAuthorId({}), null);
  });

  it('extracts profile image url from author objects', () => {
    const { extractProfileImageUrl } = require('../src/lib/author-id');
    assert.equal(
      extractProfileImageUrl({
        profileImageUrl: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
      }),
      'https://pbs.twimg.com/profile_images/1/a_normal.jpg'
    );
    assert.equal(
      extractProfileImageUrl({
        profile_image_url: 'https://pbs.twimg.com/profile_images/2/b_normal.png',
      }),
      'https://pbs.twimg.com/profile_images/2/b_normal.png'
    );
    assert.equal(extractProfileImageUrl({ profileImageUrl: 'javascript:alert(1)' }), null);
    assert.equal(extractProfileImageUrl({}), null);
  });
});

describe('archive follow filter', () => {
  let tmpDir;
  let db;
  let queries;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-follow-'));
    const dataDir = path.join(tmpDir, 'archive', 'data');
    await fs.ensureDir(dataDir);
    await fs.writeFile(
      path.join(dataDir, 'following.js'),
      `window.YTD.following.part0 = [
        { "following": { "accountId": "111", "userLink": "https://twitter.com/intent/user?user_id=111" } }
      ];`
    );
    await fs.writeFile(
      path.join(dataDir, 'follower.js'),
      `window.YTD.follower.part0 = [
        { "follower": { "accountId": "222", "userLink": "https://twitter.com/intent/user?user_id=222" } }
      ];`
    );
    await fs.writeFile(
      path.join(dataDir, 'account.js'),
      `window.YTD.account.part0 = [{ "account": { "username": "me", "accountId": "1", "accountDisplayName": "Me" } }];`
    );

    db = openDatabase(path.join(tmpDir, 'test.db'));
    const state = createStateStore(() => db);
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES ('10', 0, 't', '2024-01-01')`
    ).run();
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES ('20', 1, 't', '2024-01-01')`
    ).run();
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES ('30', 2, 't', '2024-01-01')`
    ).run();

    state.tweets.saveTweetRecord({
      id: '10',
      createdAt: '2024-06-01T12:00:00.000Z',
      description: 'followed author',
      author: {
        username: 'alice',
        name: 'Alice',
        profileBannerUrl: 'https://pbs.twimg.com/profile_banners/111/1',
      },
      media: [],
    });
    state.tweets.saveTweetRecord({
      id: '20',
      createdAt: '2024-06-02T12:00:00.000Z',
      description: 'not followed',
      author: {
        username: 'bob',
        name: 'Bob',
        profileBannerUrl: 'https://pbs.twimg.com/profile_banners/999/1',
      },
      media: [],
    });
    state.tweets.saveTweetRecord({
      id: '30',
      createdAt: '2024-06-03T12:00:00.000Z',
      description: 'unknown id',
      author: { username: 'carol', name: 'Carol' },
      media: [],
    });
    state.status.setStatus('10', 'successful');
    state.status.setStatus('20', 'successful');
    state.status.setStatus('30', 'successful');

    importArchive(path.join(tmpDir, 'archive'), db);
    queries = createViewerQueries(db);
  });

  afterEach(async () => {
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('filters tweets by following / not following / unknown', () => {
    assert.equal(queries.followReady, true);
    const following = queries.listTweets({ following: '1' });
    assert.equal(following.total, 1);
    assert.equal(following.items[0].author_username, 'alice');
    assert.equal(following.items[0].is_following, 1);

    const notFollowing = queries.listTweets({ following: '0' });
    assert.equal(notFollowing.total, 1);
    assert.equal(notFollowing.items[0].author_username, 'bob');
    assert.equal(notFollowing.items[0].is_following, 0);

    const unknown = queries.listTweets({ following: 'unknown' });
    assert.equal(unknown.total, 1);
    assert.equal(unknown.items[0].author_username, 'carol');

    const detail = queries.getTweet('10');
    assert.equal(detail.is_following, true);
    assert.equal(detail.author_id, '111');
  });

  it('filters authors by following / not following / unknown', () => {
    const following = queries.listAuthors({ following: '1' });
    assert.ok(following.items.every((a) => a.is_following === 1));
    assert.ok(following.items.some((a) => a.username === 'alice'));

    const notFollowing = queries.listAuthors({ following: '0' });
    assert.ok(notFollowing.items.every((a) => a.is_following === 0));
    assert.ok(notFollowing.items.some((a) => a.username === 'bob'));

    const unknown = queries.listAuthors({ following: 'unknown' });
    assert.ok(unknown.items.every((a) => a.author_id == null));
    assert.ok(unknown.items.some((a) => a.username === 'carol'));
  });
});
