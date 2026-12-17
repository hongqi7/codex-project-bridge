#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexExecutable } from '../lib/continuations.mjs';
import { getDefaultPaths } from '../lib/paths.mjs';
import { listUnifiedProjects, syncProjects } from '../lib/project-sync.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const HOME = os.homedir();
const PATHS = getDefaultPaths();

const LABEL = 'com.codex-project-bridge.daemon';
const PLIST_PATH = path.join(HOME, 'Library', 'LaunchAgents', `${LABEL}.plist`);
const NODE_BIN = fs.existsSync('/opt/homebrew/bin/node') ? '/opt/homebrew/bin/node' : process.execPath;
const DAEMON_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const DAEMON_SCRIPT = path.join(REPO_ROOT, 'daemon', 'server.mjs');
const LAUNCHER_SH = path.join(REPO_ROOT, 'scripts', 'launch-codex-cdp.sh');
const WORKBENCH_APP = path.join(HOME, 'Applications', 'Codex Workbench.app');
const CDP_PORT = Number(process.env.CODEX_CDP_PORT || 9229);

function makePlist() {
  const logPath = path.join(PATHS.bridgeStateDir, 'launchd.log');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${DAEMON_SCRIPT}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${DAEMON_PATH}</string>
    <key>CODEX_CDP_PORT</key>
    <string>${CDP_PORT}</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${logPath}</string>
  <key>StandardErrorPath</key>
  <string>${logPath}</string>
</dict>
</plist>
`;
}

function createLauncherApp() {
  fs.chmodSync(LAUNCHER_SH, 0o755);
  fs.mkdirSync(path.dirname(WORKBENCH_APP), { recursive: true });
  const scriptSrc = `
    set launchCmd to "${LAUNCHER_SH.replace(/"/g, '\\"')}"
    try
      do shell script quoted form of launchCmd
    on error errMsg number errNum
      if errNum is 2 then
        set ans to button returned of (display dialog "检测到标准版 Codex 正在运行（未开启工作台通道）。是否安全重启并切换为 Codex 项目工作台模式？" buttons {"取消", "切换重启"} default button "切换重启" with title "Codex Workbench")
        if ans is "切换重启" then
          do shell script (quoted form of launchCmd) & " --restart"
        end if
      else
        display alert "Codex Workbench 启动失败" message errMsg
      end if
    end try
  `;
  if (fs.existsSync(WORKBENCH_APP)) {
    fs.rmSync(WORKBENCH_APP, { recursive: true, force: true });
  }
  execFileSync('/usr/bin/osacompile', ['-o', WORKBENCH_APP, '-e', scriptSrc]);
  // Copy Codex icon if available
  const codexIcon = '/Applications/ChatGPT.app/Contents/Resources/electron.icns';
  const targetIcon = path.join(WORKBENCH_APP, 'Contents', 'Resources', 'applet.icns');
  if (fs.existsSync(codexIcon) && fs.existsSync(path.dirname(targetIcon))) {
    try { fs.copyFileSync(codexIcon, targetIcon); } catch {}
  }
}

function cmdInstall() {
  fs.mkdirSync(PATHS.bridgeStateDir, { recursive: true });
  fs.mkdirSync(path.dirname(PLIST_PATH), { recursive: true });
  fs.chmodSync(DAEMON_SCRIPT, 0o755);
  fs.writeFileSync(PLIST_PATH, makePlist(), 'utf8');

  const uid = process.getuid();
  try { execFileSync('launchctl', ['bootout', `gui/${uid}`, PLIST_PATH], { stdio: 'ignore' }); } catch {}
  execFileSync('launchctl', ['bootstrap', `gui/${uid}`, PLIST_PATH]);

  createLauncherApp();
  const syncRes = syncProjects();
  console.log(JSON.stringify({
    installed: true,
    launchAgent: PLIST_PATH,
    launcherApp: WORKBENCH_APP,
    cdpPort: CDP_PORT,
    initialSync: {
      addedToCodex: syncRes.addedToCodex.length,
      addedToAntigravity: syncRes.addedToAntigravity.length,
      totalUnified: syncRes.totalUnified,
    },
  }, null, 2));
}

function cmdUninstall() {
  const uid = process.getuid();
  try { execFileSync('launchctl', ['bootout', `gui/${uid}`, PLIST_PATH], { stdio: 'ignore' }); } catch {}
  if (fs.existsSync(PLIST_PATH)) fs.unlinkSync(PLIST_PATH);
  if (fs.existsSync(WORKBENCH_APP)) fs.rmSync(WORKBENCH_APP, { recursive: true, force: true });
  console.log('Uninstalled LaunchAgent and Codex Workbench.app cleanly.');
}

async function cmdDoctor() {
  const pidPath = path.join(PATHS.bridgeStateDir, 'daemon.pid');
  let daemonAlive = false;
  let pid = null;
  if (fs.existsSync(pidPath)) {
    pid = Number(fs.readFileSync(pidPath, 'utf8').trim());
    try { process.kill(pid, 0); daemonAlive = true; } catch {}
  }
  let cdpActive = false;
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(1000) });
    cdpActive = r.ok;
  } catch {}
  const unified = listUnifiedProjects();
  const cli = codexExecutable();
  let ephemeralSupported = false;
  try {
    const help = execFileSync(cli, ['exec', '--help'], {
      encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, PATH: process.platform === 'darwin' ? DAEMON_PATH : process.env.PATH },
    });
    ephemeralSupported = help.includes('--ephemeral');
  } catch {}
  console.log(JSON.stringify({
    daemonAlive,
    continuationCli: cli,
    ephemeralSupported,
    pid,
    cdpPort: CDP_PORT,
    cdpActive,
    launchAgentInstalled: fs.existsSync(PLIST_PATH),
    launcherAppInstalled: fs.existsSync(WORKBENCH_APP),
    unifiedProjectsCount: unified.length,
    syncedBothCount: unified.filter((p) => p.inCodex && p.inAntigravity).length,
  }, null, 2));
}

const sub = process.argv[2] || 'doctor';
if (sub === 'install') cmdInstall();
else if (sub === 'uninstall') cmdUninstall();
else await cmdDoctor();
