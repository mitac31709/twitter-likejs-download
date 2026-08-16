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
    assert.equal(repo.listKnownFollowers('111').length, 2);
  });

  it('resumes in_progress before pending', () => {
    repo.seedFromFollowing();
    repo.markInProgress('222');
    const next = repo.nextTargets({ limit: 2 });
    assert.equal(next[0].account_id, '222');
    assert.equal(next[0].status, 'in_progress');
  });
});
