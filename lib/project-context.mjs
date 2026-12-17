import fs from 'node:fs';
import path from 'node:path';
import { normalizeDirPath } from './paths.mjs';

export const PROJECT_RULE_BEGIN = '<!-- BEGIN anti-claude-project -->';
export const PROJECT_RULE_END = '<!-- END anti-claude-project -->';
export const FILES_SUBDIR = path.join('.anti-claude', 'files');

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function splitManagedBlock(content) {
  const text = String(content || '');
  const start = text.indexOf(PROJECT_RULE_BEGIN);
  if (start === -1) {
    return { prose: text.trim(), managed: '' };
  }
  const end = text.indexOf(PROJECT_RULE_END, start);
  if (end === -1) {
    return { prose: text.trim(), managed: '' };
  }
  const before = text.slice(0, start).replace(/(?:\r?\n)*---\s*$/, '').trim();
  const after = text.slice(end + PROJECT_RULE_END.length).replace(/^---\s*(?:\r?\n)*/, '').trim();
  const prose = [before, after].filter(Boolean).join('\n\n').trim();
  const managed = text.slice(start, end + PROJECT_RULE_END.length).trim();
  return { prose, managed };
}

export function listReferenceFiles(dirPath) {
  const root = normalizeDirPath(dirPath);
  if (!root || !fs.existsSync(root)) return [];
  const filesDir = path.join(root, FILES_SUBDIR);
  if (!fs.existsSync(filesDir)) return [];
  const out = [];
  for (const name of fs.readdirSync(filesDir)) {
    if (!name || name.startsWith('.')) continue;
    const full = path.join(filesDir, name);
    try {
      const st = fs.statSync(full);
      if (!st.isFile()) continue;
      out.push({
        name,
        path: full,
        relPath: `${FILES_SUBDIR}/${name}`,
        size: st.size,
        sizeLabel: formatFileSize(st.size),
        mtimeMs: Math.round(st.mtimeMs),
      });
    } catch {
      // ignore unreadable entry
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export function buildManagedFilesBlock(files) {
  if (!files || !files.length) return '';
  const lines = [
    PROJECT_RULE_BEGIN,
    '## Project Reference Files',
    '',
    ...files.map((f) => `- \`${f.name}\` (\`${f.relPath}\`, ${f.sizeLabel} — read on demand with \`read_file\`)`),
    PROJECT_RULE_END,
  ];
  return lines.join('\n');
}

export function composeAgentsMd(prose, files) {
  const cleanProse = String(prose || '').trim();
  const managed = buildManagedFilesBlock(files);
  if (cleanProse && managed) {
    return `${cleanProse}\n\n---\n\n${managed}\n`;
  }
  if (cleanProse) {
    return `${cleanProse}\n`;
  }
  if (managed) {
    return `${managed}\n`;
  }
  return '';
}

export function readProjectContext(dirPath) {
  const root = normalizeDirPath(dirPath);
  if (!root || !fs.existsSync(root)) {
    return { exists: false, dirPath: root, agentsPath: '', prose: '', raw: '', files: [], mtimeMs: 0 };
  }
  const agentsPath = path.join(root, 'AGENTS.md');
  let raw = '';
  let mtimeMs = 0;
  if (fs.existsSync(agentsPath)) {
    try {
      raw = fs.readFileSync(agentsPath, 'utf8');
      mtimeMs = Math.round(fs.statSync(agentsPath).mtimeMs);
    } catch {
      raw = '';
    }
  }
  const { prose } = splitManagedBlock(raw);
  const files = listReferenceFiles(root);
  return {
    exists: true,
    dirPath: root,
    agentsPath,
    prose,
    raw,
    files,
    mtimeMs,
  };
}

export function saveProjectInstructions(dirPath, prose) {
  const root = normalizeDirPath(dirPath);
  if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Project directory does not exist: ${dirPath}`);
  }
  const files = listReferenceFiles(root);
  const next = composeAgentsMd(prose, files);
  const agentsPath = path.join(root, 'AGENTS.md');
  if (!next) {
    if (fs.existsSync(agentsPath)) {
      fs.writeFileSync(agentsPath, '', 'utf8');
    }
  } else {
    const tmp = `${agentsPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, next, 'utf8');
    fs.renameSync(tmp, agentsPath);
  }
  return readProjectContext(root);
}

export function addReferenceFiles(dirPath, sourcePaths) {
  const root = normalizeDirPath(dirPath);
  if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Project directory does not exist: ${dirPath}`);
  }
  const filesDir = path.join(root, FILES_SUBDIR);
  fs.mkdirSync(filesDir, { recursive: true });
  const added = [];
  for (const rawSrc of sourcePaths || []) {
    const src = normalizeDirPath(rawSrc);
    if (!src || !fs.existsSync(src)) continue;
    const st = fs.statSync(src);
    if (!st.isFile()) continue;
    const base = path.basename(src);
    const dest = path.join(filesDir, base);
    if (path.resolve(src) !== path.resolve(dest)) {
      fs.copyFileSync(src, dest);
    }
    added.push(base);
  }
  const cur = readProjectContext(root);
  saveProjectInstructions(root, cur.prose);
  return { added, context: readProjectContext(root) };
}

export function removeReferenceFile(dirPath, fileName) {
  const root = normalizeDirPath(dirPath);
  if (!root || !fs.existsSync(root)) {
    throw new Error(`Project directory does not exist: ${dirPath}`);
  }
  const safeName = path.basename(String(fileName || ''));
  if (!safeName || safeName === '.' || safeName === '..') {
    throw new Error('Invalid file name');
  }
  const target = path.join(root, FILES_SUBDIR, safeName);
  if (fs.existsSync(target) && fs.statSync(target).isFile()) {
    fs.unlinkSync(target);
  }
  const cur = readProjectContext(root);
  saveProjectInstructions(root, cur.prose);
  return readProjectContext(root);
}
