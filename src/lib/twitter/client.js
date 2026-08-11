'use strict';

const { createScraperProvider } = require('./scraper-provider');
const { createRettiwtProvider } = require('./rettiwt-provider');

/**
 * @param {{ cookie?: string|null, rettiwtApiKey?: string|null }} [options]
 */
function createTwitterClient(options = {}) {
  const scraperProvider = createScraperProvider({ cookie: options.cookie });
  const rettiwtProvider = createRettiwtProvider({ rettiwtApiKey: options.rettiwtApiKey });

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

  return {
    fetchTweetById,
    scraperProvider,
    rettiwtProvider,
  };
}

const _default = createTwitterClient();

module.exports = {
  createTwitterClient,
  fetchTweetById: (...args) => _default.fetchTweetById(...args),
  scraperProvider: _default.scraperProvider,
  rettiwtProvider: _default.rettiwtProvider,
};
