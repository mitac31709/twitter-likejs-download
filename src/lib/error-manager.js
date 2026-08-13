'use strict';

const { createStateStore } = require('./state-store');
const { ERROR_TYPES, determineErrorType } = require('./error-types');
const { getDb } = require('./db');

/**
 * Thin compatibility wrapper over state-store error APIs.
 * Prefer ctx.state from createAppContext() in new code.
 */
class ErrorManager {
  constructor(stateStore = null) {
    this._store = stateStore || createStateStore(getDb);
    this.batchMode = false;
  }

  setBatchMode(enabled) {
    this.batchMode = enabled;
  }

  addError(tweetId, errorType, details = {}) {
    this._store.addError(tweetId, errorType, details);
  }

  hasError(tweetId) {
    return this._store.hasError(tweetId);
  }

  getError(tweetId) {
    return this._store.getError(tweetId);
  }

  removeError(tweetId) {
    this._store.removeError(tweetId);
  }

  getErrorsByType(errorType) {
    return this._store.getErrorsByType(errorType);
  }

  getErrorsByRetryCount(minRetryCount) {
    return this._store.getErrorsByRetryCount(minRetryCount);
  }

  getStatistics() {
    return this._store.getErrorStatistics();
  }

  getErrorList() {
    return this._store.getErrorList();
  }

  clearError(tweetId) {
    this._store.clearError(tweetId);
  }

  clearAllErrors() {
    this._store.clearAllErrors();
  }

  saveErrors() {
    /* SQLite は即時永続化 */
  }

  printSummary() {
    this._store.printErrorSummary();
  }

  prepareTweetForRetry(tweetId) {
    return this._store.prepareTweetForRetry(tweetId);
  }

  prepareAllFailedForRetry() {
    return this._store.prepareAllFailedForRetry();
  }

  reclassifyErrors() {
    return this._store.reclassifyErrors();
  }
}

module.exports = {
  ErrorManager,
  ERROR_TYPES,
  determineErrorType,
};
