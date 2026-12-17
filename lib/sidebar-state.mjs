import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPaths } from './paths.mjs';

const fileFor = overrides => path.join(getDefaultPaths(overrides).bridgeStateDir, 'sidebar-state.json');
export const rowKey = row => row.source + ':' + row.id;

export function readSidebarState(overrides = {}) {
  try {
    const entries = JSON.parse(fs.readFileSync(fileFor(overrides), 'utf8'));
    if (!Array.isArray(entries)) throw new SyntaxError('Invalid sidebar state');
    if (!entries.every(row => Array.isArray(row) && typeof row[0] === 'string' &&
        ['archive','pin'].includes(row[1]?.status))) throw new SyntaxError('Malformed sidebar state');
    return new Map(entries);
  } catch (err) {
    if (err.code === 'ENOENT') return new Map();
    if (!(err instanceof SyntaxError)) throw err;
    const file = fileFor(overrides);
    fs.renameSync(file, file + '.corrupt-' + Date.now());
    return new Map();
  }
}

// Only IDs and organization metadata are stored. Never write either app's DB.
export function setSidebarState({ source, id, action }, overrides = {}) {
  if (!['antigravity', 'codex'].includes(source) || typeof id !== 'string' ||
      !/^[\w-]{1,160}$/.test(id) || !['pin','unpin','archive','restore'].includes(action)) {
    throw new Error('无效的对话操作');
  }
  const entries = readSidebarState(overrides);
  const key = rowKey({source, id});
  const current = entries.get(key)?.status;
  const expected = {pin: [undefined], unpin: ['pin'], archive: [undefined, 'pin'], restore: ['archive']};
  if (!expected[action].includes(current)) throw new Error('对话状态已变化，请刷新后重试');
  if (action === 'pin' || action === 'archive') entries.set(key, {status: action, at: Date.now()});
  else entries.delete(key);
  const file = fileFor(overrides);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify([...entries]), {mode: 0o600});
  fs.renameSync(tmp, file);
  return {ok: true};
}
