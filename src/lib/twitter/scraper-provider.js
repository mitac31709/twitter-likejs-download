'use strict';

const { Scraper } = require('@the-convocation/twitter-scraper');
const { readCookieFromEnv } = require('../config');
const { fromTwitterScraper } = require('./normalize');

/** Cookie ヘッダー文字列 → scraper.setCookies 用の "name=value" 配列 */
function cookieHeaderToPairs(cookieStr) {
  return String(cookieStr || '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c.includes('='));
}

/**
 * @param {{ cookie?: string|null }} [options]
 */
function createScraperProvider(options = {}) {
  let _scraper = null;

  async function getScraper() {
    if (_scraper) return _scraper;
    const cookieStr = options.cookie !== undefined ? options.cookie : readCookieFromEnv();
    if (!cookieStr) {
      throw new Error('TWITTER_COOKIE または TWITTER_COOKIE_FILE を .env に設定してください。');
    }
    const pairs = cookieHeaderToPairs(cookieStr);
    if (!pairs.some((p) => p.startsWith('auth_token=')) || !pairs.some((p) => p.startsWith('ct0='))) {
      throw new Error(
        'Cookie に auth_token / ct0 がありません。npm run auth:cookie で再取得してください。'
      );
    }

    const scraper = new Scraper();
    await scraper.setCookies(pairs);
    const ok = await scraper.isLoggedIn();
    if (!ok) {
      throw new Error('Cookie 認証に失敗しました。npm run auth:cookie で再取得してください。');
    }
    _scraper = scraper;
    return scraper;
  }

  async function fetchTweetById(tweetId) {
    const scraper = await getScraper();
    const tweet = await scraper.getTweet(String(tweetId));
    if (!tweet) return { ok: false, error: 'Tweet not found', provider: 'twitter-scraper' };
    return { ok: true, record: fromTwitterScraper(tweet), provider: 'twitter-scraper' };
  }

  function reset() {
    _scraper = null;
  }

  return { fetchTweetById, getScraper, cookieHeaderToPairs, reset };
}

const _default = createScraperProvider();

module.exports = {
  createScraperProvider,
  fetchTweetById: (...args) => _default.fetchTweetById(...args),
  getScraper: (...args) => _default.getScraper(...args),
  cookieHeaderToPairs,
};
