'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { openDatabase } = require('../src/lib/db');
const { createFollowGraphRepo } = require('../src/lib/repositories/follow-graph');
const { extractKnownFollowers, pickUserFromResult } = require('../src/lib/twitter/followers-you-know');
const { extractCursor } = require('../src/lib/twitter/x-graphql');

function sampleResponse() {
  return {
    data: {
      user: {
        result: {
          timeline: {
            timeline: {
              instructions: [
                {
                  type: 'TimelineAddEntries',
                  entries: [
                    {
                      entryId: 'user-111',
                      content: {
                        itemContent: {
                          itemType: 'TimelineUser',
                          user_results: {
                            result: {
                              rest_id: '111',
                              core: { screen_name: 'alice', name: 'Alice' },
                              avatar: { image_url: 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg' },
                            },
                          },
                        },
                      },
                    },
                    {
                      entryId: 'user-222',
                      content: {
                        itemContent: {
                          itemType: 'TimelineUser',
                          user_results: {
                            result: {
                              rest_id: '222',
                              core: { screen_name: 'bob', name: 'Bob' },
                            },
                          },
                        },
                      },
                    },
                    {
                      entryId: 'cursor-bottom',
                      content: {
                        __typename: 'TimelineTimelineCursor',
                        cursorType: 'Bottom',
                        value: 'CURSOR_BOTTOM',
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    },
  };
}

describe('FollowersYouKnow parser', () => {
  it('extracts users and the bottom cursor', () => {
    const json = sampleResponse();
    const users = extractKnownFollowers(json);
    assert.deepEqual(
      users.map((u) => u.accountId),
      ['111', '222']
    );
    assert.equal(users[0].username, 'alice');
    assert.equal(users[0].name, 'Alice');
    assert.equal(users[0].profileImageUrl, 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg');
    assert.equal(extractCursor(json, 'Bottom'), 'CURSOR_BOTTOM');
  });

  it('reads rest_id from nested user wrappers', () => {
    const user = pickUserFromResult({
      user: { rest_id: '99', core: { screen_name: 'z', name: 'Z' } },
    });
    assert.equal(user.accountId, '99');
    assert.equal(user.username, 'z');
  });
});

describe('follow graph repo', () => {
  let tmpDir;
  let db;
  let repo;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-fyk-'));
    db = openDatabase(path.join(tmpDir, 'test.db'));
    repo = createFollowGraphRepo(() => db);
    db.exec(`INSERT INTO archive_following (account_id) VALUES ('111'), ('222')`);
  });

  afterEach(async () => {
    if (db) db.close();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('seeds following ids, stores known followers, and ranks by count', () => {
    assert.equal(repo.seedFromFollowing(), 2);
    assert.equal(repo.counts().pending, 2);
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [
      { accountId: '222', username: 'bob', name: 'Bob' },
      { accountId: '333', username: 'carol', name: 'Carol' },
    ]);
    repo.markDone('111');
    repo.markInProgress('222', { reset: true });
    repo.addFollowers('222', [{ accountId: '111', username: 'alice', name: 'Alice' }]);
    repo.markDone('222');
    const ranked = repo.ranking({ limit: 10 });
    assert.equal(ranked[0].account_id, '111');
    assert.equal(ranked[0].known_count, 2);
    assert.equal(ranked[1].known_count, 1);
    const followingRank = repo.ranking({ limit: 10, by: 'following' });
    assert.equal(followingRank.length, 3);
    const byId = Object.fromEntries(followingRank.map((r) => [r.account_id, r.following_count]));
    assert.equal(byId['111'], 1);
    assert.equal(byId['222'], 1);
    assert.equal(byId['333'], 1);
    assert.equal(repo.listKnownFollowers('111').length, 2);
    const mutual = repo.network({ mutual: true, limit: 50 });
    assert.equal(mutual.mutual, true);
    assert.equal(mutual.fallback, false);
    assert.equal(mutual.edges.length, 1);
    assert.equal(mutual.nodes.length, 2);
    const alice = mutual.nodes.find((n) => n.id === '111');
    assert.equal(alice.name, 'Alice');
    assert.equal(alice.username, 'alice');
    const directed = repo.network({ mutual: false, limit: 50 });
    assert.ok(directed.edges.length >= 3);
    assert.ok(directed.edges.some((e) => e.mutual));
  });

  it('overlays one-way edges among mutual nodes without adding outsiders', () => {
    repo.seedFromIds(['111', '222', '333']);
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [
      { accountId: '222', username: 'bob', name: 'Bob' },
      { accountId: '333', username: 'carol', name: 'Carol' },
    ]);
    repo.markDone('111');
    repo.markInProgress('222', { reset: true });
    repo.addFollowers('222', [
      { accountId: '111', username: 'alice', name: 'Alice' },
      { accountId: '333', username: 'carol', name: 'Carol' },
    ]);
    repo.markDone('222');
    repo.markInProgress('333', { reset: true });
    repo.addFollowers('333', [{ accountId: '111', username: 'alice', name: 'Alice' }]);
    repo.markDone('333');
    const base = repo.network({ mutual: true, limit: 50 });
    assert.equal(base.nodes.length, 3);
    assert.equal(base.edges.length, 2);
    assert.ok(base.edges.every((e) => e.mutual));
    const overlay = repo.network({ mutual: true, includeDirected: true, limit: 50 });
    assert.equal(overlay.include_directed, true);
    assert.equal(overlay.nodes.length, 3);
    assert.ok(overlay.nodes.every((n) => ['111', '222', '333'].includes(n.id)));
    const oneWay = overlay.edges.filter((e) => !e.mutual);
    assert.equal(oneWay.length, 1);
    assert.equal(oneWay[0].source, '333');
    assert.equal(oneWay[0].target, '222');
    assert.equal(overlay.edges.filter((e) => e.mutual).length, 2);
  });

  it('ranks by how many circle accounts each person follows', () => {
    repo.seedFromIds(['111', '222', '333']);
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [
      { accountId: '222', username: 'bob', name: 'Bob' },
      { accountId: '333', username: 'carol', name: 'Carol' },
    ]);
    repo.markDone('111');
    repo.markInProgress('222', { reset: true });
    repo.addFollowers('222', [
      { accountId: '111', username: 'alice', name: 'Alice' },
      { accountId: '333', username: 'carol', name: 'Carol' },
    ]);
    repo.markDone('222');
    repo.markInProgress('333', { reset: true });
    repo.addFollowers('333', [{ accountId: '111', username: 'alice', name: 'Alice' }]);
    repo.markDone('333');
    const ranked = repo.ranking({ limit: 10, by: 'following' });
    assert.equal(ranked.map((r) => r.account_id).join(','), '111,333,222');
    assert.equal(ranked[0].following_count, 2);
    assert.equal(ranked[1].following_count, 2);
    assert.equal(ranked[2].following_count, 1);
    assert.equal(ranked[0].username, 'alice');
  });

  it('adds the archive owner at the center with follow edges', () => {
    db.prepare(`INSERT INTO archive_meta (key, value_json, updated_at) VALUES ('archive', ?, 't')`).run(
      JSON.stringify({ account: { accountId: '1', username: 'me', accountDisplayName: 'Me' } })
    );
    repo.seedFromFollowing();
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [{ accountId: '222', username: 'bob', name: 'Bob' }]);
    repo.markDone('111');
    repo.markInProgress('222', { reset: true });
    repo.addFollowers('222', [{ accountId: '111', username: 'alice', name: 'Alice' }]);
    repo.markDone('222');
    const net = repo.network({ mutual: true, limit: 50 });
    const me = net.nodes.find((n) => n.is_self);
    assert.ok(me);
    assert.equal(me.id, '1');
    assert.equal(me.username, 'me');
    assert.equal(net.self.id, '1');
    const ego = net.edges.filter((e) => e.ego);
    assert.equal(ego.length, 2);
    assert.ok(ego.every((e) => e.source === '1' && !e.mutual));
    assert.equal(net.nodes.length, 3);
  });

  it('falls back to directed edges when no mutual pairs exist', () => {
    repo.seedFromFollowing();
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [{ accountId: '222', username: 'bob', name: 'Bob' }]);
    repo.markDone('111');
    const net = repo.network({ mutual: true, limit: 50 });
    assert.equal(net.fallback, true);
    assert.equal(net.mutual, false);
    assert.equal(net.edges.length, 1);
    assert.equal(net.nodes.length, 2);
  });

  it('attaches display names and profile images from tweets', () => {
    repo.seedFromFollowing();
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [
      {
        accountId: '222',
        username: 'bob',
        name: 'Bob',
        profileImageUrl: 'https://pbs.twimg.com/profile_images/222/bob_normal.jpg',
      },
    ]);
    repo.markDone('111');
    db.prepare(
      `INSERT INTO tweets (tweet_id, author_id, author_username, author_name, details_json)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      '9',
      '111',
      'alice',
      'Alice',
      JSON.stringify({ author: { profileImageUrl: 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg' } })
    );
    const net = repo.network({ mutual: false, limit: 50 });
    const alice = net.nodes.find((n) => n.id === '111');
    const bob = net.nodes.find((n) => n.id === '222');
    assert.equal(alice.name, 'Alice');
    assert.match(alice.profile_image_url, /alice_normal/);
    assert.equal(bob.name, 'Bob');
    assert.match(bob.profile_image_url, /bob_normal/);
  });

  it('fills missing names and profile images from users', () => {
    repo.seedFromFollowing();
    repo.markInProgress('111', { reset: true });
    repo.addFollowers('111', [{ accountId: '222' }]);
    repo.markDone('111');
    db.prepare(
      `INSERT INTO users (username, name, author_id, profile_image_url, tweet_count, with_media, updated_at)
       VALUES (?, ?, ?, ?, 1, 0, '2024-01-01')`
    ).run('alice', 'Alice', '111', 'https://pbs.twimg.com/profile_images/111/alice_normal.jpg');
    db.prepare(
      `INSERT INTO users (username, name, author_id, profile_image_url, tweet_count, with_media, updated_at)
       VALUES (?, ?, ?, ?, 1, 0, '2024-01-01')`
    ).run('bob', 'Bob', '222', 'https://pbs.twimg.com/profile_images/222/bob_normal.jpg');
    const net = repo.network({ mutual: false, limit: 50 });
    const alice = net.nodes.find((n) => n.id === '111');
    const bob = net.nodes.find((n) => n.id === '222');
    assert.equal(alice.username, 'alice');
    assert.equal(alice.name, 'Alice');
    assert.match(alice.profile_image_url, /alice_normal/);
    assert.equal(bob.username, 'bob');
    assert.equal(bob.name, 'Bob');
    assert.match(bob.profile_image_url, /bob_normal/);
  });

  it('resumes in_progress before pending', () => {
    repo.seedFromFollowing();
    repo.markInProgress('222');
    const next = repo.nextTargets({ limit: 2 });
    assert.equal(next[0].account_id, '222');
    assert.equal(next[0].status, 'in_progress');
  });
});
