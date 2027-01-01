'use strict';

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const zlib = require('zlib');
const { promisify } = require('util');

const gzipAsync = promisify(zlib.gzip);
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
  db.pragma('cache_size = -65536');
  db.pragma('mmap_size = 268435456');
  db.pragma('temp_store = MEMORY');
  return db;
}

function acceptsGzip(req) {
  return !!(
    req &&
    req.headers &&
    /\bgzip\b/i.test(req.headers['accept-encoding'] || '')
  );
}

function isResLike(value) {
  return !!(
    value &&
    typeof value.writeHead === 'function' &&
    typeof value.end === 'function' &&
    !value.headers
  );
}

async function sendJson(req, res, status, body) {
  // Backwards-compatible overload: sendJson(res, status, body)
  if (isResLike(req)) {
    body = status;
    status = res;
    res = req;
    req = null;
  }
  const json = JSON.stringify(body);
  const payload = Buffer.from(json, 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (payload.length >= 1024 && acceptsGzip(req)) {
    try {
      const compressed = await gzipAsync(payload);
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      headers['Content-Length'] = compressed.length;
      res.writeHead(status, headers);
      res.end(compressed);
      return;
    } catch {
      /* fall through to plain response */
    }
  }
  headers['Content-Length'] = payload.length;
  res.writeHead(status, headers);
  res.end(payload);
}

async function sendError(req, res, status, message) {
  // Backwards-compatible overload: sendError(res, status, message)
  if (isResLike(req)) {
    message = status;
    status = res;
    res = req;
    req = null;
  }
  await sendJson(req, res, status, { error: message });
}

async function fileExists(filePath) {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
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

const STATIC_COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg']);

async function serveStatic(req, res, urlPath) {
  // Backwards-compatible overload: serveStatic(res, urlPath)
  if (isResLike(req)) {
    urlPath = res;
    res = req;
    req = null;
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const full = path.resolve(PUBLIC_DIR, rel);
  if (full !== PUBLIC_DIR && !isInsideDir(PUBLIC_DIR, full)) {
    await sendError(req, res, 403, 'forbidden');
    return;
  }
  let st;
  try {
    st = await fsp.stat(full);
    if (!st.isFile()) throw new Error('not a file');
  } catch {
    await sendError(req, res, 404, 'not found');
    return;
  }
  const etag = `W/"${st.size}-${Math.trunc(st.mtimeMs)}"`;
  if (req && req.headers && req.headers['if-none-match'] === etag) {
    res.writeHead(304, {
      ETag: etag,
      'Cache-Control': 'no-cache',
    });
    res.end();
    return;
  }
  let data;
  try {
    data = await fsp.readFile(full);
  } catch {
    await sendError(req, res, 404, 'not found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  const compressible = STATIC_COMPRESSIBLE.has(ext) && data.length >= 1024;
  const headers = {
    'Content-Type': contentTypeForStatic(full),
    'Cache-Control': 'no-cache',
    ETag: etag,
  };
  if (compressible) headers.Vary = 'Accept-Encoding';
  if (compressible && acceptsGzip(req)) {
    try {
      const compressed = await gzipAsync(data);
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = compressed.length;
      res.writeHead(200, headers);
      res.end(compressed);
      return;
    } catch {
      /* fall through to plain response */
    }
  }
  headers['Content-Length'] = data.length;
  res.writeHead(200, headers);
  res.end(data);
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

// Fast dependency-free header parser: reads only the first 64 KB to get
// dimensions for PNG / GIF / WebP / JPEG (incl. EXIF orientation swap).
// Returns { width, height, format } or null when the header reader can't tell.
async function readImageDimensionsFast(absPath) {
  let fh = null;
  try {
    fh = await fsp.open(absPath, 'r');
    const buf = Buffer.alloc(65536);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    if (bytesRead < 10) return null;
    const b = buf.subarray(0, bytesRead);
    const n = b.length;

    // PNG: 8-byte signature, then IHDR chunk (length, "IHDR", w/h BE)
    if (
      n >= 24 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a &&
      b.toString('ascii', 12, 16) === 'IHDR'
    ) {
      const width = b.readUInt32BE(16);
      const height = b.readUInt32BE(20);
      if (width && height) return { width, height, format: 'png' };
      return null;
    }

    // GIF: "GIF87a"/"GIF89a", width/height LE u16 at 6/8
    if (
      n >= 10 &&
      b.toString('ascii', 0, 3) === 'GIF' &&
      (b.toString('ascii', 3, 6) === '87a' || b.toString('ascii', 3, 6) === '89a')
    ) {
      const width = b.readUInt16LE(6);
      const height = b.readUInt16LE(8);
      if (width && height) return { width, height, format: 'gif' };
      return null;
    }

    // WebP: "RIFF"...."WEBP", then chunks (VP8X / VP8 / VP8L)
    if (
      n >= 20 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP'
    ) {
      let off = 12;
      while (off + 8 <= n) {
        const fourcc = b.toString('ascii', off, off + 4);
        const chunkSize = b.readUInt32LE(off + 4);
        const data = off + 8;
        if (fourcc === 'VP8X' && data + 10 <= n) {
          const width = b.readUIntLE(data + 4, 3) + 1;
          const height = b.readUIntLE(data + 7, 3) + 1;
          if (width && height) return { width, height, format: 'webp' };
        } else if (fourcc === 'VP8 ' && data + 10 <= n) {
          // frame tag (3) + magic 9d 01 2a (3), then w/h u16le & 0x3fff (low 2 bits are scaling)
          const width = b.readUInt16LE(data + 6) & 0x3fff;
          const height = b.readUInt16LE(data + 8) & 0x3fff;
          if (width && height) return { width, height, format: 'webp' };
        } else if (fourcc === 'VP8L' && data + 5 <= n) {
          if (b[data] === 0x2f) {
            const v = b.readUInt32LE(data + 1);
            const width = (v & 0x3fff) + 1;
            const height = ((v >> 14) & 0x3fff) + 1;
            if (width && height) return { width, height, format: 'webp' };
          }
        } else if (fourcc === 'VP8X' || fourcc === 'VP8 ' || fourcc === 'VP8L') {
          return null;
        }
        // Advance to next chunk (chunk data padded to even size)
        const advance = 8 + chunkSize + (chunkSize % 2);
        if (!advance || advance <= 0) break;
        off += advance;
        if (off >= n) break;
      }
      return null;
    }

    // JPEG: SOI then marker segments; look for APP1 EXIF orientation + SOF
    if (n >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      let orientation = 1;
      let off = 2;
      while (off + 4 <= n) {
        if (b[off] !== 0xff) break;
        let marker = b[off + 1];
        // Skip padding 0xFF bytes
        while (marker === 0xff && off + 2 < n) {
          off++;
          marker = b[off + 1];
        }
        if (marker === undefined) break;
        // Standalone markers (no length): RSTn, TEM, SOI
        if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) {
          if (marker === 0xd9) break; // EOI
          off += 2;
          continue;
        }
        if (marker === 0xda) break; // SOS: scan data starts, no SOF found
        const segLen = b.readUInt16BE(off + 2); // includes the 2 length bytes
        if (segLen < 2) break;
        const segData = off + 4;
        const segEnd = off + 2 + segLen; // exclusive

        if (marker === 0xe1 && segData + 6 <= n && b.toString('ascii', segData, segData + 4) === 'Exif') {
          // TIFF header after "Exif\0\0"
          const tiff = segData + 6;
          if (tiff + 8 <= n) {
            const little = b[tiff] === 0x49 && b[tiff + 1] === 0x49; // "II"
            const big = b[tiff] === 0x4d && b[tiff + 1] === 0x4d; // "MM"
            if (little || big) {
              const u16 = (o) => (little ? b.readUInt16LE(o) : b.readUInt16BE(o));
              const u32 = (o) => (little ? b.readUInt32LE(o) : b.readUInt32BE(o));
              try {
                if (u16(tiff + 2) === 42) {
                  const ifdOff = tiff + u32(tiff + 4);
                  if (ifdOff + 2 <= n) {
                    const count = u16(ifdOff);
                    for (let i = 0; i < count; i++) {
                      const entry = ifdOff + 2 + i * 12;
                      if (entry + 12 > n || entry + 12 > segEnd) break;
                      const tag = u16(entry);
                      if (tag === 0x0112) {
                        const type = u16(entry + 2);
                        const cnt = u32(entry + 4);
                        if (type === 3 && cnt >= 1) {
                          orientation = u16(entry + 8);
                        } else if (type === 4 && cnt >= 1) {
                          orientation = u32(entry + 8);
                        }
                        break;
                      }
                    }
                  }
                }
              } catch {
                /* ignore malformed EXIF */
              }
            }
          }
        }

        const isSof =
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc;
        if (isSof) {
          if (segData + 5 > n) return null;
          const height = b.readUInt16BE(segData + 1);
          const width = b.readUInt16BE(segData + 3);
          if (!width || !height) return null;
          const swap = orientation >= 5 && orientation <= 8;
          return {
            width: swap ? height : width,
            height: swap ? width : height,
            format: 'jpeg',
          };
        }
        off += 2 + segLen;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fh) {
      try {
        await fh.close();
      } catch {
        /* ignore */
      }
    }
  }
}

async function imageMetaFor(absPath, mtimeMs) {
  const key = `${absPath}|${mtimeMs}`;
  if (imageMetaCache.has(key)) {
    const hit = imageMetaCache.get(key);
    // LRU touch: move to most-recent position
    imageMetaCache.delete(key);
    imageMetaCache.set(key, hit);
    return hit;
  }
  let info = await readImageDimensionsFast(absPath);
  if (!info) {
    try {
      const meta = await sharp(absPath, { failOn: 'none' }).rotate().metadata();
      if (meta.width && meta.height) {
        info = { width: meta.width, height: meta.height, format: meta.format || null };
      }
    } catch {
      info = null;
    }
  }
  if (imageMetaCache.size > 10000) {
    let evict = Math.min(1000, imageMetaCache.size);
    const oldest = imageMetaCache.keys();
    while (evict > 0) {
      const next = oldest.next();
      if (next.done) break;
      imageMetaCache.delete(next.value);
      evict--;
    }
  }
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

async function serveMediaFile(req, res, absPath, filename, { download = false } = {}) {
  // Backwards-compatible overload: serveMediaFile(res, absPath, filename, opts)
  if (isResLike(req)) {
    const opts = filename && typeof filename === 'object' ? filename : {};
    filename = absPath;
    absPath = res;
    res = req;
    req = null;
    download = !!opts.download;
  }
  const st = await fsp.stat(absPath);
  const mime = mimeFor(filename);
  const etag = `W/"${st.size}-${Math.trunc(st.mtimeMs)}"`;
  const lastModified = st.mtime.toUTCString();
  const headers = {
    'Content-Type': mime,
    'Cache-Control': 'public, max-age=86400',
    'Last-Modified': lastModified,
    ETag: etag,
    'Accept-Ranges': 'bytes',
  };
  if (download) {
    headers['Content-Disposition'] = `attachment; filename="${filename.replace(/"/g, '')}"`;
  }

  // Conditional requests (skipped for downloads, per spec)
  if (
    !download &&
    req &&
    req.headers &&
    (req.headers['if-none-match'] === etag ||
      req.headers['if-modified-since'] === lastModified)
  ) {
    const notModifiedHeaders = {
      ETag: etag,
      'Cache-Control': 'public, max-age=86400',
      'Last-Modified': lastModified,
      'Accept-Ranges': 'bytes',
    };
    if (download) {
      notModifiedHeaders['Content-Disposition'] = headers['Content-Disposition'];
    }
    res.writeHead(304, notModifiedHeaders);
    res.end();
    return;
  }

  // Range requests (video seeking / resumable streaming)
  const rangeHeader = req && req.headers ? req.headers.range : undefined;
  if (rangeHeader) {
    const total = st.size;
    let start = 0;
    let end = total - 1;
    let valid = true;
    const m = String(rangeHeader).trim().match(/^bytes=(\d*)-(\d*)$/i);
    if (!m || total === 0 || (m[1] === '' && m[2] === '')) {
      valid = false;
    } else if (m[1] === '') {
      // Suffix range: last N bytes
      const suffix = Number(m[2]);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) {
        valid = false;
      } else {
        start = Math.max(0, total - suffix);
        end = total - 1;
      }
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? total - 1 : Number(m[2]);
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        end < start ||
        start >= total
      ) {
        valid = false;
      } else if (end >= total) {
        end = total - 1;
      }
    }
    if (!valid) {
      res.writeHead(416, {
        'Content-Range': `bytes */${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': 0,
        ETag: etag,
        'Last-Modified': lastModified,
        'Cache-Control': 'public, max-age=86400',
      });
      res.end();
      return;
    }
    const rangeHeaders = {
      ...headers,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
    };
    res.writeHead(206, rangeHeaders);
    fs.createReadStream(absPath, { start, end }).pipe(res);
    return;
  }

  headers['Content-Length'] = st.size;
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
  const thumbs = createThumbLimiter(Math.min(4, Math.max(2, os.cpus().length - 1)));
  const ownsDb = !options.db;

  // --- data fetch jobs: run fetch scripts via job-runner.js (SSH remote fetch + DB sync back).
  // Start requires the token in <project>/job-token (mode 600, value never served);
  // missing token file disables the feature (fail closed).
  const jobsDir = path.join(path.dirname(dbPath), 'jobs');
  const jobStatePath = path.join(jobsDir, 'state.json');
  const jobTokenPath = options.jobTokenPath || process.env.JOB_TOKEN_FILE || path.join(__dirname, '..', '..', 'job-token');
  const JOB_DEFS = { 'likes-sync': 'いいね同期', 'fetch-all': 'ツイート+メディア取得' };
  function readJobState() {
    try { return JSON.parse(fs.readFileSync(jobStatePath, 'utf8')); } catch { return null; }
  }
  function readJobToken() {
    try { return fs.readFileSync(jobTokenPath, 'utf8').trim() || null; } catch { return null; }
  }
  function jobTokenOk(req) {
    const expected = readJobToken();
    if (!expected) return false;
    const a = Buffer.from(String(req.headers['x-job-token'] || ''));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function readJobLogTail(id, maxLines = 80) {
    if (!id) return '';
    try {
      const lines = fs.readFileSync(path.join(jobsDir, id + '.log'), 'utf8').split(/\r?\n/);
      return lines.slice(-maxLines).join('\n');
    } catch { return ''; }
  }

  async function handleApi(req, res, url) {
    const p = url.pathname;
    const q = Object.fromEntries(url.searchParams.entries());

    if (req.method === 'GET' && p === '/api/meta') {
      await sendJson(req, res, 200, {
        handle,
        dbPath,
        downloadsDir,
        readonly: true,
        follow_ready: queries.followReady,
        archive: queries.getArchiveMeta(),
        archive_counts: queries.archiveCounts ? queries.archiveCounts() : queries.getStats().archive,
        date_bounds: queries.getDateBounds ? queries.getDateBounds() : null,
      });
      return;
    }

    if (req.method === 'GET' && p === '/api/stats') {
      await sendJson(req, res, 200, queries.getStats());
      return;
    }

    if (req.method === 'GET' && p === '/api/dashboard') {
      await sendJson(req, res, 200, queries.getDashboard({ from: q.from, to: q.to }));
      return;
    }

    if (req.method === 'GET' && p === '/api/authors') {
      await sendJson(
        req,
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
        await sendError(req, res, 404, '投稿者が見つかりません');
        return;
      }
      author.recent_media = await Promise.all(
        (author.recent_media || []).map((item) => attachMediaItem(downloadsDir, item))
      );
      await sendJson(req, res, 200, author);
      return;
    }

    if (req.method === 'GET' && p === '/api/tweets') {
      const result = queries.listTweets(q);
      result.items = await Promise.all(result.items.map((item) => attachTweetFiles(downloadsDir, item)));
      await sendJson(req, res, 200, result);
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
      await sendJson(req, res, 200, { date });
      return;
    }

    const tweetMatch = p.match(/^\/api\/tweets\/([^/]+)$/);
    if (req.method === 'GET' && tweetMatch) {
      const tweet = queries.getTweet(tweetMatch[1]);
      if (!tweet) {
        await sendError(req, res, 404, 'ツイートが見つかりません');
        return;
      }
      const attached = await attachTweetFiles(downloadsDir, tweet);
      await sendJson(req, res, 200, attached);
      return;
    }

    if (req.method === 'GET' && p === '/api/media') {
      const result = queries.listMedia(q);
      result.items = await Promise.all(result.items.map((item) => attachMediaItem(downloadsDir, item)));
      await sendJson(req, res, 200, result);
      return;
    }

    if (req.method === 'GET' && p === '/api/errors') {
      await sendJson(req, res, 200, queries.listErrors(q));
      return;
    }

    if (req.method === 'GET' && p === '/api/follow-graph') {
      await sendJson(
        req,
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
      await sendJson(req, res, 200, { items: queries.listTables() });
      return;
    }

    const tableMatch = p.match(/^\/api\/tables\/([^/]+)$/);
    if (req.method === 'GET' && tableMatch) {
      const name = decodeURIComponent(tableMatch[1]);
      await sendJson(req, res, 200, queries.browseTable(name, q));
      return;
    }

    if (req.method === 'GET' && p === '/api/jobs/status') {
      const state = readJobState();
      await sendJson(req, res, 200, {
        enabled: !!readJobToken(),
        jobs: JOB_DEFS,
        state,
        log_tail: state ? readJobLogTail(state.id) : '',
      });
      return;
    }

    if (req.method === 'POST' && p === '/api/jobs/start') {
      if (!readJobToken()) {
        await sendError(req, res, 503, 'ジョブ機能が無効です（job-token がありません）');
        return;
      }
      if (!jobTokenOk(req)) {
        await sendError(req, res, 401, 'トークンが違います');
        return;
      }
      const body = await readJsonBody(req);
      const job = String(body.job || '');
      if (!JOB_DEFS[job]) {
        await sendError(req, res, 400, '不明なジョブです');
        return;
      }
      const cur = readJobState();
      if (cur && cur.state === 'running') {
        await sendError(req, res, 409, 'ジョブ実行中です: ' + (cur.label || cur.job));
        return;
      }
      const id = new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(3).toString('hex');
      fs.mkdirSync(jobsDir, { recursive: true });
      const unit = 'tlikes-job-' + id.replace(/[^a-zA-Z0-9-]/g, '-');
      const runner = path.join(__dirname, 'job-runner.js');
      const child = spawn(
        'systemd-run',
        ['--user', '--collect', '--unit=' + unit, process.execPath, runner, '--job', job, '--id', id, '--db', dbPath],
        { detached: true, stdio: 'ignore' }
      );
      child.on('error', () => {});
      child.unref();
      await sendJson(req, res, 202, { id, job, label: JOB_DEFS[job] });
      return;
    }

    if (req.method === 'POST' && p === '/api/sql') {
      const body = await readJsonBody(req);
      await sendJson(req, res, 200, queries.runSelect(body.sql || ''));
      return;
    }

    await sendError(req, res, 404, 'not found');
  }

  async function handleMedia(req, res, url) {
    const mediaMatch = url.pathname.match(/^\/media\/([^/]+)\/([^/]+)$/);
    const thumbMatch = url.pathname.match(/^\/thumb\/([^/]+)\/([^/]+)$/);
    const match = mediaMatch || thumbMatch;
    if (!match) {
      await sendError(req, res, 404, 'not found');
      return;
    }
    const tweetId = assertSafeTweetId(decodeURIComponent(match[1]));
    const filename = assertSafeFilename(decodeURIComponent(match[2]));
    const absPath = resolveTweetFile(downloadsDir, tweetId, filename);
    if (!(await fileExists(absPath))) {
      await sendError(req, res, 404, 'file not found');
      return;
    }

    if (mediaMatch) {
      await serveMediaFile(req, res, absPath, filename, { download: url.searchParams.get('download') === '1' });
      return;
    }

    const kind = kindOf(filename);
    if (kind !== 'image') {
      await sendError(req, res, 400, '画像以外はサムネイルできません');
      return;
    }
    const width = Number(url.searchParams.get('w') || 360);
    const w = THUMB_WIDTHS.has(width) ? width : 360;
    const st = await fsp.stat(absPath);
    const key = `${tweetId}_${filename}_${st.mtimeMs}_${w}`.replace(/[^\w.-]/g, '_');
    const cachePath = path.join(cacheDir, `${key}.jpg`);
    if (!(await fileExists(cachePath))) {
      await thumbs.run(async () => {
        if (await fileExists(cachePath)) return;
        const tmp = `${cachePath}.${process.pid}.tmp`;
        await sharp(absPath)
          .rotate()
          .resize({ width: w, withoutEnlargement: true })
          .jpeg({ quality: 80, mozjpeg: false })
          .toFile(tmp);
        await fsp.rename(tmp, cachePath);
      });
    }
    await serveMediaFile(req, res, cachePath, `${path.parse(filename).name}.jpg`);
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
        await serveStatic(req, res, url.pathname === '/' ? '/' : url.pathname);
        return;
      }
      await sendError(req, res, 405, 'method not allowed');
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      const status = /見つかりません|不正|許可|読み取り専用|空です|長すぎ/.test(message) ? 400 : 500;
      if (!res.headersSent) await sendError(req, res, status, message);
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
  readImageDimensionsFast,
};
