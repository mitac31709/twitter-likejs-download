'use strict';

const { readRettiwtApiKey } = require('../config');
const { fromRettiwt } = require('./normalize');

async function fetchTweetById(tweetId) {
  let Rettiwt;
  try {
    ({ Rettiwt } = require('rettiwt-api'));
  } catch {
    return { ok: false, error: 'rettiwt-api がインストールされていません', provider: 'rettiwt' };
  }
  const apiKey = readRettiwtApiKey();
  if (!apiKey) {
    return { ok: false, error: 'RETTIWT_API_KEY が未設定です', provider: 'rettiwt' };
  }
  const rettiwt = new Rettiwt({ apiKey });
  try {
    const details = await rettiwt.tweet.details(String(tweetId));
    if (!details) return { ok: false, error: 'Tweet not found', provider: 'rettiwt' };
    return { ok: true, record: fromRettiwt(details), provider: 'rettiwt' };
  } catch (e) {
    return { ok: false, error: e.message || String(e), provider: 'rettiwt' };
  }
}

module.exports = { fetchTweetById };
