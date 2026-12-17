import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getDefaultPaths, normalizeDirPath, pathToFileUri, writeTextAtomic } from './paths.mjs';

function makeUuidV7(nowMs = Date.now()) {
  const bytes = crypto.randomBytes(16);
  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isSyncableDir(dirPath, home) {
  dirPath = normalizeDirPath(dirPath);
  home = normalizeDirPath(home);
  if (!dirPath) return false;
  if (!fs.existsSync(dirPath)) return false;
  try {
    if (!fs.statSync(dirPath).isDirectory()) return false;
  } catch {
    return false;
  }
  const denyExact = new Set([
    '/',
    '/tmp',
    '/private/tmp',
    home,
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Downloads'),
  ]);
  if (denyExact.has(dirPath)) return false;
  // Exclude ephemeral Codex scratch chat folders like ~/Documents/Codex/2026-11-27/new-chat-2
  const codexScratch = path.join(home, 'Documents', 'Codex') + '/';
  if (dirPath.startsWith(codexScratch)) return false;
  return true;
}

export function readAntigravityProjects(paths) {
  const out = [];
  if (!fs.existsSync(paths.agyProjectsDir)) return out;
  for (const fn of fs.readdirSync(paths.agyProjectsDir)) {
    if (!fn.endsWith('.json') || fn === 'default-cli-project.json') continue;
    const file = path.join(paths.agyProjectsDir, fn);
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const resList = data?.projectResources?.resources || [];
      let dirPath = '';
      for (const r of resList) {
        const uri = r?.folderUri || r?.gitFolder?.folderUri;
        if (uri) {
          dirPath = normalizeDirPath(uri);
          if (dirPath) break;
        }
      }
      if (!dirPath) continue;
      out.push({
        id: data.id || path.basename(fn, '.json'),
        name: String(data.name || path.basename(dirPath)).trim(),
        dirPath,
        file,
        source: 'antigravity',
      });
    } catch {
      // ignore malformed project file
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export function readCodexProjects(paths) {
  const byDir = new Map();
  if (fs.existsSync(paths.codexStateDb)) {
    let db;
    try {
      db = new DatabaseSync(paths.codexStateDb, { open: true, readOnly: true });
      db.exec('PRAGMA busy_timeout = 3000;');
      const rows = db.prepare(`
        SELECT p.id, p.name, p.metadata, p.position, p.created_at_ms, p.updated_at_ms, r.path,
               (SELECT k.key FROM project_idempotency_keys k WHERE k.project_id = p.id LIMIT 1) AS legacy_id
        FROM projects p
        JOIN project_roots r ON r.project_id = p.id
        WHERE r.position = 0
        ORDER BY p.position ASC, p.created_at_ms ASC
      `).all();
      for (const row of rows) {
        const dirPath = normalizeDirPath(row.path);
        if (!dirPath) continue;
        byDir.set(dirPath, {
          id: row.id,
          legacyId: row.legacy_id || '',
          name: String(row.name || path.basename(dirPath)).trim(),
          dirPath,
          position: row.position,
          metadata: row.metadata || '{}',
          createdAtMs: row.created_at_ms,
          updatedAtMs: row.updated_at_ms,
          source: 'codex',
        });
      }
    } catch {
      // ignore read errors
    } finally {
      try { db?.close(); } catch {}
    }
  }
  // Also merge any freshly created local-projects from .codex-global-state.sqlite
  if (paths.codexGlobalStateDb && fs.existsSync(paths.codexGlobalStateDb)) {
    let gdb;
    try {
      gdb = new DatabaseSync(paths.codexGlobalStateDb, { open: true, readOnly: true });
      gdb.exec('PRAGMA busy_timeout = 2000;');
      const row = gdb.prepare("SELECT value FROM settings WHERE scope = 'global' AND key = 'local-projects'").get();
      if (row && row.value) {
        const lp = JSON.parse(row.value);
        for (const [legacyId, item] of Object.entries(lp || {})) {
          const rawPath = Array.isArray(item?.rootPaths) ? item.rootPaths[0] : '';
          const dirPath = normalizeDirPath(rawPath);
          if (!dirPath) continue;
          const existing = byDir.get(dirPath);
          if (existing) {
            if (!existing.legacyId) existing.legacyId = legacyId;
          } else {
            byDir.set(dirPath, {
              id: legacyId,
              legacyId,
              name: String(item?.name || path.basename(dirPath)).trim(),
              dirPath,
              position: byDir.size,
              metadata: '{}',
              createdAtMs: Number(item?.createdAt || Date.now()),
              updatedAtMs: Number(item?.updatedAt || Date.now()),
              source: 'codex',
            });
          }
        }
      }
    } catch {
      // ignore
    } finally {
      try { gdb?.close(); } catch {}
    }
  }
  return Array.from(byDir.values());
}

export function ensureCodexTrustedProjects(configTomlPath, dirPaths) {
  if (!dirPaths || !dirPaths.length) return [];
  if (!fs.existsSync(configTomlPath)) return [];
  const text = fs.readFileSync(configTomlPath, 'utf8');
  const existing = new Set();
  // Only extend simple project tables. If the file uses inline maps,
  // dotted keys or syntax we can't unambiguously parse, leave it alone.
  let inProjects = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    if (/^\s*(?:projects|"projects"|'projects')\s*[.=]/.test(line)) return [];
    if (!/^\s*\[/.test(line)) {
      if (inProjects && line.trim()) return [];
      continue;
    }
    inProjects = /^\s*\[\s*(?:projects|"projects"|'projects')\s*\]/.test(line);
    if (inProjects || !/^\s*\[+\s*(?:projects\b|"projects"|'projects')/.test(line)) continue;
    const m = line.match(/^\s*\[\s*(?:projects|"projects"|'projects')\s*\.\s*("(?:\\.|[^"\\])*"|'[^']*')\s*(?:\]|\.)/);
    if (!m) return [];
    try { existing.add(normalizeDirPath(m[1][0] === "'" ? m[1].slice(1,-1) : JSON.parse(m[1]))); }
    catch { return []; }
  }
  const toAdd = [];
  for (const dp of dirPaths) {
    const norm = normalizeDirPath(dp);
    if (!norm || existing.has(norm)) continue;
    existing.add(norm);
    toAdd.push(norm);
  }
  if (!toAdd.length) return [];
  const blocks = toAdd.map((p) => {
    return `[projects.${JSON.stringify(p)}]\ntrust_level = "trusted"`;
  });
  const next = `${text.trimEnd()}\n\n${blocks.join('\n\n')}\n`;
  writeTextAtomic(configTomlPath, next, text);
  return toAdd;
}

function insertProjectsIntoCodex(paths, missingInCodex) {
  if (!missingInCodex.length || !fs.existsSync(paths.codexStateDb)) return [];
  const added = [];
  let db;
  try {
    db = new DatabaseSync(paths.codexStateDb, { open: true });
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      const existingRows = db.prepare('SELECT path FROM project_roots').all();
      const existingPaths = new Set(existingRows.map((r) => normalizeDirPath(r.path)));
      const maxPosRow = db.prepare('SELECT COALESCE(MAX(position), -1) AS m FROM projects').get();
      let pos = Number(maxPosRow?.m ?? -1) + 1;

      const insProj = db.prepare(
        'INSERT OR IGNORE INTO projects (id, name, metadata, position, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?)'
      );
      const insRoot = db.prepare(
        'INSERT OR IGNORE INTO project_roots (project_id, position, path) VALUES (?, 0, ?)'
      );
      const insIdem = db.prepare(
        'INSERT OR IGNORE INTO project_idempotency_keys (key, project_id, created_at_ms) VALUES (?, ?, ?)'
      );

      for (const proj of missingInCodex) {
        if (existingPaths.has(proj.dirPath)) continue;
        const now = Date.now();
        const pid = makeUuidV7(now);
        const idemKey = crypto.randomUUID();
        const meta = JSON.stringify({ 'bridge.syncedFrom': 'antigravity', 'bridge.agyProjectId': proj.id });
        insProj.run(pid, proj.name, meta, pos, now, now);
        insRoot.run(pid, proj.dirPath);
        insIdem.run(idemKey, pid, now);
        existingPaths.add(proj.dirPath);
        pos += 1;
        added.push({ id: pid, name: proj.name, dirPath: proj.dirPath });
      }
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch {}
      throw err;
    }
  } finally {
    try { db?.close(); } catch {}
  }
  if (added.length) {
    ensureCodexTrustedProjects(paths.codexConfigToml, added.map((p) => p.dirPath));
  }
  return added;
}

function deterministicUuidFromPath(dirPath) {
  const hash = crypto.createHash('sha256').update(`cpb-project:${dirPath}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function createProjectsInAntigravity(paths, missingInAgy) {
  if (!missingInAgy.length) return [];
  fs.mkdirSync(paths.agyProjectsDir, { recursive: true });
  // Re-read current directory URIs right before writing to prevent concurrent duplicates
  const existingDirs = new Set(readAntigravityProjects(paths).map((p) => p.dirPath));
  const added = [];
  for (const proj of missingInAgy) {
    if (existingDirs.has(proj.dirPath)) continue;
    const id = deterministicUuidFromPath(proj.dirPath);
    const isGit = fs.existsSync(path.join(proj.dirPath, '.git'));
    const folderUri = pathToFileUri(proj.dirPath);
    const resource = isGit
      ? { gitFolder: { folderUri, defaultBranch: 'main' } }
      : { folderUri };
    const payload = {
      id,
      name: proj.name,
      projectResources: { resources: [resource] },
      permissionGrants: { v2Migrated: true },
      settings: {},
      isWorkspaceOnly: false,
    };
    const filePath = path.join(paths.agyProjectsDir, `${id}.json`);
    if (fs.existsSync(filePath)) throw new Error('项目配置已存在但无法匹配，已停止覆盖');
    const tmp = `${filePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, filePath);
    existingDirs.add(proj.dirPath);
    added.push({ id, name: proj.name, dirPath: proj.dirPath, filePath });
  }
  return added;
}

export function listUnifiedProjects(overrides = {}) {
  const paths = getDefaultPaths(overrides);
  const agy = readAntigravityProjects(paths);
  const codex = readCodexProjects(paths);
  const byDir = new Map();

  for (const p of codex) {
    byDir.set(p.dirPath, {
      dirPath: p.dirPath,
      name: p.name,
      codexId: p.id,
      legacyId: p.legacyId,
      agyId: null,
      inCodex: true,
      inAntigravity: false,
      exists: fs.existsSync(p.dirPath),
      hasAgentsMd: fs.existsSync(path.join(p.dirPath, 'AGENTS.md')),
    });
  }
  for (const p of agy) {
    const cur = byDir.get(p.dirPath);
    if (cur) {
      cur.agyId = p.id;
      cur.inAntigravity = true;
    } else {
      byDir.set(p.dirPath, {
        dirPath: p.dirPath,
        name: p.name,
        codexId: null,
        agyId: p.id,
        inCodex: false,
        inAntigravity: true,
        exists: fs.existsSync(p.dirPath),
        hasAgentsMd: fs.existsSync(path.join(p.dirPath, 'AGENTS.md')),
      });
    }
  }

  return Array.from(byDir.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
}

function syncCodexGlobalStateSidebar(paths, knownSidebar) {
  if (!paths.codexGlobalStateDb || !fs.existsSync(paths.codexGlobalStateDb) || !fs.existsSync(paths.codexStateDb)) {
    return [];
  }
  // Collect all projects + their legacy_id (project_idempotency_keys.key) from state_5.sqlite
  const stateProjects = [];
  let sdb;
  try {
    sdb = new DatabaseSync(paths.codexStateDb, { open: true, readOnly: true });
    sdb.exec('PRAGMA busy_timeout = 3000;');
    const rows = sdb.prepare(`
      SELECT p.id, p.name, p.metadata, p.created_at_ms, p.updated_at_ms, r.path,
             (SELECT k.key FROM project_idempotency_keys k WHERE k.project_id = p.id LIMIT 1) AS legacy_id
      FROM projects p
      JOIN project_roots r ON r.project_id = p.id
      WHERE r.position = 0
      ORDER BY p.position ASC, p.created_at_ms ASC
    `).all();
    for (const r of rows) {
      const dirPath = normalizeDirPath(r.path);
      if (!dirPath || !isSyncableDir(dirPath, paths.home)) continue;
      stateProjects.push({
        appServerId: r.id,
        legacyId: r.legacy_id || r.id,
        name: String(r.name || path.basename(dirPath)).trim(),
        dirPath,
        metadata: r.metadata || '{}',
        createdAtMs: Number(r.created_at_ms || Date.now()),
        updatedAtMs: Number(r.updated_at_ms || Date.now()),
      });
    }
  } catch {
    return [];
  } finally {
    try { sdb?.close(); } catch {}
  }
  if (!stateProjects.length) return [];

  const addedToSidebar = [];
  let gdb;
  try {
    gdb = new DatabaseSync(paths.codexGlobalStateDb, { open: true });
    gdb.exec('PRAGMA busy_timeout = 5000;');
    gdb.exec('BEGIN IMMEDIATE;');
    try {
      const getRow = gdb.prepare('SELECT value FROM settings WHERE scope = ? AND key = ?');
      const upsertRow = gdb.prepare('INSERT OR REPLACE INTO settings (scope, key, value) VALUES (?, ?, ?)');

      const lpRow = getRow.get('global', 'local-projects');
      const localProjects = lpRow?.value ? JSON.parse(lpRow.value) : {};

      const poRow = getRow.get('global', 'project-order');
      const projectOrder = Array.isArray(poRow?.value ? JSON.parse(poRow.value) : null)
        ? JSON.parse(poRow.value)
        : [];

      const mapRow = getRow.get('global', 'app-server-project-id-by-legacy-project-id-by-host');
      const idMapByHost = mapRow?.value ? JSON.parse(mapRow.value) : {};
      const hostKey = `local:${normalizeDirPath(paths.codexHome)}`;
      if (!idMapByHost[hostKey] || typeof idMapByHost[hostKey] !== 'object') {
        idMapByHost[hostKey] = {};
      }

      // Build existing path -> legacyId index to avoid duplicates
      const existingByPath = new Map();
      for (const [lid, obj] of Object.entries(localProjects)) {
        const rp = Array.isArray(obj?.rootPaths) ? normalizeDirPath(obj.rootPaths[0]) : '';
        if (rp) existingByPath.set(rp, lid);
      }

      let dirty = false;
      const newLegacyIds = [];
      for (const sp of stateProjects) {
        const existingLid = existingByPath.get(sp.dirPath);
        if (existingLid) {
          knownSidebar.add(sp.dirPath);
          if (!idMapByHost[hostKey][existingLid]) {
            idMapByHost[hostKey][existingLid] = sp.appServerId;
            dirty = true;
          }
          continue;
        }
        if (knownSidebar.has(sp.dirPath)) continue;
        knownSidebar.add(sp.dirPath);
        // Skip ChatGPT-backed projects if already tracked elsewhere
        let hasChatGptBacking = false;
        try {
          const parsedMeta = JSON.parse(sp.metadata);
          if (parsedMeta && parsedMeta['codex.chatGptBacking']) hasChatGptBacking = true;
        } catch {}
        if (hasChatGptBacking) continue;

        const lid = sp.legacyId || crypto.randomUUID();
        localProjects[lid] = {
          id: lid,
          name: sp.name,
          rootPaths: [sp.dirPath],
          createdAt: sp.createdAtMs,
          updatedAt: sp.updatedAtMs,
        };
        if (!projectOrder.includes(lid)) projectOrder.push(lid);
        idMapByHost[hostKey][lid] = sp.appServerId;
        existingByPath.set(sp.dirPath, lid);
        newLegacyIds.push(lid);
        addedToSidebar.push({ id: lid, name: sp.name, dirPath: sp.dirPath });
        dirty = true;
      }

      if (dirty) {
        upsertRow.run('global', 'local-projects', JSON.stringify(localProjects));
        upsertRow.run('global', 'project-order', JSON.stringify(projectOrder));
        upsertRow.run('global', 'app-server-project-id-by-legacy-project-id-by-host', JSON.stringify(idMapByHost));

        // Also append to every electron-owner-atoms:* unified-sidebar-project-order-v1
        const ownerRows = gdb
          .prepare("SELECT scope, value FROM settings WHERE key = 'unified-sidebar-project-order-v1'")
          .all();
        for (const orow of ownerRows) {
          let arr;
          try {
            arr = JSON.parse(orow.value);
          } catch {
            continue;
          }
          if (!Array.isArray(arr)) continue;
          let changedArr = false;
          for (const lid of newLegacyIds) {
            const token = `codex:project:${lid}`;
            if (!arr.includes(token)) {
              arr.push(token);
              changedArr = true;
            }
          }
          if (changedArr) {
            upsertRow.run(orow.scope, 'unified-sidebar-project-order-v1', JSON.stringify(arr));
          }
        }
      }
      gdb.exec('COMMIT;');
    } catch (err) {
      try { gdb.exec('ROLLBACK;'); } catch {}
      throw err;
    }
  } finally {
    try { gdb?.close(); } catch {}
  }
  return addedToSidebar;
}

export function syncProjects(overrides = {}, { restoreDir } = {}) {
  const paths = getDefaultPaths(overrides);
  const agy = readAntigravityProjects(paths);
  const codex = readCodexProjects(paths);

  const agyByDir = new Map(agy.map((p) => [p.dirPath, p]));
  const codexByDir = new Map(codex.map((p) => [p.dirPath, p]));

  // Once both apps have seen a root, absence on one side means leave it
  // alone. Never infer a destructive operation in the other application.
  const historyFile = path.join(paths.bridgeStateDir, 'project-presence.json');
  const previous = fs.existsSync(historyFile) ? fs.readFileSync(historyFile, 'utf8') : null;
  const history = previous === null ? {} : JSON.parse(previous);
  const paired = new Set(history.paired);
  const sidebar = new Set(history.sidebar);
  if (restoreDir) { paired.delete(restoreDir); sidebar.delete(restoreDir); }
  const missingInCodex = agy.filter(
    (p) => !paired.has(p.dirPath) && !codexByDir.has(p.dirPath) && isSyncableDir(p.dirPath, paths.home)
  );
  const missingInAgy = codex.filter(
    (p) => !paired.has(p.dirPath) && !agyByDir.has(p.dirPath) && isSyncableDir(p.dirPath, paths.home)
  );

  const addedToCodex = insertProjectsIntoCodex(paths, missingInCodex);
  const addedToAntigravity = createProjectsInAntigravity(paths, missingInAgy);
  const addedToCodexSidebar = syncCodexGlobalStateSidebar(paths, sidebar);
  for (const dir of agyByDir.keys()) if (codexByDir.has(dir)) paired.add(dir);
  for (const p of [...addedToCodex, ...addedToAntigravity]) paired.add(p.dirPath);
  const nextHistory = JSON.stringify({ paired: [...paired], sidebar: [...sidebar] });
  if (previous !== nextHistory) {
    fs.mkdirSync(paths.bridgeStateDir, {recursive:true, mode:0o700});
    writeTextAtomic(historyFile, nextHistory, previous);
  }

  // Also ensure all Codex projects exist in config.toml trust list
  const trustedAdded = ensureCodexTrustedProjects(
    paths.codexConfigToml,
    codex.map((p) => p.dirPath).filter((d) => isSyncableDir(d, paths.home))
  );

  const result = {
    syncedAt: new Date().toISOString(),
    addedToCodex,
    addedToCodexSidebar,
    addedToAntigravity,
    trustedAdded,
    totalUnified: listUnifiedProjects(overrides).length,
  };

  try {
    fs.mkdirSync(paths.bridgeStateDir, { recursive: true });
    fs.writeFileSync(
      path.join(paths.bridgeStateDir, 'last-sync.json'),
      JSON.stringify(result, null, 2) + '\n',
      'utf8'
    );
  } catch {
    // ignore state write errors
  }
  return result;
}
