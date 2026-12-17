import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseCodexMainProcesses,
  parseEtimeSeconds,
  waitForMacRelaunchReady,
} from '../lib/mac-bootstrap.mjs';

test('parseEtimeSeconds handles mm:ss, hh:mm:ss, and d-hh:mm:ss formats', () => {
  assert.equal(parseEtimeSeconds('00:02'), 2);
  assert.equal(parseEtimeSeconds('01:15'), 75);
  assert.equal(parseEtimeSeconds('02:03:04'), 7384);
  assert.equal(parseEtimeSeconds('1-00:01:00'), 86460);
});

test('parseCodexMainProcesses extracts only official main app processes and ignores helpers', () => {
  const sample = [
    '  101  00:02 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
    '  102  00:02 /Applications/ChatGPT.app/Contents/Frameworks/Codex Framework.framework/Helpers/Codex (Aperitif Renderer).app/Contents/MacOS/Codex (Aperitif Renderer) --type=renderer',
    '  103  00:05 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT --user-data-dir=/tmp/cdp --remote-debugging-port=9229',
    '  104  05:00 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT --type=gpu-process',
    '  105  00:03 /Applications/Codex.app/Contents/MacOS/Codex',
    '  106  00:01 /usr/bin/something /Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
  ].join('\n');

  const procs = parseCodexMainProcesses(sample);
  assert.equal(procs.length, 3);
  assert.deepEqual(procs[0], {
    pid: 101,
    age: 2,
    appBundle: '/Applications/ChatGPT.app',
    hasCdp: false,
    hasCustomUserData: false,
  });
  assert.deepEqual(procs[1], {
    pid: 103,
    age: 5,
    appBundle: '/Applications/ChatGPT.app',
    hasCdp: true,
    port: 9229,
    hasCustomUserData: true,
  });
  assert.equal(procs[2].pid, 105);
  assert.equal(procs[2].appBundle, '/Applications/Codex.app');
});

test('waitForMacRelaunchReady waits for exit and delayed SingletonLock release before relaunch', async () => {
  let aliveTicks = 2;
  let lockTicks = 3;
  let opened = 0;
  let clock = 0;

  const outcome = await waitForMacRelaunchReady({
    targetPid: 999,
    isProcessAlive: () => {
      if (aliveTicks > 0) {
        aliveTicks -= 1;
        return true;
      }
      return false;
    },
    listMainProcs: async () => [],
    hasLock: () => {
      if (lockTicks > 0) {
        lockTicks -= 1;
        return true;
      }
      return false;
    },
    onReadyToOpen: async () => {
      opened += 1;
    },
    nowFn: () => clock,
    sleepFn: async (ms) => {
      clock += ms;
    },
    pollMs: 100,
    initialSettleMs: 300,
  });

  assert.equal(outcome.relaunched, true);
  assert.equal(opened, 1);
});
