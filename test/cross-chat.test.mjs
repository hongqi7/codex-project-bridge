import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { pathToFileUri } from '../lib/paths.mjs';
import {
  buildContinuationPrompt,
  buildSmartCodexPayload,
  getProjectsChatStats,
  linkedTimeline,
  listProjectConversations,
  readAntigravityConversation,
  readCodexConversation,
  readUnifiedConversation,
} from '../lib/cross-chat.mjs';
import { cleanBridgeUserMessage } from '../lib/thread-links.mjs';

test('cross-chat reads Antigravity + Codex conversations read-only and builds continuation prompt', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-chat-'));
  const projDir = path.join(root, 'MyProject');
  const agySummariesDb = path.join(root, 'conversation_summaries.db');
  const agyBrainDir = path.join(root, 'brain');
  const codexStateDb = path.join(root, 'state_5.sqlite');
  const codexThreadDb = path.join(root, 'thread_history_1.sqlite');
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(path.join(agyBrainDir, 'agy-c1', '.system_generated', 'logs'), { recursive: true });

  // Seed Antigravity summary DB + transcript
  const adb = new DatabaseSync(agySummariesDb);
  adb.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT, step_count INTEGER,
      last_modified_time TEXT, workspace_uris TEXT, project_id TEXT, parent_conversation_id TEXT
    );
    CREATE TABLE conversations_fts (
      conversation_id TEXT, chunk_index INTEGER, user_body TEXT, agent_body TEXT
    );
  `);
  adb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    'agy-c1', '反重力架构讨论', '预览', 12, '2026-12-17T06:00:00Z',
    JSON.stringify([pathToFileUri(projDir)]), '', ''
  );
  adb.close();
  fs.writeFileSync(
    path.join(agyBrainDir, 'agy-c1', '.system_generated', 'logs', 'transcript.jsonl'),
    [
      JSON.stringify({ type: 'USER_INPUT', content: '<USER_REQUEST>先帮我查一下合同条款</USER_REQUEST>' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: '合同第 8 条约定了违约金比例为 20%。' }),
    ].join('\n'),
    'utf8'
  );

  // Seed Codex state + thread_history DB
  const sdb = new DatabaseSync(codexStateDb);
  sdb.exec(`
    CREATE TABLE project_roots (project_id TEXT, position INTEGER, path TEXT);
    CREATE TABLE threads (
      id TEXT PRIMARY KEY, title TEXT, first_user_message TEXT, preview TEXT,
      cwd TEXT, project_id TEXT, updated_at_ms INTEGER, updated_at INTEGER, rollout_path TEXT, archived INTEGER
    );
  `);
  sdb.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    'cdx-t1', 'Codex 代码审计', '请审计模块', '审计预览', projDir, null, 1797490000000, 1797490000, '', 0
  );
  sdb.close();

  const tdb = new DatabaseSync(codexThreadDb);
  tdb.exec(`
    CREATE TABLE thread_items (
      thread_id TEXT, turn_id TEXT, item_id TEXT, rollout_ordinal INTEGER,
      created_at_ms INTEGER, item_json TEXT, item_type TEXT
    );
  `);
  tdb.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'cdx-t1', 'turn-1', 'i1', 1, 1000,
    JSON.stringify({ type: 'userMessage', content: [{ type: 'text', text: '请审计 core/daemon.mjs 的权限校验' }] }),
    'userMessage'
  );
  tdb.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'cdx-t1', 'turn-1', 'i2', 2, 2000,
    JSON.stringify({ type: 'agentMessage', text: '权限校验已覆盖 rpcToken 与 rpcSessionId。' }),
    'agentMessage'
  );
  tdb.close();

  const overrides = { agySummariesDb, agyBrainDir, codexStateDb, codexThreadDb };
  try {
    const list = listProjectConversations(projDir, overrides);
    assert.equal(list.length, 2);
    assert.deepEqual(new Set(list.map((c) => c.source)), new Set(['antigravity', 'codex']));

    const agyConv = readAntigravityConversation('agy-c1', overrides);
    assert.equal(agyConv.messages.length, 2);
    assert.equal(agyConv.messages[0].text, '先帮我查一下合同条款');

    const cdxConv = readCodexConversation('cdx-t1', overrides);
    assert.equal(cdxConv.messages.length, 2);
    assert.ok(cdxConv.messages[1].text.includes('rpcToken'));

    const prompt = buildContinuationPrompt(agyConv, { targetApp: 'Codex' });
    assert.ok(prompt.includes('Antigravity（反重力）'));
    assert.ok(prompt.includes('违约金比例为 20%'));

    const followUpPrompt = buildContinuationPrompt(agyConv, {
      targetApp: 'Codex',
      followUp: '请按最新条款核算出精确的违约金数字。',
    });
    assert.ok(followUpPrompt.includes('【接下来的新问题 / 指令】'));
    assert.ok(followUpPrompt.includes('请按最新条款核算出精确的违约金数字。'));

    const statsMap = getProjectsChatStats([projDir], overrides);
    const stat = statsMap[projDir];
    assert.ok(stat);
    assert.equal(stat.agyCount, 1);
    assert.equal(stat.codexCount, 1);
    assert.equal(stat.totalCount, 2);
    assert.ok(stat.lastActiveMs >= 1797490000000);

    // transcript_full.jsonl overrides transcript.jsonl and merges consecutive assistant chunks
    fs.writeFileSync(
      path.join(agyBrainDir, 'agy-c1', '.system_generated', 'logs', 'transcript_full.jsonl'),
      [
        JSON.stringify({ type: 'USER_INPUT', content: '<USER_REQUEST>完整问题</USER_REQUEST>' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', content: '第一段答复' }),
        JSON.stringify({ type: 'PLANNER_RESPONSE', content: '第二段答复' }),
      ].join('\n'),
      'utf8'
    );
    const agyFull = readAntigravityConversation('agy-c1', overrides);
    assert.equal(agyFull.messages.length, 2);
    assert.equal(agyFull.messages[0].text, '完整问题');
    assert.ok(agyFull.messages[1].text.includes('第一段答复'));
    assert.ok(agyFull.messages[1].text.includes('第二段答复'));

    // Auto-fold a legacy continuation Codex thread back into agy-c1 (single unified row, clean timeline, resume in-place)
    const bridgeStateDir = path.join(root, 'bridge-state');
    const overrides2 = { ...overrides, bridgeStateDir };
    const sdb2 = new DatabaseSync(codexStateDb);
    sdb2.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      'cdx-cont-1',
      '以下是我此前在 Antigravity（反重力） 中围绕本项目进行的一段历史对话（标题：《反重力架构讨论》），请先吸收其中的背景、进展与结论：\n【用户】\n完整问题',
      '以下是我此前在 Antigravity（反重力） 中围绕本项目进行的一段历史对话（标题：《反重力架构讨论》）',
      '续聊',
      projDir,
      null,
      1797499000000,
      1797499000,
      '',
      0
    );
    sdb2.close();
    const tdb2 = new DatabaseSync(codexThreadDb);
    tdb2.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'cdx-cont-1', 'turn-1', 'ci1', 1, 3000,
      JSON.stringify({
        type: 'userMessage',
        content: [{
          type: 'text',
          text: '以下是我此前在 Antigravity（反重力） 中围绕本项目进行的一段历史对话（标题：《反重力架构讨论》），请先吸收其中的背景、进展与结论：\n\n---\n【接下来的新问题 / 指令】\n请直接输出最终结论',
        }],
      }),
      'userMessage'
    );
    tdb2.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'cdx-cont-1', 'turn-1', 'ci2', 2, 4000,
      JSON.stringify({ type: 'agentMessage', text: '最终结论：按 20% 计算即可。' }),
      'agentMessage'
    );
    tdb2.close();

    const mergedList = listProjectConversations(projDir, overrides2);
    // Still 2 rows total (agy-c1 merged + cdx-t1 standalone), NO duplicate cdx-cont-1 row!
    assert.equal(mergedList.length, 2);
    const mergedAgy = mergedList.find((c) => c.id === 'agy-c1');
    assert.equal(mergedAgy.linked, true);
    assert.equal(mergedAgy.primaryCodexId, 'cdx-cont-1');
    assert.equal(mergedAgy.updatedAtMs, 1797499000000);

    const unified = readUnifiedConversation('antigravity', 'agy-c1', overrides2);
    assert.equal(unified.linked, true);
    assert.equal(unified.messages.length, 4);
    assert.equal(unified.messages[2].text, '请直接输出最终结论');
    assert.equal(unified.messages[3].origin, 'codex');

    const remote = linkedTimeline('codex', 'cdx-cont-1', overrides2);
    assert.equal(remote[0].before, 'turn-1');
    assert.equal(remote[0].turns[0].question, '完整问题');
    const reverse = linkedTimeline('antigravity', 'agy-c1', overrides2);
    assert.equal(reverse[0].turns[0].question, '请直接输出最终结论');
    assert.equal(reverse[0].turns[0].answer, '最终结论：按 20% 计算即可。');
    assert.deepEqual(linkedTimeline('codex', 'cdx-t1', overrides2), []);

    const plan = buildSmartCodexPayload(unified, '下一条纯追问', overrides2);
    assert.equal(plan.mode, 'resume');
    assert.equal(plan.targetCodexId, 'cdx-cont-1');
    assert.equal(plan.prompt, '下一条纯追问');

    // Interleave a new exchange from each app after the first read. The two
    // native hosts must each see just the other side and keep their own anchors.
    const file = path.join(agyBrainDir,'agy-c1','.system_generated','logs','transcript_full.jsonl');
    fs.writeFileSync(file, [
      {type:'USER_INPUT', step_index:1, created_at:1, content:'A1'},
      {type:'PLANNER_RESPONSE', created_at:2, content:'answer A1'},
      {type:'USER_INPUT', step_index:3, created_at:5, content:'A2'},
      {type:'PLANNER_RESPONSE', created_at:6, content:'answer A2'},
    ].map(m=>JSON.stringify(m)).join('\n'));
    const next = new DatabaseSync(codexThreadDb);
    const insert = next.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?, ?, ?)');
    const add = (n, item) => insert.run('cdx-cont-1','turn-2','more'+n,n,n*1000,JSON.stringify(item),item.type);
    add(7, {type:'userMessage',content:[{type:'text',text:'# Files mentioned by the user:\n## private.png\n## My request:\nC2'}]});
    add(8, {type:'agentMessage',phase:'commentary',text:'checking'});
    assert.equal(linkedTimeline('antigravity','agy-c1',overrides2).flatMap(b=>b.turns).length,1);
    add(9, {type:'agentMessage',phase:'final_answer',text:'answer C2'});
    add(10,{type:'agentMessage',phase:'final_answer',text:'已记。'});
    next.close();
    fs.writeFileSync(path.join(overrides2.bridgeStateDir, 'preferences.json'), JSON.stringify({hideMemoryFeedback:true}));
    const mirror = source => linkedTimeline(source, source==='codex'?'cdx-cont-1':'agy-c1', overrides2)
      .map(b=>[b.before,b.turns[0].question,b.turns[0].answer]);
    assert.deepEqual(mirror('codex'),[['turn-1','A1','answer A1'],['turn-2','A2','answer A2']]);
    assert.deepEqual(mirror('antigravity'),[['3','请直接输出最终结论','最终结论：按 20% 计算即可。'],[null,'C2','answer C2']]);

    assert.equal(cleanBridgeUserMessage('普通问题').text, '普通问题');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
