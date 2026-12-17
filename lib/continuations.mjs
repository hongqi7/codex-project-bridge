import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { saveBridgeTurn } from './bridge-history.mjs';
import { buildContinuationPrompt, listAntigravityConversations, readUnifiedConversation } from './cross-chat.mjs';
import { normalizeDirPath } from './paths.mjs';
import { listUnifiedProjects } from './project-sync.mjs';

export function codexExecutable() {
  return [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/ChatGPT.app/Contents/Resources/codex',
    '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
    path.join(os.homedir(), '.local', 'bin', 'codex'),
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
  ].find((file) => fs.existsSync(file)) || 'codex';
}

// Pass the transcript on stdin, never via shell arguments or the desktop composer.
export function runEphemeralCodex(dirPath, prompt, executable = codexExecutable()) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['exec', '--ephemeral', '--skip-git-repo-check', '--json', '-'], {
      cwd: dirPath, timeout: 15 * 60_000,
    });
    let answer = '';
    let failure = '';
    let completed = false;
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-500); });
    child.on('error', (err) => reject(err.code === 'ENOENT'
      ? new Error('找不到 Codex CLI，请检查安装和项目目录') : err));
    const lines = createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') answer = event.item.text;
      if (event.type === 'turn.failed') failure = event.error?.message || 'Codex 执行失败';
      if (event.type === 'turn.completed') completed = true;
    });
    child.on('close', (code, signal) => {
      if (code === 0 && completed && !failure && answer?.trim()) resolve(answer.trim());
      else reject(new Error(failure || (signal ? 'Codex 运行超时或已中断' : stderr.trim() || 'Codex 未返回回复')));
    });
    child.stdin.on('error', (err) => {
      // The process may already be closing with a more useful CLI error.
      if (err.code !== 'EPIPE') {
        failure = err.message;
        child.kill();
      }
    });
    child.stdin.end(prompt);
  });
}

const pending = new Map();
export function pendingContinuation(id) {
  return pending.get(id) || null;
}

export async function continueAntigravity({ id, dirPath, followUp }, overrides = {}, run = runEphemeralCodex) {
  const dir = normalizeDirPath(dirPath);
  const question = String(followUp || '').trim();
  if (!question || !id) throw new Error('对话或问题为空');
  if (pending.has(id)) throw new Error('这条对话正在回复中');
  if (!listUnifiedProjects(overrides).some((p) => p.dirPath === dir) ||
      !listAntigravityConversations(dir, overrides, Infinity).some((c) => c.id === id)) {
    throw new Error('无法确认原对话所属项目，请刷新后重试');
  }
  const conv = readUnifiedConversation('antigravity', id, overrides);
  if (!conv || conv.primaryCodexId) throw new Error('对话绑定已变化，请重新打开原对话');
  pending.set(id, { text: question, baseMsgCount: conv.messages.length, startedAt: Date.now() });
  try {
    const prompt = buildContinuationPrompt(conv, { followUp: question, maxChars: 64000 });
    const answer = await run(dir, prompt);
    saveBridgeTurn({ agyId: id, agyCount: conv.agyMsgCount, question, answer }, overrides);
    return { ok: true };
  } finally {
    pending.delete(id);
  }
}
