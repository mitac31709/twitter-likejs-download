'use strict';

const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

/**
 * Path constants only. Do not load dotenv here — call `resolveConfig()` / `ensureEnvLoaded()`
 * from config.js before reading process.env-dependent values.
 */
const paths = {
  ROOT,
  DATA_DIR: path.join(ROOT, 'data'),
  DOWNLOADS_DIR: path.join(ROOT, 'downloads'),
  PHOTOS_DIR: path.join(ROOT, 'photos'),
  LOG_FILE: path.join(ROOT, 'download-log.txt'),
  CONFIG_FILE: path.join(ROOT, 'config.json'),
  CONFIG_EXAMPLE: path.join(ROOT, 'config.example.json'),
  ENV_FILE: path.join(ROOT, '.env'),
  LIKE_JS: path.join(ROOT, 'like.js'),
  PROCESSED_JSON: path.join(ROOT, 'processed-tweets.json'),
  ERROR_JSON: path.join(ROOT, 'error-tweets.json'),
  MEDIA_FAILED_JSON: path.join(ROOT, 'media-download-failed.json'),
  LIKES_CHECKPOINT_JSON: path.join(ROOT, 'likes-playwright-checkpoint.json'),
  LIKES_DIFF_JSON: path.join(ROOT, 'likes-playwright-diff.json'),
  LIKES_DIFF_JS: path.join(ROOT, 'likes-playwright-diff.part0.js'),
  LIKES_API_SPEC: path.join(ROOT, 'likes-api-spec.json'),
  DEFAULT_PLAYWRIGHT_PROFILE: path.join(ROOT, '.playwright-twitter-profile'),
  DEFAULT_DB_PATH: path.join(ROOT, 'data', 'tweets.db'),
  /** @deprecated Use resolveConfig().paths.playwrightProfile — kept for legacy callers */
  get PLAYWRIGHT_PROFILE() {
    const { ensureEnvLoaded } = require('./config');
    ensureEnvLoaded();
    const dir = process.env.PLAYWRIGHT_PROFILE_DIR || '.playwright-twitter-profile';
    return path.isAbsolute(dir) ? dir : path.join(ROOT, dir);
  },
  getDbPath() {
    const { ensureEnvLoaded } = require('./config');
    ensureEnvLoaded();
    if (process.env.SQLITE_DB_PATH) {
      return path.isAbsolute(process.env.SQLITE_DB_PATH)
        ? process.env.SQLITE_DB_PATH
        : path.join(ROOT, process.env.SQLITE_DB_PATH);
    }
    return path.join(ROOT, 'data', 'tweets.db');
  },
};

module.exports = paths;
