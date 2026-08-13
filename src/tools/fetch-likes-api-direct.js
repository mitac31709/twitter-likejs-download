'use strict';

const { createAppContext } = require('../lib/app-context');
const paths = require('../lib/paths');

/**
 * X の GraphQL Likes API を直接呼び出して、いいね差分を取得して like.js にマージする。
 *
 * 認証情報は rettiwtApiKey / rettiwtApiKeyFile / RETTIWT_API_KEY から読み込む。
 * （base64 の Cookie 文字列を decode して auth_token / ct0 / twid を使用）
 *
 * 使い方:
 *   node fetch-likes-api-direct.js
 *   node fetch-likes-api-direct.js --count=40
 *   node fetch-likes-api-direct.js --delay-ms=700 --until-boundary
 *   node fetch-likes-api-direct.js --user-id=1295193296398979072
 *   node fetch-likes-api-direct.js --no-merge
 */

const fs = require('fs-extra');
const { resolveConfig, ensureEnvLoaded, readCookieFromEnv } = require('../lib/config');
const { renderStatusLines, markStatusDirty, resetStatusPanel, clearStatusPanel, logSticky } = require('../lib/status-panel');
const {
  loadConfigForHandle,
  loadRettiwtApiKey,
  loadCheckpoint,
  saveCheckpoint,
  resolveBoundarySequence,
  inspectBoundarySearch,
  logBoundaryDebug,
  printFirstRunWarning,
  writeDiffOutputs,
  insertLikedTweets,
  resolveMaxToCollect,
  parseCommonArgs,
  CHECKPOINT_TOP_COUNT,
} = require('../lib/likes-sync');

ensureEnvLoaded();
const _cfg = resolveConfig();
const LIKES_QUERY_ID = 'JR2gceKucIKcVNB_9JkhsA';
const LIKES_SPEC_PATH = _cfg.paths.likesApiSpec || paths.LIKES_API_SPEC;
const DEFAULT_COUNT = 40;
const MAX_COUNT = 100;
const DEFAULT_DELAY_MS = _cfg.likes.defaultRequestDelayMs;
const MAX_API_PAGES = _cfg.likes.maxLikePages;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36';
// X ウェブクライアントと同じ公開 Bearer（rettiwt-api AuthCredential と同一。%3D は意図的）
const PUBLIC_BEARER =
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
const DEFAULT_MAX_RETRIES = 60;
const DEFAULT_RETRY_AFTER_MS = 3000;
const MAX_RETRY_AFTER_MS = 10 * 60 * 1000;

const DEFAULT_FEATURES = {
  rweb_video_screen_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: true,
  responsive_web_profile_redirect_enabled: false,
  rweb_tipjar_consumption_enabled: true,
  verified_phone_label_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  premium_content_api_read_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: true,
  responsive_web_jetfuel_frame: true,
  responsive_web_grok_share_attachment_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  responsive_web_grok_show_grok_translated_post: false,
  responsive_web_grok_analysis_button_from_backend: true,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_grok_image_annotation_enabled: true,
  responsive_web_grok_imagine_annotation_enabled: true,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_enhance_cards_enabled: false,
};

const DEFAULT_FIELD_TOGGLES = {
  withArticlePlainText: false,
};

async function loadLikesApiSpec() {
  if (!(await fs.pathExists(LIKES_SPEC_PATH))) return null;
  try {
    return await fs.readJSON(LIKES_SPEC_PATH);
  } catch {
    return null;
  }
}

function parseArgs(argv) {
  const out = {
    ...parseCommonArgs(argv),
    count: DEFAULT_COUNT,
    delayMs: DEFAULT_DELAY_MS,
    untilBoundary: false,
    userId: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--until-boundary') out.untilBoundary = true;
    else if (a.startsWith('--count=')) {
      const n = parseInt(a.split('=')[1], 10);
      if (Number.isNaN(n) || n < 1 || n > MAX_COUNT) {
        throw new Error(`--count には 1 以上 ${MAX_COUNT} 以下の整数を指定してください`);
      }
      out.count = n;
    } else if (a.startsWith('--delay-ms=')) {
      const n = parseInt(a.split('=')[1], 10);
      if (Number.isNaN(n) || n < 0) {
        throw new Error('--delay-ms には 0 以上の整数を指定してください');
      }
      out.delayMs = n;
    } else if (a.startsWith('--user-id=')) {
      const s = String(a.split('=')[1] || '').trim();
      if (!/^\d{5,30}$/.test(s)) {
        throw new Error('--user-id は数値文字列で指定してください');
      }
      out.userId = s;
    }
  }
  return out;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseCookieRecord(rawCookie) {
  const out = Object.create(null);
  const parts = String(rawCookie || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const p of parts) {
    const idx = p.indexOf('=');
    if (idx <= 0) continue;
    const k = p.slice(0, idx).trim();
    const v = p.slice(idx + 1).trim();
    out[k] = v;
  }
  return out;
}

function normalizeCookieValue(value) {
  let v = String(value || '').trim();
  if (!v) return v;
  v = v.replace(/^"+|"+$/g, '');
  // Cookie 値が URL エンコードされている環境があるため 1 回だけデコードを試す。
  if (/%[0-9A-Fa-f]{2}/.test(v)) {
    try {
      const d = decodeURIComponent(v);
      if (d && !/[;\r\n]/.test(d)) v = d;
    } catch {}
  }
  return v;
}

function decodeApiKeyToCookies(apiKey) {
  let decoded;
  try {
    decoded = Buffer.from(String(apiKey || '').trim(), 'base64').toString('utf8');
  } catch {
    throw new Error('rettiwtApiKey の base64 デコードに失敗しました。キーを更新してください。');
  }
  const cookies = parseCookieRecord(decoded);
  for (const k of Object.keys(cookies)) {
    cookies[k] = normalizeCookieValue(cookies[k]);
  }
  if (!cookies.auth_token || !cookies.ct0) {
    throw new Error('API 直接呼び出しに必要な auth_token / ct0 が rettiwtApiKey に含まれていません。');
  }
  return cookies;
}

function buildCookieHeader(cookies) {
  const parts = [];
  const preferredOrder = ['auth_token', 'ct0', 'kdt', 'twid', 'lang'];
  for (const key of preferredOrder) {
    if (cookies[key]) parts.push(`${key}=${cookies[key]}`);
  }
  for (const [k, v] of Object.entries(cookies)) {
    if (!preferredOrder.includes(k) && v) {
      parts.push(`${k}=${v}`);
    }
  }
  return parts.join('; ') + ';';
}

function getRetryAfterMs(res) {
  const retryAfter = res.headers.get('retry-after');
  if (retryAfter) {
    const sec = Number(retryAfter);
    if (!Number.isNaN(sec) && sec >= 0) return sec * 1000;
    const t = Date.parse(retryAfter);
    if (!Number.isNaN(t)) {
      const diff = t - Date.now();
      return diff > 0 ? diff : DEFAULT_RETRY_AFTER_MS;
    }
  }
  const resetSec = Number(res.headers.get('x-rate-limit-reset'));
  if (!Number.isNaN(resetSec) && resetSec > 0) {
    const waitMs = resetSec * 1000 - Date.now();
    if (waitMs > 0) return waitMs;
  }
  return DEFAULT_RETRY_AFTER_MS;
}

function compute429BackoffMs(res, attempt) {
  const serverWait = getRetryAfterMs(res);
  const exp = Math.min(30000, DEFAULT_RETRY_AFTER_MS * Math.pow(2, Math.max(0, attempt - 1)));
  const base = Math.max(serverWait, exp);
  const jitter = Math.floor(Math.random() * 1000);
  return Math.min(MAX_RETRY_AFTER_MS, base + jitter);
}

function inferUserId(cookies, argsUserId) {
  if (argsUserId) return argsUserId;
  const rawTwid = String(cookies.twid || '').trim();
  if (rawTwid) {
    const candidates = [rawTwid];
    try {
      candidates.push(decodeURIComponent(rawTwid));
    } catch {}
    for (const c of candidates) {
      const normalized = String(c).replace(/^"+|"+$/g, '');
      // 例: u=123..., "u=123...", u%3D123..., 123...
      const m1 = normalized.match(/u=(\d{5,30})/);
      if (m1) return m1[1];
      const m2 = normalized.match(/^(\d{5,30})$/);
      if (m2) return m2[1];
    }
  }
  throw new Error(
    'userId を特定できませんでした。--user-id=<数値ID> を指定してください（例: --user-id=1295193296398979072）。'
  );
}

function deepCollectValues(root, keyName, out) {
  if (!root || typeof root !== 'object') return;
  if (Array.isArray(root)) {
    for (const v of root) deepCollectValues(v, keyName, out);
    return;
  }
  for (const [k, v] of Object.entries(root)) {
    if (k === keyName) out.push(v);
    deepCollectValues(v, keyName, out);
  }
}

function normalizeTweetId(value) {
  const s = String(value || '');
  return /^\d{10,22}$/.test(s) ? s : null;
}

function pickTweetIdFromEntry(entry) {
  const entryId = String(entry?.entryId || '');
  const byEntryId = entryId.match(/^tweet-(\d{10,22})$/);
  if (byEntryId) return byEntryId[1];

  const result = entry?.content?.itemContent?.tweet_results?.result;
  const direct = normalizeTweetId(result?.rest_id) || normalizeTweetId(result?.legacy?.id_str);
  if (direct) return direct;

  // TweetWithVisibilityResults の場合は tweet フィールド配下に本体がある
  const wrapped = result?.tweet;
  const wrappedId = normalizeTweetId(wrapped?.rest_id) || normalizeTweetId(wrapped?.legacy?.id_str);
  if (wrappedId) return wrappedId;

  return null;
}

function extractTweetIdsFromLikesResponse(json) {
  const allEntries = [];
  deepCollectValues(json, 'entries', allEntries);
  const ids = [];
  const seen = new Set();
  for (const list of allEntries) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const id = pickTweetIdFromEntry(entry);
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return ids;
}

function extractCursor(json, targetType) {
  const allEntries = [];
  deepCollectValues(json, 'entries', allEntries);
  let lastFound = null;
  for (const list of allEntries) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const content = entry?.content;
      if (
        content?.__typename === 'TimelineTimelineCursor' &&
        content.cursorType === targetType &&
        content.value
      ) {
        // instructions が複数含まれる場合があるため、最後に見つかったカーソルを優先する。
        lastFound = String(content.value);
      }
    }
  }
  return lastFound;
}

async function fetchLikesPage({
  cookieHeader,
  ct0,
  userId,
  count,
  cursor,
  queryId = LIKES_QUERY_ID,
  features = DEFAULT_FEATURES,
  fieldToggles = DEFAULT_FIELD_TOGGLES,
  authorization = `Bearer ${PUBLIC_BEARER}`,
  accept = '*/*',
  referer = 'https://x.com/i/likes',
  userAgent = USER_AGENT,
  xTwitterActiveUser = 'yes',
  xTwitterAuthType = 'OAuth2Session',
  xTwitterClientLanguage = 'ja',
  maxRetries = DEFAULT_MAX_RETRIES,
  onRateLimited = null,
}) {
  const variables = {
    userId,
    count,
    cursor: cursor || undefined,
    includePromotedContent: false,
    withClientEventToken: false,
    withBirdwatchNotes: false,
    withVoice: false,
    withV2Timeline: false,
  };

  const qs = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(features),
    fieldToggles: JSON.stringify(fieldToggles),
  });
  const url = `https://x.com/i/api/graphql/${queryId}/Likes?${qs.toString()}`;
  let attempt = 0;
  while (true) {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        accept,
        authorization,
        'x-csrf-token': ct0,
        cookie: cookieHeader,
        'x-twitter-active-user': xTwitterActiveUser,
        'x-twitter-auth-type': xTwitterAuthType,
        'x-twitter-client-language': xTwitterClientLanguage,
        'user-agent': userAgent,
        referer,
      },
    });

    if (res.status === 429 && attempt < maxRetries) {
      attempt++;
      const waitMs = compute429BackoffMs(res, attempt);
      if (typeof onRateLimited === 'function') {
        onRateLimited({ attempt, maxRetries, waitMs });
      }
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const body = await res.text();
      const hint =
        res.status === 401
          ? '\n認証に失敗しました。公開 Bearer と Cookie の組み合わせを確認してください。\n  npm run auth:cookie:rettiwt\n  それでも失敗するなら仕様を取り直してください: npm run likes:capture-spec'
          : res.status === 429
            ? '\nレート制限に到達しました。--delay-ms を増やすか、時間を空けて再実行してください。'
          : '';
      throw new Error(`Likes API エラー: HTTP ${res.status} ${res.statusText}\n${body.slice(0, 600)}${hint}`);
    }

    const json = await res.json();
    const topErrors = Array.isArray(json?.errors) ? json.errors : [];
    if (topErrors.length) {
      throw new Error(`Likes API が errors を返しました: ${JSON.stringify(topErrors).slice(0, 600)}`);
    }

    const tweetIds = extractTweetIdsFromLikesResponse(json);
    const nextCursor = extractCursor(json, 'Bottom');
    return { tweetIds, nextCursor };
  }
}

async function collectNewTweetIdsViaDirectApi(boundarySequence, opts) {
  const seq = (boundarySequence || []).map(String).filter(Boolean);
  const acc = [];
  const seen = new Set();
  let calls = 0;
  const cap = opts.noPageCap ? Number.MAX_SAFE_INTEGER : opts.maxApiPages;
  const capLabel = opts.noPageCap ? '∞' : String(cap);
  let cursor = null;

  const tryFinish = () => {
    if (seq.length === 0) {
      if (acc.length >= opts.maxToCollect) {
        return {
          orderedNew: acc.slice(0, opts.maxToCollect),
          foundBoundary: false,
          truncated: false,
          calls,
        };
      }
      return null;
    }
    const { hit, debug } = inspectBoundarySearch(acc, seq);
    if (!hit) {
      if (calls === 1 || calls % 5 === 0) logBoundaryDebug(debug, { phase: 'progress' });
      return null;
    }
    logBoundaryDebug(debug, { phase: 'hit' });
    const raw = acc.slice(0, hit.cutoffIndex);
    return {
      orderedNew: raw.slice(0, opts.maxToCollect),
      foundBoundary: true,
      truncated: raw.length > opts.maxToCollect,
      calls,
    };
  };

  while (calls < cap) {
    if (calls > 0 && opts.delayMs > 0) await sleep(opts.delayMs);
    const page = await fetchLikesPage({
      cookieHeader: opts.cookieHeader,
      ct0: opts.ct0,
      userId: opts.userId,
      count: opts.count,
      cursor,
      queryId: opts.queryId,
      features: opts.features,
      fieldToggles: opts.fieldToggles,
      authorization: opts.authorization,
      accept: opts.accept,
      referer: opts.referer,
      userAgent: opts.userAgent,
      xTwitterActiveUser: opts.xTwitterActiveUser,
      xTwitterAuthType: opts.xTwitterAuthType,
      xTwitterClientLanguage: opts.xTwitterClientLanguage,
      maxRetries: opts.maxRetries,
      onRateLimited: ({ attempt, maxRetries, waitMs }) => {
        const sec = Math.ceil(waitMs / 1000);
        renderStatusLines([
          '── いいね差分取得（Direct API）──',
          `API 呼び出し回数  ${calls} / ${capLabel}`,
          `累積 ID 数  ${acc.length}`,
          '状態  429 レート制限で待機中',
          `再試行  ${attempt} / ${maxRetries}（待機 ${sec} 秒）`,
        ]);
      },
    });
    calls++;

    for (const id of page.tweetIds) {
      if (!seen.has(id)) {
        seen.add(id);
        acc.push(id);
      }
    }

    const done = tryFinish();
    if (done) return done;

    cursor = page.nextCursor;
    const boundaryLine =
      seq.length === 0
        ? '境界: なし（取得件数の上限まで）'
        : `境界: ${seq.length} 件中 同じ順10件を探索中`;
    renderStatusLines([
      '── いいね差分取得（Direct API）──',
      `API 呼び出し回数  ${calls} / ${capLabel}`,
      `累積 ID 数  ${acc.length}`,
      boundaryLine,
      `次ページカーソル  ${cursor ? 'あり' : 'なし'}`,
    ]);

    if (!cursor) break;
  }

  if (seq.length) logBoundaryDebug(inspectBoundarySearch(acc, seq).debug, { phase: 'miss' });
  return {
    orderedNew: acc.slice(0, opts.maxToCollect),
    foundBoundary: false,
    truncated: acc.length > opts.maxToCollect,
    calls,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const ctx = createAppContext({ warnLegacy: false });
  try {
  const { handle, raw } = await loadConfigForHandle();
  const checkpoint = await loadCheckpoint();
  const { top5: savedTop5, source: boundarySource, boundaryTweetId } = await resolveBoundarySequence(checkpoint);

  if (boundarySource === 'checkpoint') {
    logSticky(`チェックポイント: いいね欄先頭 ID 列 ${savedTop5.length} 件（最大 ${CHECKPOINT_TOP_COUNT} 件まで保持）`);
  } else if (boundarySource === 'database') {
    logSticky(`境界の基準: liked_tweets 先頭 ${savedTop5.length} 件`);
  } else {
    printFirstRunWarning({ viaApi: true });
  }
  if (savedTop5.length) {
    logSticky(`[境界debug] ソース=${boundarySource || 'なし'} ID: ${savedTop5.join(' ')}`);
  }

  const apiKey = await loadRettiwtApiKey(raw);
  const spec = await loadLikesApiSpec();
  const cookies = decodeApiKeyToCookies(apiKey);
  const fileCookies = parseCookieRecord(readCookieFromEnv() || '');
  for (const [k, v] of Object.entries(fileCookies)) {
    if (v && !cookies[k]) cookies[k] = normalizeCookieValue(v);
  }
  const userId = inferUserId(cookies, args.userId);
  const cookieHeader = buildCookieHeader(cookies);
  const maxToCollect = resolveMaxToCollect(args, boundaryTweetId);

  const queryId = spec?.queryId || LIKES_QUERY_ID;
  const features = spec?.features || DEFAULT_FEATURES;
  const fieldToggles = spec?.fieldToggles || DEFAULT_FIELD_TOGGLES;
  const authHeader = spec?.headers?.authorization || `Bearer ${PUBLIC_BEARER}`;
  const accept = spec?.headers?.accept || '*/*';
  const referer = spec?.headers?.referer || 'https://x.com/i/likes';
  const userAgent = spec?.headers?.['user-agent'] || USER_AGENT;
  const xTwitterActiveUser = spec?.headers?.['x-twitter-active-user'] || 'yes';
  const xTwitterAuthType = spec?.headers?.['x-twitter-auth-type'] || 'OAuth2Session';
  const xTwitterClientLanguage = spec?.headers?.['x-twitter-client-language'] || 'ja';
  const maxRetries = DEFAULT_MAX_RETRIES;

  logSticky(`config の表示用ハンドル: @${handle}`);
  logSticky(`対象 userId: ${userId}`);
  if (spec?.queryId) {
    logSticky(`Playwright 取得仕様を使用: queryId=${spec.queryId}`);
  }
  if (args.delayMs > 0) {
    logSticky(`リクエスト間隔: ${args.delayMs} ms`);
  }
  logSticky(`429 最大再試行回数: ${maxRetries}`);

  const firstPage = await fetchLikesPage({
    cookieHeader,
    ct0: cookies.ct0,
    userId,
    count: args.count,
    cursor: null,
    queryId,
    features,
    fieldToggles,
    authorization: authHeader,
    accept,
    referer,
    userAgent,
    xTwitterActiveUser,
    xTwitterAuthType,
    xTwitterClientLanguage,
    maxRetries,
  });

  if (!firstPage.tweetIds.length) {
    logSticky('いいね一覧が空か、API レスポンスから tweetId を抽出できませんでした。');
    return;
  }

  const topNow = firstPage.tweetIds[0];
  logSticky(`先頭ツイート ID: ${topNow}`);

  const scanIds = firstPage.tweetIds.slice(0, Math.max(40, CHECKPOINT_TOP_COUNT));
  if (savedTop5.length >= 2) {
    const { hit, debug } = inspectBoundarySearch(scanIds, savedTop5);
    logBoundaryDebug(debug, { phase: hit && hit.cutoffIndex === 0 ? 'hit' : 'start' });
    if (hit && hit.cutoffIndex === 0) {
      logSticky(
        `いいね欄先頭とチェックポイント（先頭 ${CHECKPOINT_TOP_COUNT} 件のうち同じ順番で ${hit.matchedCount} 件が合致）: 新しい差分はありません。`
      );
      await saveCheckpoint({
        previousTopTweetId: topNow,
        topTweetIds5: firstPage.tweetIds.slice(0, CHECKPOINT_TOP_COUNT),
        updatedAt: new Date().toISOString(),
      });
      await writeDiffOutputs([]);
      return;
    }
  } else if (savedTop5.length === 1 && topNow === savedTop5[0]) {
    logSticky('先頭ツイート ID が前回と同一です。差分はありません。');
    await saveCheckpoint({
      previousTopTweetId: topNow,
      topTweetIds5: firstPage.tweetIds.slice(0, CHECKPOINT_TOP_COUNT),
      updatedAt: new Date().toISOString(),
    });
    await writeDiffOutputs([]);
    return;
  }

  let boundarySeq = savedTop5.slice();

  let maxApiPages = MAX_API_PAGES;
  let noPageCap = false;
  if (args.untilBoundary) {
    if (boundarySeq.length) {
      maxApiPages = Number.MAX_SAFE_INTEGER;
      noPageCap = true;
      logSticky('[--until-boundary] 境界が見つかるか、API カーソルが尽きるまでページングします。');
    } else {
      logSticky(
        '[--until-boundary] 境界シーケンスがない（初回相当）ため、通常どおりページ上限 ' + MAX_API_PAGES + ' 回で打ち切ります。'
      );
    }
  }

  resetStatusPanel();
  clearStatusPanel();

  const { orderedNew, foundBoundary, truncated, calls } = await collectNewTweetIdsViaDirectApi(boundarySeq, {
    cookieHeader,
    ct0: cookies.ct0,
    userId,
    count: args.count,
    delayMs: args.delayMs,
    maxToCollect,
    maxApiPages,
    noPageCap,
    queryId,
    features,
    fieldToggles,
    authorization: authHeader,
    accept,
    referer,
    userAgent,
    xTwitterActiveUser,
    xTwitterAuthType,
    xTwitterClientLanguage,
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

  logSticky(`likes API 取得回数: ${calls}, 差分件数: ${orderedNew.length}`);
  await writeDiffOutputs(orderedNew);

  if (orderedNew.length > 0 && !args.noMerge) {
    try {
      await insertLikedTweets(orderedNew, 'api-direct');
    } catch (e) {
      console.error(`liked_tweets への登録に失敗しました: ${e.message}`);
      console.error('likes-playwright-diff.json は残しています。');
    }
  } else if (orderedNew.length > 0 && args.noMerge) {
    logSticky('(--no-merge のため DB は更新していません)');
  }

  await saveCheckpoint({
    previousTopTweetId: topNow,
    topTweetIds5: firstPage.tweetIds.slice(0, CHECKPOINT_TOP_COUNT),
    updatedAt: new Date().toISOString(),
  });
  logSticky(`チェックポイントを更新しました（先頭 ID: ${topNow}、先頭列 ${Math.min(firstPage.tweetIds.length, CHECKPOINT_TOP_COUNT)} 件を保存）。`);
  } finally {
    ctx.close();
  }
}

main().catch((err) => {
  clearStatusPanel();
  console.error(err.stack || err.message || err);
  process.exit(1);
});
