'use strict';

const path = require('path');
const Database = require('better-sqlite3');
const fs = require('fs-extra');
const { ensureEnvLoaded, resolveConfig } = require('./config');
const { runMigrations } = require('./migrations');

let _db = null;

/**
 * Open a SQLite connection (migrations applied). Does not replace the process singleton.
 * @param {string} [dbPath]
 */
function openDatabase(dbPath) {
  ensureEnvLoaded();
  const resolved =
    dbPath ||
    (() => {
      try {
        return resolveConfig().paths.dbPath;
      } catch {
        const paths = require('./paths');
        return paths.getDbPath();
      }
    })();
  fs.ensureDirSync(path.dirname(resolved));
  const db = new Database(resolved);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('cache_size = -32768');
  db.pragma('temp_store = MEMORY');
  runMigrations(db);
  return db;
}

/**
 * Process-wide singleton. Prefer createAppContext() for new code.
 */
function getDb(dbPath) {
  if (_db) return _db;
  _db = openDatabase(dbPath);
  return _db;
}

function setDb(db) {
  _db = db;
}

function closeDb() {
  if (_db) {
    _db.close();
    _db = null;
  }
}

function withTransaction(fn, db = null) {
  const conn = db || getDb();
  return conn.transaction(fn)();
}

module.exports = {
  openDatabase,
  getDb,
  setDb,
  closeDb,
  withTransaction,
};
