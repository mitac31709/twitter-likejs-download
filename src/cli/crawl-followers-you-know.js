'use strict';

/**
 * フォロー中アカウントごとに FollowersYouKnow を取得し、円内フォロワー数を保存する。
 *
 *   npm run follow-graph:crawl
 *   npm run follow-graph:crawl -- --limit=20 --delay-ms=800
 *   npm run follow-graph:crawl -- --user-id=2079511174090289152
 *   npm run follow-graph:rank
 *   npm run follow-graph:capture-spec
 */

const fs = require('fs');
const path = require('path');
const { createAppContext } = require('../lib/app-context');
const { createFollowGraphRepo } = require('../lib/repositories/follow-graph');
const { loadYtdAccountIds } = require('../lib/archive-ytd');
const { loadGraphqlCookies, sleep } = require('../lib/twitter/x-graphql');
const {
  DEFAULT_COUNT,
  DEFAULT_QUERY_ID,
  loadSpec,
  fetchFollowersYouKnowPage,
} = require('../lib/twitter/followers-you-know');
const { renderStatusLines, resetStatusPanel, clearStatusPanel, logSticky } = require('../lib/status-panel');

function parseArgs(argv) {
  const out = {
    limit: null,
    delayMs: 800,
    count: DEFAULT_COUNT,
    retryErrors: false,
    userId: null,
    rankOnly: false,
    rankLimit: 50,
    maxPages: 50,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--rank' || a === '--rank-only') out.rankOnly = true;
    else if (a === '--retry-errors') out.retryErrors = true;
    else if (a.startsWith('--limit=')) out.limit = parsePositiveInt(a, 1, 100000);
    else if (a.startsWith('--delay-ms=')) out.delayMs = parsePositiveInt(a, 0, 600000, { allowZero: true });
    else if (a.startsWith('--count=')) out.count = parsePositiveInt(a, 1, 100);
    else if (a.startsWith('--rank-limit=')) out.rankLimit = parsePositiveInt(a, 1, 5000);
    else if (a.startsWith('--max-pages=')) out.maxPages = parsePositiveInt(a, 1, 500);
    else if (a.startsWith('--user-id=')) {
      const s = String(a.split('=')[1] || '').trim();
      if (!/^\d{5,30}$/.test(s)) throw new Error('--user-id は数値 ID で指定してください');
      out.userId = s;
    }
  }
  return out;
}

function parsePositiveInt(arg, min, max, { allowZero = false } = {}) {
  const n = parseInt(String(arg).split('=')[1], 10);
  if (!Number.isFinite(n) || (!allowZero && n < min) || (allowZero && n < min) || n > max) {
    throw new Error(`${arg.split('=')[0]} には ${min} 以上 ${max} 以下の整数を指定してください`);
  }
  return n;
}

function printRanking(rows, { title, countKey, empty }) {
  if (!rows.length) {
    console.log(empty);
    return;
  }
  console.log(title);
  rows.forEach((row, i) => {
    const who = row.username ? `@${row.username}` : row.account_id;
    const name = row.name ? ` ${row.name}` : '';
    console.log(`${String(i + 1).padStart(3, ' ')}. ${String(row[countKey]).padStart(5, ' ')}  ${who}${name}`);
  });
}

function printRankings(repo, limit) {
  printRanking(repo.ranking({ limit, by: 'followers' }), {
    title: '円内フォロワー数ランキング（この人をフォローしている円内アカウント）',
    countKey: 'known_count',
    empty: '完了済みの対象がありません。先にクロールしてください。',
  });
  console.log('');
  printRanking(repo.ranking({ limit, by: 'following' }), {
    title: '円内フォロー数ランキング（この人がフォローしている円内アカウント）',
    countKey: 'following_count',
    empty: '円内フォローの記録がありません。先にクロールしてください。',
  });
}

function seedTargets(repo, ctx) {
  let seeded = repo.seedFromFollowing();
  if (seeded) {
    logSticky(`archive_following から ${seeded.toLocaleString()} 件を登録しました`);
  } else {
    const followingJs = path.join(ctx.config.paths.root, 'following.js');
    if (fs.existsSync(followingJs)) {
      const ids = loadYtdAccountIds(followingJs, 'following');
      seeded = repo.seedFromIds(ids);
      logSticky(`following.js から ${seeded.toLocaleString()} 件を登録しました`);
    }
  }
  const hydrated = repo.hydrateUsernamesFromTweets();
  if (hydrated) logSticky(`ツイートから username を ${hydrated.toLocaleString()} 件補完しました`);
  return repo.counts();
}

async function crawlOne(repo, cookies, spec, target, args, onRateLimited) {
  const reset = target.status !== 'in_progress' || !target.cursor;
  repo.markInProgress(target.account_id, { reset });
  let cursor = reset ? null : target.cursor;
  let pages = reset ? 0 : target.page_count || 0;
  while (pages < args.maxPages) {
    const page = await fetchFollowersYouKnowPage({
      userId: target.account_id,
      cursor,
      count: args.count,
      cookies,
      spec,
      onRateLimited,
    });
    repo.addFollowers(target.account_id, page.users);
    pages += 1;
    const known = repo.savePageProgress(target.account_id, {
      cursor: page.nextCursor || null,
      pageCount: pages,
    });
    if (!page.nextCursor || page.users.length === 0) {
      repo.markDone(target.account_id);
      return { known, pages, done: true };
    }
    cursor = page.nextCursor;
    if (args.delayMs > 0) await sleep(args.delayMs);
  }
  const known = repo.markDone(target.account_id);
  return { known, pages, done: true, truncated: true };
}

async function main() {
  const args = parseArgs(process.argv);
  const ctx = createAppContext({ warnLegacy: false });
  const repo = createFollowGraphRepo(() => ctx.db);
  try {
    if (args.userId) repo.seedFromIds([args.userId]);
    const countsBefore = seedTargets(repo, ctx);
    if (args.rankOnly) {
      printRankings(repo, args.rankLimit);
      const c = repo.counts();
      console.log(`\n進捗: done ${c.done} / ${c.total}  (pending ${c.pending}, error ${c.error})`);
      return;
    }

    const cookies = loadGraphqlCookies();
    const spec = await loadSpec();
    if (spec?.queryId) logSticky(`FollowersYouKnow queryId: ${spec.queryId}`);
    else logSticky(`FollowersYouKnow queryId: 既定 ${DEFAULT_QUERY_ID}`);

    const limit = args.userId ? 1 : args.limit != null ? args.limit : Math.max(1, countsBefore.pending + countsBefore.in_progress);
    const targets = repo.nextTargets({
      limit,
      retryErrors: args.retryErrors,
      userId: args.userId,
    });
    if (!targets.length) {
      console.log('クロール対象がありません。');
      printRankings(repo, args.rankLimit);
      return;
    }

    logSticky(`今すぐ処理する対象: ${targets.length.toLocaleString()} 件（delay ${args.delayMs}ms）`);
    resetStatusPanel();
    let ok = 0;
    let failed = 0;
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const label = target.username ? `@${target.username}` : target.account_id;
      const onRateLimited = ({ attempt, waitMs }) => {
        renderStatusLines([
          '── FollowersYouKnow ──',
          `対象  ${i + 1} / ${targets.length}  ${label}`,
          `状態  429 待機 ${Math.ceil(waitMs / 1000)}s (try ${attempt})`,
        ]);
      };
      renderStatusLines([
        '── FollowersYouKnow ──',
        `対象  ${i + 1} / ${targets.length}  ${label}`,
        `成功 ${ok} / 失敗 ${failed}`,
      ]);
      try {
        if (i > 0 && args.delayMs > 0) await sleep(args.delayMs);
        const result = await crawlOne(repo, cookies, spec, target, args, onRateLimited);
        ok += 1;
        logSticky(`${label}: ${result.known} 人` + (result.truncated ? ' (ページ上限)' : ''));
      } catch (err) {
        failed += 1;
        const msg = err && err.message ? err.message : String(err);
        repo.markError(target.account_id, msg);
        logSticky(`${label}: 失敗 ${msg.split('\n')[0]}`);
      }
    }
    clearStatusPanel();
    const after = repo.counts();
    console.log(`完了: 成功 ${ok}, 失敗 ${failed} / 全体 done ${after.done} / ${after.total}`);
    printRankings(repo, args.rankLimit);
  } finally {
    clearStatusPanel();
    ctx.close();
  }
}

main().catch((err) => {
  clearStatusPanel();
  console.error(err.stack || err.message || err);
  process.exit(1);
});
