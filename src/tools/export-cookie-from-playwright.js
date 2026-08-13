'use strict';

/**
 * Playwright で X にログインし、ダウンロード用 Cookie を cookies.txt に書き出すヘルパー。
 *
 * 使い方:
 *   npm run auth:cookie
 *   node src/tools/export-cookie-from-playwright.js
 *   node src/tools/export-cookie-from-playwright.js --headless   # 既にログイン済みのとき
 *   node src/tools/export-cookie-from-playwright.js --rettiwt    # Rettiwt キーも同時出力
 *   node src/tools/export-cookie-from-playwright.js --output=cookies.txt
 *
 * 初回はブラウザが開くので X にログインしてください（タイムアウト 10 分）。
 * ログイン状態は .playwright-twitter-profile に保存され、次回以降は再利用できます。
 */

const path = require('path');
const fs = require('fs-extra');
const { chromium } = require('playwright');
const paths = require('../lib/paths');
const { resolveConfig, ensureEnvLoaded } = require('../lib/config');
const { ensureLoggedIn } = require('../lib/playwright-auth');

ensureEnvLoaded();
const PROFILE_DIR = resolveConfig().paths.playwrightProfile;
const DEFAULT_COOKIE_FILE = path.join(paths.ROOT, 'cookies.txt');
const DEFAULT_RETTIWT_FILE = path.join(paths.ROOT, 'rettiwt-api-key.txt');

const RETTIWT_COOKIE_KEYS = ['auth_token', 'ct0', 'kdt', 'twid'];
const PREFERRED_COOKIE_ORDER = [
  'auth_token',
  'ct0',
  'kdt',
  'twid',
  'att',
  'guest_id',
  'personalization_id',
  'lang',
];

function parseArgs(argv) {
  const out = {
    output: DEFAULT_COOKIE_FILE,
    headless: false,
    rettiwt: false,
    rettiwtOutput: DEFAULT_RETTIWT_FILE,
    skipEnv: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headless') out.headless = true;
    else if (a === '--rettiwt' || a === '--rettiwt=true') out.rettiwt = true;
    else if (a === '--skip-env') out.skipEnv = true;
    else if (a.startsWith('--output=')) out.output = path.resolve(a.slice('--output='.length));
    else if (a === '--output' && argv[i + 1]) out.output = path.resolve(argv[++i]);
    else if (a.startsWith('--rettiwt-output=')) {
      out.rettiwt = true;
      out.rettiwtOutput = path.resolve(a.slice('--rettiwt-output='.length));
    }     else if (a === '--help' || a === '-h') out.help = true;
  }
  // npm 11 は `npm run auth:cookie -- --rettiwt` の --rettiwt を npm config として食べる。
  if (process.env.npm_config_rettiwt === 'true' || process.env.npm_config_rettiwt === '') {
    out.rettiwt = true;
  }
  return out;
}

function printHelp() {
  console.log(`X Cookie 取得ヘルパー

使い方:
  npm run auth:cookie
  npm run auth:cookie:rettiwt
  node src/tools/export-cookie-from-playwright.js [options]

オプション:
  --headless              ブラウザを表示しない（既にログイン済みのとき）
  --output <path>         Cookie 出力先（既定: cookies.txt）
  --rettiwt               Rettiwt API キーも同時に出力
  --rettiwt-output <path> Rettiwt キー出力先（既定: rettiwt-api-key.txt）
  --skip-env              .env に TWITTER_COOKIE_FILE を書かない
  -h, --help              ヘルプ
`);
}

/** Playwright cookie 配列 → Cookie ヘッダー文字列（scraper / TWITTER_COOKIE_FILE 用） */
function cookiesToHeaderString(cookieList) {
  const byName = new Map();
  for (const c of cookieList) {
    if (!c?.name || c.value == null) continue;
    // 同名は後勝ち（twitter.com / x.com の重複をまとめる）
    byName.set(c.name, String(c.value));
  }

  if (!byName.get('auth_token') || !byName.get('ct0')) {
    const err = new Error('auth_token または ct0 がありません（未ログインの可能性）');
    err.code = 'MISSING_AUTH_COOKIES';
    throw err;
  }

  const parts = [];
  const seen = new Set();
  for (const name of PREFERRED_COOKIE_ORDER) {
    if (!byName.has(name)) continue;
    parts.push(`${name}=${byName.get(name)}`);
    seen.add(name);
  }
  for (const [name, value] of byName) {
    if (seen.has(name)) continue;
    parts.push(`${name}=${value}`);
  }
  return parts.join('; ');
}

function cookiesToRettiwtApiKey(cookieList) {
  const byName = Object.create(null);
  for (const c of cookieList) {
    if (RETTIWT_COOKIE_KEYS.includes(c.name)) byName[c.name] = c.value;
  }
  let cookieStr = '';
  for (const key of RETTIWT_COOKIE_KEYS) {
    cookieStr += `${key}=${byName[key] ?? ''};`;
  }
  return Buffer.from(cookieStr, 'utf8').toString('base64');
}

async function ensureEnvCookieFile(relPath = 'cookies.txt') {
  const envPath = paths.ENV_FILE;
  let content = '';
  if (await fs.pathExists(envPath)) {
    content = await fs.readFile(envPath, 'utf8');
  } else {
    await fs.writeFile(envPath, '# local secrets — do not commit\n', 'utf8');
    content = '';
  }

  if (/^\s*TWITTER_COOKIE_FILE\s*=/m.test(content)) {
    return 'exists';
  }

  const block =
    `\n# X (Twitter) auth — npm run auth:cookie が出力\n` +
    `TWITTER_COOKIE_FILE=${relPath}\n`;
  await fs.appendFile(envPath, block, 'utf8');
  return 'appended';
}

async function ensureEnvRettiwtFile(relPath = 'rettiwt-api-key.txt') {
  const envPath = paths.ENV_FILE;
  if (!(await fs.pathExists(envPath))) return 'skipped';
  const content = await fs.readFile(envPath, 'utf8');
  if (/^\s*RETTIWT_API_KEY_FILE\s*=/m.test(content) || /^\s*RETTIWT_API_KEY\s*=/m.test(content)) {
    return 'exists';
  }
  const block =
    `\n# Rettiwt 補助キー — npm run auth:cookie -- --rettiwt\n` +
    `RETTIWT_API_KEY_FILE=${relPath}\n`;
  await fs.appendFile(envPath, block, 'utf8');
  return 'appended';
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  await fs.ensureDir(PROFILE_DIR);

  console.log('Playwright プロファイル:', PROFILE_DIR);
  if (!args.headless) {
    console.log('ブラウザを開きます。未ログインなら X にログインしてください…');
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
    let header;
    try {
      header = cookiesToHeaderString(cookieList);
    } catch (e) {
      if (e.code === 'MISSING_AUTH_COOKIES') {
        console.error(e.message);
        console.error('headless なしで再実行し、ブラウザでログインしてください:');
        console.error('  npm run auth:cookie');
        process.exit(1);
      }
      throw e;
    }

    await fs.writeFile(args.output, header + '\n', 'utf8');
    const relCookie = path.relative(paths.ROOT, args.output) || path.basename(args.output);
    console.log(`Cookie を書き込みました: ${args.output}`);
    console.log(`  （auth_token / ct0 を含む ${header.split(';').length} 個）`);

    if (!args.skipEnv) {
      const envStatus = await ensureEnvCookieFile(
        relCookie.includes('..') ? path.basename(args.output) : relCookie.replace(/\\/g, '/')
      );
      if (envStatus === 'appended') {
        console.log(`.env に TWITTER_COOKIE_FILE=${relCookie.replace(/\\/g, '/')} を追加しました`);
      } else {
        console.log('.env の TWITTER_COOKIE_FILE は既に設定済みです');
      }
    }

    if (args.rettiwt) {
      const apiKey = cookiesToRettiwtApiKey(cookieList);
      await fs.writeFile(args.rettiwtOutput, apiKey, 'utf8');
      console.log(`Rettiwt API キーを書き込みました: ${args.rettiwtOutput}`);
      if (!args.skipEnv) {
        const relKey = path.relative(paths.ROOT, args.rettiwtOutput) || path.basename(args.rettiwtOutput);
        const st = await ensureEnvRettiwtFile(relKey.replace(/\\/g, '/'));
        if (st === 'appended') {
          console.log(`.env に RETTIWT_API_KEY_FILE=${relKey.replace(/\\/g, '/')} を追加しました`);
        }
      }
    }

    console.log('\n次のステップ:');
    console.log('  npm run download');
    console.log('  または npm run all');
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
