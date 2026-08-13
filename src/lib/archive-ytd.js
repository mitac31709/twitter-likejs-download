'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Parse Twitter official archive YTD JS files:
 *   window.YTD.<key>.partN = [ ... ]
 */
function parseYtdParts(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const parts = [];
  const re = /window\.YTD\.([A-Za-z0-9_]+)\.part(\d+)\s*=\s*/g;
  let match;
  while ((match = re.exec(text))) {
    const key = match[1];
    const part = Number(match[2]);
    const start = match.index + match[0].length;
    const json = extractJsonArray(text, start);
    if (!json) {
      throw new Error(`${path.basename(filePath)}: part${part} の JSON 配列を抽出できません`);
    }
    let data;
    try {
      data = JSON.parse(json);
    } catch (err) {
      throw new Error(`${path.basename(filePath)}: part${part} の JSON パースに失敗: ${err.message}`);
    }
    parts.push({ key, part, data });
  }
  if (!parts.length) {
    throw new Error(`${path.basename(filePath)}: window.YTD.*.partN が見つかりません`);
  }
  return parts;
}

function extractJsonArray(text, start) {
  let i = start;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  if (text[i] !== '[') return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let j = i; j < text.length; j += 1) {
    const ch = text[j];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return text.slice(i, j + 1);
    }
  }
  return null;
}

function loadYtdAccountIds(filePath, entryKey) {
  const parts = parseYtdParts(filePath);
  const ids = new Set();
  for (const part of parts) {
    for (const row of part.data) {
      const entry = row && row[entryKey];
      const id = entry && (entry.accountId || entry.account_id);
      if (id) ids.add(String(id));
    }
  }
  return [...ids];
}

function loadYtdFirstObject(filePath, entryKey) {
  const parts = parseYtdParts(filePath);
  for (const part of parts) {
    for (const row of part.data) {
      if (row && row[entryKey]) return row[entryKey];
    }
  }
  return null;
}

function findArchiveDataDir(rootOrArchive) {
  if (!rootOrArchive) return null;
  const abs = path.resolve(rootOrArchive);
  const direct = path.join(abs, 'data', 'following.js');
  if (fs.existsSync(direct)) return path.join(abs, 'data');
  const asData = path.join(abs, 'following.js');
  if (fs.existsSync(asData)) return abs;
  return null;
}

function discoverArchiveDir(projectRoot) {
  const fromEnv = process.env.TWITTER_ARCHIVE_DIR;
  if (fromEnv) {
    const found = findArchiveDataDir(fromEnv);
    if (found) return path.dirname(found);
    throw new Error(`TWITTER_ARCHIVE_DIR にアーカイブが見つかりません: ${fromEnv}`);
  }
  const entries = fs.readdirSync(projectRoot, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('twitter-'))
    .map((e) => path.join(projectRoot, e.name))
    .filter((d) => fs.existsSync(path.join(d, 'data', 'following.js')))
    .sort();
  if (dirs.length === 1) return dirs[0];
  if (dirs.length > 1) {
    throw new Error(
      `複数の twitter-* アーカイブがあります。TWITTER_ARCHIVE_DIR で指定してください:\n${dirs.join('\n')}`
    );
  }
  return null;
}

module.exports = {
  parseYtdParts,
  loadYtdAccountIds,
  loadYtdFirstObject,
  findArchiveDataDir,
  discoverArchiveDir,
};
