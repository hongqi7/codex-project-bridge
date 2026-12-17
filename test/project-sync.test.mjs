import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { pathToFileUri } from '../lib/paths.mjs';
import { listUnifiedProjects, readAntigravityProjects, readCodexProjects, syncProjects } from '../lib/project-sync.mjs';

function initCodexStateDb(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      position INTEGER NOT NULL,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );
    CREATE TABLE project_roots (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      path TEXT NOT NULL,
      PRIMARY KEY (project_id, position)
    );
    CREATE TABLE project_idempotency_keys (
      key TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL
    );
  `);
  db.close();
}

test('project-sync syncs bidirectionally, preserves existing metadata, and is idempotent', () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-sync-')));
  const agyProjectsDir = path.join(root, 'agy-projects');
  const codexHome = path.join(root, 'codex-home');
  const codexStateDb = path.join(codexHome, 'state_5.sqlite');
  const codexGlobalStateDb = path.join(codexHome, '.codex-global-state.sqlite');
  const codexConfigToml = path.join(codexHome, 'config.toml');
  const bridgeStateDir = path.join(codexHome, 'project-bridge');

  const projA = path.join(root, 'Case A 纠纷');
  const projB = path.join(root, 'Codex Repo B');
  fs.mkdirSync(agyProjectsDir, { recursive: true });
  fs.mkdirSync(codexHome, { recursive: true });
  fs.mkdirSync(projA, { recursive: true });
  fs.mkdirSync(projB, { recursive: true });

  initCodexStateDb(codexStateDb);
  const gdb = new DatabaseSync(codexGlobalStateDb);
  gdb.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key));');
  gdb.prepare('INSERT INTO settings VALUES (?, ?, ?)').run('global', 'local-projects', JSON.stringify({
    'legacy-b': { id: 'legacy-b', name: 'Codex Repo B', rootPaths: [projB], createdAt: 1000, updatedAt: 1000 },
  }));
  gdb.prepare('INSERT INTO settings VALUES (?, ?, ?)').run('global', 'project-order', JSON.stringify(['legacy-b']));
  gdb.prepare('INSERT INTO settings VALUES (?, ?, ?)').run('electron-owner-atoms:owner1', 'unified-sidebar-project-order-v1', JSON.stringify(['codex:project:legacy-b']));
  gdb.close();
  fs.writeFileSync(codexConfigToml, 'model = "gpt-6.2-astra"\n', 'utf8');

  // Seed Antigravity with projA
  fs.writeFileSync(
    path.join(agyProjectsDir, 'agy-uuid-a.json'),
    JSON.stringify({
      id: 'agy-uuid-a',
      name: 'Case A 纠纷',
      projectResources: { resources: [{ folderUri: pathToFileUri(projA) }] },
      permissionGrants: { v2Migrated: true },
      settings: {},
      isWorkspaceOnly: false,
    }),
    'utf8'
  );

  // Seed Codex with projB (including custom metadata that must never be overwritten)
  const db = new DatabaseSync(codexStateDb);
  db.prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)').run(
    'codex-id-b', 'Codex Repo B', '{"codex.chatGptBacking":"keep-me"}', 0, 1000, 1000
  );
  db.prepare('INSERT INTO project_roots VALUES (?, 0, ?)').run('codex-id-b', projB);
  db.close();

  const overrides = { home: root, agyProjectsDir, codexHome, codexStateDb, codexGlobalStateDb, codexConfigToml, bridgeStateDir };
  try {
    const res1 = syncProjects(overrides);
    assert.equal(res1.addedToCodex.length, 1);
    assert.equal(res1.addedToCodex[0].name, 'Case A 纠纷');
    assert.equal(res1.addedToCodexSidebar.length, 1);
    assert.equal(res1.addedToCodexSidebar[0].name, 'Case A 纠纷');
    assert.equal(res1.addedToAntigravity.length, 1);
    assert.equal(res1.addedToAntigravity[0].name, 'Codex Repo B');
    assert.equal(res1.totalUnified, 2);

    // Check global state sidebar keys were updated cleanly
    const gdbCheck = new DatabaseSync(codexGlobalStateDb, { readOnly: true });
    const lp = JSON.parse(gdbCheck.prepare("SELECT value FROM settings WHERE scope='global' AND key='local-projects'").get().value);
    const po = JSON.parse(gdbCheck.prepare("SELECT value FROM settings WHERE scope='global' AND key='project-order'").get().value);
    const uo = JSON.parse(gdbCheck.prepare("SELECT value FROM settings WHERE key='unified-sidebar-project-order-v1'").get().value);
    gdbCheck.close();
    assert.equal(Object.keys(lp).length, 2);
    assert.equal(po.length, 2);
    assert.equal(uo.length, 2);

    // Check metadata preserved on projB
    const codexProjs = readCodexProjects(overrides);
    const bRow = codexProjs.find((p) => p.id === 'codex-id-b');
    assert.equal(bRow.metadata, '{"codex.chatGptBacking":"keep-me"}');

    // Check config.toml got trusted entries for both
    const tomlText = fs.readFileSync(codexConfigToml, 'utf8');
    assert.ok(tomlText.includes(projA));
    assert.ok(tomlText.includes(projB));

    // Check Antigravity got projB JSON
    const agyProjs = readAntigravityProjects(overrides);
    assert.equal(agyProjs.length, 2);

    // Second sync must be a complete no-op
    const res2 = syncProjects(overrides);
    assert.equal(res2.addedToCodex.length, 0);
    assert.equal(res2.addedToAntigravity.length, 0);
    assert.equal(res2.trustedAdded.length, 0);
    assert.equal(listUnifiedProjects(overrides).length, 2);

    const bJson = agyProjs.find((p) => p.dirPath === projB);
    fs.unlinkSync(bJson.file);
    assert.equal(syncProjects(overrides).addedToAntigravity.length, 0);
    assert.equal(syncProjects(overrides).addedToAntigravity.length, 0);
    assert.equal(syncProjects(overrides, { restoreDir: projB }).addedToAntigravity[0].id, bJson.id);
    const db2 = new DatabaseSync(codexStateDb);
    db2.prepare('DELETE FROM project_roots WHERE path=?').run(projA);
    db2.close();
    const side = new DatabaseSync(codexGlobalStateDb);
    side.exec("DELETE FROM settings WHERE key='local-projects'");
    side.close();
    const result = syncProjects(overrides);
    assert.equal(result.addedToCodex.length, 0);
    assert.equal(result.addedToCodexSidebar.length, 0);
    assert.equal(readAntigravityProjects(overrides).length, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
