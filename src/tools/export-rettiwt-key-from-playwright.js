'use strict';

/**
 * Playwright の永続プロファイル（fetch-likes-playwright.js と同じ .playwright-twitter-profile）から
 * X のクッキーを読み、rettiwt-api が期待する形式（AuthCookie と同じ）で base64 した API キーを出力する。
 *
 * 前提: すでに Playwright で x.com にログイン済みであること。
 *
 * 使い方:
 *   node export-rettiwt-key-from-playwright.js
 *   node export-rettiwt-key-from-playwright.js --output=rettiwt-api-key.txt
 *   node export-rettiwt-key-from-playwright.js --stdout
 *   node export-rettiwt-key-from-playwright.js --no-headless
 *
 * config.json に次を追加すると fetch-likes-rettiwt.js から読み込めます:
 *   "rettiwtApiKeyFile": "rettiwt-api-key.txt"
 */

const path = require('path');
const fs = require('fs-extra');
const { chromium } = require('playwright');
const paths = require('../lib/paths');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { ensureLoggedIn } = require('../lib/playwright-auth');

ensureEnvLoaded();
const PROFILE_DIR = resolveConfig().paths.playwrightProfile;
const DEFAULT_OUTPUT = path.join(paths.ROOT, 'rettiwt-api-key.txt');

/** rettiwt-api の AuthCookie.toString() と同じキー順・区切り */
const RETTIWT_COOKIE_KEYS = ['auth_token', 'ct0', 'kdt', 'twid'];

function parseArgs(argv) {
  const out = {
    output: DEFAULT_OUTPUT,
    stdoutOnly: false,
    headless: true,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--stdout') out.stdoutOnly = true;
    else if (a === '--no-headless') out.headless = false;
    else if (a.startsWith('--output=')) out.output = path.resolve(a.slice('--output='.length));
    else if (a === '--output' && argv[i + 1]) {
      out.output = path.resolve(argv[++i]);
    }
  }
  return out;
}

/** Playwright の context.cookies() 配列から apiKey を生成（rettiwt-api の AuthCookie 相当）。 */
function cookiesToRettiwtApiKey(cookieList) {
  const byName = Object.create(null);
  for (const c of cookieList) {
    if (RETTIWT_COOKIE_KEYS.includes(c.name)) {
      byName[c.name] = c.value;
    }
  }
  let cookieStr = '';
  for (const key of RETTIWT_COOKIE_KEYS) {
    cookieStr += `${key}=${byName[key] ?? ''};`;
  }
  return Buffer.from(cookieStr, 'utf8').toString('base64');
}

async function main() {
  const args = parseArgs(process.argv);

  if (!(await fs.pathExists(PROFILE_DIR))) {
    console.error(
      `プロファイルがありません: ${PROFILE_DIR}\n` +
        '先に node fetch-likes-playwright.js を実行し、ブラウザでログインしてください。'
    );
    process.exit(1);
  }

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: args.headless,
    viewport: { width: 1280, height: 900 },
    locale: 'ja-JP',
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    await ensureLoggedIn(page, { headless: args.headless });

    const cookieList = await context.cookies(['https://x.com', 'https://twitter.com']);
    const byName = Object.fromEntries(
      cookieList.filter((c) => RETTIWT_COOKIE_KEYS.includes(c.name)).map((c) => [c.name, c.value])
    );
    if (!byName.auth_token || !byName.ct0) {
      console.error(
        'auth_token または ct0 がありません。未ログインの可能性があります。\n' +
          'node fetch-likes-playwright.js --no-headless（引数が無い通常実行）でログインしてから再試行してください。'
      );
      process.exit(1);
    }

    const apiKey = cookiesToRettiwtApiKey(cookieList);

    if (args.stdoutOnly) {
      process.stdout.write(apiKey + '\n');
    } else {
      await fs.writeFile(args.output, apiKey, 'utf8');
      console.log(`Rettiwt API キーを書き込みました: ${args.output}`);
      const relKey = path.relative(paths.ROOT, args.output) || path.basename(args.output);
      const envPath = paths.ENV_FILE;
      if (await fs.pathExists(envPath)) {
        const content = await fs.readFile(envPath, 'utf8');
        if (!/^\s*RETTIWT_API_KEY_FILE\s*=/m.test(content) && !/^\s*RETTIWT_API_KEY\s*=/m.test(content)) {
          await fs.appendFile(
            envPath,
            `\n# Rettiwt 補助キー\nRETTIWT_API_KEY_FILE=${relKey.replace(/\\/g, '/')}\n`,
            'utf8'
          );
          console.log(`.env に RETTIWT_API_KEY_FILE=${relKey.replace(/\\/g, '/')} を追加しました`);
        }
      } else {
        console.log(`.env に RETTIWT_API_KEY_FILE=${relKey.replace(/\\/g, '/')} を書いてください`);
      }
    }
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
