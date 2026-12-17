import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { saveBridgeTurn } from '../lib/bridge-history.mjs';
import { listRecentConversations } from '../lib/cross-chat.mjs';
import { getDefaultPaths, pathToFileUri } from '../lib/paths.mjs';
import { linkThreads } from '../lib/thread-links.mjs';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-recents-'));
  const paths = getDefaultPaths({ home, codexHome: home, agySummariesDb: path.join(home, 'agy.db') });
  const parent = path.join(home, 'project');
  const child = path.join(parent, 'nested');
  const projects = [{ name: 'Parent', dirPath: parent }, { name: 'Child', dirPath: child }];
  const agy = new DatabaseSync(paths.agySummariesDb);
  const codex = new DatabaseSync(paths.codexStateDb);
  t.after(() => {
    agy.close();
    codex.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  agy.exec(`CREATE TABLE conversation_summaries (
    conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT, step_count INTEGER,
    last_modified_time TEXT, workspace_uris TEXT, project_id TEXT, parent_conversation_id TEXT
  )`);
  codex.exec(`
    CREATE TABLE project_roots (project_id TEXT, path TEXT);
    CREATE TABLE threads (
      id TEXT PRIMARY KEY, title TEXT, first_user_message TEXT, preview TEXT,
      cwd TEXT, project_id TEXT, updated_at_ms INTEGER, updated_at INTEGER,
      rollout_path TEXT, archived INTEGER, is_pinned INTEGER, attached_thread_parent_id TEXT
    );
  `);
  codex.prepare("INSERT INTO project_roots VALUES ('child', ?)").run(child);
  function addAgy(id, dir, day, parentId = '') {
    agy.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, '同名对话', 'private preview', 1, `2025-01-0${day}`, JSON.stringify([pathToFileUri(dir)]), '', parentId);
  }
  function addCodex(id, day, { cwd = parent, projectId = '', archived = 0, pinned = 0, parentId = '', first = 'private' } = {}) {
    codex.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      id, 'Codex', first, '', cwd, projectId, Date.parse(`2025-01-0${day}`), 0, '', archived, pinned, parentId);
  }
  const recent = (pendingAt, limit) => listRecentConversations(projects, paths, pendingAt, limit);
  return { paths, parent, child, agy, addAgy, addCodex, recent };
}

test('Recents combines project and native activity, with one entry per conversation and no chat bodies', (t) => {
  const { parent, child, addAgy, addCodex, recent } = fixture(t);
  addAgy('a', parent, 1);
  addAgy('b', path.join(child, 'src'), 3);
  addAgy('subtask', child, 8, 'b');
  addCodex('outside', 4, { cwd: '/other' });
  addCodex('project-thread', 2, { cwd: '/other', projectId: 'child' });
  addCodex('pinned', 7, { pinned: 1 });
  addCodex('archived', 6, { archived: 1 });
  addCodex('worker', 5, { parentId: 'project-thread' });
  const snapshot = recent();
  assert.deepEqual(snapshot.conversations.map((c) => [c.id, c.projectName]),
    [['b', 'Child'], ['project-thread', 'Child'], ['a', 'Parent']]);
  assert.equal(snapshot.nativeTimes.outside, Date.parse('2025-01-04'));
  assert.equal(JSON.stringify(snapshot).includes('private'), false);
  assert.deepEqual(recent(undefined, 2).conversations.map((c) => c.id), ['b']);
});

test('incoming messages, pending questions and persisted replies reorder the same entries', (t) => {
  const { paths, agy, parent, child, addAgy, addCodex, recent } = fixture(t);
  addAgy('a', parent, 1);
  addAgy('b', child, 2);
  const ids = (pending) => recent(pending).conversations.map((c) => c.id);
  assert.deepEqual(ids(), ['b', 'a']);
  addCodex('new', 3);
  assert.deepEqual(ids(), ['new', 'b', 'a']);
  agy.exec("UPDATE conversation_summaries SET last_modified_time='2025-01-04' WHERE conversation_id='a'");
  assert.deepEqual(ids(), ['a', 'new', 'b']);
  assert.deepEqual(ids((id) => id === 'b' ? Date.now() : 0), ['b', 'a', 'new']);
  assert.deepEqual(ids(), ['a', 'new', 'b']);
  saveBridgeTurn({ agyId: 'b', agyCount: 2, question: '继续', answer: '回复' }, paths);
  assert.deepEqual(ids(), ['b', 'a', 'new']);
});

test('linked threads fold under their original title and legacy matching stays in the right project', (t) => {
  const { paths, parent, child, addAgy, addCodex, recent } = fixture(t);
  addAgy('a', parent, 1);
  addAgy('b', child, 2);
  addCodex('legacy', 3, { first: '以下是我此前在 Antigravity（反重力） 中围绕本项目进行的一段历史对话（标题：《同名对话》）' });
  addCodex('linked', 4, { cwd: '/other' });
  linkThreads({ agyId: 'b', codexId: 'linked' }, paths);
  const file = path.join(paths.bridgeStateDir, 'thread-links.json');
  const before = fs.readFileSync(file, 'utf8');
  const rows = recent().conversations;
  assert.deepEqual(rows.map((c) => [c.id, c.linkedCodexIds]), [['b', ['linked']], ['a', ['legacy']]]);
  assert.deepEqual(rows.map((c) => c.primaryCodexId), ['linked', 'legacy']);
  assert.equal(rows[0].updatedAtMs, Date.parse('2025-01-04'));
  assert.equal(rows[0].title, '同名对话');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
