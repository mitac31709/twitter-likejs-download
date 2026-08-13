'use strict';

const ERROR_TYPES = {
  DOWNLOAD_FAILED: 'download_failed',
  JSON_PARSE_ERROR: 'json_parse_error',
  MEDIA_404: 'media_404',
  MEDIA_403: 'media_403',
  MEDIA_DOWNLOAD_FAILED: 'media_download_failed',
  RATE_LIMIT: 'rate_limit',
  AUTH_ERROR: 'auth_error',
  CONFIG_ERROR: 'config_error',
  NETWORK_ERROR: 'network_error',
  UNKNOWN_ERROR: 'unknown_error',
  NOT_FOUND: 'not_found',
};

function collectErrorText(error, output = '') {
  const parts = [
    error?.message,
    output,
    error?.code,
    typeof error === 'string' ? error : '',
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function inferClassifyContext(details = {}) {
  if (details.mediaType || details.filename || details.filePath) return 'media';
  if (details.provider != null || details.tweetUrl) return 'tweet';
  return '';
}

/**
 * @param {Error|string|null} error
 * @param {string} [output]
 * @param {'tweet'|'media'|''} [context]
 */
function determineErrorType(error, output = '', context = '') {
  const text = collectErrorText(error, output);
  const status = Number(error?.statusCode);
  const hasStatus = Number.isFinite(status) && status > 0;

  if (error?.isDmca || text.includes('dmca') || text.includes('placeholder redirect')) {
    return ERROR_TYPES.MEDIA_403;
  }
  if (
    status === 429 ||
    text.includes('429') ||
    text.includes('too many requests') ||
    text.includes('rate limit')
  ) {
    return ERROR_TYPES.RATE_LIMIT;
  }
  if (
    status === 401 ||
    text.includes('unauthorized') ||
    text.includes('authentication failed') ||
    text.includes('login failed') ||
    text.includes('cookie 認証に失敗') ||
    text.includes('auth_token / ct0') ||
    text.includes('twitter_cookie')
  ) {
    return ERROR_TYPES.AUTH_ERROR;
  }
  if (
    text.includes('tweet not found') ||
    text.includes('tweet unavailable') ||
    text.includes('tweet payload incomplete')
  ) {
    return ERROR_TYPES.NOT_FOUND;
  }
  if (
    text.includes('rettiwt_api_key') ||
    text.includes('rettiwt-api がインストール')
  ) {
    return ERROR_TYPES.CONFIG_ERROR;
  }
  if (status === 404 || text.includes('404') || /\bnot found\b/.test(text)) {
    return ERROR_TYPES.MEDIA_404;
  }
  if (status === 403 || text.includes('403') || text.includes('forbidden')) {
    return ERROR_TYPES.MEDIA_403;
  }
  if (
    error?.isTimeout ||
    text.includes('enotfound') ||
    text.includes('econnrefused') ||
    text.includes('etimedout') ||
    text.includes('econnreset') ||
    text.includes('socket hang up') ||
    text.includes('request timeout') ||
    text.includes('network')
  ) {
    return ERROR_TYPES.NETWORK_ERROR;
  }
  if (
    (text.includes('json') && text.includes('parse')) ||
    text.includes('unexpected token') ||
    text.includes('unexpected end of json')
  ) {
    return ERROR_TYPES.JSON_PARSE_ERROR;
  }
  if (context === 'media' || (hasStatus && status >= 400) || text.includes('failed to get')) {
    return ERROR_TYPES.MEDIA_DOWNLOAD_FAILED;
  }
  if (context === 'tweet') {
    return ERROR_TYPES.DOWNLOAD_FAILED;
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
  inferClassifyContext,
  formatErrorListItem,
};
