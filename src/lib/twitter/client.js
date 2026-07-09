'use strict';

const scraperProvider = require('./scraper-provider');
const rettiwtProvider = require('./rettiwt-provider');

/**
 * @param {string} tweetId
 * @returns {Promise<{ ok: boolean, record?: object, error?: string, provider?: string }>}
 */
async function fetchTweetById(tweetId) {
  const providers = [
    { name: 'twitter-scraper', fn: scraperProvider.fetchTweetById },
    { name: 'rettiwt', fn: rettiwtProvider.fetchTweetById },
  ];
  const errors = [];
  for (const p of providers) {
    try {
      const res = await p.fn(tweetId);
      if (res.ok) return res;
      errors.push(`${p.name}: ${res.error}`);
    } catch (e) {
      errors.push(`${p.name}: ${e.message || e}`);
    }
  }
  return { ok: false, error: errors.join(' | '), provider: 'none' };
}

module.exports = {
  fetchTweetById,
  scraperProvider,
  rettiwtProvider,
};
