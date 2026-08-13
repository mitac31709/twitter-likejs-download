'use strict';

const ALLOWED_START = new Set(['SELECT', 'WITH', 'EXPLAIN', 'PRAGMA']);
const ALLOWED_PRAGMA = /^(table_info|index_list|index_info|table_xinfo|index_xinfo|table_list|compile_options|database_list|foreign_key_list)\b/i;
const FORBIDDEN = /\b(ATTACH|DETACH|VACUUM|REINDEX|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|GRANT|REVOKE|TRUNCATE|INTO)\b/i;

function stripCommentsAndStrings(sql) {
  let out = '';
  let i = 0;
  const s = String(sql);
  while (i < s.length) {
    if (s[i] === '-' && s[i + 1] === '-') {
      while (i < s.length && s[i] !== '\n') i++;
      continue;
    }
    if (s[i] === '/' && s[i + 1] === '*') {
      i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (s[i] === "'") {
      i++;
      while (i < s.length) {
        if (s[i] === "'" && s[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (s[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      out += "''";
      continue;
    }
    if (s[i] === '"') {
      i++;
      while (i < s.length) {
        if (s[i] === '"' && s[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (s[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      out += '""';
      continue;
    }
    out += s[i];
    i++;
  }
  return out;
}

function assertReadOnlySql(sql) {
  const raw = String(sql || '').trim();
  if (!raw) throw new Error('SQL が空です');
  if (raw.length > 20_000) throw new Error('SQL が長すぎます');

  const stripped = stripCommentsAndStrings(raw).trim();
  const withoutTrailing = stripped.replace(/;+\s*$/, '');
  if (withoutTrailing.includes(';')) {
    throw new Error('複数ステートメントは実行できません');
  }

  const first = withoutTrailing.replace(/^\(+/, '').trim().split(/\s+/)[0];
  const kw = (first || '').toUpperCase();
  if (!ALLOWED_START.has(kw)) {
    throw new Error('SELECT / WITH / EXPLAIN / PRAGMA のみ実行できます');
  }

  if (kw === 'PRAGMA') {
    const rest = withoutTrailing.replace(/^\s*PRAGMA\s+/i, '').trim();
    if (!ALLOWED_PRAGMA.test(rest)) {
      throw new Error('この PRAGMA は許可されていません');
    }
  } else if (FORBIDDEN.test(withoutTrailing)) {
    throw new Error('読み取り専用のため、その SQL は実行できません');
  }

  return withoutTrailing;
}

module.exports = {
  assertReadOnlySql,
  stripCommentsAndStrings,
};
