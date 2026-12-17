import net from 'node:net';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function parseEtimeSeconds(raw) {
  const s = String(raw || '').trim();
  if (!s) return Number.POSITIVE_INFINITY;
  let days = 0;
  let rest = s;
  if (rest.includes('-')) {
    const [dPart, tPart] = rest.split('-');
    days = Number(dPart) || 0;
    rest = tPart || '';
  }
  const parts = rest.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return Number.POSITIVE_INFINITY;
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  return Number.POSITIVE_INFINITY;
}

/**
 * Parse `ps -axww -o pid=,etime=,command=` output and extract ONLY main official
 * Codex/ChatGPT desktop browser processes (ignoring helper/renderer/gpu/crashpad children).
 */
export function parseCodexMainProcesses(psOutput) {
  const out = [];
  const mainRe = /^(\/Applications\/(?:ChatGPT|Codex)\.app)\/Contents\/MacOS\/(?:ChatGPT|Codex)(?:\s+(.*))?$/;
  for (const rawLine of String(psOutput || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(/^(\d+)\s+([0-9:-]+)\s+(.+)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const age = parseEtimeSeconds(m[2]);
    const cmd = m[3].trim();
    const binMatch = cmd.match(mainRe);
    if (!binMatch) continue;
    const appBundle = binMatch[1];
    const argsStr = binMatch[2] || '';
    if (/(?:^|\s)--type=/.test(argsStr)) continue;
    const hasCdp = /(?:^|\s)--remote-debugging-port(?:=|\s+)\d+/.test(argsStr);
    const hasCustomUserData = /(?:^|\s)--user-data-dir(?:=|\s+)/.test(argsStr);
    out.push({
      pid,
      age,
      appBundle,
      hasCdp,
      hasCustomUserData,
      ...(!hasCdp && argsStr ? { preserveLaunch: true } : {}),
      ...(hasCdp ? { port: Number(argsStr.match(/--remote-debugging-port(?:=|\s+)(\d+)/)[1]) } : {}),
    });
  }
  return out;
}

export const defaultPort = Number(process.env.CODEX_CDP_PORT || 9239);
if (!Number.isInteger(defaultPort) || defaultPort < 1 || defaultPort > 65535) throw new Error('Invalid CODEX_CDP_PORT');

// Keep an already running app attached across upgrades, until it exits.
export function runningPort() {
  if (process.platform === 'darwin' && !process.env.CODEX_CDP_PORT) {
    try {
      const output = execFileSync('/bin/ps', ['-axww','-o','pid=,etime=,command='],
        {encoding:'utf8',timeout:2500,maxBuffer:16*1024*1024});
      const current = parseCodexMainProcesses(output).find(p => p.hasCdp && p.hasCustomUserData);
      if (current?.port) return current.port;
    } catch {}
  }
  return defaultPort;
}

export function portAvailable(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

export async function waitForMacRelaunchReady({
  targetPid,
  isProcessAlive,
  listMainProcs,
  hasLock,
  tryClearStaleLock = () => false,
  onReadyToOpen,
  nowFn = () => Date.now(),
  sleepFn = (ms) => new Promise((r) => setTimeout(r, ms)),
  exitTimeoutMs = 8000,
  lockTimeoutMs = 6000,
  pollMs = 120,
  initialSettleMs = 350,
}) {
  const exitDeadline = nowFn() + exitTimeoutMs;
  await sleepFn(pollMs);
  while (isProcessAlive(targetPid)) {
    if (nowFn() >= exitDeadline) {
      return { relaunched: false, reason: 'exit_timeout' };
    }
    await sleepFn(pollMs);
  }

  if (initialSettleMs > 0) {
    await sleepFn(initialSettleMs);
  }

  const lockDeadline = nowFn() + lockTimeoutMs;
  while (true) {
    const afterProcs = await listMainProcs();
    if (Array.isArray(afterProcs) && afterProcs.length > 0) {
      return { relaunched: false, reason: 'replaced_by_other_instance' };
    }
    if (!hasLock()) {
      await onReadyToOpen();
      return { relaunched: true };
    }
    if (nowFn() >= lockDeadline) {
      if (tryClearStaleLock(targetPid) && !hasLock()) {
        await onReadyToOpen();
        return { relaunched: true, staleLockCleared: true };
      }
      return { relaunched: false, reason: 'singleton_lock_held' };
    }
    await sleepFn(pollMs);
  }
}

export function seedCdpProfileIfNeeded(defaultProfile, cdpProfile) {
  fs.mkdirSync(cdpProfile, { recursive: true });
  const targetDefault = path.join(cdpProfile, 'Default');
  const sourceDefault = path.join(defaultProfile, 'Default');
  if (!fs.existsSync(targetDefault) && fs.existsSync(sourceDefault)) {
    fs.cpSync(sourceDefault, targetDefault, { recursive: true });
    const srcLocalState = path.join(defaultProfile, 'Local State');
    const dstLocalState = path.join(cdpProfile, 'Local State');
    if (fs.existsSync(srcLocalState) && !fs.existsSync(dstLocalState)) {
      fs.copyFileSync(srcLocalState, dstLocalState);
    }
  }
}

/**
 * Watches for fresh cold launches (`age <= 35s`) of the official `/Applications/ChatGPT.app`
 * (or `/Applications/Codex.app`) started without `--remote-debugging-port`, and seamlessly
 * hands them off into zero-patch CDP mode under the exact same official app & Dock icon.
 */
export function startMacCodexBootstrap({
  cdpPort = defaultPort,
  codexHome = path.join(os.homedir(), '.codex'),
  stateDir = path.join(codexHome, 'project-bridge'),
  log = () => {},
  isAttached = () => false,
  onBeforeRelaunch = () => {},
  onAfterRelaunch = () => {},
} = {}) {
  if (process.platform !== 'darwin' || process.env.CPB_NO_COLD_BOOT === '1') {
    return { stop: () => {} };
  }

  const home = os.homedir();
  const defaultProfile = path.join(home, 'Library', 'Application Support', 'Codex');
  const cdpProfile = path.join(home, 'Library', 'Application Support', 'Codex-CDP');
  const lockFiles = [path.join(defaultProfile, 'SingletonLock'), path.join(cdpProfile, 'SingletonLock')];
  const intentFile = path.join(stateDir, 'relaunch-intent.json');
  const candidateApps = ['/Applications/ChatGPT.app', '/Applications/Codex.app'];

  let shuttingDown = false;
  let busy = false;
  let pollTimer = null;
  let emptyStreak = 0;
  let lastAttemptAt = 0;
  const attemptedPids = new Map();
  let recentAttempts = [];

  const psEnv = { ...process.env };
  delete psEnv.COLUMNS;

  const queryMainProcs = () =>
    new Promise((resolve) => {
      execFile(
        'ps',
        ['-axww', '-o', 'pid=,etime=,command='],
        { timeout: 2500, maxBuffer: 16 * 1024 * 1024, env: psEnv },
        (err, stdout) => resolve(!err && stdout ? parseCodexMainProcesses(stdout) : [])
      );
    });

  const isPidAlive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  const hasAnySingletonLock = () =>
    lockFiles.some((f) => {
      try {
        fs.lstatSync(f);
        return true;
      } catch {
        return false;
      }
    });

  const tryClearStaleLocks = (expectedDeadPid) => {
    let cleared = false;
    for (const f of lockFiles) {
      try {
        const target = fs.readlinkSync(f);
        const m = String(target).match(/-(\d+)$/);
        if (!m) continue;
        const lockPid = Number(m[1]);
        if (!lockPid) continue;
        if (lockPid !== expectedDeadPid && isPidAlive(lockPid)) continue;
        fs.rmSync(f, { force: true });
        cleared = true;
      } catch {}
    }
    return cleared;
  };

  const writeIntent = (data) => {
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      const tmp = `${intentFile}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(data) + '\n', 'utf8');
      fs.renameSync(tmp, intentFile);
    } catch {}
  };

  const clearIntent = () => {
    try { fs.rmSync(intentFile, { force: true }); } catch {}
  };

  const openCodexWithCdp = async (appBundle) => {
    seedCdpProfileIfNeeded(defaultProfile, cdpProfile);
    try { onBeforeRelaunch(); } catch {}

    const baseArgs = [
      '--env', `CODEX_HOME=${codexHome}`,
      '--env', `CODEX_ELECTRON_USER_DATA_PATH=${cdpProfile}`,
      appBundle,
      '--args',
      `--user-data-dir=${cdpProfile}`,
      `--remote-debugging-port=${cdpPort}`,
      '--remote-debugging-address=127.0.0.1',
    ];
    const attempts = [['-n', ...baseArgs], ['-n', ...baseArgs], baseArgs];

    for (let i = 0; i < attempts.length; i++) {
      const err = await new Promise((resolve) => {
        execFile('/usr/bin/open', attempts[i], { timeout: 10000 }, (e) => resolve(e || null));
      });
      if (!err) {
        for (let k = 1; k <= 8; k++) {
          setTimeout(() => {
            if (!shuttingDown) onAfterRelaunch();
          }, k * 400).unref?.();
        }
        return true;
      }
      log(`[bootstrap] open attempt ${i + 1} failed for ${appBundle}: ${err.message || err}`);
      if (i < attempts.length - 1) await new Promise((r) => setTimeout(r, 700));
    }
    return false;
  };

  const recoverInterruptedRelaunch = async () => {
    if (!fs.existsSync(intentFile)) return;
    let intent = null;
    try { intent = JSON.parse(fs.readFileSync(intentFile, 'utf8')); } catch {}
    clearIntent();
    if (!intent || typeof intent.startedAt !== 'number' || Date.now() - intent.startedAt > 30000) return;
    const procs = await queryMainProcs();
    if (procs.length > 0) return;
    const bundle =
      (typeof intent.appBundle === 'string' && fs.existsSync(intent.appBundle) && intent.appBundle) ||
      candidateApps.find((p) => fs.existsSync(p));
    if (!bundle) return;
    log(`[bootstrap] Recovering interrupted relaunch for ${bundle}`);
    await openCodexWithCdp(bundle);
  };

  const scheduleNext = (ms) => {
    if (shuttingDown) return;
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(checkFreshLaunch, ms);
    pollTimer.unref?.();
  };

  const computeNextDelay = (procs) => {
    if (isAttached()) return 12000;
    if (procs.some((p) => p.hasCdp)) return 5000;
    if (procs.length === 0) {
      emptyStreak = Math.min(emptyStreak + 1, 5);
      return emptyStreak <= 2 ? 1200 : 2000;
    }
    emptyStreak = 0;
    return 800;
  };

  const checkFreshLaunch = () => {
    if (busy || shuttingDown) return;
    if (isAttached()) {
      scheduleNext(12000);
      return;
    }
    const now = Date.now();
    if (now - lastAttemptAt < 2500) {
      scheduleNext(1000);
      return;
    }
    for (const [pid, ts] of attemptedPids.entries()) {
      if (now - ts > 120000) attemptedPids.delete(pid);
    }
    recentAttempts = recentAttempts.filter((ts) => now - ts < 45000);
    if (recentAttempts.length >= 3) {
      scheduleNext(5000);
      return;
    }

    busy = true;
    queryMainProcs()
      .then(async (procs) => {
        let nextDelay = computeNextDelay(procs);
        try {
          if (procs.some((p) => p.hasCdp)) {
            onAfterRelaunch();
            return;
          }
          // Never kill an already established long-running non-CDP Codex session (>35s)
          if (procs.some((p) => !p.hasCdp && p.age > 35)) {
            nextDelay = 10000;
            return;
          }
          const candidate = procs.find((p) => !p.hasCdp && !attemptedPids.has(p.pid) && p.age <= 35);
          if (!candidate) return;
          if (candidate.hasCustomUserData || candidate.preserveLaunch) {
            attemptedPids.set(candidate.pid, Date.now());
            log(`[bootstrap] Skipping PID ${candidate.pid} (preserving original launch arguments)`);
            return;
          }
          // Let age=0 process finish initial launch registration before clean SIGTERM handoff
          if (candidate.age < 1) {
            nextDelay = 800;
            return;
          }

          if (!(await portAvailable(cdpPort))) {
            log('[bootstrap] Port occupied, leaving application untouched');
            attemptedPids.set(candidate.pid, Date.now());
            return;
          }
          const fresh = (await queryMainProcs()).find(p => p.pid === candidate.pid);
          if (shuttingDown || !fresh || fresh.appBundle !== candidate.appBundle || fresh.age > 35 ||
              fresh.hasCdp || fresh.preserveLaunch) return;
          const targetPid = candidate.pid;
          const appBundle = candidate.appBundle;
          const startTs = Date.now();
          lastAttemptAt = startTs;
          attemptedPids.set(targetPid, startTs);
          recentAttempts.push(startTs);
          log(`[bootstrap] Handing off fresh official Codex (PID ${targetPid}, age=${candidate.age}s) to CDP port ${cdpPort}`);

          writeIntent({ targetPid, appBundle, startedAt: Date.now() });
          try {
            process.kill(targetPid, 'SIGTERM');
          } catch {
            clearIntent();
            return;
          }

          let outcome = await waitForMacRelaunchReady({
            targetPid,
            isProcessAlive: isPidAlive,
            listMainProcs: queryMainProcs,
            hasLock: hasAnySingletonLock,
            tryClearStaleLock: tryClearStaleLocks,
            onReadyToOpen: () => openCodexWithCdp(appBundle),
          });

          if (!outcome.relaunched && outcome.reason === 'exit_timeout') {
            await new Promise((r) => setTimeout(r, 1500));
            if (!isPidAlive(targetPid)) {
              const lingering = await queryMainProcs();
              if (lingering.length === 0) {
                tryClearStaleLocks(targetPid);
                if (!hasAnySingletonLock()) {
                  await openCodexWithCdp(appBundle);
                  outcome = { relaunched: true, lateExitRecovered: true };
                }
              }
            }
          }

          clearIntent();
          if (outcome.relaunched) {
            log(`[bootstrap] Official ${path.basename(appBundle)} relaunched cleanly with CDP on 127.0.0.1:${cdpPort}`);
          } else {
            log(`[bootstrap] Handoff did not complete for PID ${targetPid} (reason=${outcome.reason || 'unknown'})`);
          }
          nextDelay = 1500;
        } finally {
          busy = false;
          scheduleNext(nextDelay);
        }
      })
      .catch(() => {
        busy = false;
        scheduleNext(3000);
      });
  };

  recoverInterruptedRelaunch()
    .catch(() => {})
    .finally(() => scheduleNext(1000));

  return {
    stop: () => {
      shuttingDown = true;
      if (pollTimer) clearTimeout(pollTimer);
    },
  };
}
