import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPaths, normalizeDirPath } from './paths.mjs';

const LINKS_FILENAME = 'thread-links.json';
const AGY_MARKER_RE = /\\?<!--\s*cpb:agy=([a-zA-Z0-9_-]+)\s*-->/;
const LEGACY_HEADER_RE = /^以下是我此前在\s+Antigravity（反重力）\s*中围绕本项目进行的一段历史对话（标题：《([^》]+)》）/;

function getLinksFilePath(overrides = {}) {
  const paths = getDefaultPaths(overrides);
  return path.join(paths.bridgeStateDir, LINKS_FILENAME);
}

export function loadThreadLinks(overrides = {}) {
  const file = getLinksFilePath(overrides);
  if (!fs.existsSync(file)) {
    return { version: 1, byAgyId: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.byAgyId && typeof parsed.byAgyId === 'object') {
      // Resolve pre-existing duplicates in memory, retaining the most recent owner.
      const claimed = new Set();
      for (const entry of Object.values(parsed.byAgyId).sort((a,b) => b.updatedAtMs - a.updatedAtMs)) {
        const ids = [...new Set([entry.primaryCodexId, ...(entry.codexIds || [])].filter(Boolean))];
        entry.codexIds = ids.filter(id => !claimed.has(id));
        entry.primaryCodexId = entry.codexIds[0] || '';
        for (const id of entry.codexIds) claimed.add(id);
      }
      return { version: 1, byAgyId: parsed.byAgyId };
    }
  } catch {
    // ignore corrupt state file
  }
  return { version: 1, byAgyId: {} };
}

export function saveThreadLinks(store, overrides = {}) {
  const file = getLinksFilePath(overrides);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, byAgyId: store?.byAgyId || {} }, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

export function buildReverseCodexMap(store) {
  const map = new Map(); // codexId -> agyId
  for (const [agyId, entry] of Object.entries(store?.byAgyId || {})) {
    if (!entry) continue;
    const ids = Array.isArray(entry.codexIds) ? entry.codexIds : [];
    for (const cid of ids) {
      if (cid) map.set(String(cid), agyId);
    }
    if (entry.primaryCodexId) map.set(String(entry.primaryCodexId), agyId);
  }
  return map;
}

export function linkThreads({ agyId, codexId, title = '', dirPath = '', updatedAtMs = 0, makePrimary = true }, overrides = {}) {
  const safeAgy = String(agyId || '').trim();
  const safeCdx = String(codexId || '').trim();
  if (!safeAgy || !safeCdx) return null;

  const store = loadThreadLinks(overrides);
  const owner = buildReverseCodexMap(store).get(safeCdx);
  if (owner && owner !== safeAgy) throw new Error('该 Codex 对话已绑定其他反重力对话');
  const existing = store.byAgyId[safeAgy] || {
    agyId: safeAgy,
    title: '',
    dirPath: '',
    codexIds: [],
    primaryCodexId: '',
    updatedAtMs: 0,
  };
  const nextIds = Array.from(new Set([...(existing.codexIds || []), safeCdx]));
  const nextEntry = {
    agyId: safeAgy,
    title: String(title || existing.title || '').trim(),
    dirPath: normalizeDirPath(dirPath) || existing.dirPath || '',
    codexIds: nextIds,
    primaryCodexId: makePrimary ? safeCdx : existing.primaryCodexId || safeCdx,
    updatedAtMs: Math.max(Number(updatedAtMs || 0), Number(existing.updatedAtMs || 0), Date.now()),
  };
  store.byAgyId[safeAgy] = nextEntry;
  saveThreadLinks(store, overrides);
  return nextEntry;
}

export function extractLinkedAgyRefFromText(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const marker = s.match(AGY_MARKER_RE);
  if (marker && marker[1]) {
    return { agyId: marker[1], title: null };
  }
  const legacy = s.match(LEGACY_HEADER_RE);
  if (legacy && legacy[1]) {
    return { agyId: null, title: legacy[1].trim() };
  }
  return null;
}

export function resolveAgyIdForCodexThread(codexThread, agyConvs, store, rev = buildReverseCodexMap(store)) {
  if (rev.has(codexThread.id)) return rev.get(codexThread.id);

  const refs = [codexThread.rawFirstUserMessage, codexThread.rawTitle, codexThread.title, codexThread.preview]
    .map(extractLinkedAgyRefFromText).filter(Boolean);
  const marker = refs.find((ref) => ref.agyId);
  if (marker) return marker.agyId;

  // A title prefix or an ambiguous legacy title cannot identify a safe send target.
  const legacy = refs.find((ref) => ref.title);
  if (!legacy) return null;
  const matches = agyConvs.filter((a) =>
    a.dirPath === codexThread.dirPath && a.title.trim() === legacy.title);
  return matches.length === 1 ? matches[0].id : null;
}

/**
 * Strips internal cross-app handoff wrappers from Codex user messages when displaying
 * inside a unified single-conversation timeline.
 */
export function cleanBridgeUserMessage(rawText) {
  const text = String(rawText || '').replace(AGY_MARKER_RE, '').trim();
  if (!text) return { text: '', hidden: true };

  // Pattern 1: full handoff prompt with explicit follow-up block (ProseMirror may escape --- as \---)
  const followMarkers = [
    '【接下来的新问题 / 指令】\n',
    '【继续提问】\n',
    '[Next Question / Instruction]\n',
  ];
  const isBridgeHeader =
    LEGACY_HEADER_RE.test(text) ||
    text.startsWith('【同步自反重力的新增问答】') ||
    text.startsWith('以下是我此前在 Antigravity（反重力）');

  if (isBridgeHeader) {
    for (const m of followMarkers) {
      const idx = text.lastIndexOf(m);
      if (idx >= 0) {
        const cleanFollow = text.slice(idx + m.length).trim();
        return { text: cleanFollow, hidden: !cleanFollow };
      }
    }
    // Pure context handoff with no new user question
    return { text: '', hidden: true };
  }

  return { text, hidden: false };
}
