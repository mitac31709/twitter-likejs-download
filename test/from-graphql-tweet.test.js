'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { fromGraphqlTweet, unwrapTweetResult } = require('../src/lib/twitter/from-graphql-tweet');
const {
  extractTweetsFromLikesResponse,
  extractTweetIdsFromLikesResponse,
  extractCursor,
} = require('../src/lib/twitter/likes-response');
const { toTweetDataJson } = require('../src/lib/twitter/normalize');
const { buildLikeExportItems } = require('../src/lib/likes-sync');

function photoTweetResult() {
  return {
    __typename: 'Tweet',
    rest_id: '1111111111111111111',
    core: {
      user_results: {
        result: {
          __typename: 'User',
          rest_id: '42',
          legacy: {
            screen_name: 'alice',
            name: 'Alice',
            profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg',
          },
        },
      },
    },
    views: { count: '12345' },
    legacy: {
      created_at: 'Mon Jan 01 12:00:00 +0000 2024',
      full_text: 'hello photo',
      lang: 'en',
      favorite_count: 10,
      retweet_count: 2,
      reply_count: 1,
      possibly_sensitive: false,
      id_str: '1111111111111111111',
      extended_entities: {
        media: [
          {
            type: 'photo',
            media_url_https: 'https://pbs.twimg.com/media/ABC.jpg',
            expanded_url: 'https://x.com/alice/status/1111111111111111111/photo/1',
          },
        ],
      },
    },
  };
}

function videoTweetResult() {
  return {
    __typename: 'Tweet',
    rest_id: '2222222222222222222',
    core: {
      user_results: {
        result: {
          rest_id: '99',
          core: { screen_name: 'bob', name: 'Bob' },
          avatar: { image_url: 'https://pbs.twimg.com/profile_images/2/b.jpg' },
        },
      },
    },
    legacy: {
      created_at: 'Tue Jan 02 12:00:00 +0000 2024',
      full_text: 'hello video',
      favorite_count: 3,
      retweet_count: 0,
      reply_count: 0,
      id_str: '2222222222222222222',
      extended_entities: {
        media: [
          {
            type: 'video',
            media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/x.jpg',
            video_info: {
              variants: [
                { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' },
                { bitrate: 256000, content_type: 'video/mp4', url: 'https://video.twimg.com/low.mp4' },
                { bitrate: 2176000, content_type: 'video/mp4', url: 'https://video.twimg.com/hi.mp4' },
              ],
            },
          },
        ],
      },
    },
  };
}

function likesJson(entries) {
  return {
    data: {
      user: {
        result: {
          timeline: {
            timeline: {
              instructions: [{ type: 'TimelineAddEntries', entries }],
            },
          },
        },
      },
    },
  };
}

describe('fromGraphqlTweet', () => {
  it('maps photo tweet fields for tweets table', () => {
    const rec = fromGraphqlTweet(photoTweetResult());
    assert.equal(rec.id, '1111111111111111111');
    assert.equal(rec.description, 'hello photo');
    assert.equal(rec.language, 'en');
    assert.equal(rec.author.username, 'alice');
    assert.equal(rec.author.id, '42');
    assert.equal(rec.statistics.favoriteCount, 10);
    assert.equal(rec.statistics.viewCount, 12345);
    assert.equal(rec.media.length, 1);
    assert.equal(rec.media[0].type, 'photo');
    assert.match(rec.media[0].image, /ABC\.jpg/);
    assert.ok(rec.createdAt.includes('2024'));
  });

  it('unwraps TweetWithVisibilityResults and picks highest bitrate mp4', () => {
    const rec = fromGraphqlTweet({
      __typename: 'TweetWithVisibilityResults',
      tweet: videoTweetResult(),
    });
    assert.equal(rec.id, '2222222222222222222');
    assert.equal(rec.author.username, 'bob');
    assert.equal(rec.media[0].type, 'video');
    assert.equal(rec.media[0].videos[0].url, 'https://video.twimg.com/hi.mp4');
  });

  it('prefers note_tweet text over truncated full_text', () => {
    const base = photoTweetResult();
    base.legacy.full_text = 'short…';
    base.note_tweet = {
      note_tweet_results: { result: { text: 'this is the full long note body' } },
    };
    const rec = fromGraphqlTweet(base);
    assert.equal(rec.description, 'this is the full long note body');
  });

  it('pulls media from retweeted_status when parent has none', () => {
    const rec = fromGraphqlTweet({
      __typename: 'Tweet',
      rest_id: '3333333333333333333',
      core: {
        user_results: {
          result: { rest_id: '1', legacy: { screen_name: 'rt_user', name: 'RT' } },
        },
      },
      legacy: {
        created_at: 'Wed Jan 03 12:00:00 +0000 2024',
        full_text: 'RT @alice: hello photo',
        id_str: '3333333333333333333',
        favorite_count: 0,
        retweet_count: 0,
        reply_count: 0,
      },
      retweeted_status_result: { result: photoTweetResult() },
    });
    assert.equal(rec.id, '3333333333333333333');
    assert.equal(rec.media.length, 1);
    assert.equal(rec.media[0].type, 'photo');
  });

  it('returns null for tombstones', () => {
    assert.equal(unwrapTweetResult({ __typename: 'TweetTombstone' }), null);
    assert.equal(fromGraphqlTweet({ __typename: 'TweetTombstone' }), null);
  });
});

describe('extractTweetsFromLikesResponse', () => {
  it('extracts ordered ids and records from Likes JSON', () => {
    const json = likesJson([
      {
        entryId: 'tweet-1111111111111111111',
        content: {
          itemContent: { tweet_results: { result: photoTweetResult() } },
        },
      },
      {
        entryId: 'cursor-bottom-abc',
        content: {
          __typename: 'TimelineTimelineCursor',
          cursorType: 'Bottom',
          value: 'CURSOR_BOTTOM',
        },
      },
      {
        entryId: 'tweet-2222222222222222222',
        content: {
          itemContent: {
            tweet_results: {
              result: { __typename: 'TweetWithVisibilityResults', tweet: videoTweetResult() },
            },
          },
        },
      },
    ]);

    const tweets = extractTweetsFromLikesResponse(json);
    assert.deepEqual(
      tweets.map((t) => t.id),
      ['1111111111111111111', '2222222222222222222']
    );
    assert.equal(tweets[0].record.author.username, 'alice');
    assert.equal(tweets[1].record.media[0].videos[0].url, 'https://video.twimg.com/hi.mp4');
    assert.deepEqual(extractTweetIdsFromLikesResponse(json), [
      '1111111111111111111',
      '2222222222222222222',
    ]);
    assert.equal(extractCursor(json, 'Bottom'), 'CURSOR_BOTTOM');
  });
});

describe('buildLikeExportItems with records', () => {
  it('fills fullText from record map', () => {
    const map = new Map([['111', { description: 'hi there' }]]);
    const items = buildLikeExportItems(['111'], map);
    assert.equal(items[0].like.fullText, 'hi there');
  });
});

describe('toTweetDataJson from graphql record', () => {
  it('keeps media and author for saveTweetRecord', () => {
    const data = toTweetDataJson(fromGraphqlTweet(photoTweetResult()));
    assert.equal(data.id, '1111111111111111111');
    assert.equal(data.author.username, 'alice');
    assert.equal(data.media.length, 1);
    assert.equal(data.statistics.favoriteCount, 10);
  });
});
