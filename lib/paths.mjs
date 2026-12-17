import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function getDefaultPaths(overrides = {}) {
  const home = overrides.home || os.homedir();
  const agyProjectsDir = overrides.agyProjectsDir || path.join(home, '.gemini', 'config', 'projects');
  const agySummariesDb = overrides.agySummariesDb || path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db');
  const agyBrainDir = overrides.agyBrainDir || path.join(home, '.gemini', 'antigravity', 'brain');
  const codexHome = overrides.codexHome || process.env.CODEX_HOME || path.join(home, '.codex');
  const codexStateDb = overrides.codexStateDb || path.join(codexHome, 'state_5.sqlite');
  const codexGlobalStateDb = overrides.codexGlobalStateDb || path.join(codexHome, '.codex-global-state.sqlite');
  const codexThreadDb = overrides.codexThreadDb || path.join(codexHome, 'thread_history_1.sqlite');
  const codexConfigToml = overrides.codexConfigToml || path.join(codexHome, 'config.toml');
  const bridgeStateDir = overrides.bridgeStateDir || path.join(codexHome, 'project-bridge');
  const codexDefaultProfile = overrides.codexDefaultProfile || path.join(home, 'Library', 'Application Support', 'Codex');
  const codexCdpProfile = overrides.codexCdpProfile || path.join(home, 'Library', 'Application Support', 'Codex-CDP');

  return {
    home,
    agyProjectsDir,
    agySummariesDb,
    agyBrainDir,
    codexHome,
    codexStateDb,
    codexGlobalStateDb,
    codexThreadDb,
    codexConfigToml,
    bridgeStateDir,
    codexDefaultProfile,
    codexCdpProfile,
  };
}

export function normalizeDirPath(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw;
  if (!s) return '';
  if (s.startsWith('file://')) {
    try {
      s = fileURLToPath(s);
    } catch {
      try {
        s = decodeURIComponent(new URL(s).pathname);
      } catch {
        return '';
      }
    }
  }
  if (s.startsWith('~/')) {
    s = path.join(os.homedir(), s.slice(2));
  }
  const resolved = path.resolve(s);
  // Ask the filesystem for canonical casing without folding distinct names on case-sensitive volumes.
  try { return fs.realpathSync.native(resolved); } catch { return resolved; }
}

export function pathToFileUri(dirPath) {
  const norm = normalizeDirPath(dirPath);
  if (!norm) return '';
  return 'file://' + norm.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

// Resolve the final link before choosing the temporary directory. A dangling
// link must fail closed, never get replaced by a regular file.
export function writeTextAtomic(file, text, expected) {
  let target = file;
  let mode = 0o600;
  if (fs.lstatSync(file, {throwIfNoEntry:false})) {
    target = fs.realpathSync.native(file);
    mode = fs.statSync(target).mode & 0o777;
  }
  const tmp = path.join(path.dirname(target), '.cpb-' + randomUUID());
  try {
    fs.writeFileSync(tmp, text, {flag:'wx', mode});
    if (expected !== undefined && (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null) !== expected)
      throw new Error('文件已在外部修改，请重新加载后再保存');
    fs.renameSync(tmp, target);
  } finally { fs.rmSync(tmp, {force:true}); }
}
