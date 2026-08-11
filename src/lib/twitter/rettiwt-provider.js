'use strict';

const { readRettiwtApiKey } = require('../config');
const { fromRettiwt } = require('./normalize');

/**
 * @param {{ rettiwtApiKey?: string|null }} [options]
 */
function createRettiwtProvider(options = {}) {
  async function fetchTweetById(tweetId) {
    let Rettiwt;
    try {
      ({ Rettiwt } = require('rettiwt-api'));
    } catch {
      return { ok: false, error: 'rettiwt-api がインストールされていません', provider: 'rettiwt' };
    }
    const apiKey =
      options.rettiwtApiKey !== undefined ? options.rettiwtApiKey : readRettiwtApiKey();
    if (!apiKey) {
      return { ok: false, error: 'RETTIWT_API_KEY が未設定です', provider: 'rettiwt' };
    }
    const rettiwt = new Rettiwt({ apiKey });
    try {
      const details = await rettiwt.tweet.details(String(tweetId));
      if (!details) return { ok: false, error: 'Tweet not found', provider: 'rettiwt' };
      if (!details.id && !details.fullText && !details.media) {
        return { ok: false, error: 'Tweet payload incomplete (no legacy fields)', provider: 'rettiwt' };
      }
      return { ok: true, record: fromRettiwt(details), provider: 'rettiwt' };
    } catch (e) {
      const msg = e.message || String(e);
      if (msg.includes('reply_count') || msg.includes("reading 'legacy'")) {
        return {
          ok: false,
          error: `Tweet unavailable or incomplete API payload: ${msg}`,
          provider: 'rettiwt',
        };
      }
      return { ok: false, error: msg, provider: 'rettiwt' };
    }
  }

  return { fetchTweetById };
}

const _default = createRettiwtProvider();

module.exports = {
  createRettiwtProvider,
  fetchTweetById: (...args) => _default.fetchTweetById(...args),
};
