'use strict';

const { readCookieFromEnv, readRettiwtApiKey } = require('../config');

const PUBLIC_BEARER =
  'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36';
const DEFAULT_RETRY_AFTER_MS = 3000;
const MAX_RETRY_AFTER_MS = 10 * 60 * 1000;
const DEFAULT_MAX_RETRIES = 60;

function parseCookieRecord(rawCookie) {
  const out = Object.create(null);
  const parts = String(rawCookie || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const p of parts) {
    const idx = p.indexOf('=');
    if (idx <= 0) continue;
    out[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
  }
  return out;
}

function normalizeCookieValue(value) {
  let v = String(value || '').trim();
  if (!v) return v;
  v = v.replace(/^"+|"+$/g, '');
  if (/%[0-9A-Fa-f]{2}/.test(v)) {
    try {
      const d = decodeURIComponent(v);
      if (d && !/[;\r\n]/.test(d)) v = d;
    } catch {
      /* keep */
    }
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
  for (const k of Object.keys(cookies)) cookies[k] = normalizeCookieValue(cookies[k]);
  if (!cookies.auth_token || !cookies.ct0) {
    throw new Error('API 直接呼び出しに必要な auth_token / ct0 が rettiwtApiKey に含まれていません。');
  }
  return cookies;
}

function cookiesFromHeader(header) {
  const cookies = parseCookieRecord(header);
  for (const k of Object.keys(cookies)) cookies[k] = normalizeCookieValue(cookies[k]);
  if (!cookies.auth_token || !cookies.ct0) {
    throw new Error('Cookie に auth_token / ct0 がありません。npm run auth:cookie:rettiwt で再取得してください。');
  }
  return cookies;
}

function loadGraphqlCookies() {
  const apiKey = readRettiwtApiKey();
  if (apiKey) return decodeApiKeyToCookies(apiKey);
  const header = readCookieFromEnv();
  if (header) return cookiesFromHeader(header);
  throw new Error(
    'GraphQL 用の Cookie がありません。RETTIWT_API_KEY または TWITTER_COOKIE を設定してください。'
  );
}

function buildCookieHeader(cookies) {
  const parts = [];
  const preferredOrder = ['auth_token', 'ct0', 'kdt', 'twid', 'lang'];
  for (const key of preferredOrder) {
    if (cookies[key]) parts.push(`${key}=${cookies[key]}`);
  }
  for (const [k, v] of Object.entries(cookies)) {
    if (!preferredOrder.includes(k) && v) parts.push(`${k}=${v}`);
  }
  return `${parts.join('; ')};`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
        lastFound = String(content.value);
      }
    }
  }
  return lastFound;
}

async function graphqlGet({
  queryId,
  operation,
  variables,
  features,
  fieldToggles,
  cookies,
  referer,
  authorization = `Bearer ${PUBLIC_BEARER}`,
  userAgent = USER_AGENT,
  maxRetries = DEFAULT_MAX_RETRIES,
  onRateLimited = null,
}) {
  const qs = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(features || {}),
  });
  if (fieldToggles && Object.keys(fieldToggles).length) {
    qs.set('fieldToggles', JSON.stringify(fieldToggles));
  }
  const url = `https://x.com/i/api/graphql/${queryId}/${operation}?${qs.toString()}`;
  const cookieHeader = buildCookieHeader(cookies);
  let attempt = 0;
  while (true) {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        accept: '*/*',
        authorization,
        'x-csrf-token': cookies.ct0,
        cookie: cookieHeader,
        'x-twitter-active-user': 'yes',
        'x-twitter-auth-type': 'OAuth2Session',
        'x-twitter-client-language': 'ja',
        'user-agent': userAgent,
        referer: referer || 'https://x.com/',
      },
    });
    if (res.status === 429 && attempt < maxRetries) {
      attempt += 1;
      const waitMs = compute429BackoffMs(res, attempt);
      if (typeof onRateLimited === 'function') onRateLimited({ attempt, maxRetries, waitMs });
      await sleep(waitMs);
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`GraphQL ${operation} エラー: HTTP ${res.status} ${res.statusText}\n${text.slice(0, 600)}`);
      err.status = res.status;
      err.body = text;
      throw err;
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`GraphQL ${operation} の JSON パースに失敗しました`);
    }
    const topErrors = Array.isArray(json?.errors) ? json.errors : [];
    if (topErrors.length && !json?.data) {
      throw new Error(`GraphQL ${operation} が errors を返しました: ${JSON.stringify(topErrors).slice(0, 600)}`);
    }
    return json;
  }
}

module.exports = {
  PUBLIC_BEARER,
  USER_AGENT,
  DEFAULT_MAX_RETRIES,
  sleep,
  loadGraphqlCookies,
  graphqlGet,
  extractCursor,
  deepCollectValues,
};
