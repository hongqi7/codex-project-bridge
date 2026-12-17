import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// Exercise the actual injected script. The production bridge has no browser dependency.
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
}
const executablePath = [chromium?.executablePath(), '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
  .find((file) => file && fs.existsSync(file));
const script = fileURLToPath(new URL('../daemon/client-inject.js', import.meta.url));

test('injected conversation reader', {
  skip: !chromium || !executablePath ? 'requires Playwright and Chromium' : false,
}, async (t) => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());

  async function mountBridge(t, options = {}) {
    const page = await browser.newPage();
    t.after(() => page.close());
    page.setDefaultTimeout(5000);
    await page.route('https://bridge.test/', (route) => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<aside style="width:240px"><button onclick="window.news++">新聊天</button>
        <section><h2>最近</h2><div data-sidebar-archive-thread-id="paired">
          <button data-interactive-row-button="true" onclick="window.rowClicks++">Native</button>
        </div></section></aside>
        <main><form><div><div class="ProseMirror" contenteditable="true" style="height:60px">我的草稿</div></div>
        <button type="button" aria-label="移除附件">附件</button>
        <button type="button" aria-label="发送" onclick="window.sent++">发送</button></form></main>`,
    }));
    await page.goto('https://bridge.test/');
    await page.evaluate((options) => {
      window.news = window.sent = window.rowClicks = window.writes = 0;
      window.routes = [];
      window.actions = [];
      window.originalEditor = document.querySelector('.ProseMirror');
      window.originalEditor.parentElement.__reactFiber$test = {
        memoizedProps: { composerController: { view: {}, setText() { window.writes++; } } },
      };
      const router = {
        state: { location: { pathname: '/local/other' } },
        navigate(path) {
          window.routes.push(path);
          if (options.lateRoute) setTimeout(() => { this.state.location.pathname = path; }, 120);
          else if (!options.reject) this.state.location.pathname = path;
        },
      };
      if (!options.noRouter) {
        document.querySelector('aside').__reactFiber$test = { memoizedProps: { value: { router } } };
      }
      const project = { dirPath: '/project', name: '项目一' };
      const row = { dirPath: project.dirPath, projectName: project.name, source: 'antigravity',
        id: 'agy', title: '反重力改造', linked: true, primaryCodexId: 'paired', linkedCodexIds: ['older', 'paired'] };
      const rows = [row,
        { ...row, id: 'solo', source: 'codex', title: '原生对话', linked: false, primaryCodexId: 'solo', linkedCodexIds: [] },
        { ...row, id: 'local', title: '未关联', linked: false, primaryCodexId: '', linkedCodexIds: [] },
      ];
      window.messages = Array.from({ length: 80 }, (_, i) => ({
        role: 'assistant', text: '历史消息 ' + i, origin: 'antigravity',
      }));
      window.__codexBridgeSend = (raw) => {
        const { id, action, params } = JSON.parse(raw);
        window.actions.push(action);
        const conv = rows.find((r) => r.id === params.id);
        if (action === 'continueAntigravity') {
          window.messages.push({ role: 'user', text: params.followUp, origin: 'codex' },
            { role: 'assistant', text: '回答 ' + params.followUp, origin: 'codex' });
        }
        const data = {
          listProjects: { projects: [project] },
          listRecentConversations: { conversations: rows.map((r) =>
            options.legacy ? { ...r, primaryCodexId: undefined } : r), nativeTimes: {} },
          listConversations: { conversations: rows },
          readContext: { files: [] },
          readConversation: {
            ...conv, messages: window.messages, continuationPrompt: '完整历史',
            dispatchPlan: { mode: conv?.primaryCodexId ? 'resume' : 'in_place' },
          },
        }[action];
        const deliver = () => window.__codexBridgeDeliver(JSON.stringify({ id, ok: true, data }));
        if (options.delay && action === 'listConversations') window.deliver = deliver;
        else deliver();
      };
    }, options);
    await page.addScriptTag({ path: script });
    await page.waitForSelector('[data-cpb-recent="agy"]');
    return page;
  }

  async function openProject(page) {
    await page.click('#cpb-sidebar-proj-btn');
    await page.click('[data-cpb-open-dir]');
    await page.waitForSelector('[data-cpb-conv-id="agy"]');
  }

  async function checkNative(page, id) {
    await page.waitForSelector('#cpb-projects-view[data-open="false"]', { state: 'attached' });
    assert.deepEqual(await page.evaluate(() => window.routes), ['/local/' + id]);
    assert.equal(await page.locator('#cpb-followup-input,.cpb-pending-row').count(), 0);
    assert.equal(await page.isVisible('.ProseMirror'), true);
    assert.equal(await page.textContent('.ProseMirror'), '我的草稿');
    assert.deepEqual(await page.evaluate(() => [window.news, window.sent, window.writes,
      window.originalEditor === document.querySelector('.ProseMirror'),
      window.actions.filter((a) => ['recordThreadLink', 'continueAntigravity'].includes(a))]), [0, 0, 0, true, []]);
  }

  for (const [name, id, target] of [['linked', 'agy', 'paired'], ['Codex', 'solo', 'solo']]) {
    await t.test(name + ' opens the saved native thread from Projects and Recents', async (t) => {
      const page = await mountBridge(t);
      await openProject(page);
      await page.click(`[data-cpb-conv-id="${id}"]`);
      await checkNative(page, target);
      await page.click('#cpb-sidebar-proj-btn');
      await page.click(`[data-cpb-recent="${id}"]`);
      await checkNative(page, target);
      assert.equal(await page.getAttribute(`[data-cpb-recent="${id}"]`, 'aria-current'), 'page');
      assert.equal(await page.evaluate(() => window.actions.includes('readConversation')), false);
    });
  }

  await t.test('native turns remain under desktop control after delayed navigation', async (t) => {
    const page = await mountBridge(t, { lateRoute: true });
    await openProject(page);
    await page.click('[data-cpb-conv-id="agy"]');
    await checkNative(page, 'paired');
    for (const text of ['第一问', '第二问', '第三问']) {
      await page.fill('.ProseMirror', text);
      await page.click('[aria-label="发送"]');
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    }
    assert.deepEqual(await page.evaluate(() => [window.sent, window.routes, window.writes, window.news,
      window.actions.filter((a) => !['listProjects', 'listConversations', 'readContext', 'listRecentConversations'].includes(a))]),
    [3, ['/local/paired'], 0, 0, []]);
    assert.equal(await page.getAttribute('#cpb-projects-view', 'data-open'), 'false');
  });

  await t.test('older daemon uses the saved primary link, even while Codex has no editor', async (t) => {
    const page = await mountBridge(t, { legacy: true });
    await page.locator('form').evaluate((el) => el.remove());
    await page.click('[data-cpb-recent="agy"]');
    await page.waitForFunction(() => window.routes.length);
    assert.deepEqual(await page.evaluate(() => window.routes), ['/local/paired']);
    assert.equal(await page.locator('.cpb-reader-shell').count(), 0);
  });

  await t.test('a slow legacy lookup cannot hijack a later click', async (t) => {
    const page = await mountBridge(t, { legacy: true, delay: true });
    await page.click('[data-cpb-recent="agy"]');
    await page.click('[data-cpb-recent="solo"]');
    await page.evaluate(() => window.deliver());
    await checkNative(page, 'solo');
  });

  await t.test('failed navigation keeps the project visible without opening or sending anywhere else', async (t) => {
    const page = await mountBridge(t, { reject: true });
    await openProject(page);
    await page.click('[data-cpb-conv-id="agy"]');
    await page.waitForSelector('#cpb-toast.show');
    assert.ok(await page.isVisible('[data-cpb-conv-id="agy"]'));
    assert.equal(await page.locator('.cpb-reader-shell').count(), 0);
    assert.deepEqual(await page.evaluate(() => [window.routes, window.news, window.sent, window.writes]),
      [['/local/paired'], 0, 0, 0]);
  });

  await t.test('without a router the exact native sidebar button can still open the linked chat', async (t) => {
    const page = await mountBridge(t, { noRouter: true });
    await openProject(page);
    await page.click('[data-cpb-conv-id="agy"]');
    assert.equal(await page.getAttribute('#cpb-projects-view', 'data-open'), 'false');
    assert.deepEqual(await page.evaluate(() => [window.rowClicks, window.news, window.sent]), [1, 0, 0]);
  });

  await t.test('merged history is opt-in and read-only, with access to old drafts', async (t) => {
    const page = await mountBridge(t);
    await page.evaluate(() => sessionStorage.setItem('cpb:native-drafts:paired', JSON.stringify(['旧版草稿'])));
    await openProject(page);
    await page.click('[data-cpb-history]');
    await page.waitForSelector('#cpb-r-native');
    assert.ok(await page.isVisible('#cpb-recover-draft'));
    assert.equal(await page.locator('#cpb-followup-input').count(), 0);
    assert.equal(await page.locator('.cpb-msg-agent').count(), 80);
    await page.click('#cpb-r-native');
    await checkNative(page, 'paired');
  });

  await t.test('unlinked project and recent entries open at the latest message while refresh respects scrolling', async (t) => {
    const page = await mountBridge(t, { messageCount: 80 });
    const recent = '[data-cpb-recent="local"]';
    const scroll = page.locator('.cpb-reader-shell').locator('..');
    const atEnd = () => scroll.evaluate((el) =>
      el.scrollHeight > el.clientHeight && el.scrollHeight - el.clientHeight - el.scrollTop < 2);
    const refresh = async (text) => {
      await page.evaluate((text) => {
        window.messages.push({ role: 'assistant', text, origin: 'codex' });
        window.dispatchEvent(new Event('focus'));
      }, text);
      await page.getByText(text, { exact: true }).waitFor({ state: 'attached' });
    };

    await page.click('#cpb-sidebar-proj-btn');
    await page.click('[data-cpb-open-dir]');
    await page.click('[data-cpb-conv-id="local"]');
    await page.waitForSelector('#cpb-followup-input');
    assert.ok(await atEnd(), 'opening from project detail');
    await refresh('底部新消息');
    assert.ok(await atEnd(), 'follow incoming replies at the bottom');

    await scroll.evaluate((el) => { el.scrollTop = 200; });
    await refresh('翻阅历史时的新消息');
    assert.equal(await scroll.evaluate((el) => el.scrollTop), 200);
    await page.fill('#cpb-followup-input', '保留这份草稿');
    await page.click(recent);
    assert.ok(await atEnd(), 'clicking the active recent goes to the end');
    assert.equal(await page.inputValue('#cpb-followup-input'), '保留这份草稿');

    await page.click('#cpb-r-detail');
    await page.click(recent);
    await page.waitForSelector('#cpb-followup-input');
    assert.ok(await atEnd(), 'reopening from Recents');
    for (const question of ['第一问', '第二问']) {
      await page.fill('#cpb-followup-input', question);
      await page.press('#cpb-followup-input', 'Enter');
      await page.getByText('回答 ' + question, { exact: true }).waitFor();
      assert.ok(await atEnd());
    }
    assert.deepEqual(await page.evaluate(() => [window.routes, window.news, window.sent,
      window.actions.filter((a) => a === 'continueAntigravity').length]), [[], 0, 0, 2]);
  });
});
