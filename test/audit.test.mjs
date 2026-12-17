import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { acquireDaemonLock, injectScript } from '../lib/daemon-runtime.mjs';
import { parseCodexMainProcesses, portAvailable } from '../lib/mac-bootstrap.mjs';
import { normalizeDirPath } from '../lib/paths.mjs';
import { ensureCodexTrustedProjects, isSyncableDir } from '../lib/project-sync.mjs';
import { addReferenceFiles, readProjectContext, removeReferenceFile, saveProjectInstructions,
  PROJECT_RULE_BEGIN, PROJECT_RULE_END } from '../lib/project-context.mjs';
import { linkThreads, loadThreadLinks, buildReverseCodexMap } from '../lib/thread-links.mjs';
import { readSidebarState, setSidebarState } from '../lib/sidebar-state.mjs';

function fixture(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'cpb-test-')));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}

test('link-preserving edits reject external changes even at equal timestamps', t => {
  const dir = fixture(t);
  const target = path.join(dir,'other.md');
  const link = path.join(dir,'AGENTS.md');
  fs.writeFileSync(target,'a');
  fs.symlinkSync('other.md',link);
  saveProjectInstructions(dir,'b','a');
  const {raw} = readProjectContext(dir);
  assert.equal(raw,'b\n');
  fs.writeFileSync(target,'changed');
  assert.throws(()=>saveProjectInstructions(dir,'oops',raw), /外部/);
  assert.equal(fs.readFileSync(target,'utf8'),'changed');
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  fs.unlinkSync(target);
  assert.throws(()=>saveProjectInstructions(dir,'oops'));
  assert.ok(fs.lstatSync(link).isSymbolicLink());
});

test('preserves middle block, notes, suffix and same-name attachments', t => {
  const dir = fixture(t);
  const files = ['one','two'].map(value => {
    fs.mkdirSync(path.join(dir,value));
    const file = path.join(dir,value,'spec.md');
    fs.writeFileSync(file,value);
    return file;
  });
  const original = ['before',PROJECT_RULE_BEGIN,'custom',PROJECT_RULE_END,'after'].join('\n');
  fs.writeFileSync(path.join(dir,'AGENTS.md'),original);
  const {added,context} = addReferenceFiles(dir,files);
  assert.deepEqual(added,['spec.md','spec (2).md']);
  assert.deepEqual(context.files.map(f=>fs.readFileSync(f.path,'utf8')).sort(),['one','two']);
  const edited = saveProjectInstructions(dir,context.prose.replace('before','edited'));
  assert.match(edited.raw,/edited[\s\S]*BEGIN[\s\S]*custom[\s\S]*END[\s\S]*after/);
  for (const name of added) removeReferenceFile(dir,name);
  const final = readProjectContext(dir).raw;
  assert.match(final,/edited[\s\S]*custom[\s\S]*END[\s\S]*after/);
  assert.doesNotMatch(final,/spec/);
});

test('aliases respect filesystem identity and denied folders', t => {
  const dir = fixture(t);
  const folder = path.join(dir,'Documents');
  fs.mkdirSync(folder);
  const alias = path.join(dir,'alias');
  fs.symlinkSync(folder,alias);
  assert.equal(normalizeDirPath(alias),folder);
  assert.equal(isSyncableDir(alias,dir),false);
  const lower = path.join(dir,'documents');
  if (fs.existsSync(lower)) assert.equal(normalizeDirPath(lower),folder);
  else assert.notEqual(normalizeDirPath(lower),folder);
  assert.equal(normalizeDirPath(folder + ' '),folder + ' ');
});

test('TOML trust preserves single quotes, escapes, untrusted entries and dotfile links', t => {
  const dir = fixture(t);
  const link = path.join(dir,'config.toml');
  const file = path.join(dir,'dotfile');
  const initial = "[ projects . '/tmp/one' ] # keep\ntrust_level = 'untrusted'\n";
  fs.writeFileSync(file,initial);
  fs.symlinkSync(file,link);
  const roots = ['/tmp/one','/tmp/with"quotes','/tmp/back\\slash'];
  assert.equal(ensureCodexTrustedProjects(link,roots).length,2);
  assert.equal(ensureCodexTrustedProjects(link,roots).length,0);
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.ok(fs.readFileSync(file,'utf8').startsWith(initial));
  fs.writeFileSync(file,'projects = {}');
  assert.deepEqual(ensureCodexTrustedProjects(link,roots),[]);
});

test('exclusive daemon lock ignores unrelated PIDs and releases', t => {
  const pid = path.join(fixture(t),'daemon.pid');
  fs.writeFileSync(pid,String(process.ppid));
  const release = acquireDaemonLock(pid);
  assert.throws(()=>acquireDaemonLock(pid), /locked/);
  release();
  acquireDaemonLock(pid)();
  assert.equal(fs.existsSync(pid),false);
});

test('CDP retries evaluation errors and only marks a successful injection', async () => {
  const session = {};
  let fail = true;
  const send = (_,method) => method === 'Runtime.evaluate' && fail ? {exceptionDetails:{text:'failed'}} : {};
  await assert.rejects(injectScript(session,send,'script',123),/failed/);
  assert.equal(session.scriptMtime,0);
  assert.equal(session.injecting,false);
  fail = false;
  await injectScript(session,send,'script',123);
  assert.equal(session.scriptMtime,123);
});

test('detects occupied port and preserves launch arguments without recording URLs', async t => {
  const server = net.createServer();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>server.close());
  assert.equal(await portAvailable(server.address().port),false);
  const [proc] = parseCodexMainProcesses('12 00:01 /Applications/ChatGPT.app/Contents/MacOS/ChatGPT example://callback');
  assert.ok(proc.preserveLaunch);
  assert.ok(!JSON.stringify(proc).includes('callback'));
});

test('a second owner cannot silently take over an existing thread', t => {
  const opts = {bridgeStateDir:fixture(t)};
  linkThreads({agyId:'a',codexId:'thread'},opts);
  assert.throws(()=>linkThreads({agyId:'b',codexId:'thread'},opts),/已绑定/);
  assert.equal(buildReverseCodexMap(loadThreadLinks(opts)).get('thread'),'a');
});

test('malformed sidebar state is quarantined before a new pin is written', t => {
  const bridgeStateDir = fixture(t);
  const file = path.join(bridgeStateDir,'sidebar-state.json');
  fs.writeFileSync(file,'[broken');
  assert.equal(readSidebarState({bridgeStateDir}).size,0);
  setSidebarState({source:'codex',id:'abc',action:'pin'},{bridgeStateDir});
  assert.equal(readSidebarState({bridgeStateDir}).size,1);
  const backup = fs.readdirSync(bridgeStateDir).find(n=>n.includes('.corrupt-'));
  assert.equal(fs.readFileSync(path.join(bridgeStateDir,backup),'utf8'),'[broken');
});
