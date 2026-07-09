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

const MAX_CONCURRENT_DOWNLOADS = envPositiveInt('MEDIA_DOWNLOAD_CONCURRENCY', 6);
const DOWNLOAD_429_MAX_RETRIES = 4;

const httpsDownloadAgent = new https.Agent({
  keepAlive: true,
  maxSockets: Math.max(MAX_CONCURRENT_DOWNLOADS * 2, 8),
});
const httpDownloadAgent = new http.Agent({
  keepAlive: true,
  maxSockets: Math.max(MAX_CONCURRENT_DOWNLOADS * 2, 8),
});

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

function downloadFileOnce(url, dest) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const file = fs.createWriteStream(dest);
    const agent = mod === https ? httpsDownloadAgent : httpDownloadAgent;
    const request = mod.get(url, { agent }, (response) => {
      if (response.statusCode === 404) {
        const error = new Error(`HTTP 404 Not Found: ${url}`);
        error.statusCode = 404;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      if (response.statusCode === 403) {
        const error = new Error(`HTTP 403 Forbidden: ${url}`);
        error.statusCode = 403;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
        return;
      }
      if (response.statusCode === 429) {
        const error = new Error(`HTTP 429 Too Many Requests: ${url}`);
        error.statusCode = 429;
        error.isHttpError = true;
        const sec = parseRetryAfterSeconds(response.headers);
        error.retryAfterSeconds = sec != null ? sec : 45;
        fs.unlink(dest, () => reject(error));
        return;
      }
      if (response.statusCode !== 200) {
        const error = new Error(`HTTP ${response.statusCode}: ${url}`);
        error.statusCode = response.statusCode;
        error.isHttpError = true;
        fs.unlink(dest, () => reject(error));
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
  return url + ':orig';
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

module.exports = {
  ConcurrencyLimiter,
  downloadFile,
  getFilenameFromUrl,
  addOrigToImageUrl,
  pickBestVideoEntry,
  MAX_CONCURRENT_DOWNLOADS,
  envPositiveInt,
};
