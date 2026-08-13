'use strict';

/**
 * Playwright で X (Twitter) のいいね一覧を開き、境界ツイート ID までスクロールして
 * それより手前（新しいいいね側）だけを差分として取得する。
 *
 * チェックポイント・差分出力・like.js マージは likes-sync-lib.js と共有。
 *
 * ログイン: 永続プロファイル (.playwright-twitter-profile) を使用。
 * 初回はブラウザで手動ログインする。
 *
 * 使い方:
 *   npx playwright install chromium   # 初回のみ
 *   node fetch-likes-playwright.js
 *   node fetch-likes-playwright.js --headless
 *   node fetch-likes-playwright.js --i-understand --limit 500
 *   node fetch-likes-playwright.js --no-merge   # like.js へ自動マージしない
 *   node fetch-likes-playwright.js --until-boundary
 *       # 境界 ID 列が見つかるか、新規ツイートが取れず停滞するまでスクロール（既定の回数上限を外す）
 *
 * Rettiwt 用 API キーをプロファイルから書き出す: node export-rettiwt-key-from-playwright.js
 */

const fs = require('fs-extra');
const { chromium } = require('playwright');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { createAppContext } = require('../lib/app-context');
const { renderStatusLines, markStatusDirty, resetStatusPanel, clearStatusPanel, logSticky } = require('../lib/status-panel');
const { ensureLoggedIn } = require('../lib/playwright-auth');
const {
  loadCheckpoint,
  saveCheckpoint,
  loadConfigForHandle,
  resolveBoundarySequence,
  findTailOverlap,
  findBoundaryCutoff,
  printFirstRunWarning,
  writeDiffOutputs,
  insertLikedTweets,
  resolveMaxToCollect,
  parseCommonArgs,
  CHECKPOINT_TOP_COUNT,
  STALL_SCROLLS_BEFORE_BOUNDARY,
  MAX_SCROLLS,
} = require('../lib/likes-sync');

ensureEnvLoaded();
const _cfg = resolveConfig();
const PROFILE_DIR = _cfg.paths.playwrightProfile;
const SCROLL_STEP_PX = _cfg.playwright.scrollStepPx;
const SCROLL_PAUSE_MS = _cfg.playwright.scrollPauseMs;

function parseArgs(argv) {
  const out = {
    ...parseCommonArgs(argv),
    headless: false,
    untilBoundary: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headless') out.headless = true;
    else if (a === '--until-boundary') out.untilBoundary = true;
  }
  return out;
}

async function extractVisibleTweetIds(page) {
  return page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const articles = document.querySelectorAll('article');
    for (const art of articles) {
      const links = art.querySelectorAll('a[href*="/status/"]');
      for (const a of links) {
        const href = a.href || '';
        const m = href.match(/\/status\/(\d{10,22})\b/);
        if (m) {
          const id = m[1];
          if (!seen.has(id)) {
            seen.add(id);
            out.push(id);
          }
          break;
        }
      }
    }
    return out;
  });
}

/**
 * boundarySequence: 前回のいいね欄先頭からの連続 ID（最大5件）。タイムライン上でこの連続列が現れた直前までを差分とする。
 * 空配列のときは初回扱いで、先頭から maxToCollect 件までを取得する。
 */
async function collectNewTweetIds(
  page,
  boundarySequence,
  { maxToCollect, stallLimit, initialAcc, maxScrolls, noScrollCap }
) {
  const seq = (boundarySequence || []).map(String).filter(Boolean);
  const acc = initialAcc ? initialAcc.map(String) : [];
  const seen = new Set(acc);
  let scrolls = 0;
  let stall = 0;
  const scrollCap = maxScrolls != null ? maxScrolls : MAX_SCROLLS;
  const capLabel = noScrollCap ? '∞' : String(scrollCap);

  const tryFinish = () => {
    if (seq.length === 0) {
      if (acc.length >= maxToCollect) {
        return {
          orderedNew: acc.slice(0, maxToCollect),
          foundBoundary: false,
          truncated: false,
          scrolls,
        };
      }
      return null;
    }
    const hit = findBoundaryCutoff(acc, seq);
    if (!hit) return null;
    const raw = acc.slice(0, hit.cutoffIndex);
    if (hit.mode === 'ordered' && hit.usedSuffixFrom > 0) {
      logSticky(
        `境界判定: 順序一致（ギャップ許容）でチェックポイント末尾 ${hit.matchedCount} 件を検出（先頭 ${hit.usedSuffixFrom} 件は未一致）`
      );
    } else if (hit.mode === 'ordered') {
      logSticky(`境界判定: 順序一致（ギャップ許容）で ${hit.matchedCount} 件を検出`);
    }
    const orderedNew = raw.slice(0, maxToCollect);
    return {
      orderedNew,
      foundBoundary: true,
      truncated: raw.length > maxToCollect,
      scrolls,
    };
  };

  let done = tryFinish();
  if (done) return done;

  while (scrolls < scrollCap) {
    const batch = await extractVisibleTweetIds(page);
    const accLenBefore = acc.length;

    for (const id of batch) {
      const sid = String(id);
      if (!seen.has(sid)) {
        seen.add(sid);
        acc.push(sid);
      }
    }

    done = tryFinish();
    if (done) return done;

    if (acc.length === accLenBefore && batch.length === 0) {
      stall++;
      if (stall >= stallLimit) {
        markStatusDirty();
        logSticky('新しいツイートが見つからずスクロールが停滞しました。ここで打ち切ります。');
        break;
      }
    } else {
      stall = 0;
    }

    await page.mouse.wheel(0, SCROLL_STEP_PX);
    await page.waitForTimeout(SCROLL_PAUSE_MS);
    scrolls++;

    const boundaryLine =
      seq.length === 0
        ? '境界: なし（取得件数の上限まで）'
        : `境界: ${seq.length} 件の連続 ID を探索中`;
    renderStatusLines([
      '── いいね差分取得（Playwright）──',
      `スクロール回数  ${scrolls} / ${capLabel}`,
      `ユニーク ID 数  ${acc.length}`,
      boundaryLine,
      `停滞  ${stall} / ${stallLimit}（この間新規 0 件）`,
    ]);
  }

  if (seq.length === 0) {
    return {
      orderedNew: acc.slice(0, maxToCollect),
      foundBoundary: false,
      truncated: false,
      scrolls,
    };
  }
  return {
    orderedNew: acc.slice(0, maxToCollect),
    foundBoundary: false,
    truncated: acc.length > maxToCollect,
    scrolls,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const ctx = createAppContext({ warnLegacy: false });
  try {
  const { handle } = await loadConfigForHandle();
  const checkpoint = await loadCheckpoint();
  const { top5: savedTop5, source: boundarySource, boundaryTweetId } = await resolveBoundarySequence(checkpoint);

  if (boundarySource === 'checkpoint') {
    logSticky(`チェックポイント: いいね欄先頭 ID 列 ${savedTop5.length} 件（最大 ${CHECKPOINT_TOP_COUNT} 件まで保持）`);
    logSticky(
      '  先頭 ID: ' +
        savedTop5.slice(0, 3).join(', ') +
        (savedTop5.length > 3 ? ` …（ほか ${savedTop5.length - 3} 件）` : '')
    );
  } else if (boundarySource === 'database') {
    logSticky(`境界の基準: liked_tweets 先頭 ${savedTop5.length} 件`);
  } else {
    printFirstRunWarning();
  }

  const maxToCollect = resolveMaxToCollect(args, boundaryTweetId);

  await fs.ensureDir(PROFILE_DIR);

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: args.headless,
    viewport: { width: 1280, height: 900 },
    locale: 'ja-JP',
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    await ensureLoggedIn(page, { headless: args.headless });

    const likesUrl = `https://x.com/${handle}/likes`;
    logSticky(`いいね一覧を開きます: ${likesUrl}`);
    await page.goto(likesUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(2500);

    const topBatch = await extractVisibleTweetIds(page);
    if (topBatch.length === 0) {
      logSticky(
        'タイムライン上にツイートが見つかりませんでした。セレクタ変更・未ログイン・読み込み待ちの可能性があります。'
      );
      return;
    }

    const topNow = topBatch[0];
    logSticky(`先頭ツイート ID: ${topNow}`);

    const scanIds = topBatch.slice(0, Math.max(24, CHECKPOINT_TOP_COUNT));
    let overlap = null;
    if (savedTop5.length >= 2) {
      overlap = findTailOverlap(scanIds, savedTop5);
      if (overlap && overlap.newCount === 0) {
        logSticky(
          `いいね欄先頭とチェックポイント（先頭最大 ${CHECKPOINT_TOP_COUNT} 件の連続一致で照合）: 新しい差分はありません。`
        );
        if (overlap.matchedSuffixFrom > 0) {
          logSticky(
            `  （チェックポイント先頭 ${overlap.matchedSuffixFrom} 件は一覧に無く、以降 ${overlap.suffix.length} 件の連続で位置を合わせました）`
          );
        }
        await saveCheckpoint({
          previousTopTweetId: topNow,
          topTweetIds5: topBatch.slice(0, CHECKPOINT_TOP_COUNT),
          updatedAt: new Date().toISOString(),
        });
        await writeDiffOutputs([]);
        return;
      }
    } else if (savedTop5.length === 1 && topNow === savedTop5[0]) {
      logSticky('先頭ツイート ID が前回と同一です。差分はありません。');
      await saveCheckpoint({
        previousTopTweetId: topNow,
        topTweetIds5: topBatch.slice(0, CHECKPOINT_TOP_COUNT),
        updatedAt: new Date().toISOString(),
      });
      await writeDiffOutputs([]);
      return;
    }

    let boundarySeq = savedTop5.slice();
    if (overlap && overlap.suffix && overlap.suffix.length) {
      boundarySeq = overlap.suffix;
      if (overlap.newCount > 0 || overlap.matchedSuffixFrom > 0) {
        logSticky(
          `差分終端の目印: チェックポイントの連続 ${boundarySeq.length} 件（先頭からの新規 ${overlap.newCount} 件ぶんを検出）`
        );
      }
    }

    const stallLimit = boundarySeq.length ? STALL_SCROLLS_BEFORE_BOUNDARY : 10;

    let maxScrolls = MAX_SCROLLS;
    let noScrollCap = false;
    if (args.untilBoundary) {
      if (boundarySeq.length) {
        maxScrolls = Number.MAX_SAFE_INTEGER;
        noScrollCap = true;
        logSticky(
          '[--until-boundary] 境界が見つかるか、新しいツイートが取れず停滞するまでスクロールします（スクロール回数の上限は外します）。'
        );
      } else {
        logSticky(
          '[--until-boundary] 境界シーケンスがない（初回相当）ため、通常どおりスクロール上限 ' + MAX_SCROLLS + ' 回で打ち切ります。'
        );
      }
    }

    resetStatusPanel();
    clearStatusPanel();

    const { orderedNew, foundBoundary, scrolls, truncated } = await collectNewTweetIds(page, boundarySeq, {
      maxToCollect,
      stallLimit,
      initialAcc: topBatch.map(String),
      maxScrolls,
      noScrollCap,
    });

    markStatusDirty();
    clearStatusPanel();

    if (truncated) {
      logSticky(`警告: 差分が上限 ${maxToCollect} 件で切り詰めました。`);
    }

    if (boundarySeq.length && !foundBoundary && orderedNew.length > 0) {
      logSticky(
        `警告: 境界となる連続 ID 列（${boundarySeq.length} 件）が見つかりませんでした。取得した ${orderedNew.length} 件を差分として出力します。`
      );
    }

    logSticky(`スクロール回数: ${scrolls}, 差分件数: ${orderedNew.length}`);
    await writeDiffOutputs(orderedNew);

    if (orderedNew.length > 0 && !args.noMerge) {
      try {
        await insertLikedTweets(orderedNew, 'playwright');
      } catch (e) {
        console.error(`liked_tweets への登録に失敗しました: ${e.message}`);
        console.error('likes-playwright-diff.json は残しています。');
      }
    } else if (orderedNew.length > 0 && args.noMerge) {
      logSticky('(--no-merge のため DB は更新していません)');
    }

    await saveCheckpoint({
      previousTopTweetId: topNow,
      topTweetIds5: topBatch.slice(0, CHECKPOINT_TOP_COUNT),
      updatedAt: new Date().toISOString(),
    });
    logSticky(`チェックポイントを更新しました（先頭 ID: ${topNow}、先頭列 ${Math.min(topBatch.length, CHECKPOINT_TOP_COUNT)} 件を保存）。`);
  } finally {
    await context.close();
  }
  } finally {
    ctx.close();
  }
}

main().catch((err) => {
  clearStatusPanel();
  console.error(err.stack || err.message || err);
  process.exit(1);
});
