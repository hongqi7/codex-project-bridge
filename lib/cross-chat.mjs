import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bridgeActivity, readBridgeTurns } from './bridge-history.mjs';
import { getDefaultPaths, normalizeDirPath } from './paths.mjs';
import {
  buildReverseCodexMap,
  cleanBridgeUserMessage,
  extractLinkedAgyRefFromText,
  linkThreads,
  loadThreadLinks,
  resolveAgyIdForCodexThread,
} from './thread-links.mjs';

function openReadOnlyDb(dbPath) {
  if (!dbPath || !fs.existsSync(dbPath)) return null;
  try {
    const db = new DatabaseSync(dbPath, { open: true, readOnly: true });
    db.exec('PRAGMA busy_timeout = 2000;');
    db.exec('PRAGMA query_only = ON;');
    return db;
  } catch {
    return null;
  }
}

function parseTimestampMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? Math.round(raw) : Math.round(raw * 1000);
  }
  if (typeof raw === 'string' && raw.trim()) {
    if (/^\d{10}(?:\d{3})?$/.test(raw.trim())) return parseTimestampMs(Number(raw));
    const t = Date.parse(raw);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

function dirMatches(candidatePath, targetDir) {
  const c = normalizeDirPath(candidatePath);
  const t = normalizeDirPath(targetDir);
  if (!c || !t) return false;
  return c === t || c.startsWith(`${t}/`);
}

function cleanUserText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const m = raw.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  return (m ? m[1] : raw).trim();
}

function summarizeTitle(raw, fallback = 'Untitled conversation') {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return fallback;
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
}

// ------------------------------------------------------------------ Antigravity conversations

export function listAntigravityConversations(dirPath, overrides = {}, limit = 60) {
  const target = normalizeDirPath(dirPath);
  if (!target) return [];
  return scanAntigravity((uri) => dirMatches(uri, target) ? target : '', overrides).slice(0, limit);
}

function scanAntigravity(projectFor, overrides) {
  const paths = getDefaultPaths(overrides);
  const activity = bridgeActivity(overrides);
  const db = openReadOnlyDb(paths.agySummariesDb);
  if (!db) return [];
  try {
    const rows = db.prepare(`
      SELECT conversation_id, title, preview, step_count, last_modified_time, workspace_uris, project_id, parent_conversation_id
      FROM conversation_summaries
      WHERE (parent_conversation_id IS NULL OR parent_conversation_id = '')
    `).all();
    const out = [];
    for (const r of rows) {
      let uris = [];
      if (r.workspace_uris) {
        try {
          const parsed = JSON.parse(r.workspace_uris);
          if (Array.isArray(parsed)) uris = parsed;
        } catch {
          if (typeof r.workspace_uris === 'string' && r.workspace_uris.startsWith('file://')) {
            uris = [r.workspace_uris];
          }
        }
      }
      const target = uris.map(projectFor).find(Boolean);
      if (!target) continue;
      out.push({
        id: r.conversation_id,
        source: 'antigravity',
        title: summarizeTitle(r.title || r.preview, '反重力对话'),
        preview: summarizeTitle(r.preview || '', ''),
        updatedAtMs: Math.max(parseTimestampMs(r.last_modified_time), activity.get(r.conversation_id) || 0),
        stepCount: Number(r.step_count || 0),
        dirPath: target,
      });
    }
    return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

function readAntigravityTranscriptFile(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return [];
  const messages = [];
  const lines = fs.readFileSync(transcriptPath, 'utf8').split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    const type = obj.type || '';
    if (type === 'USER_INPUT') {
      const text = cleanUserText(obj.content || obj.text || obj.message || obj.userMessage || '');
      if (text) messages.push({ role: 'user', text, tsMs: parseTimestampMs(obj.created_at) });
    } else if (type === 'PLANNER_RESPONSE' || type === 'ASSISTANT_MESSAGE' || type === 'MODEL_RESPONSE') {
      const text = String(obj.content || obj.text || obj.response || '').trim();
      if (!text) continue;
      const tsMs = parseTimestampMs(obj.created_at);
      // Merge consecutive assistant progress/final bubbles from the same turn cleanly
      if (messages.length && messages[messages.length - 1].role === 'assistant') {
        messages[messages.length - 1].text += `\n\n${text}`;
        if (tsMs) messages[messages.length - 1].tsMs = tsMs;
      } else {
        messages.push({ role: 'assistant', text, tsMs });
      }
    }
  }
  return messages;
}

export function readAntigravityConversation(conversationId, overrides = {}) {
  const paths = getDefaultPaths(overrides);
  const safeId = path.basename(String(conversationId || ''));
  if (!safeId) return null;

  let title = '';
  let updatedAtMs = 0;
  let ftsMessages = [];
  const db = openReadOnlyDb(paths.agySummariesDb);
  if (db) {
    try {
      const meta = db.prepare(
        'SELECT title, preview, last_modified_time FROM conversation_summaries WHERE conversation_id = ?'
      ).get(safeId);
      if (meta) {
        title = summarizeTitle(meta.title || meta.preview, '反重力对话');
        updatedAtMs = parseTimestampMs(meta.last_modified_time);
      }
      const chunks = db.prepare(`
        SELECT chunk_index, user_body, agent_body
        FROM conversations_fts
        WHERE conversation_id = ? AND chunk_index >= 0
        ORDER BY chunk_index ASC
      `).all(safeId);
      for (const c of chunks) {
        const u = String(c.user_body || '').trim();
        const a = String(c.agent_body || '').replace(/\n{3,}/g, '\n\n').trim();
        if (u) ftsMessages.push({ role: 'user', text: u });
        if (a) ftsMessages.push({ role: 'assistant', text: a });
      }
    } catch {
      // ignore FTS failures
    } finally {
      try { db.close(); } catch {}
    }
  }

  const logsDir = path.join(paths.agyBrainDir, safeId, '.system_generated', 'logs');
  const fullTranscript = path.join(logsDir, 'transcript_full.jsonl');
  const compactTranscript = path.join(logsDir, 'transcript.jsonl');
  const transcriptMessages = fs.existsSync(fullTranscript)
    ? readAntigravityTranscriptFile(fullTranscript)
    : readAntigravityTranscriptFile(compactTranscript);
  const messages = transcriptMessages.length ? transcriptMessages : ftsMessages;

  return {
    id: safeId,
    source: 'antigravity',
    title: title || '反重力对话',
    updatedAtMs,
    messages,
  };
}

// ------------------------------------------------------------------ Codex conversations

export function listCodexConversations(dirPath, overrides = {}, limit = 60) {
  const target = normalizeDirPath(dirPath);
  if (!target) return [];
  return scanCodex((cwd, roots) => dirMatches(cwd, target) || roots.includes(target) ? target : '', overrides)
    .filter((c) => c.dirPath).slice(0, limit);
}

function scanCodex(projectFor, overrides) {
  const paths = getDefaultPaths(overrides);
  const db = openReadOnlyDb(paths.codexStateDb);
  if (!db) return [];
  try {
    const roots = new Map();
    for (const r of db.prepare('SELECT project_id, path FROM project_roots').all()) {
      if (!roots.has(r.project_id)) roots.set(r.project_id, []);
      roots.get(r.project_id).push(normalizeDirPath(r.path));
    }
    const columns = new Set(db.prepare('PRAGMA table_info(threads)').all().map((c) => c.name));
    const rows = db.prepare(`
      SELECT id, title, first_user_message, preview, cwd, project_id, updated_at_ms, updated_at, rollout_path, archived,
             ${columns.has('is_pinned') ? 'is_pinned' : '0'} AS pinned,
             ${columns.has('attached_thread_parent_id') ? 'attached_thread_parent_id' : 'NULL'} AS parent_id
      FROM threads
      WHERE length(trim(COALESCE(NULLIF(title, ''), NULLIF(first_user_message, ''), preview, ''))) > 0
      ORDER BY COALESCE(updated_at_ms, updated_at * 1000) DESC
      LIMIT 400
    `).all();
    const out = [];
    for (const r of rows) {
      const target = projectFor(r.cwd, roots.get(r.project_id) || []);
      out.push({
        id: r.id,
        source: 'codex',
        title: summarizeTitle(r.title || r.first_user_message || r.preview, 'Codex 对话'),
        rawTitle: String(r.title || ''),
        rawFirstUserMessage: String(r.first_user_message || ''),
        preview: summarizeTitle(r.preview || r.first_user_message || '', ''),
        updatedAtMs: parseTimestampMs(r.updated_at_ms || r.updated_at),
        archived: Boolean(r.archived),
        pinned: Boolean(r.pinned),
        parentId: r.parent_id,
        rolloutPath: r.rollout_path || '',
        dirPath: target,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

function extractCodexTextFromItem(itemType, itemJson) {
  let obj;
  try {
    obj = typeof itemJson === 'string' ? JSON.parse(itemJson) : itemJson;
  } catch {
    return '';
  }
  if (!obj || typeof obj !== 'object') return '';
  if (itemType === 'userMessage') {
    if (Array.isArray(obj.content)) {
      return obj.content
        .filter((c) => c && (c.type === 'text' || c.type === 'input_text') && typeof c.text === 'string')
        .map((c) => c.text.trim())
        .filter(Boolean)
        .join('\n\n');
    }
    return String(obj.text || '').trim();
  }
  if (itemType === 'agentMessage') {
    if (typeof obj.text === 'string' && obj.text.trim()) return obj.text.trim();
    if (Array.isArray(obj.content)) {
      return obj.content
        .filter((c) => c && typeof c.text === 'string')
        .map((c) => c.text.trim())
        .filter(Boolean)
        .join('\n\n');
    }
  }
  return '';
}

function readCodexRolloutFallback(rolloutPath) {
  if (!rolloutPath) return [];
  let actual = rolloutPath;
  if (!fs.existsSync(actual) && fs.existsSync(`${actual}.zst`)) actual = `${actual}.zst`;
  if (!fs.existsSync(actual)) return [];
  let raw = '';
  try {
    if (actual.endsWith('.zst')) {
      raw = execFileSync('zstd', ['-dc', actual], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    } else {
      raw = fs.readFileSync(actual, 'utf8');
    }
  } catch {
    return [];
  }
  const messages = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    if (rec.type === 'event_msg' && rec.payload?.type === 'item_completed') {
      const item = rec.payload.item;
      if (item?.type === 'UserMessage' || item?.type === 'userMessage') {
        const text = extractCodexTextFromItem('userMessage', item);
        if (text) messages.push({ role: 'user', text });
      } else if (item?.type === 'AgentMessage' || item?.type === 'agentMessage') {
        const text = extractCodexTextFromItem('agentMessage', item);
        if (text) messages.push({ role: 'assistant', text });
      }
    } else if (rec.type === 'response_item' && rec.payload?.type === 'message') {
      const role = rec.payload.role;
      if (role !== 'user' && role !== 'assistant') continue;
      const content = Array.isArray(rec.payload.content) ? rec.payload.content : [];
      const text = content
        .filter((c) => c && (c.type === 'input_text' || c.type === 'output_text' || c.type === 'text') && typeof c.text === 'string')
        .map((c) => c.text.trim())
        .filter(Boolean)
        .join('\n\n');
      if (text) messages.push({ role, text });
    }
  }
  return messages;
}

export function readCodexConversation(threadId, overrides = {}) {
  const paths = getDefaultPaths(overrides);
  const safeId = String(threadId || '').trim();
  if (!safeId) return null;

  let title = '';
  let updatedAtMs = 0;
  let rolloutPath = '';
  const stDb = openReadOnlyDb(paths.codexStateDb);
  if (stDb) {
    try {
      const meta = stDb.prepare(
        'SELECT title, first_user_message, preview, updated_at_ms, updated_at, rollout_path FROM threads WHERE id = ?'
      ).get(safeId);
      if (meta) {
        title = summarizeTitle(meta.title || meta.first_user_message || meta.preview, 'Codex 对话');
        updatedAtMs = parseTimestampMs(meta.updated_at_ms || meta.updated_at);
        rolloutPath = meta.rollout_path || '';
      }
    } catch {
      // ignore
    } finally {
      try { stDb.close(); } catch {}
    }
  }

  let messages = [];
  const thDb = openReadOnlyDb(paths.codexThreadDb);
  if (thDb) {
    try {
      const rows = thDb.prepare(`
        SELECT item_type, item_json
        FROM thread_items
        WHERE thread_id = ? AND item_type IN ('userMessage', 'agentMessage')
        ORDER BY rollout_ordinal ASC, created_at_ms ASC
      `).all(safeId);
      for (const r of rows) {
        const text = extractCodexTextFromItem(r.item_type, r.item_json);
        if (!text) continue;
        messages.push({
          role: r.item_type === 'userMessage' ? 'user' : 'assistant',
          text,
        });
      }
    } catch {
      // ignore
    } finally {
      try { thDb.close(); } catch {}
    }
  }

  if (!messages.length && rolloutPath) {
    messages = readCodexRolloutFallback(rolloutPath);
  }

  return {
    id: safeId,
    source: 'codex',
    title: title || 'Codex 对话',
    updatedAtMs,
    messages,
  };
}

// ------------------------------------------------------------------ Unified helpers

export function getProjectsChatStats(dirPaths, overrides = {}) {
  const paths = getDefaultPaths(overrides);
  const normDirs = (dirPaths || []).map((d) => normalizeDirPath(d)).filter(Boolean);
  const stats = {};
  for (const d of normDirs) {
    stats[d] = { agyCount: 0, codexCount: 0, totalCount: 0, lastActiveMs: 0 };
  }
  if (!normDirs.length) return stats;

  const activity = bridgeActivity(overrides);
  // 1. Antigravity summaries
  const agyDb = openReadOnlyDb(paths.agySummariesDb);
  if (agyDb) {
    try {
      const rows = agyDb.prepare(`
        SELECT conversation_id, workspace_uris, last_modified_time
        FROM conversation_summaries
        WHERE (parent_conversation_id IS NULL OR parent_conversation_id = '')
      `).all();
      for (const r of rows) {
        let uris = [];
        try {
          const parsed = JSON.parse(r.workspace_uris || '[]');
          if (Array.isArray(parsed)) uris = parsed;
        } catch {}
        if (!uris.length) continue;
        const ts = Math.max(parseTimestampMs(r.last_modified_time), activity.get(r.conversation_id) || 0);
        for (const d of normDirs) {
          if (uris.some((u) => dirMatches(u, d))) {
            stats[d].agyCount += 1;
            stats[d].totalCount += 1;
            if (ts > stats[d].lastActiveMs) stats[d].lastActiveMs = ts;
          }
        }
      }
    } catch {} finally {
      try { agyDb.close(); } catch {}
    }
  }

  // 2. Codex threads (exclude linked continuation clones from inflating totalCount, still update lastActiveMs)
  const linkStore = loadThreadLinks(overrides);
  const revCodexMap = buildReverseCodexMap(linkStore);
  const cdxDb = openReadOnlyDb(paths.codexStateDb);
  if (cdxDb) {
    try {
      const projMap = new Map();
      for (const pr of cdxDb.prepare('SELECT project_id, path FROM project_roots').all()) {
        projMap.set(pr.project_id, normalizeDirPath(pr.path));
      }
      const rows = cdxDb.prepare(`
        SELECT id, title, first_user_message, cwd, project_id, updated_at_ms, updated_at
        FROM threads
        WHERE length(trim(COALESCE(title, first_user_message, preview, ''))) > 0
      `).all();
      for (const r of rows) {
        const ts = parseTimestampMs(r.updated_at_ms || r.updated_at);
        const pRoot = r.project_id ? projMap.get(r.project_id) : '';
        const isLinkedClone =
          revCodexMap.has(String(r.id)) ||
          Boolean(extractLinkedAgyRefFromText(r.first_user_message) || extractLinkedAgyRefFromText(r.title));
        for (const d of normDirs) {
          if (dirMatches(r.cwd, d) || (pRoot && pRoot === d)) {
            if (!isLinkedClone) {
              stats[d].codexCount += 1;
              stats[d].totalCount += 1;
            }
            if (ts > stats[d].lastActiveMs) stats[d].lastActiveMs = ts;
          }
        }
      }
    } catch {} finally {
      try { cdxDb.close(); } catch {}
    }
  }
  return stats;
}

export function listProjectConversations(dirPath, overrides = {}, limit = 80) {
  // Match against the whole project before paging. An older parent or a second
  // conversation with the same title may be outside the visible recent rows.
  const agy = listAntigravityConversations(dirPath, overrides, Infinity);
  const codex = listCodexConversations(dirPath, overrides, limit);
  return mergeConversations(agy, codex, loadThreadLinks(overrides), overrides, true).slice(0, limit);
}

function mergeConversations(agy, codex, linkStore, overrides, persist) {
  const agyById = new Map(agy.map((a) => [a.id, { ...a, linked: false, linkedCodexIds: [], primaryCodexId: '' }]));
  const foldedCodexIds = new Set();
  const reverse = buildReverseCodexMap(linkStore);

  // Discover legacy bindings newest first. Never replace a saved primary on refresh.
  for (const c of codex) {
    const matchedAgyId = resolveAgyIdForCodexThread(c, agy, linkStore, reverse);
    if (!matchedAgyId || !agyById.has(matchedAgyId)) continue;
    foldedCodexIds.add(c.id);
    const parent = agyById.get(matchedAgyId);
    parent.linked = true;
    if (!parent.linkedCodexIds.includes(c.id)) parent.linkedCodexIds.push(c.id);
    parent.primaryCodexId ||= c.id;
    if ((c.updatedAtMs || 0) > (parent.updatedAtMs || 0)) {
      parent.updatedAtMs = c.updatedAtMs;
    }
    // Persist newly auto-discovered links so both apps share one consistent binding map
    const existing = linkStore.byAgyId[matchedAgyId];
    if (persist && !existing?.codexIds?.includes(c.id)) {
      try {
        const updated = linkThreads(
          {
            agyId: matchedAgyId,
            codexId: c.id,
            title: parent.title,
            dirPath: parent.dirPath,
            updatedAtMs: c.updatedAtMs,
            makePrimary: false,
          },
          overrides
        );
        if (updated) linkStore.byAgyId[matchedAgyId] = updated;
      } catch {}
    }
  }

  // Also reflect persisted links even if linked Codex thread wasn't in the recent slice
  for (const parent of agyById.values()) {
    const entry = linkStore.byAgyId[parent.id];
    if (entry?.primaryCodexId) {
      parent.linked = true;
      parent.primaryCodexId = entry.primaryCodexId;
      parent.linkedCodexIds = Array.from(new Set([...parent.linkedCodexIds, ...(entry.codexIds || []), entry.primaryCodexId]));
    }
  }

  const standaloneCodex = codex
    .filter((c) => !foldedCodexIds.has(c.id))
    .map((c) => ({
      ...c,
      linked: false,
      linkedCodexIds: [],
      primaryCodexId: c.id,
    }));

  return [...agyById.values(), ...standaloneCodex]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

// Scan each database once for the sidebar, even with many nested projects.
// Native chats outside projects participate in ordering but keep their own UI.
export function listRecentConversations(projects, overrides = {}, pendingAt = () => 0, limit = 20) {
  const names = new Map(projects.map((p) => [normalizeDirPath(p.dirPath), p.name]));
  function projectFor(raw) {
    let dir = normalizeDirPath(raw);
    while (dir) {
      if (names.has(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return '';
  }
  const agy = scanAntigravity(projectFor, overrides);
  for (const c of agy) c.updatedAtMs = Math.max(c.updatedAtMs, pendingAt(c.id) || 0);
  const codex = scanCodex((cwd, roots) => roots.find((root) => names.has(root)) || projectFor(cwd), overrides);
  const excluded = new Set(codex.filter((c) => c.archived || c.pinned || c.parentId).map((c) => c.id));
  const active = codex.filter((c) => !excluded.has(c.id));
  const merged = mergeConversations(agy, active, loadThreadLinks(overrides), overrides, false);
  const conversations = merged
    .filter((c) => c.updatedAtMs > 0 && !excluded.has(c.primaryCodexId))
    .slice(0, limit)
    .filter((c) => c.dirPath)
    .map(({ id, source, title, updatedAtMs, dirPath, primaryCodexId, linkedCodexIds }) => ({
      id, source, title, updatedAtMs, dirPath, projectName: names.get(dirPath), primaryCodexId, linkedCodexIds,
    }));
  const nativeTimes = Object.fromEntries(active.slice(0, 100).map((c) => [c.id, c.updatedAtMs]));
  return { conversations, nativeTimes };
}

export function readUnifiedConversation(source, id, overrides = {}) {
  const linkStore = loadThreadLinks(overrides);
  const rev = buildReverseCodexMap(linkStore);

  let resolvedSource = source;
  let resolvedId = String(id || '').trim();
  if (resolvedSource === 'codex' && rev.has(resolvedId)) {
    resolvedSource = 'antigravity';
    resolvedId = rev.get(resolvedId);
  }

  if (resolvedSource === 'codex') {
    const conv = readCodexConversation(resolvedId, overrides);
    if (!conv) return null;
    return {
      ...conv,
      linked: false,
      primaryCodexId: conv.id,
      linkedCodexIds: [conv.id],
      agyMsgCount: 0,
      lastSyncedAgyCount: 0,
      messages: (conv.messages || []).map((m) => ({ ...m, origin: 'codex' })),
    };
  }

  const agyConv = readAntigravityConversation(resolvedId, overrides);
  if (!agyConv) return null;
  const agyMsgs = (agyConv.messages || []).map((m) => ({ ...m, origin: 'antigravity' }));
  const entry = linkStore.byAgyId[resolvedId] || null;
  const linkedCodexIds = entry
    ? Array.from(new Set([...(entry.codexIds || []), ...(entry.primaryCodexId ? [entry.primaryCodexId] : [])]))
    : [];

  let latestMs = agyConv.updatedAtMs || 0;
  let primaryCodexId = entry?.primaryCodexId || '';
  const linkedConvs = [];
  for (const cid of linkedCodexIds) {
    const c = readCodexConversation(cid, overrides);
    if (!c) continue;
    linkedConvs.push(c);
    if ((c.updatedAtMs || 0) > latestMs) latestMs = c.updatedAtMs;
  }
  // Sort linked Codex threads oldest -> newest so turns read naturally in order
  linkedConvs.sort((a, b) => (a.updatedAtMs || 0) - (b.updatedAtMs || 0));
  if (!primaryCodexId && linkedConvs.length) {
    primaryCodexId = linkedConvs[linkedConvs.length - 1].id;
  }

  // Insert each local exchange after the Antigravity messages visible at send time.
  const mergedMessages = [];
  let cursor = 0;
  for (const turn of readBridgeTurns(resolvedId, overrides)) {
    const end = Math.max(cursor, Math.min(agyMsgs.length, turn.agy_count));
    mergedMessages.push(...agyMsgs.slice(cursor, end));
    cursor = end;
    mergedMessages.push(
      { role: 'user', text: turn.question, origin: 'codex' },
      { role: 'assistant', text: turn.answer, origin: 'codex' }
    );
    latestMs = Math.max(latestMs, turn.completed_ms);
  }
  mergedMessages.push(...agyMsgs.slice(cursor));
  for (const c of linkedConvs) {
    for (const m of c.messages || []) {
      if (m.role === 'user') {
        const cleaned = cleanBridgeUserMessage(m.text);
        if (cleaned.hidden || !cleaned.text) continue;
        mergedMessages.push({ role: 'user', text: cleaned.text, origin: 'codex' });
      } else {
        mergedMessages.push({ role: 'assistant', text: m.text, origin: 'codex' });
      }
    }
  }

  return {
    id: agyConv.id,
    source: 'antigravity',
    title: agyConv.title,
    updatedAtMs: latestMs,
    linked: linkedCodexIds.length > 0,
    primaryCodexId,
    linkedCodexIds,
    agyMsgCount: agyMsgs.length,
    lastSyncedAgyCount: entry?.lastSyncedAgyCount || 0,
    messages: mergedMessages,
  };
}

export function buildContinuationPrompt(conv, { maxChars = 10000, targetApp = 'Codex', followUp = '', agyId = '' } = {}) {
  if (!conv) return '';
  const srcLabel = conv.source === 'antigravity' ? 'Antigravity（反重力）' : 'Codex';
  const marker = agyId ? `\n<!-- cpb:agy=${agyId} -->` : '';
  const header = [
    `以下是我此前在 ${srcLabel} 中围绕本项目进行的一段历史对话（标题：《${conv.title}》），请先吸收其中的背景、进展与结论：`,
    '',
  ].join('\n');

  const cleanFollowUp = String(followUp || '').trim();
  const tailInstruction = cleanFollowUp
    ? `\n\n---\n【接下来的新问题 / 指令】\n${cleanFollowUp}${marker}`
    : `\n\n---\n请先用 2–3 句话确认你已接住上面的上下文，随后我在 ${targetApp} 中接着往下推进。${marker}`;

  const msgs = Array.isArray(conv.messages) ? conv.messages : [];
  if (!msgs.length) {
    return `${header}（该对话暂无可提取的正文记录，请结合本项目 AGENTS.md 与最新文件继续。）${tailInstruction}`;
  }

  const formatted = msgs.map((m) => {
    const tag = m.role === 'user' ? '【用户】' : '【助手】';
    const body = m.text.length > 3500 ? `${m.text.slice(0, 3500)}\n…（单条过长已节选）` : m.text;
    return `${tag}\n${body}`;
  });

  const budget = Math.max(1500, maxChars - header.length - tailInstruction.length - 80);
  const full = formatted.join('\n\n');
  if (full.length <= budget) {
    return `${header}${full}${tailInstruction}`;
  }

  const head = formatted[0];
  const tail = [];
  let used = head.length + 60;
  for (let i = formatted.length - 1; i >= 1; i--) {
    const chunk = formatted[i];
    if (used + chunk.length + 2 > budget) break;
    tail.unshift(chunk);
    used += chunk.length + 2;
  }
  const omitted = formatted.length - 1 - tail.length;
  const middle = omitted > 0 ? `\n\n…（中间省略 ${omitted} 条历史消息）…\n\n` : '\n\n';
  return `${header}${head}${middle}${tail.join('\n\n')}${tailInstruction}`;
}

export function buildSmartCodexPayload(conv, followUp = '', overrides = {}) {
  const cleanFollowUp = String(followUp || '').trim();
  if (!conv) throw new Error('找不到原对话');

  if (conv.primaryCodexId) {
    // Existing Codex thread or already-linked Antigravity conversation -> resume IN-PLACE!
    let prompt = cleanFollowUp;
    if (conv.source === 'antigravity') {
      const linkStore = loadThreadLinks(overrides);
      const entry = linkStore.byAgyId[conv.id];
      const agyOnly = (conv.messages || []).filter((m) => m.origin === 'antigravity');
      const syncedCount = entry?.lastSyncedAgyCount || 0;
      // Only prepend new Antigravity turns added AFTER the last sync (if syncedCount > 0 and grew)
      if (syncedCount > 0 && agyOnly.length > syncedCount) {
        const delta = agyOnly.slice(syncedCount).map((m) => {
          const tag = m.role === 'user' ? '【用户】' : '【反重力】';
          const body = m.text.length > 2200 ? `${m.text.slice(0, 2200)}\n…` : m.text;
          return `${tag}\n${body}`;
        });
        prompt = `【同步自反重力的新增问答】\n${delta.join('\n\n')}\n\n---\n【继续提问】\n${cleanFollowUp}`;
      }
    }
    return {
      mode: 'resume',
      targetCodexId: conv.primaryCodexId,
      agyId: conv.source === 'antigravity' ? conv.id : '',
      agyMsgCount: conv.agyMsgCount || 0,
      prompt: prompt || cleanFollowUp,
    };
  }

  if (conv.source !== 'antigravity' || !conv.id || conv.linked) throw new Error('缺少原对话 ID');
  return { mode: 'in_place', agyId: conv.id, targetCodexId: '', prompt: cleanFollowUp };
}
