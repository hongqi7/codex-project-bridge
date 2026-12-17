import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPaths, normalizeDirPath } from './paths.mjs';

const LINKS_FILENAME = 'thread-links.json';
const AGY_MARKER_RE = /<!--\s*cpb:agy=([a-zA-Z0-9_-]{8,})\s*-->/;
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

export function linkThreads({ agyId, codexId, title = '', dirPath = '', syncedAgyCount = null, updatedAtMs = 0 }, overrides = {}) {
  const safeAgy = String(agyId || '').trim();
  const safeCdx = String(codexId || '').trim();
  if (!safeAgy || !safeCdx) return null;

  const store = loadThreadLinks(overrides);
  const existing = store.byAgyId[safeAgy] || {
    agyId: safeAgy,
    title: '',
    dirPath: '',
    codexIds: [],
    primaryCodexId: '',
    lastSyncedAgyCount: 0,
    updatedAtMs: 0,
  };
  const nextIds = Array.from(new Set([...(existing.codexIds || []), safeCdx]));
  const nextEntry = {
    agyId: safeAgy,
    title: String(title || existing.title || '').trim(),
    dirPath: normalizeDirPath(dirPath) || existing.dirPath || '',
    codexIds: nextIds,
    primaryCodexId: safeCdx,
    lastSyncedAgyCount:
      typeof syncedAgyCount === 'number' && Number.isFinite(syncedAgyCount)
        ? Math.max(0, Math.floor(syncedAgyCount))
        : existing.lastSyncedAgyCount || 0,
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

export function resolveAgyIdForCodexThread(codexThread, agyConvs, store) {
  const rev = buildReverseCodexMap(store);
  if (rev.has(codexThread.id)) return rev.get(codexThread.id);

  const probeTexts = [codexThread.rawTitle, codexThread.rawFirstUserMessage, codexThread.title, codexThread.preview];
  for (const txt of probeTexts) {
    const ref = extractLinkedAgyRefFromText(txt);
    if (!ref) continue;
    if (ref.agyId) {
      if (!agyConvs.length || agyConvs.some((a) => a.id === ref.agyId)) return ref.agyId;
    }
    if (ref.title) {
      const exact = agyConvs.find((a) => a.title.trim() === ref.title);
      if (exact) return exact.id;
      const prefix = agyConvs.find((a) => a.title.trim().startsWith(ref.title) || ref.title.startsWith(a.title.trim()));
      if (prefix) return prefix.id;
    }
  }
  return null;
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
