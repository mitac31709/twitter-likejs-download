'use strict';

const { resolveConfig, warnIfLegacyConfig } = require('./config');
const { openDatabase, setDb, closeDb } = require('./db');
const { createStateStore } = require('./state-store');
const { ErrorManager } = require('./error-manager');
const { createStatusPanel } = require('./status-panel');
const { createTwitterClient } = require('./twitter/client');
const { createMediaDownloader } = require('./media-download');

/**
 * Create a per-command application context owning config, DB, state, and services.
 *
 * @param {{
 *   cliOverrides?: object,
 *   dbPath?: string,
 *   useProcessDbSingleton?: boolean,
 *   warnLegacy?: boolean,
 * }} [options]
 */
function createAppContext(options = {}) {
  const {
    cliOverrides = {},
    dbPath = null,
    useProcessDbSingleton = true,
    warnLegacy = true,
  } = options;

  if (warnLegacy) warnIfLegacyConfig();

  const config = resolveConfig({
    cliOverrides,
    freeze: true,
    forceReload: Boolean(dbPath) || Object.keys(cliOverrides).length > 0,
  });

  const resolvedDbPath = dbPath || config.paths.dbPath;
  const db = openDatabase(resolvedDbPath);
  if (useProcessDbSingleton) {
    setDb(db);
  }

  const state = createStateStore(() => db);
  const errors = new ErrorManager(state);
  const statusPanel = createStatusPanel();
  const twitter = createTwitterClient({
    cookie: config.auth.cookie,
    rettiwtApiKey: config.auth.rettiwtApiKey,
  });
  const mediaDownloader = createMediaDownloader({
    concurrency: config.media.concurrency,
    max429Retries: config.media.max429Retries,
    maxRedirects: config.media.maxRedirects,
  });

  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    try {
      mediaDownloader.close();
    } catch {
      /* ignore */
    }
    try {
      if (useProcessDbSingleton) {
        closeDb();
      } else {
        db.close();
      }
    } catch {
      /* ignore */
    }
  }

  /** Pipeline-shaped config (legacy getPipelineConfig shape) */
  const pipeline = {
    outputDir: config.paths.downloadsDir,
    logFile: config.paths.logFile,
    cookie: config.auth.cookie,
    rettiwtApiKey: config.auth.rettiwtApiKey,
    xHandle: config.auth.xHandle,
    batchSize: config.download.batchSize,
    batchDelay: config.download.batchDelay,
    requestDelayMs: config.download.requestDelayMs,
    rateLimitWaitTime: config.download.rateLimitWaitTime,
    maxRateLimitRetries: config.download.maxRateLimitRetries,
    authMode: config.download.authMode,
    failedRetryLimit: config.download.failedRetryLimit,
    maxDownloadRetries: config.download.maxDownloadRetries,
  };

  return {
    config,
    pipeline,
    db,
    state,
    errors,
    statusPanel,
    twitter,
    mediaDownloader,
    close,
  };
}

/**
 * Run fn with a context and always close it.
 */
async function withAppContext(options, fn) {
  const ctx = createAppContext(typeof options === 'function' ? {} : options);
  const runner = typeof options === 'function' ? options : fn;
  try {
    return await runner(ctx);
  } finally {
    ctx.close();
  }
}

module.exports = {
  createAppContext,
  withAppContext,
};
