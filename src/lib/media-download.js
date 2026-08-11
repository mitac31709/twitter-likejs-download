'use strict';

const fs = require('fs-extra');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');

function envPositiveInt(name, defaultValue) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v > 0 ? v : defaultValue;
}

class ConcurrencyLimiter {
  constructor(maxConcurrency) {
    this.maxConcurrency = maxConcurrency;
    this.running = 0;
    this.queue = [];
  }

  async run(fn) {
    if (this.running >= this.maxConcurrency) {
      await new Promise((resolve) => this.queue.push(resolve));
    }
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      if (this.queue.length > 0) this.queue.shift()();
    }
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function parseRetryAfterSeconds(headers) {
  const ra = headers && headers['retry-after'];
  if (!ra) return null;
  const n = parseInt(ra, 10);
  return Number.isNaN(n) ? null : n;
}

function isDmcaOrPlaceholderUrl(url) {
  if (!url) return false;
  return (
    /\/static\/dmca\//i.test(url) ||
    /dmca-med\.jpg/i.test(url) ||
    /video-preview-img\.png/i.test(url)
  );
}

/**
 * @param {{ concurrency?: number, max429Retries?: number, maxRedirects?: number }} [options]
 */
function createMediaDownloader(options = {}) {
  const MAX_CONCURRENT_DOWNLOADS = options.concurrency || envPositiveInt('MEDIA_DOWNLOAD_CONCURRENCY', 6);
  const DOWNLOAD_429_MAX_RETRIES = options.max429Retries ?? 4;
  const MAX_REDIRECTS = options.maxRedirects ?? 5;

  const httpsDownloadAgent = new https.Agent({
    keepAlive: true,
    maxSockets: Math.max(MAX_CONCURRENT_DOWNLOADS * 2, 8),
  });
  const httpDownloadAgent = new http.Agent({
    keepAlive: true,
    maxSockets: Math.max(MAX_CONCURRENT_DOWNLOADS * 2, 8),
  });

  const limiter = new ConcurrencyLimiter(MAX_CONCURRENT_DOWNLOADS);

  function rejectHttpError(statusCode, url, dest, extra = {}) {
    const error = new Error(`HTTP ${statusCode}: ${url}`);
    if (statusCode === 404) error.message = `HTTP 404 Not Found: ${url}`;
    if (statusCode === 403) error.message = `HTTP 403 Forbidden: ${url}`;
    if (statusCode === 429) error.message = `HTTP 429 Too Many Requests: ${url}`;
    error.statusCode = statusCode;
    error.isHttpError = true;
    Object.assign(error, extra);
    return new Promise((_, reject) => {
      fs.unlink(dest, () => reject(error));
    });
  }

  function downloadFileOnce(url, dest, redirectCount = 0) {
    return new Promise((resolve, reject) => {
      if (isDmcaOrPlaceholderUrl(url)) {
        const error = new Error(`DMCA/placeholder URL: ${url}`);
        error.statusCode = 403;
        error.isHttpError = true;
        error.isDmca = true;
        fs.unlink(dest, () => reject(error));
        return;
      }

      const mod = url.startsWith('https') ? https : http;
      const file = fs.createWriteStream(dest);
      const agent = mod === https ? httpsDownloadAgent : httpDownloadAgent;
      const request = mod.get(url, { agent }, (response) => {
        const code = response.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(code)) {
          const location = response.headers.location;
          response.resume();
          file.close(() => {
            fs.unlink(dest, () => {
              if (!location) {
                rejectHttpError(code, url, dest).catch(reject);
                return;
              }
              if (redirectCount >= MAX_REDIRECTS) {
                const error = new Error(`Too many redirects: ${url}`);
                error.statusCode = code;
                error.isHttpError = true;
                reject(error);
                return;
              }
              let nextUrl;
              try {
                nextUrl = new URL(location, url).toString();
              } catch {
                rejectHttpError(code, url, dest).catch(reject);
                return;
              }
              if (isDmcaOrPlaceholderUrl(nextUrl)) {
                const error = new Error(`HTTP ${code} DMCA/placeholder redirect: ${url} → ${nextUrl}`);
                error.statusCode = code;
                error.isHttpError = true;
                error.isDmca = true;
                reject(error);
                return;
              }
              downloadFileOnce(nextUrl, dest, redirectCount + 1).then(resolve, reject);
            });
          });
          return;
        }

        if (code === 404) {
          response.resume();
          file.close(() => rejectHttpError(404, url, dest).catch(reject));
          return;
        }
        if (code === 403) {
          response.resume();
          file.close(() => rejectHttpError(403, url, dest).catch(reject));
          return;
        }
        if (code === 429) {
          response.resume();
          const sec = parseRetryAfterSeconds(response.headers);
          file.close(() =>
            rejectHttpError(429, url, dest, {
              retryAfterSeconds: sec != null ? sec : 45,
            }).catch(reject)
          );
          return;
        }
        if (code !== 200) {
          response.resume();
          file.close(() => rejectHttpError(code, url, dest).catch(reject));
          return;
        }
        response.pipe(file);
        file.on('finish', () => file.close(resolve));
      });
      request.on('error', (err) => fs.unlink(dest, () => reject(err)));
      request.setTimeout(30000, () => {
        const error = new Error(`Request timeout: ${url}`);
        error.isTimeout = true;
        request.destroy();
        fs.unlink(dest, () => reject(error));
      });
    });
  }

  async function downloadFile(url, dest, attempt = 0, gapMs = 0) {
    if (gapMs > 0) await sleep(gapMs);
    try {
      await downloadFileOnce(url, dest);
    } catch (e) {
      if (e.statusCode === 429 && attempt < DOWNLOAD_429_MAX_RETRIES - 1) {
        const sec = e.retryAfterSeconds != null ? e.retryAfterSeconds : 45;
        const waitMs = sec * 1000 + attempt * 2000;
        await sleep(waitMs);
        return downloadFile(url, dest, attempt + 1, gapMs);
      }
      throw e;
    }
  }

  function getFilenameFromUrl(url) {
    try {
      return path.basename(new URL(url).pathname);
    } catch {
      return null;
    }
  }

  function addOrigToImageUrl(url) {
    if (!url) return url;
    if (url.includes(':orig')) return url;
    if (/[?&]name=orig\b/i.test(url) || /[?&]format=/i.test(url)) return url;
    return url + ':orig';
  }

  function buildImageUrlCandidates(url) {
    if (!url) return [];
    const out = [];
    const push = (u) => {
      if (u && !out.includes(u)) out.push(u);
    };

    push(addOrigToImageUrl(url));
    const base = String(url).replace(/:orig$/, '');
    push(base);

    try {
      const u = new URL(base);
      if (u.hostname.includes('twimg.com') && u.pathname.includes('/media/')) {
        const m = u.pathname.match(/\/media\/([^/.]+)(\.[a-z0-9]+)?$/i);
        if (m) {
          const ext = (m[2] || '.jpg').slice(1).toLowerCase() || 'jpg';
          const q = new URL(u.toString());
          q.pathname = `/media/${m[1]}`;
          q.search = '';
          q.searchParams.set('format', ext === 'jpeg' ? 'jpg' : ext);
          q.searchParams.set('name', 'orig');
          push(q.toString());
        }
      }
    } catch {
      /* ignore */
    }

    return out;
  }

  async function downloadImageWithFallback(url, dest, attempt = 0, gapMs = 0) {
    const candidates = buildImageUrlCandidates(url);
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      try {
        await downloadFile(candidates[i], dest, attempt, i === 0 ? gapMs : 0);
        return candidates[i];
      } catch (e) {
        lastErr = e;
        if (e.statusCode === 429 || e.isTimeout) throw e;
      }
    }
    throw lastErr || new Error(`画像ダウンロード失敗: ${url}`);
  }

  function pickBestVideoEntry(videos) {
    if (!videos?.length) return null;
    let best = videos[0];
    let bestBr = best.bitrate || 0;
    for (let i = 1; i < videos.length; i++) {
      const br = videos[i].bitrate || 0;
      if (br > bestBr) {
        best = videos[i];
        bestBr = br;
      }
    }
    return best;
  }

  function isPermanentMediaFailure(error) {
    if (!error) return false;
    if (error.isDmca) return true;
    const code = error.statusCode;
    return code === 404 || code === 403;
  }

  function close() {
    httpsDownloadAgent.destroy();
    httpDownloadAgent.destroy();
  }

  return {
    ConcurrencyLimiter,
    limiter,
    downloadFile,
    downloadImageWithFallback,
    getFilenameFromUrl,
    addOrigToImageUrl,
    buildImageUrlCandidates,
    pickBestVideoEntry,
    isDmcaOrPlaceholderUrl,
    isPermanentMediaFailure,
    MAX_CONCURRENT_DOWNLOADS,
    close,
  };
}

// Legacy default instance (lazy)
let _default = null;
function getDefault() {
  if (!_default) _default = createMediaDownloader();
  return _default;
}

module.exports = {
  createMediaDownloader,
  ConcurrencyLimiter,
  get downloadFile() {
    return (...args) => getDefault().downloadFile(...args);
  },
  get downloadImageWithFallback() {
    return (...args) => getDefault().downloadImageWithFallback(...args);
  },
  getFilenameFromUrl(url) {
    try {
      return path.basename(new URL(url).pathname);
    } catch {
      return null;
    }
  },
  addOrigToImageUrl(url) {
    if (!url) return url;
    if (url.includes(':orig')) return url;
    if (/[?&]name=orig\b/i.test(url) || /[?&]format=/i.test(url)) return url;
    return url + ':orig';
  },
  get buildImageUrlCandidates() {
    return (...args) => getDefault().buildImageUrlCandidates(...args);
  },
  get pickBestVideoEntry() {
    return (...args) => getDefault().pickBestVideoEntry(...args);
  },
  isDmcaOrPlaceholderUrl,
  get isPermanentMediaFailure() {
    return (...args) => getDefault().isPermanentMediaFailure(...args);
  },
  get MAX_CONCURRENT_DOWNLOADS() {
    return getDefault().MAX_CONCURRENT_DOWNLOADS;
  },
  envPositiveInt,
};
