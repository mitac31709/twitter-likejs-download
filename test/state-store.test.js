'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/lib/db');
const { createStateStore } = require('../src/lib/state-store');
const { repairReversedPrependedLikes } = require('../src/lib/migrations');
const { ERROR_TYPES } = require('../src/lib/error-types');

describe('state-store', () => {
  let tmpDir;
  let db;
  let state;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-state-'));
    const dbPath = path.join(tmpDir, 'test.db');
    db = openDatabase(dbPath);
    state = createStateStore(() => db);
  });

  afterEach(async () => {
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('tracks tweet status transitions', () => {
    state.status.setStatus('1', 'successful');
    state.status.setStatus('2', 'failed');
    state.status.setStatus('3', 'no_media');
    const counts = state.status.getStatusCounts();
    assert.equal(counts.successful, 1);
    assert.equal(counts.failed, 1);
    assert.equal(counts.no_media, 1);
    assert.equal(state.status.getStatus('2'), 'failed');
  });

  it('increments error retry_count on addError', () => {
    state.addError('10', ERROR_TYPES.DOWNLOAD_FAILED, { message: 'first' });
    assert.equal(state.getError('10').retry_count, 1);
    state.addError('10', ERROR_TYPES.DOWNLOAD_FAILED, { message: 'second' });
    assert.equal(state.getError('10').retry_count, 2);
  });

  it('prepareTweetForRetry clears error, failed status, and media failures atomically', () => {
    state.status.setStatus('42', 'failed');
    state.addError('42', ERROR_TYPES.MEDIA_404, { message: 'gone' });
    state.media.recordFailure('42', 'a.jpg', '404');

    const result = state.prepareTweetForRetry('42');
    assert.equal(result.retryable, true);
    assert.equal(state.hasError('42'), false);
    assert.equal(state.status.getStatus('42'), null);
    assert.equal(state.media.getFailure('42', 'a.jpg'), undefined);
  });

  it('prepareAllFailedForRetry clears all failed/error tweets but keeps successful', () => {
    state.status.setStatus('1', 'successful');
    state.status.setStatus('2', 'failed');
    state.status.setStatus('3', 'failed');
    state.status.setStatus('4', 'no_media');
    state.addError('2', ERROR_TYPES.DOWNLOAD_FAILED, { message: 'x' });
    state.addError('5', ERROR_TYPES.MEDIA_404, { message: 'y' }); // error only
    state.media.recordFailure('2', 'a.jpg', '404');
    state.media.recordFailure('5', 'b.jpg', '404');
    // successful + media failure only: not in retry set
    state.media.recordFailure('1', 'keep.jpg', '404');

    const result = state.prepareAllFailedForRetry();
    assert.equal(result.retryable, true);
    assert.equal(result.failedCleared, 2);
    assert.equal(result.errorsCleared, 2);
    assert.equal(state.status.getStatus('1'), 'successful');
    assert.equal(state.status.getStatus('2'), null);
    assert.equal(state.status.getStatus('3'), null);
    assert.equal(state.status.getStatus('4'), 'no_media');
    assert.equal(state.hasError('2'), false);
    assert.equal(state.hasError('5'), false);
    assert.equal(state.media.getFailure('2', 'a.jpg'), undefined);
    assert.equal(state.media.getFailure('5', 'b.jpg'), undefined);
    assert.ok(state.media.getFailure('1', 'keep.jpg'));
  });

  it('reclassifyErrors updates unknown_error tweet-not-found to not_found', () => {
    state.addError('7', ERROR_TYPES.UNKNOWN_ERROR, {
      message: 'twitter-scraper: Tweet not found | rettiwt: RETTIWT_API_KEY が未設定です',
      tweetId: '7',
      tweetUrl: 'https://twitter.com/i/web/status/7',
      provider: 'none',
    });
    const result = state.reclassifyErrors();
    assert.equal(result.changed, 1);
    assert.equal(state.getError('7').type, ERROR_TYPES.NOT_FOUND);
  });

  it('inserts liked tweets and checkpoint', () => {
    const added = state.liked.insertLikedTweets(['100', '200'], 'test');
    assert.equal(added, 2);
    assert.equal(state.liked.getLikedCount(), 2);
    assert.deepEqual(state.liked.getTopLikedTweetIds(2), ['100', '200']);
    const more = state.liked.insertLikedTweets(['50', '100', '75'], 'test');
    assert.equal(more, 2);
    assert.deepEqual(state.liked.getTopLikedTweetIds(4), ['50', '75', '100', '200']);
    state.checkpoint.saveCheckpoint({ previousTopTweetId: '100', topTweetIds5: ['100', '200'] });
    const cp = state.checkpoint.loadCheckpoint();
    assert.equal(cp.previousTopTweetId, '100');
    assert.deepEqual(cp.topTweetIds5, ['100', '200']);
  });

  it('flips only prepended like batches back to newest-first', () => {
    db.prepare(
      `INSERT INTO liked_tweets (tweet_id, sort_order, source, added_at) VALUES
        ('base', 0, 'export', '2026-07-09T00:00:00.000Z'),
        ('oldest', -3, 'api-direct', '2026-09-22T00:00:00.000Z'),
        ('mid', -2, 'api-direct', '2026-09-22T00:00:00.000Z'),
        ('newest', -1, 'api-direct', '2026-09-22T00:00:00.000Z')`
    ).run();
    assert.equal(repairReversedPrependedLikes(db), 1);
    assert.deepEqual(state.liked.getTopLikedTweetIds(4), ['newest', 'mid', 'oldest', 'base']);
    assert.equal(db.prepare('SELECT sort_order FROM liked_tweets WHERE tweet_id = ?').get('base').sort_order, 0);
  });

  it('saves and loads tweet records', () => {
    state.tweets.saveTweetRecord({
      id: '99',
      author: { username: 'u', name: 'U' },
      description: 'hello',
      media: [{ type: 'photo', image: 'https://example.com/x.jpg' }],
    });
    const rec = state.tweets.getTweetRecord('99');
    assert.equal(rec.id, '99');
    assert.equal(rec.media.length, 1);
  });
});
