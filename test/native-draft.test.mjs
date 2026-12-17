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
      body: `<aside style="width:240px"><button onclick="window.newChat=true">新聊天</button></aside>
        <main><form><div><div class="ProseMirror" contenteditable="true" style="height:60px"></div></div>
        <button type="button" aria-label="发送">发送</button></form></main>`,
    }));
    await page.goto('https://bridge.test/');
    await page.evaluate((options) => {
      const editor = document.querySelector('.ProseMirror');
      const router = {
        state: { location: { pathname: '/local/other' } },
        navigate(path) { this.state.location.pathname = path; },
      };
      document.querySelector('aside').__reactFiber$test = { memoizedProps: { value: { router } } };
      window.sent = [];
      window.links = 0;
      const doc = { textContent: options.draft || '' };
      const controller = {
        view: { dom: editor, state: options.domOnly ? {} : { doc } },
        setText(text) {
          doc.textContent = editor.textContent = text;
          if (options.slowButton && text && window.sent.length > 0) {
            send.disabled = true;
            setTimeout(() => { send.disabled = false; }, 550);
          }
          if (text === '新问题' && options.edit) setTimeout(() => this.setText('刚写的新草稿'), 50);
          if (text === '新问题' && options.navigate) router.navigate('/local/other');
        },
      };
      controller.setText(doc.textContent);
      if (options.decoration) editor.innerHTML = '<span contenteditable="false" aria-hidden="true">随心输入</span>\u200b';
      editor.parentElement.__reactFiber$test = { memoizedProps: { composerController: controller } };
      const send = document.querySelector('[aria-label="发送"]');
      if (options.lateDraft) {
        editor.dataset.threadId = 'other';
        setTimeout(() => {
          editor.dataset.threadId = 'paired';
          controller.setText(options.draft);
        }, 500);
      }
      if (options.attachment) {
        const file = document.createElement('button');
        file.setAttribute('aria-label', '移除附件');
        send.before(file);
      }
      send.disabled = !!options.disabled;
      send.onclick = () => {
        window.sent.push([router.state.location.pathname, doc.textContent]);
        if (!(options.lingering && window.sent.length === 1)) setTimeout(() => controller.setText(''), 100);
      };
      const row = { source: 'antigravity', id: 'agy', dirPath: '/project', title: '反重力改造', projectName: '项目一', linkedCodexIds: ['paired'] };
      window.messages = Array.from({ length: options.messageCount || 0 }, (_, i) => ({
        role: 'assistant', text: '历史消息 ' + i, origin: 'codex',
      }));
      window.__codexBridgeSend = (raw) => {
        const { id, action, params } = JSON.parse(raw);
        if (action === 'readConversation' && params.followUp && window.blockSend) {
          window.__codexBridgeDeliver({ id, ok: false, error: '读取临时失败' });
          return;
        }
        const data = {
          listProjects: { projects: [{ name: row.projectName, dirPath: row.dirPath }] },
          listRecentConversations: { conversations: [row], nativeTimes: {} },
          listConversations: { conversations: [row] },
          readContext: { files: [] },
          readConversation: {
            ...row, linked: true, primaryCodexId: 'paired', messages: window.messages,
            dispatchPlan: { mode: 'resume', targetCodexId: 'paired', agyId: row.id, prompt: params.followUp },
          },
        }[action];
        if (action === 'recordThreadLink') window.links++;
        window.__codexBridgeDeliver(JSON.stringify({ id, ok: true, data }));
      };
    }, options);
    await page.addScriptTag({ path: script });
    return page;
  }

  await t.test('project and recent entries open at the latest message while refresh respects scrolling', async (t) => {
    const page = await mountBridge(t, { messageCount: 80 });
    const recent = '[data-cpb-recent="agy"]';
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
    await page.click('[data-cpb-conv-id="agy"]');
    await page.waitForSelector('#cpb-r-native');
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
    await page.waitForSelector('#cpb-r-native');
    assert.ok(await atEnd(), 'reopening from Recents');
    assert.deepEqual(await page.evaluate(() => window.sent), []);
  });

  async function openReader(t, options) {
    const page = await mountBridge(t, options);
    await page.click('[data-cpb-recent="agy"]');
    await page.waitForSelector('#cpb-r-native');
    await page.fill('#cpb-followup-input', '新问题');
    await page.press('#cpb-followup-input', 'Enter');
    await page.waitForFunction(() => window.links || document.querySelector('#cpb-toast.show'));
    assert.equal(await page.evaluate(() => !!window.newChat), false);
    return page;
  }

  async function finishTurn(page, reply) {
    await page.evaluate((reply) => {
      window.messages.push(
        { role: 'user', text: window.sent.at(-1)[1], origin: 'codex' },
        { role: 'assistant', text: reply, origin: 'codex' },
      );
      window.dispatchEvent(new Event('focus'));
    }, reply);
    await page.getByText(reply, { exact: true }).waitFor();
    await page.waitForSelector('.cpb-pending-row', { state: 'detached' });
  }

  async function openAfterFirstReply(t, options = {}) {
    const page = await openReader(t, { messageCount: 80, ...options });
    await finishTurn(page, '第一轮回答');
    await page.evaluate(() => {
      window.originalScroll = document.querySelector('.cpb-reader-shell').parentElement;
      window.originalInput = document.querySelector('#cpb-followup-input');
    });
    return page;
  }

  async function assertReaderStable(page) {
    const position = await page.evaluate(() => {
      const scroll = document.querySelector('.cpb-reader-shell').parentElement;
      return {
        distance: scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop,
        sameScroll: scroll === window.originalScroll,
        sameInput: document.querySelector('#cpb-followup-input') === window.originalInput,
      };
    });
    assert.ok(position.distance < 2, 'reader stays at the latest reply');
    assert.ok(position.sameScroll && position.sameInput, 'submission keeps the original reader and input mounted');
    assert.equal(await page.evaluate(() => !!window.newChat), false);
  }

  for (const [name, options] of [
    ['previous question still in the native editor', { lingering: true }],
    ['native send button re-enables late', { slowButton: true }],
    ['a separate native draft', { draft: '原生草稿' }],
  ]) {
    await t.test('three consecutive linked turns with ' + name, async (t) => {
      const page = await openAfterFirstReply(t, options);
      const questions = ['新问题', '你的思维强度是多少？', '继续说'];
      for (let i = 1; i < questions.length; i++) {
        await page.fill('#cpb-followup-input', questions[i]);
        await page.press('#cpb-followup-input', 'Enter');
        await page.waitForFunction((n) => window.links >= n || document.querySelector('#cpb-toast.show'), i + 1);
        const error = await page.locator('#cpb-toast.show').allTextContents();
        assert.deepEqual(error, []);
        await finishTurn(page, '后续回答 ' + i);
        await assertReaderStable(page);
        await page.waitForFunction((draft) => document.querySelector('.ProseMirror').textContent === draft, options.draft || '');
      }
      assert.deepEqual(await page.evaluate(() => window.sent), questions.map((q) => ['/local/paired', q]));
    });
  }

  await t.test('retyping the previous question creates a real native draft', async (t) => {
    const page = await openAfterFirstReply(t, { lingering: true, domOnly: true });
    const editor = page.locator('.ProseMirror');
    await editor.fill('改写');
    await editor.fill('新问题');
    await page.fill('#cpb-followup-input', '第二问');
    await page.press('#cpb-followup-input', 'Enter');
    await page.waitForFunction(() => window.links === 2);
    await finishTurn(page, '第二轮回答');
    await assertReaderStable(page);
    assert.equal(await editor.textContent(), '新问题');
    assert.deepEqual(await page.evaluate(() => window.sent), [['/local/paired', '新问题'], ['/local/paired', '第二问']]);
  });

  await t.test('second turn failure keeps the question and scroll position for one retry', async (t) => {
    const page = await openAfterFirstReply(t);
    await page.evaluate(() => { window.blockSend = true; });
    await page.fill('#cpb-followup-input', '第二问');
    await page.press('#cpb-followup-input', 'Enter');
    await page.waitForSelector('#cpb-toast.show');
    assert.equal(await page.inputValue('#cpb-followup-input'), '第二问');
    await assertReaderStable(page);
    assert.equal(await page.evaluate(() => window.links), 1);
    await page.evaluate(() => { window.blockSend = false; });
    await page.press('#cpb-followup-input', 'Enter');
    await page.waitForFunction(() => window.links === 2);
    await finishTurn(page, '第二轮回答');
    await assertReaderStable(page);
    assert.deepEqual(await page.evaluate(() => window.sent), [['/local/paired', '新问题'], ['/local/paired', '第二问']]);
  });

  for (const [name, options] of [
    ['empty document with visible decoration', { decoration: true }],
    ['DOM fallback ignores placeholder and caret characters', { decoration: true, domOnly: true }],
    ['preserves multiline text after asynchronous send', { draft: '  原生草稿\n\n第二段  ' }],
    ['wait for thread editor to finish switching', { draft: '迟到的草稿', lateDraft: true }],
    ['identical draft sends once without restoring the submitted question', { draft: '新问题' }],
  ]) {
    await t.test(name, async (t) => {
      const page = await openReader(t, options);
      assert.deepEqual(await page.evaluate(() => window.sent), [['/local/paired', '新问题']]);
      const expected = options.draft && options.draft !== '新问题' ? options.draft : '';
      await page.waitForFunction((value) => document.querySelector('.ProseMirror').textContent === value, expected);
      assert.equal(await page.evaluate(() => window.links), 1);
      assert.equal(await page.isVisible('#cpb-recover-draft'), false);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('cpb:native-drafts:paired')), null);
    });
  }

  for (const [name, options, expected] of [
    ['attachment is left untouched', { attachment: true }, '原生草稿'],
    ['disabled send restores both inputs', { disabled: true }, '原生草稿'],
    ['concurrent edit is never submitted or overwritten', { edit: true }, '刚写的新草稿'],
    ['route change prevents sending and cross-thread restoration', { navigate: true }, '新问题'],
  ]) {
    await t.test(name, async (t) => {
      const page = await openReader(t, { draft: '原生草稿', ...options });
      assert.deepEqual(await page.evaluate(() => window.sent), []);
      assert.equal(await page.evaluate(() => window.links), 0);
      assert.equal(await page.inputValue('#cpb-followup-input'), '新问题');
      assert.equal(await page.textContent('.ProseMirror'), expected);
      if (options.edit || options.navigate) {
        await page.click('#cpb-recover-draft');
        assert.equal(await page.inputValue('#cpb-followup-input'), '新问题');
        await page.fill('#cpb-followup-input', '');
        await page.click('#cpb-recover-draft');
        assert.equal(await page.inputValue('#cpb-followup-input'), '原生草稿');
        assert.equal(await page.isVisible('#cpb-recover-draft'), false);
        assert.equal(await page.textContent('.ProseMirror'), expected);
      } else {
        assert.equal(await page.isVisible('#cpb-recover-draft'), false);
      }
    });
  }
});
