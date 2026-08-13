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

function inspectBoundarySearchOne(arr, boundarySeq, options = {}) {
  const defaults = likesDefaults();
  const a = arr.map(String);
  const seq = boundarySeq.map(String).filter(Boolean);
  const minWanted = Number.isFinite(options.minOrderedMatches)
    ? Math.max(2, options.minOrderedMatches)
    : defaults.boundaryMinMatches;
  const minMatches = seq.length ? requiredBoundaryMatches(seq.length, minWanted) : minWanted;
  const maxGap = Number.isFinite(options.maxGap) ? Math.max(1, options.maxGap) : 80;
  const maxSpan = Number.isFinite(options.maxSpan) ? Math.max(1, options.maxSpan) : 800;

  const debug = {
    arrLen: a.length,
    seqLen: seq.length,
    seqIds: seq.slice(),
    minMatches,
    maxGap,
    maxSpan,
    exact: false,
    present: [],
    missing: seq.slice(),
    unconstrainedCount: 0,
    unconstrained: [],
    bestWindowCount: 0,
    bestWindow: [],
    gapRestarts: 0,
    spanTrims: 0,
    reason: 'seq_empty',
    hit: null,
    direction: options.direction || 'forward',
  };

  if (seq.length === 0) return { hit: null, debug };

  const exact = indexOfSubsequence(a, seq);
  if (exact >= 0) {
    const hit = {
      cutoffIndex: exact,
      mode: 'exact',
      matchedCount: seq.length,
      usedSuffixFrom: 0,
      direction: debug.direction,
    };
    debug.exact = true;
    debug.hit = hit;
    debug.reason = 'exact';
    debug.present = seq.map((id, seqIndex) => ({ id, seqIndex, arrIndex: exact + seqIndex }));
    debug.missing = [];
    debug.unconstrainedCount = seq.length;
    debug.bestWindowCount = seq.length;
    return { hit, debug };
  }

  const firstArrOf = new Map();
  for (let i = 0; i < a.length; i++) {
    if (!firstArrOf.has(a[i])) firstArrOf.set(a[i], i);
  }
  debug.present = seq
    .map((id, seqIndex) => ({ id, seqIndex, arrIndex: firstArrOf.has(id) ? firstArrOf.get(id) : -1 }))
    .filter((p) => p.arrIndex >= 0);
  debug.missing = seq.filter((id) => !firstArrOf.has(id));

  let uFrom = 0;
  for (let i = 0; i < a.length; i++) {
    for (let s = uFrom; s < seq.length; s++) {
      if (seq[s] === a[i]) {
        debug.unconstrained.push({ id: a[i], seqIndex: s, arrIndex: i });
        uFrom = s + 1;
        break;
      }
    }
  }
  debug.unconstrainedCount = debug.unconstrained.length;

  let window = [];
  let seqFrom = 0;
  let best = [];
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
      debug.gapRestarts += 1;
      window = [{ id: a[i], arrIndex: i, seqIndex: foundInSeq }];
    } else {
      window.push({ id: a[i], arrIndex: i, seqIndex: foundInSeq });
    }
    seqFrom = foundInSeq + 1;

    while (
      window.length >= minMatches &&
      window[window.length - 1].arrIndex - window[0].arrIndex > maxSpan
    ) {
      debug.spanTrims += 1;
      window.shift();
    }
    if (window.length > best.length) best = window.slice();
    if (window.length >= minMatches) {
      const hit = {
        cutoffIndex: window[0].arrIndex,
        mode: 'ordered',
        matchedCount: window.length,
        usedSuffixFrom: window[0].seqIndex,
        direction: debug.direction,
      };
      debug.hit = hit;
      debug.bestWindow = window.slice();
      debug.bestWindowCount = window.length;
      debug.reason = 'ordered';
      return { hit, debug };
    }
  }

  debug.bestWindow = best;
  debug.bestWindowCount = best.length;
  if (debug.present.length < minMatches) debug.reason = 'too_few_present';
  else if (debug.unconstrainedCount < minMatches) debug.reason = 'order_broken';
  else if (best.length < minMatches && debug.gapRestarts > 0) debug.reason = 'gap_split';
  else if (best.length < minMatches && debug.spanTrims > 0) debug.reason = 'span_split';
  else debug.reason = 'below_min';
  return { hit: null, debug };
}

/**
 * 正順でダメなら逆順でも照合する。
 * DB の sort_order がいいね欄と逆向きのときに、出現=多 / 順序一致=1 になりがち。
 */
function inspectBoundarySearch(arr, boundarySeq, options = {}) {
  const forwardIds = (boundarySeq || []).map(String).filter(Boolean);
  const forward = inspectBoundarySearchOne(arr, forwardIds, { ...options, direction: 'forward' });
  if (forward.hit) return forward;

  if (forwardIds.length < 2) return forward;

  const reverse = inspectBoundarySearchOne(arr, forwardIds.slice().reverse(), {
    ...options,
    direction: 'reverse',
  });
  reverse.debug.seqIdsOriginal = forwardIds;
  reverse.debug.otherDirection = {
    direction: 'forward',
    reason: forward.debug.reason,
    unconstrainedCount: forward.debug.unconstrainedCount,
    bestWindowCount: forward.debug.bestWindowCount,
  };
  if (reverse.hit) {
    if (reverse.hit.mode === 'exact') reverse.hit.mode = 'exact_reverse';
    else reverse.hit.mode = 'ordered_reverse';
    if (reverse.debug.reason === 'exact') reverse.debug.reason = 'exact_reverse';
    else if (reverse.debug.reason === 'ordered') reverse.debug.reason = 'ordered_reverse';
    return reverse;
  }

  forward.debug.otherDirection = {
    direction: 'reverse',
    reason: reverse.debug.reason,
    unconstrainedCount: reverse.debug.unconstrainedCount,
    bestWindowCount: reverse.debug.bestWindowCount,
  };
  // 診断用: 逆順のほうが進んでいるならそちらを主表示にする
  if (
    reverse.debug.unconstrainedCount > forward.debug.unconstrainedCount ||
    reverse.debug.bestWindowCount > forward.debug.bestWindowCount
  ) {
    reverse.debug.seqIdsOriginal = forwardIds;
    return reverse;
  }
  return forward;
}

function findBoundaryCutoff(arr, boundarySeq, options = {}) {
  return inspectBoundarySearch(arr, boundarySeq, options).hit;
}

function formatIdList(ids, limit = 40) {
  const list = (ids || []).map(String);
  if (list.length <= limit) return list.join(' ');
  return `${list.slice(0, limit).join(' ')} …(+${list.length - limit})`;
}

function formatBoundaryDebug(debug, { phase = 'progress' } = {}) {
  if (!debug) return [];
  const lines = [];
  const reasonJa = {
    exact: '完全連続一致（正順）',
    exact_reverse: '完全連続一致（逆順）',
    ordered: '順序一致（正順・必要件数に到達）',
    ordered_reverse: '順序一致（逆順・必要件数に到達）',
    seq_empty: 'チェックポイント列が空',
    too_few_present: '一覧に出てくるチェックポイント ID が足りない',
    order_broken: '出現はしているが順番が崩れている',
    gap_split: `隣り合う一致の間隔が maxGap=${debug.maxGap} を超えて窓が切れた`,
    span_split: `一致の広がりが maxSpan=${debug.maxSpan} を超えて窓が削られた`,
    below_min: '必要件数に届かない',
  };
  const dir = debug.direction === 'reverse' ? '逆順' : '正順';
  lines.push(
    `[境界debug] ${phase} 向き=${dir} 取得=${debug.arrLen} 保持=${debug.seqLen} 必要=${debug.minMatches} 出現=${debug.present.length} 順序(間隔無視)=${debug.unconstrainedCount} 最良窓=${debug.bestWindowCount} gap切=${debug.gapRestarts} span削=${debug.spanTrims}`
  );
  lines.push(`[境界debug] 判定: ${reasonJa[debug.reason] || debug.reason}`);
  if (debug.otherDirection) {
    const od = debug.otherDirection;
    lines.push(
      `[境界debug] 他方向(${od.direction === 'reverse' ? '逆順' : '正順'}): 順序=${od.unconstrainedCount} 最良窓=${od.bestWindowCount} 判定=${reasonJa[od.reason] || od.reason}`
    );
  }
  if (phase === 'start' || phase === 'miss' || phase === 'hit') {
    const shown = debug.seqIdsOriginal || debug.seqIds;
    lines.push(`[境界debug] チェックポイント: ${formatIdList(shown)}`);
    if (debug.direction === 'reverse') {
      lines.push(`[境界debug] 照合列(逆順): ${formatIdList(debug.seqIds)}`);
    }
    if (debug.missing.length) lines.push(`[境界debug] 未出現: ${formatIdList(debug.missing)}`);
    if (debug.present.length) {
      lines.push(
        `[境界debug] 出現位置: ${debug.present
          .map((p) => `${p.id}@${p.arrIndex}(seq#${p.seqIndex})`)
          .join(' ')}`
      );
    }
    if (debug.unconstrained.length) {
      lines.push(
        `[境界debug] 順序一致: ${debug.unconstrained
          .map((p) => `${p.id}@${p.arrIndex}`)
          .join(' ')}`
      );
    }
    if (debug.bestWindow.length) {
      const w = debug.bestWindow;
      lines.push(
        `[境界debug] 最良窓: ${w[0].arrIndex}..${w[w.length - 1].arrIndex} ${w
          .map((p) => p.id)
          .join(' ')}`
      );
    }
    if (debug.hit) {
      lines.push(
        `[境界debug] 切れ目 arr[${debug.hit.cutoffIndex}] mode=${debug.hit.mode} matched=${debug.hit.matchedCount}`
      );
    }
  }
  return lines;
}

function logBoundaryDebug(debug, extra = {}) {
  for (const line of formatBoundaryDebug(debug, extra)) logSticky(line);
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
  inspectBoundarySearch,
  formatBoundaryDebug,
  logBoundaryDebug,
  resolveBoundarySequence,
  printFirstRunWarning,
  buildLikeExportItems,
  writeDiffOutputs,
  insertLikedTweets,
  resolveMaxToCollect,
};
