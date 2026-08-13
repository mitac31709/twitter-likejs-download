'use strict';

/**
 * rettiwt-api でログインユーザーのいいね一覧を取得し、
 * Playwright 版と同じチェックポイント・差分出力・like.js マージの流れで同期する。
 *
 * API キー（X Auth Helper 等で取得した Cookie 由来のキー）:
 *   - config.json の twitterCredentials.rettiwtApiKey
 *   - または twitterCredentials.rettiwtApiKeyFile（キーだけを書いたファイルのパス）
 *   - または環境変数 RETTIWT_API_KEY
 *   - Playwright ログイン済みなら: node export-rettiwt-key-from-playwright.js で rettiwt-api-key.txt を生成可
 *
 * 使い方:
 *   node fetch-likes-rettiwt.js
 *   node fetch-likes-rettiwt.js --i-understand --limit 500
 *   node fetch-likes-rettiwt.js --no-merge
 *   node fetch-likes-rettiwt.js --delay-ms=800
 *   node fetch-likes-rettiwt.js --until-boundary
 *       # 境界 ID 列が見つかるか、API のカーソルが尽きるまでページング（既定のページ数上限を外す）
 */

const { Rettiwt } = require('rettiwt-api');
const { createAppContext } = require('../lib/app-context');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { renderStatusLines, markStatusDirty, resetStatusPanel, clearStatusPanel, logSticky } = require('../lib/status-panel');
const {
  loadConfigForHandle,
  loadRettiwtApiKey,
  loadCheckpoint,
  saveCheckpoint,
  resolveBoundarySequence,
  findTailOverlap,
  findBoundaryCutoff,
  printFirstRunWarning,
  writeDiffOutputs,
  insertLikedTweets,
  resolveMaxToCollect,
  parseCommonArgs,
  CHECKPOINT_TOP_COUNT,
} = require('../lib/likes-sync');

ensureEnvLoaded();
const _likes = resolveConfig().likes;
const LIKES_PAGE_SIZE = _likes.likesPageSize;
const MAX_LIKE_PAGES = _likes.maxLikePages;
const DEFAULT_REQUEST_DELAY_MS = _likes.defaultRequestDelayMs;

function parseArgs(argv) {
  const out = {
    ...parseCommonArgs(argv),
    delayMs: DEFAULT_REQUEST_DELAY_MS,
    untilBoundary: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--until-boundary') out.untilBoundary = true;
    else if (a.startsWith('--delay-ms=')) {
      const n = parseInt(a.split('=')[1], 10);
      if (Number.isNaN(n) || n < 0) {
        throw new Error('--delay-ms には 0 以上の整数を指定してください');
      }
      out.delayMs = n;
    }
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isRettiwtParseCrash(err) {
  const msg = String(err?.message || '');
  const stack = String(err?.stack || '');
  return (
    msg.includes("Cannot read properties of undefined (reading '0')") &&
    (stack.includes('rettiwt-api') || stack.includes('User.js') || stack.includes('Tweet.js'))
  );
}

async function fetchLikesPage(rettiwt, cursor = undefined) {
  try {
    if (cursor) return await rettiwt.user.likes(LIKES_PAGE_SIZE, cursor);
    return await rettiwt.user.likes(LIKES_PAGE_SIZE);
  } catch (err) {
    if (isRettiwtParseCrash(err)) {
      const detail =
        'rettiwt-api のレスポンス解析で既知のクラッシュが発生しました。\n' +
        '（X 側レスポンス形式の揺れで発生することがあります）\n' +
        '対処案:\n' +
        '  1) node export-rettiwt-key-from-playwright.js を再実行して API キーを更新\n' +
        '  2) npm i rettiwt-api@latest で再試行\n' +
        '  3) 代替として node fetch-likes-playwright.js を使用';
      const wrapped = new Error(detail);
      wrapped.cause = err;
      throw wrapped;
    }
    throw err;
  }
}

function tweetIdsFromCursoredPage(data) {
  const list = data?.list || [];
  return list.map((t) => String(t.id)).filter(Boolean);
}

/**
 * 最初のページを acc に含めたうえで、boundarySequence が現れるまで likes をページングする。
 */
async function collectNewTweetIdsViaApi(
  rettiwt,
  boundarySequence,
  { maxToCollect, firstData, delayMs, maxLikePages, noPageCap }
) {
  const seq = (boundarySequence || []).map(String).filter(Boolean);
  const acc = tweetIdsFromCursoredPage(firstData);
  let batches = 1;
  const pageCap = maxLikePages != null ? maxLikePages : MAX_LIKE_PAGES;
  const pageCapLabel = noPageCap ? '∞' : String(pageCap);

  const tryFinish = () => {
    if (seq.length === 0) {
      if (acc.length >= maxToCollect) {
        return {
          orderedNew: acc.slice(0, maxToCollect),
          foundBoundary: false,
          truncated: false,
          batches,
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
      batches,
    };
  };

  let done = tryFinish();
  if (done) return done;

  let cursor = firstData?.next;
  while (batches < pageCap && cursor) {
    if (delayMs > 0) await sleep(delayMs);
    const data = await fetchLikesPage(rettiwt, cursor);
    batches++;
    acc.push(...tweetIdsFromCursoredPage(data));
    done = tryFinish();
    if (done) return done;
    if (!seq.length && acc.length >= maxToCollect) {
      return {
        orderedNew: acc.slice(0, maxToCollect),
        foundBoundary: false,
        truncated: false,
        batches,
      };
    }
    cursor = data?.next;

    const boundaryLine =
      seq.length === 0
        ? '境界: なし（取得件数の上限まで）'
        : `境界: ${seq.length} 件の連続 ID を探索中`;
    renderStatusLines([
      '── いいね差分取得（Rettiwt API）──',
      `likes API 呼び出し回数  ${batches} / ${pageCapLabel}`,
      `累積 ID 数  ${acc.length}`,
      boundaryLine,
      `次ページカーソル  ${cursor ? 'あり' : 'なし'}`,
    ]);
  }

  if (seq.length === 0) {
    return {
      orderedNew: acc.slice(0, maxToCollect),
      foundBoundary: false,
      truncated: false,
      batches,
    };
  }
  return {
    orderedNew: acc.slice(0, maxToCollect),
    foundBoundary: false,
    truncated: acc.length > maxToCollect,
    batches,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const ctx = createAppContext({ warnLegacy: false });
  try {
  const { handle, raw } = await loadConfigForHandle();
  const apiKey = await loadRettiwtApiKey(raw);
  const rettiwt = new Rettiwt({ apiKey });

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
    printFirstRunWarning({ viaApi: true });
  }

  const maxToCollect = resolveMaxToCollect(args, boundaryTweetId);

  logSticky(`config の表示用ハンドル: @${handle}`);
  logSticky('（いいね API はログインユーザー自身の一覧を取得します）');
  if (args.delayMs > 0) {
    logSticky(`リクエスト間隔: ${args.delayMs} ms`);
  }

  const firstData = await fetchLikesPage(rettiwt);
  const topBatch = tweetIdsFromCursoredPage(firstData);
  if (topBatch.length === 0) {
    logSticky('いいね一覧が空か、取得に失敗しました。API キー・セッションを確認してください。');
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

  let maxLikePages = MAX_LIKE_PAGES;
  let noPageCap = false;
  if (args.untilBoundary) {
    if (boundarySeq.length) {
      maxLikePages = Number.MAX_SAFE_INTEGER;
      noPageCap = true;
      logSticky(
        '[--until-boundary] 境界が見つかるか、likes API のカーソルが尽きるまでページングします（ページ数の上限は外します）。'
      );
    } else {
      logSticky(
        '[--until-boundary] 境界シーケンスがない（初回相当）ため、通常どおりページ上限 ' + MAX_LIKE_PAGES + ' 回で打ち切ります。'
      );
    }
  }

  resetStatusPanel();
  clearStatusPanel();

  const { orderedNew, foundBoundary, batches, truncated } = await collectNewTweetIdsViaApi(
    rettiwt,
    boundarySeq,
    {
      maxToCollect,
      firstData,
      delayMs: args.delayMs,
      maxLikePages,
      noPageCap,
    }
  );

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

  logSticky(`likes API 取得回数: ${batches}, 差分件数: ${orderedNew.length}`);
  await writeDiffOutputs(orderedNew);

  if (orderedNew.length > 0 && !args.noMerge) {
    try {
      await insertLikedTweets(orderedNew, 'rettiwt');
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
  logSticky(
    `チェックポイントを更新しました（先頭 ID: ${topNow}、先頭列 ${Math.min(topBatch.length, CHECKPOINT_TOP_COUNT)} 件を保存）。`
  );
  } finally {
    ctx.close();
  }
}

main().catch((err) => {
  clearStatusPanel();
  console.error(err.stack || err.message || err);
  process.exit(1);
});
