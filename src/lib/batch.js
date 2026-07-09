'use strict';

function processBatch(items, processor, batchSize = 1000) {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = processor(batch);
    for (const item of batchResults) {
      results.push(item);
    }
    if (global.gc) global.gc();
    const progress = Math.min(i + batchSize, items.length);
    if (items.length > batchSize) {
      console.log(`処理進捗: ${progress}/${items.length} (${Math.round((progress / items.length) * 100)}%)`);
    }
  }
  return results;
}

module.exports = { processBatch };
