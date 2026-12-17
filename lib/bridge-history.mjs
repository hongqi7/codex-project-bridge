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
    if (write) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS turns (
          id INTEGER PRIMARY KEY, agy_id TEXT NOT NULL, agy_count INTEGER NOT NULL,
          question TEXT NOT NULL, answer TEXT NOT NULL, completed_ms INTEGER NOT NULL,
          attachments_json TEXT NOT NULL DEFAULT '[]'
        );
        CREATE INDEX IF NOT EXISTS turns_by_conversation ON turns(agy_id, id);
      `);
      try {
        db.exec("ALTER TABLE turns ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]'");
      } catch {
        // column already exists
      }
    }
    return fn(db);
  } finally {
    db.close();
  }
}

export function saveBridgeTurn({ agyId, agyCount, question, answer, attachments = [] }, overrides) {
  const safeAtts = Array.isArray(attachments)
    ? attachments.map((a) => ({
        name: String(a.name || 'image.png'),
        path: String(a.path || ''),
        mimeType: String(a.mimeType || 'image/png'),
      })).filter((a) => a.path)
    : [];
  withHistory(overrides, true, (db) => {
    db.prepare('INSERT INTO turns (agy_id, agy_count, question, answer, completed_ms, attachments_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(agyId, agyCount, question, answer, Date.now(), JSON.stringify(safeAtts));
  });
}

export function readBridgeTurns(agyId, overrides) {
  return withHistory(overrides, false, (db) =>
    db.prepare('SELECT * FROM turns WHERE agy_id = ? ORDER BY id').all(agyId).map((row) => {
      let attachments = [];
      try {
        const parsed = JSON.parse(row.attachments_json || '[]');
        if (Array.isArray(parsed)) attachments = parsed;
      } catch {}
      return { ...row, attachments };
    })
  );
}

export function bridgeActivity(overrides) {
  const rows = withHistory(overrides, false, (db) =>
    db.prepare('SELECT agy_id, MAX(completed_ms) AS latest FROM turns GROUP BY agy_id').all()
  );
  return new Map(rows.map((r) => [r.agy_id, r.latest]));
}
