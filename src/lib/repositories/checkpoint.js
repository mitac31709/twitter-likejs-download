'use strict';

const { getDb } = require('../db');

const CHECKPOINT_KEY = 'checkpoint';

function loadCheckpoint() {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM likes_checkpoint WHERE key = ?').get(CHECKPOINT_KEY);
  if (!row) return null;
  try {
    return JSON.parse(row.value_json);
  } catch {
    return null;
  }
}

function saveCheckpoint(data) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO likes_checkpoint (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(CHECKPOINT_KEY, JSON.stringify(data), now);
}

function importFromJson(data) {
  saveCheckpoint(data);
}

module.exports = {
  loadCheckpoint,
  saveCheckpoint,
  importFromJson,
};
