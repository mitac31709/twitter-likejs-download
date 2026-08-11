'use strict';

const fs = require('fs-extra');
const paths = require('./paths');
const { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded } = require('./config');
const likedRepo = require('./repositories/liked-tweets');
const checkpointRepo = require('./repositories/checkpoint');

function likesDefaults() {
  ensureEnvLoaded();
  return resolveConfig().likes;
}

function parseCommonArgs(argv) {
  const out = { iUnderstand: false, limit: null, noMerge: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--i-understand') out.iUnderstand = true;
    else if (a === '--no-merge') out.noMerge = true;
    else if (a.startsWith('--limit=')) out.limit = parseInt(a.split('=')[1], 10);
    else if (a === '--limit' && argv[i + 1]) out.limit = parseInt(argv[++i], 10);
  }
  if (out.limit != null && (Number.isNaN(out.limit) || out.limit < 1)) {
    throw new Error('--limit には 1 以上の整数を指定してください');
  }
  return out;
}

async function loadConfigForHandle() {
  const handle = getXHandle();
  return { handle, raw: {} };
}

async function loadRettiwtApiKeyFromConfig() {
  const key = readRettiwtApiKey();
  if (!key) {
    throw new Error(
      'Rettiwt 用の API キーが必要です。.env に RETTIWT_API_KEY または RETTIWT_API_KEY_FILE を設定してください。'
    );
  }
  return key;
}

async function loadCheckpoint() {
  return checkpointRepo.loadCheckpoint();
}

async function saveCheckpoint(data) {
  checkpointRepo.saveCheckpoint(data);
}

function getTopLikedTweetIds(n) {
  return likedRepo.getTopLikedTweetIds(n);
}

function findTailOverlap(currentIds, savedTop) {
  const save = savedTop.filter(Boolean).map(String);
  if (save.length === 0) return null;
  const cur = currentIds.map(String);
  const maxStart = Math.min(cur.length, 24);
  for (let newCount = 0; newCount <= maxStart; newCount++) {
    const rest = cur.slice(newCount);
    for (let k = 0; k < save.length; k++) {
      const suff = save.slice(k);
      if (suff.length === 0) continue;
      if (rest.length < suff.length) continue;
      let ok = true;
      for (let i = 0; i < suff.length; i++) {
        if (rest[i] !== suff[i]) {
          ok = false;
          break;
        }
      }
      if (ok) return { newCount, matchedSuffixFrom: k, suffix: suff };
    }
  }
  return null;
}

function indexOfSubsequence(arr, sub) {
  if (!sub.length) return 0;
  const a = arr.map(String);
  const s = sub.map(String);
  outer: for (let i = 0; i <= a.length - s.length; i++) {
    for (let j = 0; j < s.length; j++) {
      if (a[i + j] !== s[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function findBoundaryCutoff(arr, boundarySeq, options = {}) {
  const a = arr.map(String);
  const seq = boundarySeq.map(String).filter(Boolean);
  if (seq.length === 0) return null;

  const exact = indexOfSubsequence(a, seq);
  if (exact >= 0) {
    return { cutoffIndex: exact, mode: 'exact', matchedCount: seq.length, usedSuffixFrom: 0 };
  }

  const maxGap = Number.isFinite(options.maxGap) ? Math.max(1, options.maxGap) : 120;
  const maxSpan = Number.isFinite(options.maxSpan) ? Math.max(1, options.maxSpan) : 2000;
  const minOrderedMatchesDefault = seq.length >= 3 ? 3 : seq.length;
  const minOrderedMatches = Number.isFinite(options.minOrderedMatches)
    ? Math.max(2, Math.min(seq.length, options.minOrderedMatches))
    : minOrderedMatchesDefault;

  let best = null;
  for (let suffixFrom = 0; suffixFrom < seq.length; suffixFrom++) {
    const target = seq.slice(suffixFrom);
    if (target.length < minOrderedMatches) continue;

    let firstPos = -1;
    let lastPos = -1;
    let scanFrom = 0;
    let ok = true;
    for (const id of target) {
      let found = -1;
      const scanLimit = lastPos >= 0 ? Math.min(a.length - 1, lastPos + maxGap) : a.length - 1;
      for (let i = scanFrom; i <= scanLimit; i++) {
        if (a[i] === id) {
          found = i;
          break;
        }
      }
      if (found < 0) {
        ok = false;
        break;
      }
      if (firstPos < 0) firstPos = found;
      lastPos = found;
      scanFrom = found + 1;
    }
    if (!ok) continue;
    if (lastPos - firstPos > maxSpan) continue;

    const candidate = {
      cutoffIndex: firstPos,
      mode: 'ordered',
      matchedCount: target.length,
      usedSuffixFrom: suffixFrom,
    };
    if (
      !best ||
      candidate.matchedCount > best.matchedCount ||
      (candidate.matchedCount === best.matchedCount && candidate.cutoffIndex < best.cutoffIndex)
    ) {
      best = candidate;
    }
  }
  return best;
}

async function resolveBoundarySequence(checkpoint) {
  const { checkpointTopCount } = likesDefaults();
  let top5 = Array.isArray(checkpoint?.topTweetIds5)
    ? checkpoint.topTweetIds5.map(String).filter(Boolean)
    : [];
  if (top5.length === 0 && checkpoint?.previousTopTweetId) {
    top5 = [String(checkpoint.previousTopTweetId)];
  }
  let source = top5.length ? 'checkpoint' : null;
  if (top5.length === 0) {
    top5 = getTopLikedTweetIds(checkpointTopCount);
    source = top5.length ? 'database' : null;
  }
  return { top5, source, boundaryTweetId: top5[0] || null };
}

function printFirstRunWarning(options = {}) {
  const viaApi = options.viaApi === true;
  const { firstRunCap } = likesDefaults();
  console.log('');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('【重要】初回・チェックポイントなしの実行について');
  console.log('');
  if (viaApi) {
    console.log('  API で大量のいいねを一括取得すると、時間・レート・メモリの負荷が大きくなります。');
  } else {
    console.log(
      '  いいね件数が非常に多い場合、ブラウザ上で一覧を長くスクロールすると不安定になることがあります。'
    );
  }
  console.log('');
  console.log('  初回のベースラインは、X のデータアーカイブまたは db:migrate で like.js を取り込むことを推奨します。');
  console.log('');
  console.log(`  チェックポイントなしのときは、既定で最大 ${firstRunCap} 件までに制限します。`);
  console.log('  これ以上取る場合は --i-understand と --limit を指定してください。');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
}

function buildLikeExportItems(tweetIds) {
  return tweetIds.map((tweetId) => ({
    like: {
      tweetId,
      fullText: '',
      expandedUrl: `https://twitter.com/i/web/status/${tweetId}`,
    },
  }));
}

async function writeDiffOutputs(tweetIds) {
  const items = buildLikeExportItems(tweetIds);
  await fs.writeJSON(paths.LIKES_DIFF_JSON, items, { spaces: 2 });
  const jsBody = JSON.stringify(items, null, 2);
  await fs.writeFile(paths.LIKES_DIFF_JS, `window.YTD.like.part0 = ${jsBody};\n`, 'utf8');
  console.log(`差分を書き出しました:`);
  console.log(`  - ${paths.LIKES_DIFF_JSON}`);
  console.log(`  - ${paths.LIKES_DIFF_JS}`);
}

async function insertLikedTweets(tweetIds, source = 'playwright') {
  const added = likedRepo.insertLikedTweets(tweetIds, source);
  if (added > 0) {
    console.log(`SQLite liked_tweets へ ${added} 件を追加しました（指定 ${tweetIds.length} 件中）。`);
  } else if (tweetIds.length > 0) {
    console.log('liked_tweets に追加する新規 ID はありませんでした。');
  }
  return added;
}

function resolveMaxToCollect(args, boundaryTweetId) {
  const { firstRunCap, largeDiffWarningThreshold } = likesDefaults();
  let maxToCollect;
  if (args.limit != null) {
    maxToCollect = args.limit;
    if (!args.iUnderstand && maxToCollect > firstRunCap && !boundaryTweetId) {
      console.error(
        `初回・境界なしで ${maxToCollect} 件は推奨しません。続行するには --i-understand を付けてください。`
      );
      process.exit(1);
    }
  } else if (!boundaryTweetId && !args.iUnderstand) {
    maxToCollect = firstRunCap;
    console.log(`境界ツイート ID がないため、取得件数を ${maxToCollect} 件に制限します。`);
  } else {
    maxToCollect = 8000;
  }

  if (!boundaryTweetId && maxToCollect >= largeDiffWarningThreshold) {
    console.log(`[注意] 取得上限 ${maxToCollect} 件はメモリ負荷が高くなる可能性があります。`);
  }
  return maxToCollect;
}

// Lazy getters keep exports stable for existing callers
module.exports = {
  paths,
  get DEFAULT_FIRST_RUN_CAP() {
    return likesDefaults().firstRunCap;
  },
  get LARGE_DIFF_WARNING_THRESHOLD() {
    return likesDefaults().largeDiffWarningThreshold;
  },
  get CHECKPOINT_TOP_COUNT() {
    return likesDefaults().checkpointTopCount;
  },
  get STALL_SCROLLS_BEFORE_BOUNDARY() {
    return likesDefaults().stallScrollsBeforeBoundary;
  },
  get MAX_SCROLLS() {
    return likesDefaults().maxScrolls;
  },
  parseCommonArgs,
  loadConfigForHandle,
  loadRettiwtApiKey: loadRettiwtApiKeyFromConfig,
  loadCheckpoint,
  saveCheckpoint,
  getTopLikedTweetIds,
  findTailOverlap,
  indexOfSubsequence,
  findBoundaryCutoff,
  resolveBoundarySequence,
  printFirstRunWarning,
  buildLikeExportItems,
  writeDiffOutputs,
  insertLikedTweets,
  resolveMaxToCollect,
};
