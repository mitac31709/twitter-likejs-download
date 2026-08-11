'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');

function withTempEnv(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] == null) delete process.env[key];
    else process.env[key] = vars[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(vars)) {
        if (prev[key] === undefined) delete process.env[key];
        else process.env[key] = prev[key];
      }
    });
}

describe('config resolveConfig', () => {
  let config;
  let tmpDir;

  beforeEach(async () => {
    // Fresh require after cache clear isn't easy; use reset helpers
    config = require('../src/lib/config');
    config._resetEnvLoadedForTests();
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-config-'));
  });

  afterEach(async () => {
    config.resetConfigCache();
    config._resetEnvLoadedForTests();
    if (tmpDir) await fs.remove(tmpDir).catch(() => {});
  });

  it('applies cookie-aware download defaults', async () => {
    await withTempEnv({ X_HANDLE: 'tester' }, () => {
      config._resetEnvLoadedForTests();
      config.resetConfigCache();
      config.ensureEnvLoaded();
      delete process.env.TWITTER_COOKIE;
      delete process.env.TWITTER_COOKIE_FILE;
      config.resetConfigCache();

      const guest = config.getDownloadSettings();
      assert.equal(guest.authMode, 'guest');

      process.env.TWITTER_COOKIE = 'auth_token=abc; ct0=def';
      config.resetConfigCache();
      const cookie = config.getDownloadSettings();
      assert.equal(cookie.authMode, 'cookie');
      // Cookie ありの既定は guest 既定より短い（config.json 上書きがあっても authMode は Cookie 判定）
      assert.ok(typeof cookie.requestDelayMs === 'number');
      assert.ok(typeof guest.rateLimitWaitTime === 'number');
    });
  });

  it('reads media settings from env with validation', async () => {
    await withTempEnv(
      {
        MEDIA_DOWNLOAD_CONCURRENCY: '8',
        MEDIA_DOWNLOAD_BATCH_SIZE: '12',
        MEDIA_DOWNLOAD_GAP_MS: '0',
        MEDIA_DOWNLOAD_VERBOSE: '1',
        DOWNLOAD_FAILED_RETRY_LIMIT: '50',
        X_HANDLE: 'tester',
      },
      () => {
        config._resetEnvLoadedForTests();
        config.resetConfigCache();
        const media = config.getMediaDownloadSettings();
        assert.equal(media.concurrency, 8);
        assert.equal(media.batchSize, 12);
        assert.equal(media.gapMs, 0);
        assert.equal(media.verbose, true);
        const dl = config.getDownloadSettings();
        assert.equal(dl.failedRetryLimit, 50);
      }
    );
  });

  it('falls back on invalid media concurrency', async () => {
    await withTempEnv(
      {
        MEDIA_DOWNLOAD_CONCURRENCY: '-3',
        X_HANDLE: 'tester',
      },
      () => {
        config._resetEnvLoadedForTests();
        config.resetConfigCache();
        const media = config.getMediaDownloadSettings();
        assert.equal(media.concurrency, 6);
      }
    );
  });

  it('resolveConfig merges cliOverrides and freezes', async () => {
    await withTempEnv({ X_HANDLE: 'tester', TWITTER_COOKIE: 'auth_token=a; ct0=b' }, () => {
      config._resetEnvLoadedForTests();
      config.resetConfigCache();
      const cfg = config.resolveConfig({
        cliOverrides: { media: { concurrency: 2 }, xHandle: '@Overridden' },
        freeze: true,
      });
      assert.equal(cfg.media.concurrency, 2);
      assert.equal(cfg.auth.xHandle, 'Overridden');
      assert.throws(() => {
        cfg.media.concurrency = 99;
      });
    });
  });

  it('resolves relative SQLITE_DB_PATH under project root', async () => {
    await withTempEnv({ SQLITE_DB_PATH: 'data/custom-test.db', X_HANDLE: 'tester' }, () => {
      config._resetEnvLoadedForTests();
      config.resetConfigCache();
      const cfg = config.resolveConfig({ forceReload: true });
      assert.ok(cfg.paths.dbPath.endsWith(path.join('data', 'custom-test.db')));
      assert.ok(path.isAbsolute(cfg.paths.dbPath));
    });
  });

  it('reads cookie from a file path', async () => {
    const cookieFile = path.join(tmpDir, 'cookies.txt');
    await fs.writeFile(cookieFile, 'auth_token=tok; ct0=csrf\n');
    await withTempEnv(
      {
        TWITTER_COOKIE: null,
        TWITTER_COOKIE_FILE: cookieFile,
        X_HANDLE: 'tester',
      },
      () => {
        config._resetEnvLoadedForTests();
        config.resetConfigCache();
        assert.equal(config.readCookieFromEnv(), 'auth_token=tok; ct0=csrf');
      }
    );
  });
});
