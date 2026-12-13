'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/lib/db');
const { createStateStore } = require('../src/lib/state-store');
const { createViewerQueries } = require('../src/viewer/queries');
const { assertReadOnlySql } = require('../src/viewer/sql-guard');
const {
  listTweetFiles,
  resolveTweetFile,
  kindOf,
  filenameFromUrl,
} = require('../src/viewer/files');

describe('sql-guard', () => {
  it('allows SELECT / WITH / EXPLAIN / table_info', () => {
    assert.equal(assertReadOnlySql('SELECT * FROM tweets'), 'SELECT * FROM tweets');
    assert.ok(assertReadOnlySql('WITH x AS (SELECT 1) SELECT * FROM x').startsWith('WITH'));
    assert.ok(assertReadOnlySql('EXPLAIN QUERY PLAN SELECT 1'));
    assert.ok(assertReadOnlySql('PRAGMA table_info(tweets)'));
  });

  it('rejects writes and multi-statements even when hidden in comments', () => {
    assert.throws(() => assertReadOnlySql('DELETE FROM tweets'), /読み取り専用|SELECT/);
    assert.throws(() => assertReadOnlySql('SELECT 1; DROP TABLE tweets'), /複数/);
    assert.throws(() => assertReadOnlySql('WITH x AS (SELECT 1) INSERT INTO tweets SELECT * FROM x'), /読み取り専用/);
    assert.throws(() => assertReadOnlySql("SELECT 1; --\nDELETE FROM tweets"), /複数|読み取り専用/);
    assert.throws(() => assertReadOnlySql('PRAGMA wal_checkpoint'), /PRAGMA/);
    assert.doesNotThrow(() => assertReadOnlySql("SELECT * FROM tweets WHERE text LIKE '%INSERT%'"));
  });
});

describe('viewer queries', () => {
  let tmpDir;
  let db;
  let state;
  let queries;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-viewer-'));
    db = openDatabase(path.join(tmpDir, 'test.db'));
    state = createStateStore(() => db);
    queries = createViewerQueries(db);

    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
    ).run('100', 0, 'test', '2024-01-01T00:00:00.000Z');
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
    ).run('200', 1, 'test', '2024-01-02T00:00:00.000Z');
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
    ).run('300', 2, 'test', '2024-01-03T00:00:00.000Z');

    state.tweets.saveTweetRecord({
      id: '100',
      createdAt: '2024-06-01T12:00:00.000Z',
      description: 'hello cat photo',
      author: {
        username: 'alice',
        name: 'Alice',
        profileImageUrl: 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg',
      },
      media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/AAA.jpg' }],
    });
    state.tweets.saveTweetRecord({
      id: '200',
      createdAt: '2024-05-01T12:00:00.000Z',
      description: 'no pictures here',
      author: { username: 'bob', name: 'Bob' },
      media: [],
    });
    state.status.setStatus('100', 'successful');
    state.status.setStatus('200', 'no_media');
    state.addError('300', 'download_failed', { message: 'timeout' });
    state.status.setStatus('300', 'failed');
  });

  afterEach(async () => {
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('summarizes archive stats', () => {
    const stats = queries.getStats();
    assert.equal(stats.liked, 3);
    assert.equal(stats.tweets, 2);
    assert.equal(stats.with_media, 1);
    assert.equal(stats.status.successful, 1);
    assert.equal(stats.status.failed, 1);
    assert.equal(stats.status.no_media, 1);
    assert.equal(stats.errors, 1);
    assert.equal(stats.authors, 2);
  });

  it('builds dashboard aggregates from liked tweets', () => {
    const dash = queries.getDashboard();
    assert.equal(dash.total_likes, 3);
    assert.equal(dash.unique_authors, 2);
    assert.equal(dash.timezone, 'Asia/Tokyo');
    assert.ok(dash.bounds);
    assert.ok(dash.period);
    assert.ok(dash.days_span >= 1);
    assert.ok(Array.isArray(dash.monthly));
    assert.ok(dash.monthly.length >= 1);
    assert.ok(Array.isArray(dash.daily));
    assert.ok(Array.isArray(dash.weekly));
    assert.ok(Array.isArray(dash.yearly));
    assert.ok(Array.isArray(dash.by_weekday));
    assert.equal(dash.by_weekday.length, 7);
    assert.equal(dash.by_hour.length, 24);
    assert.ok(dash.highlights.top_author);
    assert.equal(dash.highlights.top_author.username, 'alice');
  });

  it('filters dashboard by analysis period', () => {
    const all = queries.getDashboard();
    const filtered = queries.getDashboard({ from: '2099-01-01', to: '2099-12-31' });
    assert.equal(filtered.total_likes, 0);
    assert.equal(filtered.period.from, '2099-01-01');
    assert.equal(filtered.bounds.first_date, all.bounds.first_date);
  });

  it('paginates authors', () => {
    for (let i = 0; i < 5; i++) {
      const id = String(1000 + i);
      db.prepare(
        `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
      ).run(id, 10 + i, 'test', '2024-01-01T00:00:00.000Z');
      state.tweets.saveTweetRecord({
        id,
        createdAt: '2024-06-01T12:00:00.000Z',
        description: `tweet ${i}`,
        author: { username: `user${i}`, name: `User ${i}` },
        media: [],
      });
    }
    const page1 = queries.listAuthors({ limit: 2, offset: 0 });
    const page2 = queries.listAuthors({ limit: 2, offset: 2 });
    assert.equal(page1.items.length, 2);
    assert.equal(page2.items.length, 2);
    assert.ok(page1.total >= 5);
    assert.notEqual(page1.items[0].username, page2.items[0].username);
  });

  it('filters tweets by status, author, search, and media', () => {
    assert.equal(queries.listTweets({ status: 'successful' }).items[0].tweet_id, '100');
    assert.equal(queries.listTweets({ status: 'failed' }).items[0].tweet_id, '300');
    assert.equal(queries.listTweets({ author: 'alice' }).total, 1);
    assert.equal(queries.listTweets({ q: 'cat' }).items[0].tweet_id, '100');
    assert.equal(queries.listTweets({ q: '300' }).total, 0);
    assert.equal(queries.listTweets({ status: 'failed', q: '300' }).items[0].tweet_id, '300');
    assert.equal(queries.listTweets({ hasMedia: '1' }).total, 1);
    assert.equal(queries.listTweets({ mediaType: 'photo' }).items[0].tweet_id, '100');
  });

  it('filters tweets by JST post date and finds adjacent dates', () => {
    const june = queries.listTweets({ date: '2024-06-01' });
    assert.equal(june.total, 1);
    assert.equal(june.items[0].tweet_id, '100');
    const may = queries.listTweets({ date: '2024-05-01' });
    assert.equal(may.total, 1);
    assert.equal(may.items[0].tweet_id, '200');
    assert.equal(queries.getAdjacentTweetDate({}, '2024-06-01', 'prev'), '2024-05-01');
    assert.equal(queries.getAdjacentTweetDate({}, '2024-05-01', 'next'), '2024-06-01');
    assert.equal(queries.getAdjacentTweetDate({}, '2024-06-01', 'next'), null);
  });

  it('returns author profile stats and recent media', () => {
    const author = queries.getAuthor('alice');
    assert.equal(author.username, 'alice');
    assert.equal(author.name, 'Alice');
    assert.equal(
      author.profile_image_url,
      'https://pbs.twimg.com/profile_images/111/alice_normal.jpg'
    );
    assert.ok(author.tweets >= 1);
    assert.equal(author.with_media, 1);
    assert.equal(author.newest.tweet_id, '100');
    assert.equal(author.recent_media.length, 1);
    assert.equal(queries.getAuthor('nobody'), null);
    const listed = queries.listAuthors({ limit: 10 });
    assert.ok(listed.total >= 2);
    const alice = listed.items.find((a) => a.username === 'alice');
    assert.ok(alice);
    assert.equal(alice.profile_image_url, 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg');
  });

  it('sorts newest/oldest by tweet id even when created_at is Twitter text', () => {
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
    ).run('10', 10, 'test', '2024-01-01T00:00:00.000Z');
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES (?, ?, ?, ?)`
    ).run('20', 11, 'test', '2024-01-01T00:00:00.000Z');
    state.tweets.saveTweetRecord({
      id: '10',
      createdAt: 'Wed Oct 10 20:19:24 +0000 2018',
      description: 'older snowflake',
      author: { username: 'alice', name: 'Alice' },
      media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/OLD.jpg' }],
    });
    state.tweets.saveTweetRecord({
      id: '20',
      createdAt: 'Mon Jan 01 00:00:00 +0000 2018',
      description: 'newer snowflake',
      author: { username: 'bob', name: 'Bob' },
      media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/NEW.jpg' }],
    });
    const newest = queries.listTweets({ sort: 'newest', q: 'snowflake' }).items.map((t) => t.tweet_id);
    const oldest = queries.listTweets({ sort: 'oldest', q: 'snowflake' }).items.map((t) => t.tweet_id);
    assert.deepEqual(newest, ['20', '10']);
    assert.deepEqual(oldest, ['10', '20']);
    const mediaNewest = queries.listMedia({ sort: 'newest', q: 'snowflake' }).items.map((t) => t.tweet_id);
    const mediaOldest = queries.listMedia({ sort: 'oldest', q: 'snowflake' }).items.map((t) => t.tweet_id);
    assert.deepEqual(mediaNewest, ['20', '10']);
    assert.deepEqual(mediaOldest, ['10', '20']);
  });

  it('sorts by favorite / retweet / reply / view counts', () => {
    state.tweets.saveTweetRecord({
      id: '100',
      createdAt: '2024-06-01T12:00:00.000Z',
      description: 'hello cat photo',
      author: { username: 'alice', name: 'Alice' },
      media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/AAA.jpg' }],
      statistics: { favoriteCount: 10, retweetCount: 5, replieCount: 1, viewCount: 100 },
    });
    state.tweets.saveTweetRecord({
      id: '200',
      createdAt: '2024-05-01T12:00:00.000Z',
      description: 'no pictures here',
      author: { username: 'bob', name: 'Bob' },
      media: [],
      statistics: { favoriteCount: 50, retweetCount: 1, replieCount: 9, viewCount: 20 },
    });
    assert.deepEqual(
      queries.listTweets({ sort: 'likes' }).items.map((t) => t.tweet_id),
      ['200', '100']
    );
    assert.equal(queries.listTweets({ sort: 'likes' }).items[0].favorite_count, 50);
    assert.deepEqual(
      queries.listTweets({ sort: 'retweets' }).items.map((t) => t.tweet_id),
      ['100', '200']
    );
    assert.deepEqual(
      queries.listTweets({ sort: 'replies' }).items.map((t) => t.tweet_id),
      ['200', '100']
    );
    assert.deepEqual(
      queries.listTweets({ sort: 'views' }).items.map((t) => t.tweet_id),
      ['100', '200']
    );
  });

  it('returns tweet detail with parsed JSON and media items', () => {
    const tweet = queries.getTweet('100');
    assert.equal(tweet.author_username, 'alice');
    assert.equal(tweet.record.id, '100');
    assert.equal(tweet.profile_image_url, 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg');
    assert.equal(tweet.media_items.length, 1);
    assert.equal(tweet.media_items[0].guessed_filename, 'AAA.jpg');
    const listed = queries.listTweets({ author: 'alice' });
    assert.equal(listed.items[0].profile_image_url, 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg');
  });

  it('fills a missing tweet avatar from the users table', () => {
    state.tweets.saveTweetRecord({
      id: '400',
      createdAt: '2024-07-01T00:00:00.000Z',
      description: 'no avatar on tweet',
      author: { username: 'cara', name: 'Cara' },
      media: [],
    });
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES ('400', 3, 'test', '2024-01-04T00:00:00.000Z')`
    ).run();
    db.prepare('UPDATE users SET profile_image_url = ? WHERE username = ?').run(
      'https://pbs.twimg.com/profile_images/9/cara_normal.jpg',
      'cara'
    );
    assert.equal(
      queries.listTweets({ author: 'cara' }).items[0].profile_image_url,
      'https://pbs.twimg.com/profile_images/9/cara_normal.jpg'
    );
    assert.equal(
      queries.getTweet('400').profile_image_url,
      'https://pbs.twimg.com/profile_images/9/cara_normal.jpg'
    );
    db.prepare('UPDATE users SET profile_image_url = ? WHERE username = ?').run(
      'https://pbs.twimg.com/profile_images/9/replaced.jpg',
      'alice'
    );
    assert.equal(
      queries.listTweets({ author: 'alice' }).items[0].profile_image_url,
      'https://pbs.twimg.com/profile_images/111/alice_normal.jpg'
    );
  });

  it('lists media and errors', () => {
    const media = queries.listMedia({});
    assert.equal(media.total, 1);
    assert.equal(media.items[0].guessed_filename, 'AAA.jpg');
    const errors = queries.listErrors({});
    assert.equal(errors.total, 1);
    assert.equal(errors.items[0].tweet_id, '300');
    assert.equal(errors.items[0].details.message, 'timeout');
  });

  it('browses tables and runs read-only SQL', () => {
    const tables = queries.listTables();
    assert.ok(tables.some((t) => t.name === 'tweets'));
    const page = queries.browseTable('tweets', { q: 'alice' });
    assert.equal(page.total, 1);
    const sql = queries.runSelect('SELECT tweet_id FROM tweets ORDER BY tweet_id');
    assert.deepEqual(
      sql.rows.map((r) => r.tweet_id),
      ['100', '200']
    );
    assert.throws(() => queries.runSelect('UPDATE tweets SET text = "x"'), /読み取り専用|SELECT/);
  });
});

describe('viewer http', () => {
  const { createViewerServer } = require('../src/viewer/server');
  let tmpDir;
  let db;
  let viewer;
  let base;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-http-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const downloadsDir = path.join(tmpDir, 'downloads');
    await fs.ensureDir(path.join(downloadsDir, '100'));
    await fs.writeFile(path.join(downloadsDir, '100', 'AAA.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    db = openDatabase(dbPath);
    const state = createStateStore(() => db);
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES ('100', 0, 'test', '2024-01-01T00:00:00.000Z')`
    ).run();
    state.tweets.saveTweetRecord({
      id: '100',
      createdAt: '2024-06-01T12:00:00.000Z',
      description: 'hello',
      author: { username: 'alice', name: 'Alice' },
      media: [{ type: 'photo', image: 'https://pbs.twimg.com/media/AAA.jpg' }],
    });
    state.status.setStatus('100', 'successful');
    viewer = createViewerServer({
      db,
      dbPath,
      downloadsDir,
      cacheDir: path.join(tmpDir, 'thumbs'),
      host: '127.0.0.1',
      port: 0,
      config: {
        paths: { dbPath, downloadsDir, dataDir: tmpDir },
        auth: { xHandle: 'tester' },
      },
    });
    base = await viewer.listen();
  });

  afterEach(async () => {
    if (viewer) await viewer.close();
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('serves stats, tweets, and the html shell', async () => {
    const stats = await fetch(`${base}/api/stats`).then((r) => r.json());
    assert.equal(stats.liked, 1);
    const tweets = await fetch(`${base}/api/tweets`).then((r) => r.json());
    assert.equal(tweets.items[0].tweet_id, '100');
    assert.equal(tweets.items[0].files[0].name, 'AAA.jpg');
    assert.ok(tweets.items[0].files[0].size >= 4);
    assert.ok(tweets.items[0].files[0].mime);
    const html = await fetch(`${base}/`).then((r) => r.text());
    assert.match(html, /いいねアーカイブ/);
    assert.match(html, /mobile-tabs/);
    assert.match(html, /menu-toggle/);
    assert.match(html, /1DA1F2|bird/);
    assert.match(html, /favicon\.ico/);
    assert.match(html, /つながり/);
    const media = await fetch(`${base}/media/100/AAA.jpg`);
    assert.equal(media.status, 200);
    const author = await fetch(`${base}/api/authors/alice`).then((r) => r.json());
    assert.equal(author.username, 'alice');
    assert.equal(author.tweets, 1);
    const graph = await fetch(`${base}/api/follow-graph`).then((r) => r.json());
    assert.equal(graph.ready, true);
    assert.equal(graph.nodes.length, 0);
  });
});

describe('viewer listen urls', () => {
  const { isTailscaleV4, listListenUrls } = require('../src/viewer/server');

  it('classifies Tailscale CGNAT and lists wildcard addresses', () => {
    assert.equal(isTailscaleV4('100.64.0.1'), true);
    assert.equal(isTailscaleV4('100.127.1.2'), true);
    assert.equal(isTailscaleV4('100.63.0.1'), false);
    assert.equal(isTailscaleV4('192.168.1.10'), false);
    const loopback = listListenUrls('127.0.0.1', 3847);
    assert.deepEqual(loopback.local, ['http://127.0.0.1:3847']);
    assert.deepEqual(loopback.lan, []);
    const all = listListenUrls('0.0.0.0', 3847);
    assert.ok(all.local.includes('http://127.0.0.1:3847'));
  });
});

describe('viewer files', () => {
  it('classifies media and extracts filenames', () => {
    assert.equal(kindOf('a.JPG'), 'image');
    assert.equal(kindOf('b.mp4'), 'video');
    assert.equal(filenameFromUrl('https://pbs.twimg.com/media/Foo.jpg:orig'), 'Foo.jpg:orig');
  });

  it('lists tweet media and rejects path traversal', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-files-'));
    try {
      const tweetDir = path.join(dir, '123');
      await fs.ensureDir(tweetDir);
      await fs.writeFile(path.join(tweetDir, 'a.jpg'), 'x');
      await fs.writeFile(path.join(tweetDir, 'tweet-data.json'), '{}');
      const files = listTweetFiles(dir, '123');
      assert.deepEqual(
        files.map((f) => f.name),
        ['a.jpg']
      );
      assert.equal(resolveTweetFile(dir, '123', 'a.jpg'), path.resolve(tweetDir, 'a.jpg'));
      assert.throws(() => resolveTweetFile(dir, '123', '../x.jpg'));
      assert.throws(() => resolveTweetFile(dir, '../123', 'a.jpg'));
    } finally {
      await fs.remove(dir).catch(() => {});
    }
  });

  it('sorts up to 20 numbered media files in natural numeric order', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-files-20-'));
    try {
      const tweetDir = path.join(dir, '456');
      await fs.ensureDir(tweetDir);
      for (let i = 1; i <= 20; i++) {
        await fs.writeFile(path.join(tweetDir, `photo-${i}.jpg`), 'x');
      }
      const files = listTweetFiles(dir, '456');
      assert.equal(files.length, 20);
      assert.deepEqual(
        files.map((f) => f.name),
        Array.from({ length: 20 }, (_, i) => `photo-${i + 1}.jpg`)
      );
    } finally {
      await fs.remove(dir).catch(() => {});
    }
  });
});
