import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PROJECT_RULE_BEGIN,
  PROJECT_RULE_END,
  addReferenceFiles,
  readProjectContext,
  removeReferenceFile,
  saveProjectInstructions,
} from '../lib/project-context.mjs';

test('project-context preserves Anti-Claude managed block across instruction & file edits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-ctx-'));
  const srcFile = path.join(dir, 'sample-note.txt');
  fs.writeFileSync(srcFile, 'hello world', 'utf8');

  try {
    const saved = saveProjectInstructions(dir, '# My Case\n\nRule 1');
    assert.equal(saved.prose, '# My Case\n\nRule 1');
    assert.equal(saved.files.length, 0);

    const added = addReferenceFiles(dir, [srcFile]);
    assert.deepEqual(added.added, ['sample-note.txt']);
    assert.equal(added.context.files.length, 1);
    assert.ok(added.context.raw.includes(PROJECT_RULE_BEGIN));
    assert.ok(added.context.raw.includes(PROJECT_RULE_END));
    assert.ok(added.context.raw.includes('.anti-claude/files/sample-note.txt'));

    // Updating prose must keep reference files intact
    const saved2 = saveProjectInstructions(dir, '# My Case\n\nRule 1\nRule 2');
    assert.equal(saved2.prose, '# My Case\n\nRule 1\nRule 2');
    assert.equal(saved2.files.length, 1);
    assert.ok(saved2.raw.includes('.anti-claude/files/sample-note.txt'));

    // Removing the file cleans managed block while keeping prose
    const afterDel = removeReferenceFile(dir, 'sample-note.txt');
    assert.equal(afterDel.files.length, 0);
    assert.equal(afterDel.prose, '# My Case\n\nRule 1\nRule 2');
    assert.ok(!afterDel.raw.includes(PROJECT_RULE_BEGIN));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
