'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ERROR_TYPES, determineErrorType, inferClassifyContext } = require('../src/lib/error-types');

describe('determineErrorType', () => {
  it('classifies tweet-not-found as not_found, not media_404', () => {
    const msg = 'twitter-scraper: Tweet not found | rettiwt: RETTIWT_API_KEY が未設定です';
    assert.equal(determineErrorType(new Error(msg), msg, 'tweet'), ERROR_TYPES.NOT_FOUND);
  });

  it('classifies missing rettiwt key alone as config_error', () => {
    const msg = 'rettiwt: RETTIWT_API_KEY が未設定です';
    assert.equal(determineErrorType(new Error(msg), msg, 'tweet'), ERROR_TYPES.CONFIG_ERROR);
  });

  it('classifies HTTP 404 as media_404', () => {
    const err = new Error('HTTP 404 Not Found: https://pbs.twimg.com/media/x.jpg');
    err.statusCode = 404;
    assert.equal(determineErrorType(err, '', 'media'), ERROR_TYPES.MEDIA_404);
  });

  it('classifies cookie login failure as auth_error', () => {
    const msg = 'Cookie 認証に失敗しました。npm run auth:cookie で再取得してください。';
    assert.equal(determineErrorType(new Error(msg), msg, 'tweet'), ERROR_TYPES.AUTH_ERROR);
  });

  it('classifies 429 as rate_limit', () => {
    const err = new Error('HTTP 429 Too Many Requests: https://example.com');
    err.statusCode = 429;
    assert.equal(determineErrorType(err, '', 'media'), ERROR_TYPES.RATE_LIMIT);
  });

  it('classifies timeout as network_error', () => {
    const err = new Error('Request timeout: https://example.com');
    err.isTimeout = true;
    assert.equal(determineErrorType(err, '', 'media'), ERROR_TYPES.NETWORK_ERROR);
  });

  it('falls back to download_failed for unknown tweet errors', () => {
    assert.equal(
      determineErrorType(new Error('something odd from scraper'), '', 'tweet'),
      ERROR_TYPES.DOWNLOAD_FAILED
    );
  });

  it('infers tweet context from provider/tweetUrl details', () => {
    assert.equal(
      inferClassifyContext({
        message: 'twitter-scraper: Tweet not found',
        provider: 'none',
        tweetUrl: 'https://twitter.com/i/web/status/1',
      }),
      'tweet'
    );
  });
});
