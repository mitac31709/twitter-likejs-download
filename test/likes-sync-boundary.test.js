'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { findBoundaryCutoff, inspectBoundarySearch } = require('../src/lib/likes-sync');

function ids(n) {
  return Array.from({ length: n }, (_, i) => String(1000 + i));
}

describe('findBoundaryCutoff', () => {
  it('matches a full consecutive checkpoint sequence', () => {
    const seq = ids(20);
    const arr = ['n1', 'n2', ...seq];
    const hit = findBoundaryCutoff(arr, seq);
    assert.equal(hit.mode, 'exact');
    assert.equal(hit.cutoffIndex, 2);
    assert.equal(hit.matchedCount, 20);
  });

  it('accepts 10 of 20 checkpoint ids in the same order with deletions', () => {
    const seq = ids(20);
    const remaining = seq.filter((_, i) => i % 2 === 0);
    assert.equal(remaining.length, 10);
    const arr = ['new-a', 'new-b', 'new-c', ...remaining];
    const hit = findBoundaryCutoff(arr, seq);
    assert.ok(hit);
    assert.equal(hit.mode, 'ordered');
    assert.equal(hit.cutoffIndex, 3);
    assert.equal(hit.matchedCount, 10);
  });

  it('does not match when only 9 of 20 remain', () => {
    const seq = ids(20);
    const remaining = seq.filter((_, i) => i % 2 === 0).slice(0, 9);
    const arr = ['new-a', ...remaining];
    assert.equal(findBoundaryCutoff(arr, seq), null);
    const { debug } = inspectBoundarySearch(arr, seq);
    assert.equal(debug.reason, 'too_few_present');
    assert.equal(debug.present.length, 9);
  });

  it('for a short 5-id checkpoint, 3 in-order matches are enough', () => {
    const seq = ids(5);
    const arr = ['n1', seq[0], 'gap', seq[2], 'gap', seq[4]];
    const hit = findBoundaryCutoff(arr, seq);
    assert.ok(hit);
    assert.equal(hit.cutoffIndex, 1);
    assert.equal(hit.matchedCount, 3);
  });

  it('ignores an isolated early id and cuts at the later dense cluster', () => {
    const seq = ids(20);
    const cluster = seq.slice(10);
    const far = Array.from({ length: 90 }, (_, i) => `pad-${i}`);
    const arr = [seq[0], ...far, ...cluster];
    const hit = findBoundaryCutoff(arr, seq);
    assert.ok(hit);
    assert.equal(hit.cutoffIndex, 91);
    assert.equal(hit.matchedCount, 10);
  });

  it('matches when timeline order is the reverse of the checkpoint sequence', () => {
    const seq = ids(20);
    const arr = ['new-a', 'new-b', ...seq.slice().reverse()];
    const hit = findBoundaryCutoff(arr, seq);
    assert.ok(hit);
    assert.equal(hit.mode, 'exact_reverse');
    assert.equal(hit.direction, 'reverse');
    assert.equal(hit.cutoffIndex, 2);
    assert.equal(hit.matchedCount, 20);
  });

  it('accepts 10 of 20 in reverse order with deletions', () => {
    const seq = ids(20);
    const remaining = seq.filter((_, i) => i % 2 === 0).reverse();
    assert.equal(remaining.length, 10);
    const arr = ['new-a', 'new-b', ...remaining];
    const hit = findBoundaryCutoff(arr, seq);
    assert.ok(hit);
    assert.equal(hit.mode, 'ordered_reverse');
    assert.equal(hit.direction, 'reverse');
    assert.equal(hit.cutoffIndex, 2);
    assert.equal(hit.matchedCount, 10);
  });
});
