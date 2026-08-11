'use strict';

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

function determineErrorType(error, output = '') {
  const errorMessage = error?.message || String(error || '');
  const fullMessage = errorMessage + ' ' + output;

  if (error?.isDmca || fullMessage.includes('DMCA') || fullMessage.includes('placeholder redirect')) {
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
  if (
    fullMessage.includes('Authentication failed') ||
    fullMessage.includes('Unauthorized') ||
    fullMessage.includes('Login failed')
  ) {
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

function formatErrorListItem(row) {
  return {
    tweetId: row.tweet_id,
    type: row.error_type,
    timestamp: row.updated_at,
    details: row.details_json ? JSON.parse(row.details_json) : {},
    retry_count: row.retry_count,
  };
}

module.exports = {
  ERROR_TYPES,
  determineErrorType,
  formatErrorListItem,
};
