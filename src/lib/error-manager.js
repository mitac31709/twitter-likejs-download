'use strict';

const tweetErrorsRepo = require('./repositories/tweet-errors');

const ERROR_TYPES = {
  DOWNLOAD_FAILED: 'download_failed',
  JSON_PARSE_ERROR: 'json_parse_error',
  MEDIA_404: 'media_404',
  MEDIA_403: 'media_403',
  MEDIA_DOWNLOAD_FAILED: 'media_download_failed',
  RATE_LIMIT: 'rate_limit',
  AUTH_ERROR: 'auth_error',
  NETWORK_ERROR: 'network_error',
  UNKNOWN_ERROR: 'unknown_error',
  NOT_FOUND: 'not_found',
};

class ErrorManager {
  constructor() {
    this.batchMode = false;
  }

  setBatchMode(enabled) {
    this.batchMode = enabled;
  }

  addError(tweetId, errorType, details = {}) {
    const existing = tweetErrorsRepo.getError(tweetId);
    const retryCount = (existing?.retry_count || 0) + 1;
    tweetErrorsRepo.upsertError(tweetId, errorType, details, retryCount);
  }

  hasError(tweetId) {
    return tweetErrorsRepo.hasError(tweetId);
  }

  getError(tweetId) {
    return tweetErrorsRepo.getError(tweetId);
  }

  removeError(tweetId) {
    tweetErrorsRepo.removeError(tweetId);
  }

  getErrorsByType(errorType) {
    return tweetErrorsRepo
      .getAllErrors()
      .filter((e) => e.error_type === errorType)
      .map((e) => ({
        tweetId: e.tweet_id,
        type: e.error_type,
        timestamp: e.updated_at,
        details: e.details_json ? JSON.parse(e.details_json) : {},
        retry_count: e.retry_count,
      }));
  }

  getErrorsByRetryCount(minRetryCount) {
    return tweetErrorsRepo
      .getAllErrors()
      .filter((e) => e.retry_count >= minRetryCount)
      .map((e) => ({
        tweetId: e.tweet_id,
        type: e.error_type,
        timestamp: e.updated_at,
        details: e.details_json ? JSON.parse(e.details_json) : {},
        retry_count: e.retry_count,
      }));
  }

  getStatistics() {
    return tweetErrorsRepo.getStatistics();
  }

  getErrorList() {
    return tweetErrorsRepo.getAllErrors().map((e) => ({
      tweetId: e.tweet_id,
      type: e.error_type,
      timestamp: e.updated_at,
      details: e.details_json ? JSON.parse(e.details_json) : {},
      retry_count: e.retry_count,
    }));
  }

  clearError(tweetId) {
    this.removeError(tweetId);
  }

  clearAllErrors() {
    tweetErrorsRepo.clearAllErrors();
  }

  saveErrors() {
    /* SQLite は即時永続化 */
  }

  printSummary() {
    const stats = this.getStatistics();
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
}

function determineErrorType(error, output = '') {
  const errorMessage = error.message || error.toString();
  const fullMessage = errorMessage + ' ' + output;

  if (error.isDmca || fullMessage.includes('DMCA') || fullMessage.includes('placeholder redirect')) {
    return ERROR_TYPES.MEDIA_403;
  }
  if (fullMessage.includes('404') || fullMessage.includes('Not Found')) {
    return ERROR_TYPES.MEDIA_404;
  }
  if (fullMessage.includes('403') || fullMessage.includes('Forbidden')) {
    return ERROR_TYPES.MEDIA_403;
  }
  if (fullMessage.includes('429') || fullMessage.includes('Too Many Requests') || fullMessage.includes('Rate limit')) {
    return ERROR_TYPES.RATE_LIMIT;
  }
  if (fullMessage.includes('Authentication failed') || fullMessage.includes('Unauthorized') || fullMessage.includes('Login failed')) {
    return ERROR_TYPES.AUTH_ERROR;
  }
  if (fullMessage.includes('ENOTFOUND') || fullMessage.includes('ECONNREFUSED') || fullMessage.includes('ETIMEDOUT')) {
    return ERROR_TYPES.NETWORK_ERROR;
  }
  if (fullMessage.includes('JSON') || fullMessage.includes('parse')) {
    return ERROR_TYPES.JSON_PARSE_ERROR;
  }
  if (fullMessage.includes('download') || fullMessage.includes('Failed to get')) {
    return ERROR_TYPES.MEDIA_DOWNLOAD_FAILED;
  }
  return ERROR_TYPES.UNKNOWN_ERROR;
}

module.exports = {
  ErrorManager,
  ERROR_TYPES,
  determineErrorType,
};
