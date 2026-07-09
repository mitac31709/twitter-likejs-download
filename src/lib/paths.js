'use strict';

const path = require('path');
const dotenv = require('dotenv');

const ROOT = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(ROOT, '.env') });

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
  PLAYWRIGHT_PROFILE: path.join(
    ROOT,
    process.env.PLAYWRIGHT_PROFILE_DIR || '.playwright-twitter-profile'
  ),
  getDbPath() {
    return process.env.SQLITE_DB_PATH
      ? path.isAbsolute(process.env.SQLITE_DB_PATH)
        ? process.env.SQLITE_DB_PATH
        : path.join(ROOT, process.env.SQLITE_DB_PATH)
      : path.join(ROOT, 'data', 'tweets.db');
  },
};

module.exports = paths;
