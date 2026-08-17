'use strict';

const { createLikedTweetsRepo } = require('./repositories/liked-tweets');
const { createTweetStatusRepo } = require('./repositories/tweet-status');
const { createTweetErrorsRepo } = require('./repositories/tweet-errors');
const { createTweetsRepo } = require('./repositories/tweets');
const { createUsersRepo } = require('./repositories/users');
const { createMediaRepo } = require('./repositories/media');
const { createCheckpointRepo } = require('./repositories/checkpoint');
const { ERROR_TYPES, determineErrorType, formatErrorListItem, inferClassifyContext } = require('./error-types');

/**
 * Unified persistent-state facade over SQLite repositories.
 * @param {import('better-sqlite3').Database | (() => import('better-sqlite3').Database)} dbOrFactory
 */
function createStateStore(dbOrFactory) {
  const dbFactory = typeof dbOrFactory === 'function' ? dbOrFactory : () => dbOrFactory;

  const liked = createLikedTweetsRepo(dbFactory);
  const status = createTweetStatusRepo(dbFactory);
  const errors = createTweetErrorsRepo(dbFactory);
  const tweets = createTweetsRepo(dbFactory);
  const users = createUsersRepo(dbFactory);
  const media = createMediaRepo(dbFactory);
  const checkpoint = createCheckpointRepo(dbFactory);

  function addError(tweetId, errorType, details = {}) {
    const existing = errors.getError(tweetId);
    const retryCount = (existing?.retry_count || 0) + 1;
    errors.upsertError(tweetId, errorType, details, retryCount);
  }

  function mapErrorRow(e) {
    return formatErrorListItem(e);
  }

  function getErrorsByType(errorType) {
    return errors
      .getAllErrors()
      .filter((e) => e.error_type === errorType)
      .map(mapErrorRow);
  }

  function getErrorsByRetryCount(minRetryCount) {
    return errors
      .getAllErrors()
      .filter((e) => e.retry_count >= minRetryCount)
      .map(mapErrorRow);
  }

  function getErrorList() {
    return errors.getAllErrors().map(mapErrorRow);
  }

  /**
   * Clear error + failed status + media failures so a tweet can be retried.
   * Atomic across tables.
   */
  function prepareTweetForRetry(tweetId) {
    const conn = dbFactory();
    const hadError = errors.hasError(tweetId);
    const st = status.getStatus(tweetId);
    const tx = conn.transaction(() => {
      if (hadError) errors.removeError(tweetId);
      if (st === 'failed') status.removeStatus(tweetId);
      media.clearFailuresForTweet(tweetId);
    });
    tx();
    return { hadError, previousStatus: st, retryable: hadError || st === 'failed' };
  }

  /**
   * Bulk equivalent of prepareTweetForRetry for every failed / errored tweet.
   * Does not touch successful / no_media statuses.
   */
  function prepareAllFailedForRetry() {
    const conn = dbFactory();
    return conn.transaction(() => {
      const mediaResult = conn
        .prepare(
          `DELETE FROM media_download_failures
           WHERE tweet_id IN (
             SELECT tweet_id FROM tweet_status WHERE status = 'failed'
             UNION
             SELECT tweet_id FROM tweet_errors
           )`
        )
        .run();

      // Errors alone also make a tweet retryable (same as prepareTweetForRetry).
      const errorResult = conn.prepare(`DELETE FROM tweet_errors`).run();
      const statusResult = conn.prepare(`DELETE FROM tweet_status WHERE status = 'failed'`).run();

      const failedCleared = statusResult.changes || 0;
      const errorsCleared = errorResult.changes || 0;
      return {
        failedCleared,
        errorsCleared,
        mediaFailuresCleared: mediaResult.changes || 0,
        retryable: failedCleared > 0 || errorsCleared > 0,
      };
    })();
  }

  function reclassifyErrors() {
    const conn = dbFactory();
    const rows = errors.getAllErrors();
    const update = conn.prepare('UPDATE tweet_errors SET error_type = ? WHERE tweet_id = ?');
    const moved = {};
    let changed = 0;
    const tx = conn.transaction(() => {
      for (const row of rows) {
        const details = row.details_json ? JSON.parse(row.details_json) : {};
        const msg = details.message || '';
        const fake = new Error(msg);
        if (details.statusCode) fake.statusCode = details.statusCode;
        if (details.isTimeout) fake.isTimeout = true;
        if (details.isDmca) fake.isDmca = true;
        const next = determineErrorType(fake, msg, inferClassifyContext(details));
        if (next && next !== row.error_type) {
          update.run(next, row.tweet_id);
          const key = `${row.error_type} → ${next}`;
          moved[key] = (moved[key] || 0) + 1;
          changed++;
        }
      }
    });
    tx();
    return { changed, moved };
  }

  function printErrorSummary() {
    const stats = errors.getStatistics();
    console.log('\n=== エラー統計 ===');
    console.log(`総エラー数: ${stats.total_errors}件`);
    if (Object.keys(stats.by_type).length > 0) {
      console.log('\nエラータイプ別:');
      Object.entries(stats.by_type).forEach(([type, count]) => {
        console.log(`  ${type}: ${count}件`);
      });
    }
    if (Object.keys(stats.by_date).length > 0) {
      console.log('\n日付別:');
      Object.entries(stats.by_date)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 7)
        .forEach(([date, count]) => {
          console.log(`  ${date}: ${count}件`);
        });
    }
  }

  return {
    liked,
    status,
    errors,
    tweets,
    users,
    media,
    checkpoint,
    // convenience
    addError,
    hasError: (tweetId) => errors.hasError(tweetId),
    getError: (tweetId) => errors.getError(tweetId),
    removeError: (tweetId) => errors.removeError(tweetId),
    clearError: (tweetId) => errors.removeError(tweetId),
    clearAllErrors: () => errors.clearAllErrors(),
    getErrorsByType,
    getErrorsByRetryCount,
    getErrorList,
    getErrorStatistics: () => errors.getStatistics(),
    printErrorSummary,
    reclassifyErrors,
    prepareTweetForRetry,
    prepareAllFailedForRetry,
    ERROR_TYPES,
    determineErrorType,
  };
}

module.exports = {
  createStateStore,
  ERROR_TYPES,
  determineErrorType,
};
