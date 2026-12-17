#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildContinuationPrompt,
  buildSmartCodexPayload,
  getProjectsChatStats,
  listProjectConversations,
  listRecentConversations,
  linkedTimeline,
  readUnifiedConversation,
} from '../lib/cross-chat.mjs';
import { continueAntigravity, pendingContinuation } from '../lib/continuations.mjs';
import { startMacCodexBootstrap, defaultPort, runningPort } from '../lib/mac-bootstrap.mjs';
import { setSidebarState } from '../lib/sidebar-state.mjs';
import { createHash } from 'node:crypto';
import { acquireDaemonLock, injectScript } from '../lib/daemon-runtime.mjs';
import { preferences } from '../lib/preferences.mjs';
import { openPathInOS, pickFilesMacOS, pickFolderMacOS, revealInFinder } from '../lib/macos-picker.mjs';
import { getDefaultPaths, normalizeDirPath } from '../lib/paths.mjs';
import {
  addReferenceFiles,
  readProjectContext,
  removeReferenceFile,
  saveProjectInstructions,
} from '../lib/project-context.mjs';
import { listUnifiedProjects, syncProjects, isSyncableDir } from '../lib/project-sync.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_INJECT_PATH = path.join(__dirname, 'client-inject.js');

let CDP_PORT = runningPort();
const SYNC_INTERVAL_MS = Number(process.env.CODEX_BRIDGE_SYNC_MS || 30000);
const POLL_INTERVAL_MS = 2500;
const PATHS = getDefaultPaths();
const PID_FILE = path.join(PATHS.bridgeStateDir, 'daemon.pid');
const LOG_FILE = path.join(PATHS.bridgeStateDir, 'daemon.log');

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}`;
  try {
    fs.mkdirSync(PATHS.bridgeStateDir, { recursive: true });
    if (fs.statSync(LOG_FILE, { throwIfNoEntry:false })?.size > 2 * 1024 * 1024)
      fs.renameSync(LOG_FILE, LOG_FILE + '.1');
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch {}
}

// ------------------------------------------------------------------ RPC Handler

let lastSyncSummary = null;

function safeSync(reason = 'timer', options) {
  try {
    const res = syncProjects({}, options);
    lastSyncSummary = res;
    if (res.addedToCodex.length || res.addedToAntigravity.length || res.trustedAdded.length) {
      log(
        `[sync:${reason}] +codex=${res.addedToCodex.length} +agy=${res.addedToAntigravity.length} +trusted=${res.trustedAdded.length} total=${res.totalUnified}`
      );
    }
    return res;
  } catch (err) {
    log(`[sync:${reason}] error: ${err.message}`);
    return { error: err.message, addedToCodex: [], addedToAntigravity: [] };
  }
}

function readProjectScheduledTasks(dirPath) {
  const norm = normalizeDirPath(dirPath);
  if (!norm) return [];
  const p = path.join(norm, '.anti-claude', 'scheduled-tasks.json');
  if (!fs.existsSync(p)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.tasks)) return data.tasks;
  } catch {}
  return [];
}

async function handleRpc(action, params = {}) {
  switch (action) {
    case 'listProjects': {
      const projects = listUnifiedProjects();
      const statsMap = getProjectsChatStats(projects.map((p) => p.dirPath));
      const enriched = projects.map((p) => {
        const st = statsMap[p.dirPath] || { agyCount: 0, codexCount: 0, totalCount: 0, lastActiveMs: 0 };
        let dirMtimeMs = 0;
        try {
          if (p.exists) dirMtimeMs = Math.round(fs.statSync(p.dirPath).mtimeMs);
        } catch {}
        return {
          ...p,
          chatCount: st.totalCount,
          agyChatCount: st.agyCount,
          codexChatCount: st.codexCount,
          lastActiveMs: st.lastActiveMs || dirMtimeMs,
        };
      });
      return {
        projects: enriched,
        lastSync: lastSyncSummary,
      };
    }
    case 'syncNow':
      return safeSync('manual');
    case 'readContext': {
      const ctx = readProjectContext(params.dirPath);
      return { ...ctx, scheduledTasks: readProjectScheduledTasks(params.dirPath) };
    }
    case 'saveInstructions': {
      const ctx = saveProjectInstructions(params.dirPath, params.prose, params.expectedRaw);
      return { ...ctx, scheduledTasks: readProjectScheduledTasks(params.dirPath) };
    }
    case 'pickAndAddFiles': {
      const files = await pickFilesMacOS();
      if (!files.length) {
        const ctx = readProjectContext(params.dirPath);
        return { added: [], context: { ...ctx, scheduledTasks: readProjectScheduledTasks(params.dirPath) } };
      }
      const res = addReferenceFiles(params.dirPath, files);
      return { ...res, context: { ...res.context, scheduledTasks: readProjectScheduledTasks(params.dirPath) } };
    }
    case 'removeFile': {
      const ctx = removeReferenceFile(params.dirPath, params.fileName);
      return { ...ctx, scheduledTasks: readProjectScheduledTasks(params.dirPath) };
    }
    case 'revealPath':
      return { ok: await revealInFinder(params.targetPath) };
    case 'openPath':
      return { ok: await openPathInOS(params.targetPath) };
    case 'setSidebarState':
      return setSidebarState(params, PATHS);
    case 'listRecentConversations':
      return listRecentConversations(listUnifiedProjects(), PATHS, (id) => pendingContinuation(id)?.startedAt,
        undefined, params.threadId);
    case 'listConversations':
      return { conversations: listProjectConversations(params.dirPath) };
    case 'linkedTimeline':
      return linkedTimeline('codex', params.id);
    case 'readConversation': {
      const conv = readUnifiedConversation(params.source, params.id);
      if (!conv) throw new Error('Conversation not found');
      const pending = conv.source === 'antigravity' ? pendingContinuation(conv.id) : null;
      const revision = createHash('sha256').update(JSON.stringify([conv, pending])).digest('hex');
      if (params.revision === revision && !params.followUp) return {unchanged:true};
      return {
        revision,
        ...conv,
        continuationPrompt: buildContinuationPrompt(conv, {
          targetApp: 'Codex',
          followUp: params.followUp || '',
          agyId: conv.source === 'antigravity' ? conv.id : '',
        }),
        dispatchPlan: buildSmartCodexPayload(conv, params.followUp || ''),
        pendingContinuation: pending,
      };
    }
    case 'continueAntigravity':
      return continueAntigravity(params);
    case 'createProject': {
      const dirPath = await pickFolderMacOS();
      if (!dirPath) return { canceled: true };
      const norm = normalizeDirPath(dirPath);
      if (!isSyncableDir(norm, PATHS.home)) throw new Error('该目录无法同步，请选择具体的项目子目录');
      const name = path.basename(norm);
      // Create Antigravity project JSON if missing, then syncProjects pushes it to Codex + config.toml
      const agyExisting = listUnifiedProjects().find((p) => p.dirPath === norm);
      if (!agyExisting || !agyExisting.inAntigravity) {
        const id = (await import('node:crypto')).randomUUID();
        const isGit = fs.existsSync(path.join(norm, '.git'));
        const { pathToFileUri } = await import('../lib/paths.mjs');
        const folderUri = pathToFileUri(norm);
        const payload = {
          id,
          name,
          projectResources: { resources: [isGit ? { gitFolder: { folderUri, defaultBranch: 'main' } } : { folderUri }] },
          permissionGrants: { v2Migrated: true },
          settings: {},
          isWorkspaceOnly: false,
        };
        fs.mkdirSync(PATHS.agyProjectsDir, { recursive: true });
        fs.writeFileSync(path.join(PATHS.agyProjectsDir, `${id}.json`), JSON.stringify(payload, null, 2) + '\n', 'utf8');
      }
      const result = safeSync('createProject', {restoreDir:norm});
      if (result.error) throw new Error(result.error);
      const current = listUnifiedProjects().find(p => p.dirPath === norm);
      if (!current?.inCodex || !current.inAntigravity) throw new Error('项目尚未在两端同时可用，请检查同步状态');
      return { canceled: false, name, dirPath: norm };
    }
    default:
      throw new Error(`Unknown RPC action: ${action}`);
  }
}

// ------------------------------------------------------------------ CDP Session Manager

const attachedTargets = new Map(); // targetId -> { ws, cdpSeq, pendingCdp, scriptMtime }

function getInjectScript() {
  return `window.__cpbPreferences=${JSON.stringify(preferences())};\n` + fs.readFileSync(CLIENT_INJECT_PATH, 'utf8');
}

function sendCdp(session, method, params = {}) {
  return new Promise((resolve, reject) => {
    if (!session.ws || session.ws.readyState !== WebSocket.OPEN) {
      reject(new Error('CDP socket closed'));
      return;
    }
    const id = session.cdpSeq++;
    const timer = setTimeout(() => {
      session.pendingCdp.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 10000);
    session.pendingCdp.set(id, { resolve, reject, timer });
    session.ws.send(JSON.stringify({ id, method, params }));
  });
}

async function injectWorkbench(session) {
  const mtime = fs.statSync(CLIENT_INJECT_PATH).mtimeMs;
  return injectScript(session, sendCdp, getInjectScript(), mtime);
}

function attachTarget(target) {
  const targetId = target.id;
  if (attachedTargets.has(targetId)) return;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const session = {
    targetId,
    url: target.url,
    ws,
    cdpSeq: 1,
    pendingCdp: new Map(),
    scriptMtime: 0,
  };
  attachedTargets.set(targetId, session);

  ws.onopen = async () => {
    try {
      await injectWorkbench(session);
      log('[cdp] Attached & injected workbench');
    } catch (err) {
      log(`[cdp] Inject error on ${targetId}: ${err.message}`);
    }
  };

  ws.onmessage = async (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data.toString());
    } catch {
      return;
    }
    if (msg.id && session.pendingCdp.has(msg.id)) {
      const p = session.pendingCdp.get(msg.id);
      session.pendingCdp.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Page.frameNavigated' && !msg.params?.frame?.parentId) {
      setTimeout(() => injectWorkbench(session).catch(() => {}), 600);
      return;
    }
    if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__codexBridgeSend') {
      let req;
      try {
        req = JSON.parse(msg.params.payload);
      } catch {
        return;
      }
      let resp;
      try {
        const data = await handleRpc(req.action, req.params || {});
        resp = { id: req.id, ok: true, data };
      } catch (err) {
        resp = { id: req.id, ok: false, error: err.message || String(err) };
      }
      const deliverExpr = `window.__codexBridgeDeliver && window.__codexBridgeDeliver(${JSON.stringify(JSON.stringify(resp))});`;
      sendCdp(session, 'Runtime.evaluate', { expression: deliverExpr }).catch(() => {});
    }
  };

  const detach = () => {
    for (const p of session.pendingCdp.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('CDP disconnected'));
    }
    session.pendingCdp.clear();
    if (attachedTargets.get(targetId) === session) attachedTargets.delete(targetId);
  };
  ws.onclose = detach;
  ws.onerror = detach;
}

async function pollCdp() {
  try {
    const resp = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, { signal: AbortSignal.timeout(1200) });
    if (!resp.ok) return;
    const targets = await resp.json();
    const curScriptMtime = fs.statSync(CLIENT_INJECT_PATH).mtimeMs;
    for (const t of targets) {
      if (t.type !== 'page' || !t.webSocketDebuggerUrl) continue;
      if (!String(t.url || '').startsWith('app://-/')) continue;
      const endpoint = new URL(t.webSocketDebuggerUrl);
      if (endpoint.protocol !== 'ws:' || !['127.0.0.1','localhost'].includes(endpoint.hostname) ||
          Number(endpoint.port) !== CDP_PORT) continue;
      const existing = attachedTargets.get(t.id);
      if (!existing) {
        attachTarget(t);
      } else if (existing.ws.readyState === WebSocket.OPEN && existing.scriptMtime !== curScriptMtime) {
        injectWorkbench(existing).catch(() => {});
      }
    }
  } catch {
    if (!attachedTargets.size && CDP_PORT !== defaultPort) CDP_PORT = runningPort();
    // Codex CDP not running; daemon stays idle and keeps bidirectional sync running
  }
}

// ------------------------------------------------------------------ Boot

if (process.argv.includes('--sync-once')) {
  console.log(JSON.stringify(safeSync('cli'), null, 2));
  process.exit(0);
}

fs.mkdirSync(PATHS.bridgeStateDir, {recursive:true, mode:0o700});
const release = acquireDaemonLock(PID_FILE);
// launchd keeps the file descriptor open, so rotate diagnostics in place.
const diagnostics = path.join(PATHS.bridgeStateDir, 'launchd.log');
try {
  if (fs.lstatSync(diagnostics, {throwIfNoEntry:false})?.isFile() && fs.statSync(diagnostics).size > 2 * 1024 * 1024) {
    fs.copyFileSync(diagnostics, diagnostics + '.1');
    fs.truncateSync(diagnostics);
  }
} catch (err) { log('Unable to rotate launchd diagnostics: ' + err.code); }
process.once('exit', release);
log(`[boot] codex-project-bridge daemon started (pid=${process.pid}, cdpPort=${CDP_PORT})`);
safeSync('boot');
setInterval(() => safeSync('timer'), SYNC_INTERVAL_MS);
pollCdp();
setInterval(pollCdp, POLL_INTERVAL_MS);
const macBootstrap = startMacCodexBootstrap({
  cdpPort: defaultPort,
  codexHome: PATHS.codexHome,
  stateDir: PATHS.bridgeStateDir,
  log,
  isAttached: () => attachedTargets.size > 0,
  onBeforeRelaunch: () => safeSync('bootstrap'),
  onAfterRelaunch: () => pollCdp(),
});
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    macBootstrap.stop();
    process.exit(0);
  });
}
