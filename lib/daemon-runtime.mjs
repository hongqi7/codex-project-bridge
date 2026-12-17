import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// SQLite releases the write lock even on a crash. The PID file is diagnostic only.
export function acquireDaemonLock(pidFile) {
  const db = new DatabaseSync(pidFile + '.lock.sqlite');
  try {
    db.exec('BEGIN IMMEDIATE');
    fs.writeFileSync(pidFile, String(process.pid), {mode:0o600});
  } catch (err) { db.close(); throw err; }
  return () => {
    try {
      if (fs.readFileSync(pidFile,'utf8') === String(process.pid)) fs.unlinkSync(pidFile);
    } catch {}
    db.close();
  };
}

export async function injectScript(session, send, code, mtime) {
  if (session.injecting) return;
  session.injecting = true;
  session.scriptMtime = 0;
  try {
    await send(session, 'Runtime.enable');
    await send(session, 'Page.enable');
    await send(session, 'Runtime.addBinding', { name: '__codexBridgeSend' });
    const result = await send(session, 'Runtime.evaluate', { expression: code, awaitPromise: true });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Injection failed');
    session.scriptMtime = mtime;
  } finally { session.injecting = false; }
}
