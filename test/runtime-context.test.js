'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');
const { createAppContext } = require('../src/lib/app-context');
const { createStatusPanel } = require('../src/lib/status-panel');
const { createMediaDownloader } = require('../src/lib/media-download');

describe('runtime context isolation', () => {
  let tmpDirs = [];

  afterEach(async () => {
    for (const d of tmpDirs) {
      await fs.remove(d).catch(() => {});
    }
    tmpDirs = [];
  });

  it('createAppContext owns separate DBs and closes cleanly', async () => {
    const aDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-ctx-a-'));
    const bDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tld-ctx-b-'));
    tmpDirs.push(aDir, bDir);

    const prevHandle = process.env.X_HANDLE;
    process.env.X_HANDLE = 'tester';

    const ctxA = createAppContext({
      dbPath: path.join(aDir, 'a.db'),
      useProcessDbSingleton: false,
      warnLegacy: false,
    });
    const ctxB = createAppContext({
      dbPath: path.join(bDir, 'b.db'),
      useProcessDbSingleton: false,
      warnLegacy: false,
    });

    try {
      ctxA.state.status.setStatus('1', 'successful');
      ctxB.state.status.setStatus('2', 'failed');
      assert.equal(ctxA.state.status.getStatusCounts().successful, 1);
      assert.equal(ctxA.state.status.getStatusCounts().failed, 0);
      assert.equal(ctxB.state.status.getStatusCounts().failed, 1);
      assert.equal(ctxB.state.status.getStatusCounts().successful, 0);
      assert.ok(ctxA.config.media.concurrency >= 1);
      assert.ok(ctxA.mediaDownloader.MAX_CONCURRENT_DOWNLOADS >= 1);
    } finally {
      ctxA.close();
      ctxB.close();
      if (prevHandle === undefined) delete process.env.X_HANDLE;
      else process.env.X_HANDLE = prevHandle;
    }
  });

  it('status panels do not share lineCount', () => {
    const writesA = [];
    const writesB = [];
    const panelA = createStatusPanel({
      isTTY: false,
      write: (s) => writesA.push(s),
    });
    const panelB = createStatusPanel({
      isTTY: false,
      write: (s) => writesB.push(s),
    });
    panelA.renderStatusLines(['A1', 'A2']);
    panelB.renderStatusLines(['B1']);
    assert.ok(writesA.some((w) => String(w).includes('A1')));
    assert.ok(writesB.some((w) => String(w).includes('B1')));
    assert.ok(!writesB.some((w) => String(w).includes('A1')));
  });

  it('media downloader instances have independent concurrency limits', () => {
    const d1 = createMediaDownloader({ concurrency: 2 });
    const d2 = createMediaDownloader({ concurrency: 5 });
    assert.equal(d1.MAX_CONCURRENT_DOWNLOADS, 2);
    assert.equal(d2.MAX_CONCURRENT_DOWNLOADS, 5);
    d1.close();
    d2.close();
  });
});
