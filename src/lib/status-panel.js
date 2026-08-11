'use strict';

/**
 * Status panel factory — each app-context owns its own lineCount.
 */
function createStatusPanel(stdout = process.stdout) {
  let lineCount = 0;

  function markStatusDirty() {
    /* 互換: 進捗は常に上書きするので no-op */
  }

  function clearStatusPanel() {
    if (!stdout.isTTY || lineCount <= 0) {
      lineCount = 0;
      return;
    }
    stdout.write(`\x1b[${lineCount}A`);
    for (let i = 0; i < lineCount; i++) {
      stdout.write('\x1b[2K\r\n');
    }
    stdout.write(`\x1b[${lineCount}A`);
    lineCount = 0;
  }

  function resetStatusPanel() {
    clearStatusPanel();
  }

  function renderStatusLines(lines) {
    const cleaned = (lines || []).map((L) => String(L).replace(/\r?\n/g, ' '));
    if (cleaned.length === 0) return;

    if (!stdout.isTTY) {
      stdout.write(cleaned.join(' | ') + '\r');
      lineCount = 0;
      return;
    }

    if (lineCount > 0) {
      stdout.write(`\x1b[${lineCount}A`);
    }

    const maxLines = Math.max(lineCount, cleaned.length);
    for (let i = 0; i < maxLines; i++) {
      const text = i < cleaned.length ? cleaned[i] : '';
      stdout.write('\x1b[2K\r' + text + '\n');
    }

    if (maxLines > cleaned.length) {
      stdout.write(`\x1b[${maxLines - cleaned.length}A`);
    }

    lineCount = cleaned.length;
  }

  function logSticky(message) {
    clearStatusPanel();
    console.log(message);
  }

  return {
    markStatusDirty,
    renderStatusLines,
    resetStatusPanel,
    clearStatusPanel,
    logSticky,
  };
}

// Default singleton for legacy callers
const _default = createStatusPanel();

module.exports = {
  createStatusPanel,
  markStatusDirty: (...args) => _default.markStatusDirty(...args),
  renderStatusLines: (...args) => _default.renderStatusLines(...args),
  resetStatusPanel: (...args) => _default.resetStatusPanel(...args),
  clearStatusPanel: (...args) => _default.clearStatusPanel(...args),
  logSticky: (...args) => _default.logSticky(...args),
};
