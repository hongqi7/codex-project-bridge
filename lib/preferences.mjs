import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPaths } from './paths.mjs';

export function preferences(overrides = {}) {
  let data;
  try {
    const file = path.join(getDefaultPaths(overrides).bridgeStateDir, 'preferences.json');
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  return {
    expandTurns: data?.expandTurns === true,
    hideMemoryFeedback: data?.hideMemoryFeedback === true,
  };
}
