import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { continueAntigravity, pendingContinuation, runEphemeralCodex } from '../lib/continuations.mjs';
import {
  buildSmartCodexPayload, getProjectsChatStats, listProjectConversations, readUnifiedConversation,
} from '../lib/cross-chat.mjs';
import { getDefaultPaths, pathToFileUri } from '../lib/paths.mjs';
import { cleanBridgeUserMessage, linkThreads, resolveAgyIdForCodexThread } from '../lib/thread-links.mjs';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-continue-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const paths = getDefaultPaths({ home, codexHome: path.join(home, '.codex') });
  const dirPath = path.join(home, 'project');
  const id = 'agy-first';
  const uri = pathToFileUri(dirPath);
  for (const dir of [dirPath, paths.agyProjectsDir, paths.agyBrainDir]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(paths.agyProjectsDir, 'project.json'), JSON.stringify({
    projectResources: { resources: [{ folderUri: uri }] },
  }));
  const db = new DatabaseSync(paths.agySummariesDb);
  db.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT, step_count INTEGER,
      last_modified_time TEXT, workspace_uris TEXT, project_id TEXT, parent_conversation_id TEXT
    );
    CREATE TABLE conversations_fts (conversation_id TEXT, chunk_index INTEGER, user_body TEXT, agent_body TEXT);
  `);
  for (const [key, time] of [[id, '2024-01-01'], ['agy-other', '2024-02-01']]) {
    db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(key, '同名对话', '', 2, time, JSON.stringify([uri]), '', '');
  }
  db.prepare('INSERT INTO conversations_fts VALUES (?, 0, ?, ?)').run(id, '原问题', '原答案');
  db.close();
  return { paths, params: { id, dirPath, followUp: '首次追问' } };
}

test('first and repeated follow-ups persist under the original ID without native threads', async (t) => {
  const { paths, params } = fixture(t);
  const { id, dirPath } = params;
  const read = () => readUnifiedConversation('antigravity', id, paths);
  assert.equal(buildSmartCodexPayload(read(), params.followUp, paths).mode, 'in_place');
  await continueAntigravity(params, paths, async (dir, prompt) => {
    assert.equal(dir, fs.realpathSync.native(dirPath));
    assert.match(prompt, /原答案/);
    assert.ok(prompt.endsWith('首次追问'));
    return '第一次回复';
  });
  const db = new DatabaseSync(paths.agySummariesDb);
  db.prepare('INSERT INTO conversations_fts VALUES (?, 1, ?, ?)').run(id, '反重力新问题', '新答案');
  db.close();
  await continueAntigravity({ ...params, followUp: '再问' }, paths, async (_, prompt) => {
    assert.match(prompt, /首次追问[\s\S]+第一次回复[\s\S]+新答案[\s\S]+再问$/);
    return '第二次回复';
  });
  const conv = read();
  assert.deepEqual(conv.messages.map((m) => m.text),
    ['原问题', '原答案', '首次追问', '第一次回复', '反重力新问题', '新答案', '再问', '第二次回复']);
  assert.equal(conv.agyMsgCount, 4);
  assert.equal(conv.primaryCodexId, '');
  assert.equal(readUnifiedConversation('antigravity', 'agy-other', paths).messages.length, 0);
  assert.equal(listProjectConversations(dirPath, paths, 1)[0].id, id);
  assert.equal(getProjectsChatStats([dirPath], paths)[dirPath].totalCount, 2);
  assert.equal(fs.existsSync(paths.codexStateDb), false);
  assert.equal(fs.existsSync(path.join(paths.bridgeStateDir, 'thread-links.json')), false);
});

test('duplicate, failed, cross-project and already linked sends cannot create turns', async (t) => {
  const { paths, params } = fixture(t);
  const { id } = params;
  let fail;
  const send = continueAntigravity(params, paths, () => new Promise((_, reject) => { fail = reject; }));
  assert.equal(pendingContinuation(id).text, params.followUp);
  await assert.rejects(continueAntigravity(params, paths, assert.fail), /正在回复/);
  fail(new Error('CLI unavailable'));
  await assert.rejects(send, /CLI unavailable/);
  assert.equal(pendingContinuation(id), null);
  assert.equal(readUnifiedConversation('antigravity', id, paths).messages.length, 2);
  await assert.rejects(continueAntigravity({ ...params, dirPath: paths.home }, paths, assert.fail), /所属项目/);
  linkThreads({ agyId: id, codexId: 'saved' }, paths);
  linkThreads({ agyId: id, codexId: 'clone', makePrimary: false }, paths);
  await assert.rejects(continueAntigravity(params, paths, assert.fail), /绑定已变化/);
  for (const [source, key] of [['codex', 'clone'], ['antigravity', id]]) {
    const conv = readUnifiedConversation(source, key, paths);
    const plan = buildSmartCodexPayload(conv, '继续', paths);
    assert.equal(plan.mode, 'resume');
    assert.equal(plan.targetCodexId, 'saved');
    assert.equal(plan.prompt, '继续');
  }
});

test('explicit ID beats ambiguous legacy titles and escaped markers leave no stray slash', () => {
  const agy = [{ id: 'agy-1', title: '改造' }, { id: 'agy-2', title: '改造' }];
  const rawTitle = '以下是我此前在 Antigravity（反重力） 中围绕本项目进行的一段历史对话（标题：《改造》）';
  const rawFirstUserMessage = rawTitle + '\n【接下来的新问题 / 指令】\n测试\n\\<!-- cpb:agy=agy-2 -->';
  assert.equal(resolveAgyIdForCodexThread({ rawTitle }, agy, {}), null);
  assert.equal(resolveAgyIdForCodexThread({ rawTitle, rawFirstUserMessage }, agy, {}), 'agy-2');
  assert.equal(cleanBridgeUserMessage(rawFirstUserMessage).text, '测试');
});

test('CLI gets the prompt on stdin, runs ephemerally and only returns a completed final answer', async (t) => {
  const { params } = fixture(t);
  const cli = path.join(params.dirPath, 'fake-codex');
  fs.writeFileSync(cli, `#!/usr/bin/env node
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const question = fs.readFileSync(0, 'utf8');
    const extra = question === 'images' ? ['-i', process.argv[1], '-i', process.argv[1], '--'] : [];
    assert.deepEqual(process.argv.slice(2), ['exec', '--ephemeral', '--skip-git-repo-check', '--json', ...extra, '-']);
    assert.equal(fs.realpathSync(process.cwd()), fs.realpathSync(__dirname));
    const send = (obj) => console.log(JSON.stringify(obj));
    send({ type: 'item.completed', item: { type: 'agent_message', text: 'progress' } });
    if (question === 'fail') {
      send({ type: 'turn.failed', error: { message: 'failed after progress' } });
    } else {
      send({ type: 'item.completed', item: { type: 'agent_message', text: question } });
      send({ type: 'turn.completed' });
    }
  `, { mode: 0o700 });
  assert.equal(await runEphemeralCodex(params.dirPath, 'images', cli, [cli, cli]), 'images');
  const prompt = '多行\n$(pwd) --help';
  assert.equal(await runEphemeralCodex(params.dirPath, prompt, cli), prompt);
  await assert.rejects(runEphemeralCodex(params.dirPath, 'fail', cli), /failed after progress/);
  await assert.rejects(runEphemeralCodex(params.dirPath, 'x', cli + '-missing'), /找不到 Codex CLI/);
});

test('continueAntigravity saves pasted images, forwards -i flags, and restores thumbnails in unified reader', async (t) => {
  const { paths, params } = fixture(t);
  const { id } = params;
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  let receivedPaths = [];
  await continueAntigravity(
    { ...params, followUp: '看看截图', images: [{ name: 'shot.png', mimeType: 'image/png', dataUrl: tinyPng }] },
    paths,
    async (_dir, _prompt, _exe, imgPaths) => {
      receivedPaths = imgPaths || [];
      return '已看到截图内容';
    }
  );
  assert.equal(receivedPaths.length, 1);
  assert.equal(fs.existsSync(receivedPaths[0]), true);

  // Also verify runEphemeralCodex passes -i <path>
  const cli = path.join(params.dirPath, 'fake-codex-img');
  fs.writeFileSync(cli, `#!/usr/bin/env node
    const assert = require('node:assert/strict');
    const argv = process.argv.slice(2);
    assert.ok(argv.includes('-i'));
    console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'img-ok' } }));
    console.log(JSON.stringify({ type: 'turn.completed' }));
  `, { mode: 0o700 });
  assert.equal(await runEphemeralCodex(params.dirPath, 'check image', cli, receivedPaths), 'img-ok');

  const conv = readUnifiedConversation('antigravity', id, paths);
  const userMsg = conv.messages.find((m) => m.role === 'user' && m.text === '看看截图');
  assert.ok(userMsg);
  assert.equal(userMsg.images.length, 1);
  assert.ok(userMsg.images[0].dataUrl.startsWith('data:image/png;base64,'));
});
