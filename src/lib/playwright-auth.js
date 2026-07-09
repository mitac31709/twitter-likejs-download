'use strict';

async function waitForLoginOrHome(page, timeoutMs) {
  const loginSignals = [
    'input[autocomplete="username"]',
    'input[name="text"]',
    '[data-testid="loginButton"]',
  ];
  const okSignals = [
    '[data-testid="primaryColumn"]',
    '[aria-label="Home timeline"]',
    'a[href="/home"]',
  ];
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (const sel of okSignals) {
      const el = await page.$(sel);
      if (el) return 'home';
    }
    let onLogin = false;
    for (const sel of loginSignals) {
      if (await page.$(sel)) {
        onLogin = true;
        break;
      }
    }
    if (onLogin) return 'login';
    await page.waitForTimeout(400);
  }
  return 'unknown';
}

async function ensureLoggedIn(page, { headless }) {
  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);
  let state = await waitForLoginOrHome(page, 5000);
  if (state === 'home') return;

  if (headless) {
    throw new Error(
      '未ログインです。初回は headless なしで実行し、ブラウザからログインしてください。'
    );
  }

  console.log('未ログインのためログインページを開きます。ブラウザでログインしてください…');
  await page.goto('https://x.com/login', { waitUntil: 'domcontentloaded', timeout: 120000 });
  console.log('（タイムアウト 10 分）ログインが完了すると自動で続行します。');

  await page.waitForFunction(
    () => {
      const u = location.hostname;
      if (!/(^|\.)x\.com$/.test(u) && !/(^|\.)twitter\.com$/.test(u)) return false;
      const p = location.pathname;
      if (p === '/home' || p.startsWith('/home')) return true;
      return !!document.querySelector('[data-testid="primaryColumn"], a[href="/home"]');
    },
    { timeout: 600000 }
  );
  await page.waitForTimeout(2000);
  console.log('ログインを検知しました。');
}

module.exports = {
  waitForLoginOrHome,
  ensureLoggedIn,
};
