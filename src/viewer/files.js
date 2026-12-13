'use strict';

const fs = require('fs');
const path = require('path');

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif']);
const VIDEO_EXT = new Set(['.mp4', '.m4v', '.mov', '.webm']);
const SKIP_EXT = new Set(['.json', '.txt', '.md', '.html']);

function extOf(filename) {
  return path.extname(filename).toLowerCase();
}

function kindOf(filename) {
  const ext = extOf(filename);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  return 'other';
}

function isMediaFilename(filename) {
  const ext = extOf(filename);
  if (!ext || SKIP_EXT.has(ext)) return false;
  return IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext);
}

function filenameFromUrl(url) {
  if (!url) return null;
  try {
    return path.basename(new URL(url).pathname) || null;
  } catch {
    const base = path.basename(String(url).split('?')[0]);
    return base || null;
  }
}

function assertSafeTweetId(tweetId) {
  const id = String(tweetId || '');
  if (!/^[A-Za-z0-9_]{1,32}$/.test(id)) {
    throw new Error('不正な tweet id です');
  }
  return id;
}

function assertSafeFilename(filename) {
  const name = path.basename(String(filename || ''));
  if (!name || name === '.' || name === '..' || /[\\/]/.test(String(filename))) {
    throw new Error('不正なファイル名です');
  }
  return name;
}

function isInsideDir(parent, child) {
  const rel = path.relative(parent, child);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveTweetFile(downloadsDir, tweetId, filename) {
  const id = assertSafeTweetId(tweetId);
  const name = assertSafeFilename(filename);
  const dir = path.resolve(downloadsDir, id);
  const full = path.resolve(dir, name);
  if (!isInsideDir(path.resolve(downloadsDir), full) && full !== dir) {
    throw new Error('パスが downloads の外です');
  }
  if (!isInsideDir(dir, full)) {
    throw new Error('パスがツイートディレクトリの外です');
  }
  return full;
}

function listTweetFiles(downloadsDir, tweetId) {
  const id = assertSafeTweetId(tweetId);
  const dir = path.resolve(downloadsDir, id);
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!isMediaFilename(name)) continue;
    const full = path.join(dir, name);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    files.push({
      name,
      kind: kindOf(name),
      size: st.size,
      mtime: st.mtime.toISOString(),
    });
  }
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return files;
}

function mimeFor(filename) {
  switch (extOf(filename)) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.gif':
      return 'image/gif';
    case '.webp':
      return 'image/webp';
    case '.bmp':
      return 'image/bmp';
    case '.avif':
      return 'image/avif';
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    default:
      return 'application/octet-stream';
  }
}

module.exports = {
  IMAGE_EXT,
  VIDEO_EXT,
  kindOf,
  isMediaFilename,
  filenameFromUrl,
  assertSafeTweetId,
  assertSafeFilename,
  isInsideDir,
  resolveTweetFile,
  listTweetFiles,
  mimeFor,
};
