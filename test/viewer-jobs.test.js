'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { openDatabase } = require('../src/lib/db');
const { createViewerServer } = require('../src/viewer/server');

const runnerPath = path.resolve(__dirname, '..', 'src', 'viewer', 'job-runner.js');

describe('viewer data-fetch jobs', () => {
  const cleanups = [];
  const originalPath = process.env.PATH;

  afterEach(async () => {
    process.env.PATH = originalPath;
    while (cleanups.length) {
      const fn = cleanups.pop();
      await fn();
    }
  });

  async function makeViewer(withToken) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tld-jobs-test-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const seed = openDatabase(dbPath);
    seed.close();

    const jobTokenPath = path.join(tmpDir, 'job-token');
    if (withToken) fs.writeFileSync(jobTokenPath, 'test-secret-token\n', { mode: 0o600 });

    const viewer = createViewerServer({
      dbPath,
      downloadsDir: path.join(tmpDir, 'downloads'),
      cacheDir: path.join(tmpDir, 'thumbs'),
      host: '127.0.0.1',
      port: 0,
      jobTokenPath,
    });
    const url = await viewer.listen();
    cleanups.push(async () => {
      await viewer.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
    return { url, tmpDir, jobTokenPath };
  }

  it('is disabled (fail closed) when job-token file does not exist', async () => {
    const { url } = await makeViewer(false);
    const st = await fetch(`${url}/api/jobs/status`).then((r) => r.json());
    assert.equal(st.enabled, false);

    const res = await fetch(`${url}/api/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': 'anything' },
      body: JSON.stringify({ job: 'likes-sync' }),
    });
    assert.equal(res.status, 503);
  });

  it('rejects wrong token, unknown job, and concurrent runs', async () => {
    const { url, tmpDir } = await makeViewer(true);

    let res = await fetch(`${url}/api/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': 'wrong' },
      body: JSON.stringify({ job: 'likes-sync' }),
    });
    assert.equal(res.status, 401);

    res = await fetch(`${url}/api/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': 'test-secret-token' },
      body: JSON.stringify({ job: 'rm-everything' }),
    });
    assert.equal(res.status, 400);

    const jobsDir = path.join(tmpDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(path.join(jobsDir, 'state.json'), JSON.stringify({ state: 'running', label: 'いいね同期' }));
    res = await fetch(`${url}/api/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': 'test-secret-token' },
      body: JSON.stringify({ job: 'likes-sync' }),
    });
    assert.equal(res.status, 409);
  });

  it('starts systemd-run with runner args without running jobs inline', async () => {
    const { url, tmpDir } = await makeViewer(true);
    // Put a fake systemd-run first on PATH so no real user unit is launched.
    const fakeBin = path.join(tmpDir, 'fake-bin');
    fs.mkdirSync(fakeBin, { recursive: true });
    const recordPath = path.join(tmpDir, 'systemd-run-args.json');
    const fakeScript = path.join(fakeBin, 'systemd-run');
    fs.writeFileSync(
      fakeScript,
      `#!/usr/bin/env node\nrequire('fs').writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(process.argv.slice(2)));\n`,
      { mode: 0o755 }
    );
    process.env.PATH = fakeBin + path.delimiter + originalPath;

    const res = await fetch(`${url}/api/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-job-token': 'test-secret-token' },
      body: JSON.stringify({ job: 'fetch-all' }),
    });
    assert.equal(res.status, 202);
    const body = await res.json();
    assert.equal(body.job, 'fetch-all');

    let args = null;
    for (let i = 0; i < 30; i++) {
      if (fs.existsSync(recordPath)) { args = JSON.parse(fs.readFileSync(recordPath, 'utf8')); break; }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(args, 'fake systemd-run should have been invoked');
    assert.ok(args.some((a) => a.endsWith('job-runner.js')));
    assert.ok(args.includes('fetch-all'));
  });

  it('job-runner fails closed with exit 1 when SSH env config is missing', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tld-runner-cfg-'));
    cleanups.push(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
    const dbPath = path.join(tmpDir, 'data', 'tweets.db');
    const r = spawnSync(process.execPath, [runnerPath, '--job', 'likes-sync', '--id', 'cfgtest', '--db', dbPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        VIEWER_JOBS_SSH_HOST: '',
        VIEWER_JOBS_REMOTE_DIR: '',
      },
      timeout: 15000,
    });
    assert.equal(r.status, 1);
    const state = JSON.parse(fs.readFileSync(path.join(tmpDir, 'data', 'jobs', 'state.json'), 'utf8'));
    assert.equal(state.state, 'failed');
    assert.match(state.error, /VIEWER_JOBS_SSH_HOST/);
  });

  it('job-runner rejects unknown job names with exit 2', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tld-runner-unknown-'));
    cleanups.push(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
    const r = spawnSync(process.execPath, [runnerPath, '--job', 'bad-job', '--db', path.join(tmpDir, 'tweets.db')], {
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.equal(r.status, 2);
  });
});
