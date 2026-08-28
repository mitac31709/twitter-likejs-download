'use strict';

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');
const sharp = require('sharp');
const { ensureEnvLoaded, resolveConfig, envInt, envString } = require('../lib/config');
const { createViewerQueries } = require('./queries');
const {
  listTweetFiles,
  resolveTweetFile,
  mimeFor,
  kindOf,
  assertSafeTweetId,
  assertSafeFilename,
  isInsideDir,
} = require('./files');

const PUBLIC_DIR = path.join(__dirname, 'public');
const THUMB_WIDTHS = new Set([240, 360, 720, 1280]);

function openReadonlyDb(dbPath) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite が見つかりません: ${dbPath}\n先に npm run db:migrate または npm run download を実行してください。`);
  }
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  db.pragma('query_only = ON');
  return db;
}

function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function parseUrl(req) {
  return new URL(req.url, 'http://127.0.0.1');
}

async function readJsonBody(req, maxBytes = 100_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('リクエストが大きすぎます');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function contentTypeForStatic(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
      return 'text/javascript; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.ico':
      return 'image/x-icon';
    default:
      return 'application/octet-stream';
  }
}

async function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const full = path.resolve(PUBLIC_DIR, rel);
  if (full !== PUBLIC_DIR && !isInsideDir(PUBLIC_DIR, full)) {
    sendError(res, 403, 'forbidden');
    return;
  }
  try {
    const data = await fsp.readFile(full);
    res.writeHead(200, {
      'Content-Type': contentTypeForStatic(full),
      'Cache-Control': 'no-store',
      'Content-Length': data.length,
    });
    res.end(data);
  } catch {
    sendError(res, 404, 'not found');
  }
}

function pickDiskFile(downloadsDir, tweetId, guessed) {
  const files = listTweetFiles(downloadsDir, tweetId);
  if (!files.length) return { files, file: null };
  if (guessed) {
    const exact = files.find((f) => f.name === guessed);
    if (exact) return { files, file: exact };
    const stripped = String(guessed).replace(/:orig$/, '');
    const almost = files.find((f) => f.name === stripped || f.name.startsWith(stripped.split('.')[0]));
    if (almost) return { files, file: almost };
  }
  return { files, file: null };
}

function filePayload(tweetId, file) {
  if (!file) return null;
  return {
    name: file.name,
    kind: file.kind || kindOf(file.name),
    size: file.size,
    mtime: file.mtime || null,
    mime: mimeFor(file.name),
    url: `/media/${encodeURIComponent(tweetId)}/${encodeURIComponent(file.name)}`,
    thumb: file.kind === 'video' ? null : `/thumb/${encodeURIComponent(tweetId)}/${encodeURIComponent(file.name)}?w=360`,
  };
}

const imageMetaCache = new Map();

async function imageMetaFor(absPath, mtimeMs) {
  const key = `${absPath}|${mtimeMs}`;
  if (imageMetaCache.has(key)) return imageMetaCache.get(key);
  let info = null;
  try {
    const meta = await sharp(absPath, { failOn: 'none' }).rotate().metadata();
    if (meta.width && meta.height) {
      info = { width: meta.width, height: meta.height, format: meta.format || null };
    }
  } catch {
    info = null;
  }
  if (imageMetaCache.size > 5000) imageMetaCache.clear();
  imageMetaCache.set(key, info);
  return info;
}

async function enrichFilePayload(downloadsDir, tweetId, payload) {
  if (!payload || payload.kind !== 'image') return payload;
  try {
    const abs = resolveTweetFile(downloadsDir, tweetId, payload.name);
    const st = fs.statSync(abs);
    const meta = await imageMetaFor(abs, st.mtimeMs);
    if (meta) Object.assign(payload, meta);
  } catch {
    /* ignore */
  }
  return payload;
}

async function attachTweetFiles(downloadsDir, item) {
  const tweetId = item.tweet_id;
  const files = await Promise.all(
    listTweetFiles(downloadsDir, tweetId).map((f) =>
      enrichFilePayload(downloadsDir, tweetId, filePayload(tweetId, f))
    )
  );
  return { ...item, files };
}

async function attachMediaItem(downloadsDir, item) {
  const { files, file } = pickDiskFile(downloadsDir, item.tweet_id, item.guessed_filename);
  const payloads = await Promise.all(
    files.map((f) => enrichFilePayload(downloadsDir, item.tweet_id, filePayload(item.tweet_id, f)))
  );
  const chosenName = (file || (item.position != null ? files[item.position] : null) || {}).name;
  const chosen = payloads.find((p) => p && p.name === chosenName) || payloads[item.position] || null;
  return { ...item, file: chosen, files: payloads };
}

async function serveMediaFile(res, absPath, filename, { download = false } = {}) {
  const st = await fsp.stat(absPath);
  const mime = mimeFor(filename);
  const headers = {
    'Content-Type': mime,
    'Content-Length': st.size,
    'Cache-Control': 'public, max-age=86400',
    'Last-Modified': st.mtime.toUTCString(),
  };
  if (download) {
    headers['Content-Disposition'] = `attachment; filename="${filename.replace(/"/g, '')}"`;
  }
  res.writeHead(200, headers);
  fs.createReadStream(absPath).pipe(res);
}

function createThumbLimiter(max = 2) {
  let active = 0;
  const queue = [];
  function run(fn) {
    return new Promise((resolve, reject) => {
      const start = () => {
        active++;
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            active--;
            const next = queue.shift();
            if (next) next();
          });
      };
      if (active < max) start();
      else queue.push(start);
    });
  }
  return { run };
}

function isIpv4(family) {
  return family === 'IPv4' || family === 4;
}

function isTailscaleV4(addr) {
  const p = String(addr).split('.').map(Number);
  return p[0] === 100 && p[1] >= 64 && p[1] <= 127;
}

function isTailscaleV6(addr) {
  return String(addr).toLowerCase().startsWith('fd7a:115c:a1e0:');
}

function isWildcardHost(host) {
  return host === '0.0.0.0' || host === '::' || host === '';
}

function localUrlForBind(bindHost, port) {
  if (isWildcardHost(bindHost) || bindHost === '127.0.0.1' || bindHost === '::1') {
    return `http://127.0.0.1:${port}`;
  }
  const host = bindHost.includes(':') ? `[${bindHost}]` : bindHost;
  return `http://${host}:${port}`;
}

function listListenUrls(bindHost, port) {
  const local = [localUrlForBind(bindHost, port)];
  if (!isWildcardHost(bindHost)) {
    return { local, lan: [], tailscale: [] };
  }
  const lan = [];
  const tailscale = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const net of list || []) {
      if (net.internal) continue;
      const addr = net.address;
      if (isIpv4(net.family)) {
        if (addr.startsWith('169.254.')) continue;
        const url = `http://${addr}:${port}`;
        if (isTailscaleV4(addr)) tailscale.push(url);
        else lan.push(url);
      } else if (isTailscaleV6(addr)) {
        tailscale.push(`http://[${addr}]:${port}`);
      }
    }
  }
  return { local, lan, tailscale };
}

function logListenUrls(bindHost, port) {
  const { local, lan, tailscale } = listListenUrls(bindHost, port);
  console.log('いいねアーカイブ閲覧:');
  for (const url of local) console.log(`  このマシン: ${url}`);
  for (const url of lan) console.log(`  LAN:        ${url}`);
  for (const url of tailscale) console.log(`  Tailscale:  ${url}`);
  if (!lan.length && !tailscale.length && isWildcardHost(bindHost)) {
    console.log('  （LAN / Tailscale のアドレスは検出できませんでした。ファイアウォールも確認してください）');
  }
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    /* ignore */
  }
}

function createViewerServer(options = {}) {
  ensureEnvLoaded();
  const config = options.config || resolveConfig({ freeze: true });
  const dbPath = options.dbPath || config.paths.dbPath;
  const downloadsDir = options.downloadsDir || config.paths.downloadsDir;
  const cacheDir = options.cacheDir || path.join(config.paths.dataDir, 'viewer-thumbs');
  const host = options.host || envString('VIEWER_HOST') || '0.0.0.0';
  const port = options.port != null ? options.port : envInt('VIEWER_PORT', 3847, { min: 1, max: 65535 });
  const handle = config.auth.xHandle || '';

  fs.mkdirSync(cacheDir, { recursive: true });
  const db = options.db || openReadonlyDb(dbPath);
  const queries = createViewerQueries(db);
  const thumbs = createThumbLimiter(2);
  const ownsDb = !options.db;

  async function handleApi(req, res, url) {
    const p = url.pathname;
    const q = Object.fromEntries(url.searchParams.entries());

    if (req.method === 'GET' && p === '/api/meta') {
      sendJson(res, 200, {
        handle,
        dbPath,
        downloadsDir,
        readonly: true,
        follow_ready: queries.followReady,
        archive: queries.getArchiveMeta(),
        archive_counts: queries.getStats().archive,
      });
      return;
    }

    if (req.method === 'GET' && p === '/api/stats') {
      sendJson(res, 200, queries.getStats());
      return;
    }

    if (req.method === 'GET' && p === '/api/dashboard') {
      sendJson(res, 200, queries.getDashboard({ from: q.from, to: q.to }));
      return;
    }

    if (req.method === 'GET' && p === '/api/authors') {
      sendJson(
        res,
        200,
        queries.listAuthors({ q: q.q, limit: q.limit, offset: q.offset, following: q.following })
      );
      return;
    }

    const authorMatch = p.match(/^\/api\/authors\/([^/]+)$/);
    if (req.method === 'GET' && authorMatch) {
      const username = decodeURIComponent(authorMatch[1]).replace(/^@/, '');
      const author = queries.getAuthor(username);
      if (!author) {
        sendError(res, 404, '投稿者が見つかりません');
        return;
      }
      author.recent_media = await Promise.all(
        (author.recent_media || []).map((item) => attachMediaItem(downloadsDir, item))
      );
      sendJson(res, 200, author);
      return;
    }

    if (req.method === 'GET' && p === '/api/tweets') {
      const result = queries.listTweets(q);
      result.items = await Promise.all(result.items.map((item) => attachTweetFiles(downloadsDir, item)));
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && p === '/api/tweets/dates/adjacent') {
      const date = queries.getAdjacentTweetDate(
        {
          q: q.q,
          status: q.status,
          author: q.author,
          hasMedia: q.hasMedia,
          mediaType: q.mediaType,
          following: q.following,
        },
        q.date,
        q.dir
      );
      sendJson(res, 200, { date });
      return;
    }

    const tweetMatch = p.match(/^\/api\/tweets\/([^/]+)$/);
    if (req.method === 'GET' && tweetMatch) {
      const tweet = queries.getTweet(tweetMatch[1]);
      if (!tweet) {
        sendError(res, 404, 'ツイートが見つかりません');
        return;
      }
      const attached = await attachTweetFiles(downloadsDir, tweet);
      sendJson(res, 200, attached);
      return;
    }

    if (req.method === 'GET' && p === '/api/media') {
      const result = queries.listMedia(q);
      result.items = await Promise.all(result.items.map((item) => attachMediaItem(downloadsDir, item)));
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'GET' && p === '/api/errors') {
      sendJson(res, 200, queries.listErrors(q));
      return;
    }

    if (req.method === 'GET' && p === '/api/follow-graph') {
      sendJson(
        res,
        200,
        queries.getFollowGraphNetwork({
          mutual: q.mutual !== '0' && q.mode !== 'directed',
          includeDirected: q.includeDirected === '1' || q.includeDirected === 'true',
          limit: q.limit,
          minDegree: q.minDegree,
          q: q.q,
        })
      );
      return;
    }

    if (req.method === 'GET' && p === '/api/tables') {
      sendJson(res, 200, { items: queries.listTables() });
      return;
    }

    const tableMatch = p.match(/^\/api\/tables\/([^/]+)$/);
    if (req.method === 'GET' && tableMatch) {
      const name = decodeURIComponent(tableMatch[1]);
      sendJson(res, 200, queries.browseTable(name, q));
      return;
    }

    if (req.method === 'POST' && p === '/api/sql') {
      const body = await readJsonBody(req);
      sendJson(res, 200, queries.runSelect(body.sql || ''));
      return;
    }

    sendError(res, 404, 'not found');
  }

  async function handleMedia(req, res, url) {
    const mediaMatch = url.pathname.match(/^\/media\/([^/]+)\/([^/]+)$/);
    const thumbMatch = url.pathname.match(/^\/thumb\/([^/]+)\/([^/]+)$/);
    const match = mediaMatch || thumbMatch;
    if (!match) {
      sendError(res, 404, 'not found');
      return;
    }
    const tweetId = assertSafeTweetId(decodeURIComponent(match[1]));
    const filename = assertSafeFilename(decodeURIComponent(match[2]));
    const absPath = resolveTweetFile(downloadsDir, tweetId, filename);
    if (!fs.existsSync(absPath)) {
      sendError(res, 404, 'file not found');
      return;
    }

    if (mediaMatch) {
      await serveMediaFile(res, absPath, filename, { download: url.searchParams.get('download') === '1' });
      return;
    }

    const kind = kindOf(filename);
    if (kind !== 'image') {
      sendError(res, 400, '画像以外はサムネイルできません');
      return;
    }
    const width = Number(url.searchParams.get('w') || 360);
    const w = THUMB_WIDTHS.has(width) ? width : 360;
    const st = await fsp.stat(absPath);
    const key = `${tweetId}_${filename}_${st.mtimeMs}_${w}`.replace(/[^\w.-]/g, '_');
    const cachePath = path.join(cacheDir, `${key}.jpg`);
    if (!fs.existsSync(cachePath)) {
      await thumbs.run(async () => {
        if (fs.existsSync(cachePath)) return;
        const tmp = `${cachePath}.${process.pid}.tmp`;
        await sharp(absPath)
          .rotate()
          .resize({ width: w, withoutEnlargement: true })
          .jpeg({ quality: 72, mozjpeg: true })
          .toFile(tmp);
        await fsp.rename(tmp, cachePath);
      });
    }
    await serveMediaFile(res, cachePath, `${path.parse(filename).name}.jpg`);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = parseUrl(req);
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      if (url.pathname.startsWith('/media/') || url.pathname.startsWith('/thumb/')) {
        await handleMedia(req, res, url);
        return;
      }
      if (req.method === 'GET') {
        await serveStatic(res, url.pathname === '/' ? '/' : url.pathname);
        return;
      }
      sendError(res, 405, 'method not allowed');
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      const status = /見つかりません|不正|許可|読み取り専用|空です|長すぎ/.test(message) ? 400 : 500;
      if (!res.headersSent) sendError(res, status, message);
      else res.end();
    }
  });

  function close() {
    return new Promise((resolve) => {
      server.close(() => {
        if (ownsDb) {
          try {
            db.close();
          } catch {
            /* ignore */
          }
        }
        resolve();
      });
    });
  }

  return {
    server,
    db,
    queries,
    host,
    port,
    dbPath,
    downloadsDir,
    handle,
    listen() {
      return new Promise((resolve) => {
        server.listen(port, host, () => {
          const addr = server.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve(localUrlForBind(host, actualPort));
        });
      });
    },
    close,
  };
}

async function main() {
  const noOpen = process.argv.includes('--no-open');
  const viewer = createViewerServer();
  const url = await viewer.listen();
  const addr = viewer.server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : viewer.port;
  logListenUrls(viewer.host, actualPort);
  console.log(`SQLite (readonly): ${viewer.dbPath}`);
  console.log(`downloads: ${viewer.downloadsDir}`);
  console.log('停止: Ctrl+C');
  if (!noOpen) openBrowser(url);

  const shutdown = async () => {
    await viewer.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = {
  createViewerServer,
  openReadonlyDb,
  listListenUrls,
  isTailscaleV4,
};
