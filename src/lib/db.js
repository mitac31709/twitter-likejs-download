'use strict';

const path = require('path');
const Database = require('better-sqlite3');
const fs = require('fs-extra');
const paths = require('./paths');
const { runMigrations } = require('./migrations');

let _db = null;

function getDb() {
  if (_db) return _db;
  const dbPath = paths.getDbPath();
  fs.ensureDirSync(path.dirname(dbPath));
  _db = new Database(dbPath);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  runMigrations(_db);
  return _db;
}

function closeDb() {
  if (_db) {
    _db.close();
    _db = null;
  }
}

function withTransaction(fn) {
  const db = getDb();
  const tx = db.transaction(fn);
  return tx();
}

module.exports = {
  getDb,
  closeDb,
  withTransaction,
};
