'use strict';

/**
 * FollowersYouKnow GraphQL の queryId / variables / features を保存する。
 * 使い方: node src/tools/capture-followers-you-know-spec-playwright.js [screenName]
 */

const fs = require('fs-extra');
const path = require('path');
const { chromium } = require('playwright');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { ensureLoggedIn } = require('../lib/playwright-auth');
const { loadConfigForHandle } = require('../lib/likes-sync');

ensureEnvLoaded();
const _cfg = resolveConfig();
const PROFILE_DIR = _cfg.paths.playwrightProfile;
const OUTPUT_PATH = path.join(_cfg.paths.dataDir, 'followers-you-know-spec.json');

function parseGraphqlUrl(urlText) {
  const url = new URL(urlText);
  const p = url.pathname.split('/').filter(Boolean);
  const i = p.indexOf('graphql');
  const queryId = i >= 0 ? p[i + 1] : null;
  const operation = i >= 0 ? p[i + 2] : null;
  const variablesRaw = url.searchParams.get('variables');
  const featuresRaw = url.searchParams.get('features');
  const fieldTogglesRaw = url.searchParams.get('fieldToggles');
  return {
    queryId,
    operation,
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
  const screenName = (process.argv[2] || '').replace(/^@/, '') || null;
  const { handle } = await loadConfigForHandle();
  await fs.ensureDir(PROFILE_DIR);
  await fs.ensureDir(_cfg.paths.dataDir);

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    viewport: { width: 1280, height: 900 },
    locale: 'ja-JP',
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = context.pages()[0] || (await context.newPage());

  try {
    await ensureLoggedIn(page, { headless: false });
    const target = screenName || handle;
    const url = `https://x.com/${target}/followers_you_follow`;
    const reqPromise = page.waitForRequest(
      (req) => /\/i\/api\/graphql\/[^/]+\/FollowersYouKnow(?:\?|$)/.test(req.url()) && req.method() === 'GET',
      { timeout: 90000 }
    );
    console.log(`開きます: ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const req = await reqPromise;
    const parsed = parseGraphqlUrl(req.url());
    const spec = {
      capturedAt: new Date().toISOString(),
      source: 'playwright-network',
      operation: parsed.operation,
      queryId: parsed.queryId,
      features: parsed.features || {},
      fieldToggles: parsed.fieldToggles || {},
      variablesTemplate: parsed.variables || {},
      headers: pickHeaders(req.headers()),
    };
    await fs.writeJSON(OUTPUT_PATH, spec, { spaces: 2 });
    console.log(`保存: ${OUTPUT_PATH}`);
    console.log(`queryId: ${spec.queryId}`);
    console.log(`variables: ${JSON.stringify(spec.variablesTemplate, null, 2)}`);
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
