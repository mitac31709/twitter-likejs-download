'use strict';

const fs = require('fs-extra');
const { chromium } = require('playwright');
const paths = require('../lib/paths');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { loadConfigForHandle } = require('../lib/likes-sync');

ensureEnvLoaded();
const _cfg = resolveConfig();
const PROFILE_DIR = _cfg.paths.playwrightProfile;
const OUTPUT_PATH = _cfg.paths.likesApiSpec || paths.LIKES_API_SPEC;

function parseArgs(argv) {
  const out = {
    headless: false,
    timeoutMs: 90000,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headless') out.headless = true;
    else if (a.startsWith('--timeout-ms=')) {
      const n = parseInt(a.split('=')[1], 10);
      if (!Number.isNaN(n) && n > 0) out.timeoutMs = n;
    }
  }
  return out;
}

async function waitForLoginOrHome(page, timeoutMs) {
  const loginSignals = ['input[autocomplete="username"]', 'input[name="text"]', '[data-testid="loginButton"]'];
  const okSignals = ['[data-testid="primaryColumn"]', '[aria-label="Home timeline"]', 'a[href="/home"]'];
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (const sel of okSignals) {
      if (await page.$(sel)) return 'home';
    }
    for (const sel of loginSignals) {
      if (await page.$(sel)) return 'login';
    }
    await page.waitForTimeout(400);
  }
  return 'unknown';
}

async function ensureLoggedIn(page, { headless }) {
  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);
  const state = await waitForLoginOrHome(page, 5000);
  if (state === 'home') return;
  if (headless) {
    throw new Error('未ログインです。--headless なしで実行してログインしてください。');
  }
  console.log('未ログインのためログインページを開きます。ログイン完了を待機します。');
  await page.goto('https://x.com/login', { waitUntil: 'domcontentloaded', timeout: 120000 });
  // Playwright: waitForFunction(fn, arg?, options?) — options は第3引数
  await page.waitForFunction(
    () => {
      if (!/(^|\.)x\.com$/.test(location.hostname)) return false;
      return location.pathname.startsWith('/home') || !!document.querySelector('[data-testid="primaryColumn"]');
    },
    undefined,
    { timeout: 600000 }
  );
  await page.waitForTimeout(2000);
}

function parseLikesUrl(urlText) {
  const url = new URL(urlText);
  const p = url.pathname.split('/');
  const queryId = p[p.length - 2] || null;
  const variablesRaw = url.searchParams.get('variables');
  const featuresRaw = url.searchParams.get('features');
  const fieldTogglesRaw = url.searchParams.get('fieldToggles');
  return {
    queryId,
    variables: variablesRaw ? JSON.parse(variablesRaw) : null,
    features: featuresRaw ? JSON.parse(featuresRaw) : null,
    fieldToggles: fieldTogglesRaw ? JSON.parse(fieldTogglesRaw) : null,
  };
}

function pickHeaders(headers) {
  const keys = [
    'authorization',
    'x-twitter-active-user',
    'x-twitter-auth-type',
    'x-twitter-client-language',
    'accept',
    'referer',
    'user-agent',
  ];
  const out = {};
  for (const k of keys) {
    if (headers[k]) out[k] = headers[k];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  const { handle } = await loadConfigForHandle();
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
    const reqPromise = page.waitForRequest(
      (req) => /\/i\/api\/graphql\/[^/]+\/Likes\?/.test(req.url()) && req.method() === 'GET',
      { timeout: args.timeoutMs }
    );
    await page.goto(likesUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(2500);
    await page.mouse.wheel(0, 1200);

    const req = await reqPromise;
    const parsed = parseLikesUrl(req.url());
    const spec = {
      capturedAt: new Date().toISOString(),
      source: 'playwright-network',
      queryId: parsed.queryId,
      features: parsed.features || {},
      fieldToggles: parsed.fieldToggles || {},
      variablesTemplate: parsed.variables || {},
      headers: pickHeaders(req.headers()),
    };
    await fs.writeJSON(OUTPUT_PATH, spec, { spaces: 2 });
    console.log(`Likes API 仕様を保存しました: ${OUTPUT_PATH}`);
    console.log(`queryId: ${spec.queryId}`);
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});

