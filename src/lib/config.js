'use strict';

const fs = require('fs-extra');
const path = require('path');
const dotenv = require('dotenv');
const paths = require('./paths');

let _envLoaded = false;
let _cachedConfig = null;

function ensureEnvLoaded() {
  if (_envLoaded) return;
  dotenv.config({ path: paths.ENV_FILE, quiet: true });
  _envLoaded = true;
}

function envString(name) {
  const v = process.env[name];
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function envInt(name, defaultValue, { min = null, max = null, allowZero = false } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return defaultValue;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return defaultValue;
  if (!allowZero && n <= 0) return defaultValue;
  if (allowZero && n < 0) return defaultValue;
  if (min != null && n < min) return defaultValue;
  if (max != null && n > max) return defaultValue;
  return n;
}

function envBoolFlag(name) {
  return process.env[name] === '1' || process.env[name] === 'true';
}

function resolvePathMaybe(file) {
  if (!file) return null;
  return path.isAbsolute(file) ? file : path.join(paths.ROOT, file);
}

function readTextFileIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8').trim() || null;
}

/**
 * Read user config.json only (not example). Example is documentation-only.
 */
function readConfigFile() {
  if (!fs.existsSync(paths.CONFIG_FILE)) return {};
  try {
    return fs.readJsonSync(paths.CONFIG_FILE);
  } catch {
    return {};
  }
}

function readCookieFromEnv() {
  ensureEnvLoaded();
  const direct = envString('TWITTER_COOKIE');
  if (direct) return direct;
  const file = envString('TWITTER_COOKIE_FILE');
  if (file) return readTextFileIfExists(resolvePathMaybe(file));
  return null;
}

function readRettiwtApiKey() {
  ensureEnvLoaded();
  const direct = envString('RETTIWT_API_KEY');
  if (direct) return direct;
  const envFile = envString('RETTIWT_API_KEY_FILE');
  if (envFile) {
    const fromFile = readTextFileIfExists(resolvePathMaybe(envFile));
    if (fromFile) return fromFile;
  }
  const raw = readConfigFile();
  const tc = raw.twitterCredentials || {};
  if (tc.rettiwtApiKey && String(tc.rettiwtApiKey).trim()) {
    return String(tc.rettiwtApiKey).trim();
  }
  if (tc.rettiwtApiKeyFile) {
    return readTextFileIfExists(resolvePathMaybe(tc.rettiwtApiKeyFile));
  }
  return null;
}

function getXHandle({ required = true } = {}) {
  ensureEnvLoaded();
  const fromEnv = envString('X_HANDLE');
  if (fromEnv) return fromEnv.replace(/^@/, '');
  const raw = readConfigFile();
  const tc = raw.twitterCredentials || {};
  const explicit = tc.xHandle || tc.screenName || tc.twitterHandle;
  if (explicit && String(explicit).trim()) {
    return String(explicit).trim().replace(/^@/, '');
  }
  if (tc.username && typeof tc.username === 'string' && !tc.username.includes('@')) {
    return tc.username.trim().replace(/^@/, '');
  }
  if (required) {
    throw new Error(
      'X_HANDLE が未設定です。.env に X_HANDLE=your_screen_name を追加してください。'
    );
  }
  return null;
}

function downloadDefaults(hasCookie) {
  return hasCookie
    ? {
        batchSize: 25,
        batchDelay: 5000,
        requestDelayMs: 500,
        rateLimitWaitTime: 45000,
        maxRateLimitRetries: 5,
      }
    : {
        batchSize: 25,
        batchDelay: 45000,
        requestDelayMs: 2500,
        rateLimitWaitTime: 120000,
        maxRateLimitRetries: 5,
      };
}

function getDownloadSettings() {
  ensureEnvLoaded();
  const raw = readConfigFile();
  const ds = raw.downloadSettings || {};
  const hasCookie = !!readCookieFromEnv();
  const defaults = downloadDefaults(hasCookie);
  return {
    batchSize: Number.isFinite(ds.batchSize) ? ds.batchSize : defaults.batchSize,
    batchDelay: Number.isFinite(ds.batchDelay) ? ds.batchDelay : defaults.batchDelay,
    requestDelayMs: Number.isFinite(ds.requestDelayMs) ? ds.requestDelayMs : defaults.requestDelayMs,
    rateLimitWaitTime: Number.isFinite(ds.rateLimitWaitTime)
      ? ds.rateLimitWaitTime
      : defaults.rateLimitWaitTime,
    maxRateLimitRetries: Number.isFinite(ds.maxRateLimitRetries)
      ? ds.maxRateLimitRetries
      : defaults.maxRateLimitRetries,
    authMode: hasCookie ? 'cookie' : 'guest',
    failedRetryLimit: envInt('DOWNLOAD_FAILED_RETRY_LIMIT', 200, { allowZero: true, min: 0 }),
    maxDownloadRetries: 3,
  };
}

function getMediaDownloadSettings() {
  ensureEnvLoaded();
  return {
    concurrency: envInt('MEDIA_DOWNLOAD_CONCURRENCY', 6, { min: 1 }),
    batchSize: envInt('MEDIA_DOWNLOAD_BATCH_SIZE', 24, { min: 1 }),
    gapMs: envInt('MEDIA_DOWNLOAD_GAP_MS', 0, { allowZero: true, min: 0 }),
    saveFailedEvery: envInt('MEDIA_DOWNLOAD_SAVE_FAILED_EVERY', 5, { min: 1 }),
    verbose: envBoolFlag('MEDIA_DOWNLOAD_VERBOSE'),
    max429Retries: 4,
    maxRedirects: 5,
  };
}

function getLikesSyncSettings() {
  return {
    firstRunCap: 100,
    largeDiffWarningThreshold: 150,
    checkpointTopCount: 20,
    boundaryMinMatches: 10,
    stallScrollsBeforeBoundary: 14,
    maxScrolls: 120,
    defaultRequestDelayMs: 600,
    maxLikePages: 2000,
    likesPageSize: 100,
  };
}

function getPlaywrightSettings() {
  ensureEnvLoaded();
  const dir = envString('PLAYWRIGHT_PROFILE_DIR') || '.playwright-twitter-profile';
  return {
    profileDir: path.isAbsolute(dir) ? dir : path.join(paths.ROOT, dir),
    loginWaitMs: 10 * 60 * 1000,
    navTimeoutMs: 120 * 1000,
    scrollStepPx: 1400,
    scrollPauseMs: 1100,
  };
}

function resolveDbPath() {
  ensureEnvLoaded();
  const fromEnv = envString('SQLITE_DB_PATH');
  if (fromEnv) {
    return path.isAbsolute(fromEnv) ? fromEnv : path.join(paths.ROOT, fromEnv);
  }
  return paths.DEFAULT_DB_PATH;
}

/**
 * Resolve full application config once.
 * Precedence: defaults → config.json → .env → cliOverrides
 *
 * @param {{ cliOverrides?: object, freeze?: boolean, forceReload?: boolean }} [options]
 */
function resolveConfig(options = {}) {
  const { cliOverrides = {}, freeze = true, forceReload = false } = options;
  if (_cachedConfig && !forceReload && Object.keys(cliOverrides).length === 0) {
    return _cachedConfig;
  }

  ensureEnvLoaded();
  const cookie = readCookieFromEnv();
  const download = { ...getDownloadSettings(), ...(cliOverrides.download || {}) };
  const media = { ...getMediaDownloadSettings(), ...(cliOverrides.media || {}) };
  const likes = { ...getLikesSyncSettings(), ...(cliOverrides.likes || {}) };
  const playwright = { ...getPlaywrightSettings(), ...(cliOverrides.playwright || {}) };
  const xHandle =
    cliOverrides.xHandle != null
      ? String(cliOverrides.xHandle).replace(/^@/, '')
      : getXHandle({ required: false });

  const config = {
    paths: {
      root: paths.ROOT,
      dataDir: paths.DATA_DIR,
      downloadsDir: paths.DOWNLOADS_DIR,
      photosDir: paths.PHOTOS_DIR,
      logFile: paths.LOG_FILE,
      configFile: paths.CONFIG_FILE,
      envFile: paths.ENV_FILE,
      likeJs: paths.LIKE_JS,
      likesDiffJson: paths.LIKES_DIFF_JSON,
      likesDiffJs: paths.LIKES_DIFF_JS,
      likesApiSpec: paths.LIKES_API_SPEC,
      dbPath: resolveDbPath(),
      playwrightProfile: playwright.profileDir,
    },
    auth: {
      cookie,
      rettiwtApiKey: readRettiwtApiKey(),
      xHandle,
      authMode: cookie ? 'cookie' : 'guest',
    },
    download,
    media,
    likes,
    playwright,
  };

  if (freeze) {
    deepFreeze(config);
  }

  if (Object.keys(cliOverrides).length === 0) {
    _cachedConfig = config;
  }
  return config;
}

function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object' || Object.isFrozen(obj)) return obj;
  Object.freeze(obj);
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return obj;
}

function resetConfigCache() {
  _cachedConfig = null;
}

/** @deprecated Prefer resolveConfig(); kept for pipeline compatibility */
function getPipelineConfig() {
  const cfg = resolveConfig();
  return {
    outputDir: cfg.paths.downloadsDir,
    logFile: cfg.paths.logFile,
    cookie: cfg.auth.cookie,
    rettiwtApiKey: cfg.auth.rettiwtApiKey,
    xHandle: cfg.auth.xHandle,
    batchSize: cfg.download.batchSize,
    batchDelay: cfg.download.batchDelay,
    requestDelayMs: cfg.download.requestDelayMs,
    rateLimitWaitTime: cfg.download.rateLimitWaitTime,
    maxRateLimitRetries: cfg.download.maxRateLimitRetries,
    authMode: cfg.download.authMode,
    failedRetryLimit: cfg.download.failedRetryLimit,
    maxDownloadRetries: cfg.download.maxDownloadRetries,
  };
}

function warnIfLegacyConfig() {
  if (!fs.existsSync(paths.CONFIG_FILE)) return;
  try {
    const raw = fs.readJsonSync(paths.CONFIG_FILE);
    const tc = raw.twitterCredentials || {};
    if (tc.password || (tc.username && tc.username.includes('@'))) {
      console.warn(
        '[config] config.json に認証情報が残っています。.env へ移行し、config.json は downloadSettings のみにしてください。'
      );
    }
  } catch {
    /* ignore */
  }
}

/** Test helper: reload .env on next ensureEnvLoaded */
function _resetEnvLoadedForTests() {
  _envLoaded = false;
  _cachedConfig = null;
}

module.exports = {
  ensureEnvLoaded,
  readConfigFile,
  readCookieFromEnv,
  readRettiwtApiKey,
  getXHandle,
  getDownloadSettings,
  getMediaDownloadSettings,
  getLikesSyncSettings,
  getPlaywrightSettings,
  resolveConfig,
  resetConfigCache,
  getPipelineConfig,
  warnIfLegacyConfig,
  envInt,
  envString,
  envBoolFlag,
  _resetEnvLoadedForTests,
};
