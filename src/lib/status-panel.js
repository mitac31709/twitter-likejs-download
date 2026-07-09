'use strict';

let lineCount = 0;
let dirty = true;

function markStatusDirty() {
  dirty = true;
}

function resetStatusPanel() {
  dirty = true;
  lineCount = 0;
}

function renderStatusLines(lines) {
  const n = lines.length;
  if (n === 0) return;

  if (!process.stdout.isTTY) {
    console.log(lines.join('\n'));
    lineCount = n;
    dirty = false;
    return;
  }

  if (dirty || lineCount !== n) {
    for (const L of lines) {
      process.stdout.write(L + '\n');
    }
    dirty = false;
    lineCount = n;
    return;
  }

  process.stdout.write(`\x1b[${lineCount}A`);
  for (const L of lines) {
    process.stdout.write('\x1b[2K\r' + L + '\n');
  }
}

module.exports = {
  markStatusDirty,
  renderStatusLines,
  resetStatusPanel,
};
