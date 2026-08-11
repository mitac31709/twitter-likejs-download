'use strict';

const { Scraper } = require('@the-convocation/twitter-scraper');
const { readCookieFromEnv } = require('../config');
const { fromTwitterScraper } = require('./normalize');

let _scraper = null;

/** Cookie ヘッダー文字列 → scraper.setCookies 用の "name=value" 配列 */
function cookieHeaderToPairs(cookieStr) {
  return String(cookieStr || '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c.includes('='));
}

async function getScraper() {
  if (_scraper) return _scraper;
  const cookieStr = readCookieFromEnv();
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
  // tough-cookie の Cookie インスタンスではなく文字列で渡す
  // （パッケージ間で Cookie クラスが別実体だと setCookies が失敗する）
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

module.exports = {
  fetchTweetById,
  getScraper,
  cookieHeaderToPairs,
};
