'use strict';

/**
 * X GraphQL timeline Tweet result → saveTweetRecord / toTweetDataJson 互換レコード。
 */

function unwrapTweetResult(result) {
  if (!result || typeof result !== 'object') return null;
  const typename = result.__typename;
  if (typename === 'TweetTombstone' || typename === 'TweetUnavailable') return null;
  if (result.tweet && typeof result.tweet === 'object') {
    return unwrapTweetResult(result.tweet);
  }
  return result;
}

function parseTwitterDate(createdAt) {
  if (!createdAt) return null;
  const d = new Date(createdAt);
  return Number.isNaN(d.getTime()) ? String(createdAt) : d.toISOString();
}

function pickAuthor(userResult) {
  if (!userResult || typeof userResult !== 'object') return undefined;
  const inner = userResult.result && typeof userResult.result === 'object' ? userResult.result : userResult;
  if (!inner || typeof inner !== 'object') return undefined;
  if (inner.__typename === 'UserUnavailable') return undefined;

  const legacy = inner.legacy && typeof inner.legacy === 'object' ? inner.legacy : {};
  const core = inner.core && typeof inner.core === 'object' ? inner.core : {};
  const avatar = inner.avatar && typeof inner.avatar === 'object' ? inner.avatar : {};

  const username = legacy.screen_name || core.screen_name || null;
  if (!username && !inner.rest_id) return undefined;

  const name = legacy.name || core.name || username || null;
  const id = inner.rest_id || legacy.id_str || null;
  const profileImageUrl =
    avatar.image_url ||
    legacy.profile_image_url_https ||
    legacy.profile_image_url ||
    core.profile_image_url_https ||
    null;

  const author = {
    username: username ? String(username) : null,
    name: name ? String(name) : null,
  };
  if (id) author.id = String(id);
  if (profileImageUrl) author.profileImageUrl = String(profileImageUrl);
  if (legacy.profile_banner_url) author.profileBannerUrl = String(legacy.profile_banner_url);
  return author;
}

function pickBestVideoVariant(variants) {
  const list = Array.isArray(variants) ? variants : [];
  const mp4s = list.filter((v) => v && v.content_type === 'video/mp4' && v.url);
  if (!mp4s.length) {
    const any = list.find((v) => v && v.url);
    return any || null;
  }
  mp4s.sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  return mp4s[0];
}

function mediaListFromLegacy(legacy) {
  if (!legacy || typeof legacy !== 'object') return [];
  const extended = legacy.extended_entities?.media;
  if (Array.isArray(extended) && extended.length) return extended;
  const entities = legacy.entities?.media;
  if (Array.isArray(entities) && entities.length) return entities;
  return [];
}

function mapGraphqlMedia(mediaArr) {
  const media = [];
  for (const m of mediaArr) {
    if (!m || typeof m !== 'object') continue;
    const type = m.type || 'unknown';
    const image = m.media_url_https || m.media_url || null;
    const expandedUrl = m.expanded_url || image || null;

    if (type === 'photo' || type === 'image') {
      media.push({
        type: 'photo',
        image: image || expandedUrl,
        expandedUrl: expandedUrl || image,
      });
      continue;
    }

    if (type === 'video' || type === 'animated_gif') {
      const best = pickBestVideoVariant(m.video_info?.variants);
      const url = best?.url || null;
      media.push({
        type,
        videos: url
          ? [{ url, content_type: best.content_type || 'video/mp4', bitrate: best.bitrate }]
          : [],
        cover: image || undefined,
        image: image || undefined,
        expandedUrl: expandedUrl || undefined,
      });
      continue;
    }

    media.push({
      type,
      image: image || undefined,
      expandedUrl: expandedUrl || undefined,
    });
  }
  return media;
}

function pickNoteTweetText(tweet) {
  const note = tweet?.note_tweet?.note_tweet_results?.result;
  if (!note || typeof note !== 'object') return null;
  if (typeof note.text === 'string' && note.text.trim()) return note.text;
  if (typeof note.plaintext === 'string' && note.plaintext.trim()) return note.plaintext;
  return null;
}

function toCount(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

/**
 * @param {object} result GraphQL tweet_results.result（TweetWithVisibilityResults 可）
 * @returns {object|null} fromTwitterScraper 互換レコード
 */
function fromGraphqlTweet(result) {
  const tweet = unwrapTweetResult(result);
  if (!tweet) return null;

  const legacy = tweet.legacy && typeof tweet.legacy === 'object' ? tweet.legacy : {};
  const id = tweet.rest_id || legacy.id_str;
  if (!id || !/^\d{10,22}$/.test(String(id))) return null;

  let mediaLegacy = legacy;
  const mediaDirect = mediaListFromLegacy(legacy);
  if (!mediaDirect.length) {
    const rt = unwrapTweetResult(tweet.retweeted_status_result?.result);
    if (rt?.legacy) mediaLegacy = rt.legacy;
  }

  const text = pickNoteTweetText(tweet) || legacy.full_text || legacy.text || '';
  const viewsRaw = tweet.views?.count ?? tweet.views?.count_str ?? null;

  return {
    id: String(id),
    createdAt: parseTwitterDate(legacy.created_at),
    description: text,
    text,
    language: legacy.lang || undefined,
    possiblySensitive: Boolean(legacy.possibly_sensitive),
    author: pickAuthor(tweet.core?.user_results),
    media: mapGraphqlMedia(mediaListFromLegacy(mediaLegacy)),
    statistics: {
      favoriteCount: toCount(legacy.favorite_count),
      retweetCount: toCount(legacy.retweet_count),
      replieCount: toCount(legacy.reply_count),
      viewCount: toCount(viewsRaw),
    },
  };
}

module.exports = {
  unwrapTweetResult,
  fromGraphqlTweet,
  pickAuthor,
  mapGraphqlMedia,
};
