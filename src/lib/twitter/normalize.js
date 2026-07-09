'use strict';

/** twitter-downloader 互換 + SQLite 用の正規化 */

function fromTwitterDownloader(result) {
  if (!result) return null;
  return {
    id: String(result.id),
    createdAt: result.createdAt,
    description: result.description,
    text: result.description,
    possiblySensitive: result.possiblySensitive,
    author: result.author
      ? {
          username: result.author.username,
          name: result.author.username,
          bio: result.author.bio,
        }
      : undefined,
    media: Array.isArray(result.media) ? result.media : [],
    statistics: result.statistics,
  };
}

function fromTwitterScraper(tweet) {
  if (!tweet) return null;
  const media = [];
  if (tweet.photos?.length) {
    for (const p of tweet.photos) {
      media.push({ type: 'photo', image: p.url || p, expandedUrl: p.url || p });
    }
  }
  if (tweet.videos?.length) {
    for (const v of tweet.videos) {
      media.push({
        type: 'video',
        videos: [{ url: v.url || v, content_type: 'video/mp4' }],
        cover: v.preview || v.thumbnail,
      });
    }
  }
  if (tweet.animated?.length) {
    for (const g of tweet.animated) {
      media.push({ type: 'animated_gif', image: g.url || g });
    }
  }
  return {
    id: String(tweet.id || tweet.id_str),
    createdAt: tweet.timeParsed ? tweet.timeParsed.toISOString() : tweet.timestamp,
    description: tweet.text || tweet.fullText,
    text: tweet.text || tweet.fullText,
    possiblySensitive: tweet.sensitiveContent,
    author: {
      username: tweet.username,
      name: tweet.name || tweet.username,
    },
    media,
    statistics: {
      favoriteCount: tweet.likes,
      retweetCount: tweet.retweets,
      replieCount: tweet.replies,
      viewCount: tweet.views,
    },
  };
}

function fromRettiwt(tweet) {
  if (!tweet) return null;
  const media = [];
  if (tweet.media) {
    for (const m of tweet.media) {
      if (m.type === 'photo' || m.type === 'image') {
        media.push({ type: 'photo', image: m.url || m.media_url_https, expandedUrl: m.url });
      } else if (m.type === 'video' || m.type === 'animated_gif') {
        media.push({
          type: m.type,
          videos: m.videos || [{ url: m.url }],
          image: m.preview_url || m.url,
        });
      }
    }
  }
  return {
    id: String(tweet.id),
    createdAt: tweet.createdAt,
    description: tweet.fullText || tweet.text,
    text: tweet.fullText || tweet.text,
    author: tweet.tweetBy
      ? { username: tweet.tweetBy.userName, name: tweet.tweetBy.fullName }
      : undefined,
    media,
  };
}

function toTweetDataJson(record) {
  return {
    id: record.id,
    createdAt: record.createdAt,
    description: record.description || record.text,
    language: record.language,
    possiblySensitive: record.possiblySensitive,
    author: record.author,
    statistics: record.statistics,
    media: record.media || [],
  };
}

module.exports = {
  fromTwitterDownloader,
  fromTwitterScraper,
  fromRettiwt,
  toTweetDataJson,
};
