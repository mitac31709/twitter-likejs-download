'use strict';

const fs = require('fs-extra');
const path = require('path');
const dotenv = require('dotenv');
const paths = require('./paths');

let _loaded = false;

function ensureEnvLoaded() {
  if (_loaded) return;
  dotenv.config({ path: paths.ENV_FILE });
  _loaded = true;
}

function readConfigFile() {
  const candidates = [paths.CONFIG_FILE, paths.CONFIG_EXAMPLE];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return fs.readJsonSync(p);
      } catch {
        /* try next */
      }
    }
  }
  return {};
}

function readCookieFromEnv() {
  ensureEnvLoaded();
  if (process.env.TWITTER_COOKIE && String(process.env.TWITTER_COOKIE).trim()) {
    return String(process.env.TWITTER_COOKIE).trim();
  }
  const file = process.env.TWITTER_COOKIE_FILE;
  if (file) {
    const abs = path.isAbsolute(file) ? file : path.join(paths.ROOT, file);
    if (fs.existsSync(abs)) {
      return fs.readFileSync(abs, 'utf8').trim();
    }
  }
  return null;
}

function readRettiwtApiKey() {
  ensureEnvLoaded();
  if (process.env.RETTIWT_API_KEY && String(process.env.RETTIWT_API_KEY).trim()) {
    return String(process.env.RETTIWT_API_KEY).trim();
  }
  const envFile = process.env.RETTIWT_API_KEY_FILE;
  if (envFile) {
    const abs = path.isAbsolute(envFile) ? envFile : path.join(paths.ROOT, envFile);
    if (fs.existsSync(abs)) {
      return fs.readFileSync(abs, 'utf8').trim();
    }
  }
  const raw = readConfigFile();
  const tc = raw.twitterCredentials || {};
  if (tc.rettiwtApiKey && String(tc.rettiwtApiKey).trim()) {
    return String(tc.rettiwtApiKey).trim();
  }
  const legacyFile = tc.rettiwtApiKeyFile;
  if (legacyFile) {
    const abs = path.isAbsolute(legacyFile) ? legacyFile : path.join(paths.ROOT, legacyFile);
    if (fs.existsSync(abs)) {
      return fs.readFileSync(abs, 'utf8').trim();
    }
  }
  return null;
}

function getXHandle() {
  ensureEnvLoaded();
  const fromEnv = process.env.X_HANDLE;
  if (fromEnv && String(fromEnv).trim()) {
    return String(fromEnv).trim().replace(/^@/, '');
  }
  const raw = readConfigFile();
  const tc = raw.twitterCredentials || {};
  const explicit = tc.xHandle || tc.screenName || tc.twitterHandle;
  if (explicit && String(explicit).trim()) {
    return String(explicit).trim().replace(/^@/, '');
  }
  if (tc.username && typeof tc.username === 'string' && !tc.username.includes('@')) {
    return tc.username.trim().replace(/^@/, '');
  }
  throw new Error(
    'X_HANDLE が未設定です。.env に X_HANDLE=your_screen_name を追加してください。'
  );
}

function getDownloadSettings() {
  const raw = readConfigFile();
  const ds = raw.downloadSettings || {};
  // Cookie ありはレート制限が緩い前提で短い間隔。無しは旧来の保守的な間隔。
  const hasCookie = !!readCookieFromEnv();
  const defaults = hasCookie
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
  return {
    batchSize: ds.batchSize ?? defaults.batchSize,
    batchDelay: ds.batchDelay ?? defaults.batchDelay,
    requestDelayMs: ds.requestDelayMs ?? defaults.requestDelayMs,
    rateLimitWaitTime: ds.rateLimitWaitTime ?? defaults.rateLimitWaitTime,
    maxRateLimitRetries: ds.maxRateLimitRetries ?? defaults.maxRateLimitRetries,
    authMode: hasCookie ? 'cookie' : 'guest',
  };
}

function getPipelineConfig() {
  ensureEnvLoaded();
  const ds = getDownloadSettings();
  return {
    outputDir: paths.DOWNLOADS_DIR,
    logFile: paths.LOG_FILE,
    cookie: readCookieFromEnv(),
    rettiwtApiKey: readRettiwtApiKey(),
    xHandle: (() => {
      try {
        return getXHandle();
      } catch {
        return null;
      }
    })(),
    ...ds,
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

module.exports = {
  ensureEnvLoaded,
  readConfigFile,
  readCookieFromEnv,
  readRettiwtApiKey,
  getXHandle,
  getDownloadSettings,
  getPipelineConfig,
  warnIfLegacyConfig,
};
