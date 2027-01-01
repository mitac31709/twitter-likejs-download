'use strict';
/**
 * Viewer job runner: run fetch scripts on a configured remote host over SSH,
 * then copy the SQLite DB back and restart the local viewer so it serves fresh data.
 * Invoked by the viewer server via `systemd-run --user` (own unit, so restarting
 * the viewer service does not kill this runner).
 *
 *   node job-runner.js --job likes-sync|fetch-all --id <id> --db <path-to-tweets.db>
 *
 * Required environment (set in project .env or environment):
 *   VIEWER_JOBS_SSH_HOST     SSH destination (Host alias in ~/.ssh/config or user@host)
 *   VIEWER_JOBS_REMOTE_DIR   Project directory on the remote host (Windows path OK)
 * Optional environment:
 *   VIEWER_JOBS_SERVICE_NAME systemd user unit of this viewer (default: twitter-likes-viewer.service)
 *   VIEWER_JOBS_HEALTH_URL   Health-check URL after restart (default: http://localhost:3847/api/stats)
 *
 * State: <dbDir>/jobs/state.json  Log: <dbDir>/jobs/<id>.log
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const projectRoot = path.resolve(__dirname, '..', '..');
try {
  // Load .env directly because systemd-run does not inherit the caller's process.env.
  require('dotenv').config({ path: path.join(projectRoot, '.env'), quiet: true });
} catch {
  /* dotenv optional when env vars are provided externally */
}

const sshHost = (process.env.VIEWER_JOBS_SSH_HOST || '').trim();
const remoteProjectDir = (process.env.VIEWER_JOBS_REMOTE_DIR || '').trim();
const viewerService = (process.env.VIEWER_JOBS_SERVICE_NAME || 'twitter-likes-viewer.service').trim();
const healthUrl = (process.env.VIEWER_JOBS_HEALTH_URL || 'http://localhost:3847/api/stats').trim();

const JOBS = {
  'likes-sync': { label: 'いいね同期', npmScript: 'likes:api-direct:until-boundary' },
  'fetch-all': { label: 'ツイート+メディア取得', npmScript: 'all' },
};

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const jobName = arg('--job', '');
const jobId = arg('--id', '') || String(Date.now());
const dbPath = arg('--db', path.join(projectRoot, 'data', 'tweets.db'));
const dbDir = path.dirname(dbPath);
const jobsDir = path.join(dbDir, 'jobs');
const statePath = path.join(jobsDir, 'state.json');
const logPath = path.join(jobsDir, jobId + '.log');
const tmpDir = path.join(jobsDir, 'sync-tmp');

fs.mkdirSync(jobsDir, { recursive: true });
const logStream = fs.createWriteStream(logPath, { flags: 'a' });
function logLine(s) {
  const line = `[${new Date().toISOString()}] ${s}\n`;
  logStream.write(line);
  process.stdout.write(line);
}
function writeState(patch) {
  let cur = {};
  try { cur = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { /* fresh */ }
  const next = { ...cur, ...patch, id: jobId, job: jobName, updated_at: new Date().toISOString() };
  fs.writeFileSync(statePath, JSON.stringify(next, null, 2));
  return next;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    logLine(`$ ${cmd} ${args.join(' ')}`);
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    if (child.stdout) child.stdout.on('data', (d) => logStream.write(d));
    if (child.stderr) child.stderr.on('data', (d) => logStream.write(d));
    const timer = opts.timeoutMs
      ? setTimeout(() => { child.kill('SIGKILL'); }, opts.timeoutMs)
      : null;
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      logLine(`spawn error: ${err.message}`);
      resolve({ code: -1, error: err.message });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code == null ? -1 : code });
    });
  });
}

function systemctl(action) {
  const r = spawnSync('systemctl', ['--user', action, viewerService], { encoding: 'utf8' });
  logLine(`systemctl ${action} viewer exit=${r.status}${r.stderr ? ' ' + r.stderr.trim() : ''}`);
  return r.status === 0;
}

function httpGet(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', () => resolve({ status: 0, body: '' }));
    req.setTimeout(5000, () => { req.destroy(); resolve({ status: 0, body: '' }); });
  });
}

function requireRemoteConfig() {
  if (!sshHost || !remoteProjectDir) {
    throw new Error(
      'リモート実行設定が未設定です。.env に VIEWER_JOBS_SSH_HOST と VIEWER_JOBS_REMOTE_DIR を設定してください。'
    );
  }
}

async function syncDbBack() {
  requireRemoteConfig();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  const remotePosixDir = remoteProjectDir.replace(/\\/g, '/');
  const remoteDb = `${sshHost}:${remotePosixDir}/data/tweets.db`;
  const remoteWal = `${sshHost}:${remotePosixDir}/data/tweets.db-wal`;
  const localTmpDb = path.join(tmpDir, 'tweets.db');

  let r = await run('scp', ['-O', remoteDb, localTmpDb]);
  if (r.code !== 0) throw new Error(`リモート (${sshHost}) からのDBコピーに失敗しました`);
  r = await run('scp', ['-O', remoteWal, localTmpDb + '-wal']);
  if (r.code !== 0) logLine('walコピーなし（チェックポイント済みの可能性）');

  // Fold WAL into the copied DB, then truncate so only the single file matters.
  const Database = require('better-sqlite3');
  const tmp = new Database(localTmpDb);
  try {
    const cp = tmp.pragma('wal_checkpoint(TRUNCATE)');
    logLine(`wal_checkpoint: ${JSON.stringify(cp)}`);
    const counts = tmp.prepare('SELECT COUNT(*) AS n, MAX(added_at) AS mx FROM liked_tweets').get();
    logLine(`copied DB: liked_tweets=${counts.n} max_added_at=${counts.mx}`);
  } finally {
    tmp.close();
  }

  // Keep the newest two backups of the live DB.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(jobsDir, `tweets.db.bak-${stamp}`);
  if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, backupPath);
  const backups = fs.readdirSync(jobsDir)
    .filter((f) => f.startsWith('tweets.db.bak-'))
    .sort();
  for (const old of backups.slice(0, -2)) {
    fs.rmSync(path.join(jobsDir, old), { force: true });
    logLine(`old backup removed: ${old}`);
  }

  const stopped = systemctl('stop');
  try {
    fs.copyFileSync(localTmpDb, dbPath);
    for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });
    logLine(`DB replaced: ${dbPath} (${fs.statSync(dbPath).size} bytes)`);
  } finally {
    systemctl('start');
  }
  if (!stopped) logLine('警告: viewer停止に失敗したがDB置換は実施（open handle側は再起動まで旧DB参照の可能性）');

  for (let i = 0; i < 10; i++) {
    const res = await httpGet(healthUrl);
    if (res.status === 200) {
      logLine('viewer復旧確認OK');
      return res.body;
    }
    await new Promise((res2) => setTimeout(res2, 2000));
  }
  throw new Error('DB置換後のviewer復旧を確認できませんでした');
}

async function main() {
  const def = JOBS[jobName] || (jobName === 'db-sync-only' ? { label: 'DB反映のみ（内部用）', npmScript: null } : null);
  if (!def) {
    console.error(`unknown job: ${jobName}`);
    process.exit(2);
  }
  writeState({ label: def.label, state: 'running', phase: def.npmScript ? 'remote-fetch' : 'db-sync', started_at: new Date().toISOString(), ended_at: null, error: null });
  logLine(`job start: ${jobName} (${def.label}) id=${jobId}`);

  try {
    requireRemoteConfig();
  } catch (err) {
    writeState({ state: 'failed', phase: 'config', ended_at: new Date().toISOString(), error: err.message });
    logLine(`config error: ${err.message}`);
    process.exit(1);
  }

  if (def.npmScript) {
    // Remote host is Windows OpenSSH (cmd.exe); quote the whole /c command string.
    const remoteCmd = `cmd /c "cd /d ${remoteProjectDir} && npm run ${def.npmScript}"`;
    const r = await run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', sshHost, remoteCmd]);
    logLine(`remote job exit=${r.code}`);
    if (r.code !== 0) {
      writeState({ state: 'failed', phase: 'remote-fetch', ended_at: new Date().toISOString(), error: `リモート側ジョブが終了コード${r.code}で失敗（リモートPCのスリープまたは認証切れの可能性）。ログを確認してください。` });
      process.exit(1);
    }
  } else {
    logLine('skipping remote fetch phase (db-sync-only)');
  }

  writeState({ state: 'running', phase: 'db-sync' });
  logLine('phase: db-sync');
  try {
    const statsBody = await syncDbBack();
    let stats = null;
    try { stats = JSON.parse(statsBody); } catch { /* ignore */ }
    writeState({ state: 'done', phase: 'done', ended_at: new Date().toISOString(), db_synced: true, stats });
    logLine('job done');
  } catch (err) {
    writeState({ state: 'failed', phase: 'db-sync', ended_at: new Date().toISOString(), error: err.message });
    logLine(`db-sync failed: ${err.message}`);
    process.exit(1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    logStream.end();
  }
}

main().catch((err) => {
  try { writeState({ state: 'failed', ended_at: new Date().toISOString(), error: err.message }); } catch { /* ignore */ }
  console.error(err);
  process.exit(1);
});
