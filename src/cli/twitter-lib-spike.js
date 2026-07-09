'use strict';

/**
 * ツイート取得ライブラリ比較スパイク
 * 使い方: npm run twitter:spike -- <tweetId> [tweetId2 ...]
 */

const { fetchTweetById } = require('../lib/twitter/client');
const { scraperProvider } = require('../lib/twitter/client');
const { rettiwtProvider } = require('../lib/twitter/client');
const { readCookieFromEnv, readRettiwtApiKey, warnIfLegacyConfig } = require('../lib/config');

async function tryProvider(name, fn, tweetId) {
  const start = Date.now();
  try {
    const res = await fn(tweetId);
    const ms = Date.now() - start;
    if (res.ok) {
      const media = res.record?.media?.length ?? 0;
      console.log(`  [OK] ${name} (${ms}ms) — media: ${media}, author: @${res.record?.author?.username || '?'}`);
      return true;
    }
    console.log(`  [NG] ${name} (${ms}ms) — ${res.error}`);
    return false;
  } catch (e) {
    console.log(`  [ERR] ${name} — ${e.message}`);
    return false;
  }
}

async function main() {
  warnIfLegacyConfig();
  const ids = process.argv.slice(2).filter(Boolean);
  if (!ids.length) {
    console.log('使い方: npm run twitter:spike -- <tweetId> [tweetId2 ...]');
    console.log('環境: TWITTER_COOKIE（必須）、RETTIWT_API_KEY（任意）');
    process.exit(1);
  }

  console.log('Cookie:', readCookieFromEnv() ? '設定済み' : '未設定');
  console.log('Rettiwt API key:', readRettiwtApiKey() ? '設定済み' : '未設定');
  console.log('');

  for (const id of ids) {
    console.log(`=== Tweet ${id} ===`);
    await tryProvider('twitter-scraper', scraperProvider.fetchTweetById, id);
    await tryProvider('rettiwt', rettiwtProvider.fetchTweetById, id);
    await tryProvider('adapter (fallback chain)', fetchTweetById, id);
    console.log('');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
