import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { saveBridgeTurn } from './bridge-history.mjs';
import { buildContinuationPrompt, listAntigravityConversations, readUnifiedConversation } from './cross-chat.mjs';
import { getDefaultPaths, normalizeDirPath } from './paths.mjs';
import { listUnifiedProjects } from './project-sync.mjs';

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
};

const MAX_IMAGES_PER_TURN = 8;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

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

export function saveContinuationImages(rawImages, overrides = {}) {
  if (!Array.isArray(rawImages) || !rawImages.length) return [];
  const attachDir = path.join(getDefaultPaths(overrides).bridgeStateDir, 'continuations', 'attachments');
  fs.mkdirSync(attachDir, { recursive: true, mode: 0o700 });
  const saved = [];
  for (const item of rawImages.slice(0, MAX_IMAGES_PER_TURN)) {
    if (!item || typeof item !== 'object') continue;
    const dataUrl = String(item.dataUrl || '');
    const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m) continue;
    const mimeType = m[1].toLowerCase();
    const ext = MIME_TO_EXT[mimeType] || '.png';
    const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) continue;
    const baseName = String(item.name || `paste-${saved.length + 1}${ext}`)
      .replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_')
      .slice(0, 60);
    const fileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    const absPath = path.join(attachDir, fileName);
    fs.writeFileSync(absPath, buf, { mode: 0o600 });
    saved.push({ name: baseName, path: absPath, mimeType });
  }
  return saved;
}

// Pass the transcript on stdin, never via shell arguments or the desktop composer.
export function runEphemeralCodex(dirPath, prompt, executable = codexExecutable(), imagePaths = []) {
  return new Promise((resolve, reject) => {
    const args = ['exec', '--ephemeral', '--skip-git-repo-check', '--json'];
    for (const imgPath of Array.isArray(imagePaths) ? imagePaths : []) {
      if (imgPath && fs.existsSync(imgPath)) {
        args.push('-i', imgPath);
      }
    }
    // The variadic -i consumes a trailing dash. Terminate options before stdin.
    if (args.includes('-i')) args.push('--');
    args.push('-');
    const child = spawn(executable, args, {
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

export async function continueAntigravity({ id, dirPath, followUp, images = [] }, overrides = {}, run = runEphemeralCodex) {
  const dir = normalizeDirPath(dirPath);
  const rawQuestion = String(followUp || '').trim();
  const hasImages = Array.isArray(images) && images.length > 0;
  if ((!rawQuestion && !hasImages) || !id) throw new Error('对话或问题为空');
  if (pending.has(id)) throw new Error('这条对话正在回复中');
  if (!listUnifiedProjects(overrides).some((p) => p.dirPath === dir) ||
      !listAntigravityConversations(dir, overrides, Infinity).some((c) => c.id === id)) {
    throw new Error('无法确认原对话所属项目，请刷新后重试');
  }
  const conv = readUnifiedConversation('antigravity', id, overrides);
  if (!conv || conv.primaryCodexId) throw new Error('对话绑定已变化，请重新打开原对话');

  const savedImages = saveContinuationImages(images, overrides);
  const question = rawQuestion || '请查看我附上的图片并结合上下文回复。';
  pending.set(id, {
    text: question,
    baseMsgCount: conv.messages.length,
    startedAt: Date.now(),
    imageCount: savedImages.length,
  });
  try {
    const prompt = buildContinuationPrompt(conv, { followUp: question, maxChars: 64000 });
    const imagePaths = savedImages.map((img) => img.path);
    const answer = imagePaths.length
      ? await run(dir, prompt, undefined, imagePaths)
      : await run(dir, prompt);
    saveBridgeTurn({
      agyId: id,
      agyCount: conv.agyMsgCount,
      question,
      answer,
      attachments: savedImages,
    }, overrides);
    return { ok: true };
  } finally {
    pending.delete(id);
  }
}
