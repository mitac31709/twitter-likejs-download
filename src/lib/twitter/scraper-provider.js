'use strict';

const { Cookie } = require('tough-cookie');
const { Scraper } = require('@the-convocation/twitter-scraper');
const { readCookieFromEnv } = require('../config');
const { fromTwitterScraper } = require('./normalize');

let _scraper = null;

async function getScraper() {
  if (_scraper) return _scraper;
  const cookieStr = readCookieFromEnv();
  if (!cookieStr) {
    throw new Error('TWITTER_COOKIE または TWITTER_COOKIE_FILE を .env に設定してください。');
  }
  const scraper = new Scraper();
  const cookies = cookieStr
    .split(';')
    .map((c) => Cookie.parse(c.trim()))
    .filter(Boolean);
  await scraper.setCookies(cookies);
  const ok = await scraper.isLoggedIn();
  if (!ok) {
    throw new Error('Cookie 認証に失敗しました。Cookie を更新してください。');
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
};
