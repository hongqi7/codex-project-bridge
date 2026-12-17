import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getDefaultPaths } from './paths.mjs';

// Only completed pairs live here. Never write to either application's chat tables.
function withHistory(overrides, write, fn) {
  const dir = path.join(getDefaultPaths(overrides).bridgeStateDir, 'continuations');
  const file = path.join(dir, 'history.sqlite');
  if (!write && !fs.existsSync(file)) return [];
  if (write) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { readOnly: !write });
  try {
    db.exec('PRAGMA busy_timeout = 2000');
    if (write) db.exec(`
      CREATE TABLE IF NOT EXISTS turns (
        id INTEGER PRIMARY KEY, agy_id TEXT NOT NULL, agy_count INTEGER NOT NULL,
        question TEXT NOT NULL, answer TEXT NOT NULL, completed_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS turns_by_conversation ON turns(agy_id, id);
    `);
    return fn(db);
  } finally {
    db.close();
  }
}

export function saveBridgeTurn({ agyId, agyCount, question, answer }, overrides) {
  withHistory(overrides, true, (db) => {
    db.prepare('INSERT INTO turns (agy_id, agy_count, question, answer, completed_ms) VALUES (?, ?, ?, ?, ?)')
      .run(agyId, agyCount, question, answer, Date.now());
  });
}

export function readBridgeTurns(agyId, overrides) {
  return withHistory(overrides, false, (db) =>
    db.prepare('SELECT * FROM turns WHERE agy_id = ? ORDER BY id').all(agyId)
  );
}

export function bridgeActivity(overrides) {
  const rows = withHistory(overrides, false, (db) =>
    db.prepare('SELECT agy_id, MAX(completed_ms) AS latest FROM turns GROUP BY agy_id').all()
  );
  return new Map(rows.map((r) => [r.agy_id, r.latest]));
}
