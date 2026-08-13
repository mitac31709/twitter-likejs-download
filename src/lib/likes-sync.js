'use strict';

const fs = require('fs-extra');
const paths = require('./paths');
const { getXHandle, readRettiwtApiKey, resolveConfig, ensureEnvLoaded } = require('./config');
const likedRepo = require('./repositories/liked-tweets');
const checkpointRepo = require('./repositories/checkpoint');
const { logSticky } = require('./status-panel');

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

function requiredBoundaryMatches(seqLen, minWanted) {
  if (seqLen >= minWanted) return minWanted;
  return Math.max(2, Math.ceil(seqLen / 2));
}

/**
 * いまのいいね欄 `arr` から、前回先頭列 `boundarySeq` の切れ目を探す。
 * 完全連続一致、なければ「同じ順番で N 件」（既定は 20 件中 10 件）。途中の削除は飛ばす。
 */
function findBoundaryCutoff(arr, boundarySeq, options = {}) {
  const defaults = likesDefaults();
  const a = arr.map(String);
  const seq = boundarySeq.map(String).filter(Boolean);
  if (seq.length === 0) return null;

  const exact = indexOfSubsequence(a, seq);
  if (exact >= 0) {
    return { cutoffIndex: exact, mode: 'exact', matchedCount: seq.length, usedSuffixFrom: 0 };
  }

  const minWanted = Number.isFinite(options.minOrderedMatches)
    ? Math.max(2, options.minOrderedMatches)
    : defaults.boundaryMinMatches;
  const minMatches = requiredBoundaryMatches(seq.length, minWanted);
  const maxGap = Number.isFinite(options.maxGap) ? Math.max(1, options.maxGap) : 80;
  const maxSpan = Number.isFinite(options.maxSpan) ? Math.max(1, options.maxSpan) : 800;

  let window = [];
  let seqFrom = 0;
  for (let i = 0; i < a.length; i++) {
    let foundInSeq = -1;
    for (let s = seqFrom; s < seq.length; s++) {
      if (seq[s] === a[i]) {
        foundInSeq = s;
        break;
      }
    }
    if (foundInSeq < 0) continue;

    const last = window[window.length - 1];
    if (last && i - last.arrIndex > maxGap) {
      window = [{ arrIndex: i, seqIndex: foundInSeq }];
    } else {
      window.push({ arrIndex: i, seqIndex: foundInSeq });
    }
    seqFrom = foundInSeq + 1;

    while (
      window.length >= minMatches &&
      window[window.length - 1].arrIndex - window[0].arrIndex > maxSpan
    ) {
      window.shift();
    }
    if (window.length >= minMatches) {
      return {
        cutoffIndex: window[0].arrIndex,
        mode: 'ordered',
        matchedCount: window.length,
        usedSuffixFrom: window[0].seqIndex,
      };
    }
  }
  return null;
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
  logSticky('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  logSticky('【重要】初回・チェックポイントなしの実行について');
  if (viaApi) {
    logSticky('  API で大量のいいねを一括取得すると、時間・レート・メモリの負荷が大きくなります。');
  } else {
    logSticky(
      '  いいね件数が非常に多い場合、ブラウザ上で一覧を長くスクロールすると不安定になることがあります。'
    );
  }
  logSticky('  初回のベースラインは、X のデータアーカイブまたは db:migrate で like.js を取り込むことを推奨します。');
  logSticky(`  チェックポイントなしのときは、既定で最大 ${firstRunCap} 件までに制限します。`);
  logSticky('  これ以上取る場合は --i-understand と --limit を指定してください。');
  logSticky('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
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
  logSticky(`差分を書き出しました:`);
  logSticky(`  - ${paths.LIKES_DIFF_JSON}`);
  logSticky(`  - ${paths.LIKES_DIFF_JS}`);
}

async function insertLikedTweets(tweetIds, source = 'playwright') {
  const added = likedRepo.insertLikedTweets(tweetIds, source);
  if (added > 0) {
    logSticky(`SQLite liked_tweets へ ${added} 件を追加しました（指定 ${tweetIds.length} 件中）。`);
  } else if (tweetIds.length > 0) {
    logSticky('liked_tweets に追加する新規 ID はありませんでした。');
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
    logSticky(`境界ツイート ID がないため、取得件数を ${maxToCollect} 件に制限します。`);
  } else {
    maxToCollect = 8000;
  }

  if (!boundaryTweetId && maxToCollect >= largeDiffWarningThreshold) {
    logSticky(`[注意] 取得上限 ${maxToCollect} 件はメモリ負荷が高くなる可能性があります。`);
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
  get BOUNDARY_MIN_MATCHES() {
    return likesDefaults().boundaryMinMatches;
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
