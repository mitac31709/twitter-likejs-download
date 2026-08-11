'use strict';

let lineCount = 0;

function markStatusDirty() {
  /* 互換: 進捗は常に上書きするので no-op */
}

function resetStatusPanel() {
  clearStatusPanel();
}

function clearStatusPanel() {
  if (!process.stdout.isTTY || lineCount <= 0) {
    lineCount = 0;
    return;
  }
  process.stdout.write(`\x1b[${lineCount}A`);
  for (let i = 0; i < lineCount; i++) {
    process.stdout.write('\x1b[2K\r\n');
  }
  process.stdout.write(`\x1b[${lineCount}A`);
  lineCount = 0;
}

/**
 * 進捗パネルを同じ行数で上書きする。
 * 非 TTY（パイプ先）では最終行だけを簡易出力する。
 */
function renderStatusLines(lines) {
  const cleaned = (lines || []).map((L) => String(L).replace(/\r?\n/g, ' '));
  if (cleaned.length === 0) return;

  if (!process.stdout.isTTY) {
    process.stdout.write(cleaned.join(' | ') + '\r');
    lineCount = 0;
    return;
  }

  if (lineCount > 0) {
    process.stdout.write(`\x1b[${lineCount}A`);
  }

  const maxLines = Math.max(lineCount, cleaned.length);
  for (let i = 0; i < maxLines; i++) {
    const text = i < cleaned.length ? cleaned[i] : '';
    process.stdout.write('\x1b[2K\r' + text + '\n');
  }

  if (maxLines > cleaned.length) {
    process.stdout.write(`\x1b[${maxLines - cleaned.length}A`);
  }

  lineCount = cleaned.length;
}

/** パネルを一旦消して通常のログ行を出し、次の render でパネルを描き直す */
function logSticky(message) {
  clearStatusPanel();
  console.log(message);
}

module.exports = {
  markStatusDirty,
  renderStatusLines,
  resetStatusPanel,
  clearStatusPanel,
  logSticky,
};
