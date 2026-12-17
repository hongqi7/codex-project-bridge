import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { normalizeDirPath } from './paths.mjs';

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: 'utf8', timeout: 120000, ...opts }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

export async function pickFilesMacOS() {
  const script = `
    set chosen to choose file with prompt "选择要添加到项目的参考文件" with multiple selections allowed
    set out to ""
    repeat with f in chosen
      set out to out & (POSIX path of f) & linefeed
    end repeat
    return out
  `;
  try {
    const { stdout } = await execFileAsync('/usr/bin/osascript', ['-e', script]);
    return stdout
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch (err) {
    if (String(err.stderr || '').includes('-128')) return []; // User canceled
    throw err;
  }
}

export async function pickFolderMacOS() {
  const script = `
    set chosen to choose folder with prompt "选择项目文件夹"
    return POSIX path of chosen
  `;
  try {
    const { stdout } = await execFileAsync('/usr/bin/osascript', ['-e', script]);
    return normalizeDirPath(stdout.trim());
  } catch (err) {
    if (String(err.stderr || '').includes('-128')) return '';
    throw err;
  }
}

export async function revealInFinder(targetPath) {
  const p = normalizeDirPath(targetPath);
  if (!p || !fs.existsSync(p)) return false;
  await execFileAsync('/usr/bin/open', ['-R', p], { timeout: 10000 });
  return true;
}

export async function openPathInOS(targetPath) {
  const p = normalizeDirPath(targetPath);
  if (!p || !fs.existsSync(p)) return false;
  await execFileAsync('/usr/bin/open', [p], { timeout: 10000 });
  return true;
}
