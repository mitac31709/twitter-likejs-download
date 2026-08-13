'use strict';

const { renderStatusLines, clearStatusPanel } = require('./status-panel');

/**
 * @param {unknown[]} items
 * @param {(batch: unknown[]) => unknown[]} processor
 * @param {number} [batchSize=1000]
 * @param {{ title?: string, showProgress?: boolean }} [options]
 */
function processBatch(items, processor, batchSize = 1000, options = {}) {
  const title = options.title || '── バッチ処理 ──';
  const showProgress = options.showProgress !== false && items.length > 0;
  const results = [];

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = processor(batch);
    for (const item of batchResults) {
      results.push(item);
    }
    if (global.gc) global.gc();

    const progress = Math.min(i + batchSize, items.length);
    if (showProgress) {
      const pct = Math.round((progress / items.length) * 100);
      const barWidth = 28;
      const filled = Math.min(barWidth, Math.floor((progress / items.length) * barWidth));
      const bar = '[' + '='.repeat(filled) + ' '.repeat(barWidth - filled) + ']';
      renderStatusLines([
        title,
        `${bar}  ${pct}%`,
        `処理 ${progress} / ${items.length}`,
      ]);
    }
  }

  if (showProgress) clearStatusPanel();
  return results;
}

module.exports = { processBatch };
