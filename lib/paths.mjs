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
  let s = raw.trim();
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
  return resolved.length > 1 ? resolved.replace(/\/+$/, '') : resolved;
}

export function pathToFileUri(dirPath) {
  const norm = normalizeDirPath(dirPath);
  if (!norm) return '';
  return 'file://' + norm.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}
