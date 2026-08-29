'use strict';

const { fromGraphqlTweet, unwrapTweetResult } = require('./from-graphql-tweet');

function deepCollectValues(root, keyName, out) {
  if (!root || typeof root !== 'object') return;
  if (Array.isArray(root)) {
    for (const v of root) deepCollectValues(v, keyName, out);
    return;
  }
  for (const [k, v] of Object.entries(root)) {
    if (k === keyName) out.push(v);
    deepCollectValues(v, keyName, out);
  }
}

function normalizeTweetId(value) {
  const s = String(value || '');
  return /^\d{10,22}$/.test(s) ? s : null;
}

function pickRawTweetResultFromEntry(entry) {
  const result = entry?.content?.itemContent?.tweet_results?.result;
  if (!result) {
    const entryId = String(entry?.entryId || '');
    const byEntryId = entryId.match(/^tweet-(\d{10,22})$/);
    if (byEntryId) return { idOnly: byEntryId[1], raw: null };
    return null;
  }
  return { idOnly: null, raw: result };
}

/**
 * Likes GraphQL JSON → 順序付き { id, record|null }[]
 * record は正規化済み。パース不能でも id だけ拾える場合は record: null。
 */
function extractTweetsFromLikesResponse(json) {
  const allEntries = [];
  deepCollectValues(json, 'entries', allEntries);
  const tweets = [];
  const seen = new Set();

  for (const list of allEntries) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const picked = pickRawTweetResultFromEntry(entry);
      if (!picked) continue;

      let id = picked.idOnly;
      let record = null;

      if (picked.raw) {
        record = fromGraphqlTweet(picked.raw);
        if (record?.id) {
          id = record.id;
        } else {
          const unwrapped = unwrapTweetResult(picked.raw);
          id =
            normalizeTweetId(unwrapped?.rest_id) ||
            normalizeTweetId(unwrapped?.legacy?.id_str) ||
            normalizeTweetId(picked.raw?.rest_id) ||
            normalizeTweetId(picked.raw?.legacy?.id_str) ||
            id;
        }
      }

      if (!id || seen.has(id)) continue;
      seen.add(id);
      tweets.push({ id, record });
    }
  }

  return tweets;
}

function extractTweetIdsFromLikesResponse(json) {
  return extractTweetsFromLikesResponse(json).map((t) => t.id);
}

function extractCursor(json, targetType) {
  const allEntries = [];
  deepCollectValues(json, 'entries', allEntries);
  let lastFound = null;
  for (const list of allEntries) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const content = entry?.content;
      if (
        content?.__typename === 'TimelineTimelineCursor' &&
        content.cursorType === targetType &&
        content.value
      ) {
        lastFound = String(content.value);
      }
    }
  }
  return lastFound;
}

module.exports = {
  deepCollectValues,
  extractTweetsFromLikesResponse,
  extractTweetIdsFromLikesResponse,
  extractCursor,
  normalizeTweetId,
};
