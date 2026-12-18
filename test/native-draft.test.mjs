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
          <button onclick="window.rowClicks++"><span data-thread-title>Native</span></button>
        </div></section></aside>
        <main><form><div><div class="ProseMirror" contenteditable="true" style="height:60px">我的草稿</div></div>
        <button type="button" aria-label="移除附件">附件</button>
        <button type="button" aria-label="发送" onclick="window.sent++">发送</button></form></main>`,
    }));
    await page.goto('https://bridge.test/');
    await page.evaluate((options) => {
      window.__cpbPreferences = options.preferences;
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
      const project = { dirPath: '/project', name: '项目一', codexId: 'p1' };
      const row = { dirPath: project.dirPath, projectName: project.name, source: 'antigravity',
        id: 'agy', title: '示例对话', linked: true, primaryCodexId: 'paired', linkedCodexIds: ['older', 'paired'] };
      const rows = [row,
        { ...row, id: 'solo', source: 'codex', title: '原生对话', linked: false, primaryCodexId: 'solo', linkedCodexIds: [] },
        { ...row, id: 'local', title: '未关联', linked: false, primaryCodexId: '', linkedCodexIds: [] },
      ];
      window.messages = Array.from({ length: 80 }, (_, i) => ({
        role: 'assistant', text: '历史消息 ' + i, origin: 'antigravity',
      }));
      const localStates = new Map();
      window.__codexBridgeSend = (raw) => {
        const { id, action, params } = JSON.parse(raw);
        window.actions.push(action);
        const conv = rows.find((r) => r.id === params.id);
        if (action === 'continueAntigravity') {
          window.messages.push({ role: 'user', text: params.followUp, origin: 'codex' },
            { role: 'assistant', text: '回答 ' + params.followUp, origin: 'codex' });
        }
        if (action === 'setSidebarState') {
          if (['archive','pin'].includes(params.action)) localStates.set(params.id, params.action);
          else localStates.delete(params.id);
        }
        const data = {
          listProjects: { projects: [project] },
          linkedTimeline: options.mirror,
          listRecentConversations: {
            threadProjects: options.threadProjects,
            activeProject: options.path && ['paired','solo'].includes(params.threadId)
              ? { ...project, threadId:params.threadId } : undefined,
            aliases: options.mirror ? [row] : undefined,
            pinned: rows.filter(r=>localStates.get(r.id)==='pin'),
            archived: rows.filter(r=>localStates.get(r.id)==='archive'),
            conversations: rows.filter(r=>!localStates.has(r.id)).map((r) =>
            options.legacy ? { ...r, primaryCodexId: undefined } : r), nativeTimes: {} },
          listConversations: { conversations: rows },
          readContext: { files: options.files || [], raw: 'base', prose: 'base' },
          readConversation: {
            pendingContinuation: options.pending ? {text:'busy'} : null,
            ...conv, messages: window.messages, continuationPrompt: '完整历史',
            dispatchPlan: { mode: conv?.primaryCodexId ? 'resume' : 'in_place' },
          },
        }[action];
        if (action === 'saveInstructions') window.expectedRaw = params.expectedRaw;
        const deliver = () => window.__codexBridgeDeliver(JSON.stringify({ id, ok: !options.fail?.includes(action), data, error:'test-error' }));
        if (options.hold && action === 'listRecentConversations' && params.threadId !== 'other') window.deliver = deliver;
        else if (options.delay && action === 'listConversations') window.deliver = deliver;
        else deliver();
      };
    }, options);
    page.on('pageerror', err => assert.fail(err.message));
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

  await t.test('cancel deletion, report delete and sync failures, preserve conflicting edits', async t => {
    const page = await mountBridge(t, {files:[{name:'file', path:'/file'}],fail:['removeFile','syncNow','saveInstructions']});
    await openProject(page);
    page.once('dialog', dialog => dialog.dismiss());
    await page.click('[data-cpb-del-file]');
    assert.equal(await page.evaluate(()=>window.actions.includes('removeFile')),false);
    page.once('dialog', dialog => dialog.accept());
    await page.click('[data-cpb-del-file]');
    await page.getByText(/移除失败/).waitFor();
    await page.click('#cpb-detail-more');
    await page.click('#cpb-act-sync');
    await page.getByText(/同步失败/).waitFor();
    await page.click('#cpb-edit-inst-btn');
    await page.fill('#cpb-inst-editor','draft');
    await page.click('#cpb-inst-save');
    await page.getByText(/保存失败/).waitFor();
    assert.equal(await page.inputValue('#cpb-inst-editor'),'draft');
    assert.equal(await page.evaluate(()=>window.expectedRaw),'base');
  });

  await t.test('composition and filtering preserve the search element and card actions', async t => {
    const page = await mountBridge(t);
    await page.click('#cpb-sidebar-proj-btn');
    await page.waitForSelector('[data-cpb-open-dir]');
    const result = await page.evaluate(() => {
      const input = document.querySelector('#cpb-grid-search');
      input.focus();
      input.value = 'pinyin';
      input.dispatchEvent(new InputEvent('input',{isComposing:true}));
      const count = document.querySelectorAll('[data-cpb-open-dir]').length;
      input.value='项目';
      input.dispatchEvent(new CompositionEvent('compositionend'));
      return [count, input === document.activeElement, input.isConnected];
    });
    assert.deepEqual(result,[1,true,true]);
    await page.click('[data-cpb-open-dir]');
    await page.waitForSelector('#cpb-pd-composer');
  });

  await t.test('missing new-chat control keeps project text, media and unrelated draft', async t => {
    const page = await mountBridge(t);
    await openProject(page);
    await page.evaluate(() => document.querySelector('aside button[onclick]').remove());
    const action = page.locator('.cpb-nc-action-btn');
    assert.equal(await action.getAttribute('data-cpb-nc-action'), 'voice');
    await page.fill('#cpb-pd-composer','未发');
    assert.equal(await action.getAttribute('data-cpb-nc-action'), 'send');
    await page.press('#cpb-pd-composer','Enter');
    await page.getByText(/没有可用的新聊天按钮/).waitFor();
    assert.equal(await page.inputValue('#cpb-pd-composer'),'未发');
    assert.deepEqual(await page.evaluate(() => [window.sent,window.writes,window.originalEditor.textContent]), [0,0,'我的草稿']);
  });

  for (const scenario of ['wrong','stale','existingImage','ready']) await t.test('new chat verifies native destination: ' + scenario, async t => {
    const page = await mountBridge(t);
    await openProject(page);
    await page.evaluate(scenario => {
      const aside = document.querySelector('aside');
      const project = document.createElement('section');
      project.dataset.appActionSidebarProjectId = 'p1';
      project.innerHTML = '<button aria-label="在 项目一 中开始新聊天"></button>';
      aside.appendChild(project);
      project.firstChild.onclick = () => {
        aside.__reactFiber$test.memoizedProps.value.router.state.location.pathname = '/';
        const tb = window.originalEditor;
        tb.innerHTML = '<br>';
        const attachment = tb.closest('form').querySelector('[aria-label="移除附件"]');
        if (scenario === 'existingImage') attachment.ariaLabel = '移除图片';
        else attachment.remove();
        tb.parentElement.__reactFiber$test.memoizedProps.isHomeLayout = scenario !== 'stale';
        tb.parentElement.__reactFiber$test.memoizedProps.selectedProject = {projectId:scenario === 'wrong' ? 'p10' : 'p1'};
        tb.parentElement.__reactFiber$test.memoizedProps.composerController.setText = text => {
          window.writes++;
          tb.textContent = text;
        };
      };
    },scenario);
    const wrong = scenario !== 'ready';
    await page.fill('#cpb-pd-composer','test');
    await page.press('#cpb-pd-composer','Enter');
    if (scenario === 'existingImage') await page.getByText(/已有草稿或附件/).waitFor();
    else if (wrong) await page.getByText(/未能确认新聊天/).waitFor();
    else await page.waitForFunction(()=> window.sent === 1);
    assert.deepEqual(await page.evaluate(()=> [window.sent,window.writes]),wrong?[0,0]:[1,1]);
  });

  await t.test('busy reader keeps pasted image and message on rejection', async t => {
    const page = await mountBridge(t,{pending:true});
    await page.click('[data-cpb-recent="local"]');
    const input = page.locator('#cpb-followup-input');
    await input.fill('等一下');
    await input.evaluate(el=>{
      const dt = new DataTransfer();
      dt.items.add(new File(['xyz'],'one.png',{type:'image/png'}));
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}));
    });
    await page.waitForSelector('.cpb-nc-media-chip');
    await input.press('Enter');
    await page.getByText(/请等待当前对话/).waitFor();
    assert.equal(await page.locator('.cpb-nc-media-chip').count(),1);
    assert.equal(await input.inputValue(),'等一下');
  });

  await t.test('default settings leave native disclosures alone', async t => {
    const page = await mountBridge(t);
    const clicks = await page.evaluate(async ()=>{
      let clicks = 0;
      const turn = document.createElement('div');
      turn.dataset.turnTranscript='collapsed';
      turn.innerHTML='<button data-turn-disclosure-button aria-expanded="false"></button>';
      turn.firstChild.onclick=()=>clicks++;
      document.body.appendChild(turn);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return clicks;
    });
    assert.equal(clicks,0);
  });

  await t.test('project follows live sidebar rename by thread ID while preserving the draft', async t => {
    const page = await mountBridge(t);
    page.setDefaultTimeout(2200);
    await page.evaluate(() => document.querySelector('aside').insertAdjacentHTML('afterbegin',
      '<section><h2>置顶</h2><div data-sidebar-archive-thread-id="solo"><span data-thread-title><span data-marquee-content>侧栏名称</span></span></div></section>'));
    await openProject(page);
    const label = '[data-cpb-conv-id="solo"] .cpb-chat-title';
    assert.equal(await page.textContent(label),'侧栏名称');
    await page.fill('#cpb-pd-composer','未发送的文字');
    await page.click('[data-cpb-filter="all"]');
    assert.equal(await page.inputValue('#cpb-pd-composer'),'未发送的文字');
    await page.evaluate(() => { document.querySelector('[data-marquee-content]').firstChild.data='重命名后'; });
    await page.waitForFunction(sel => document.querySelector(sel)?.textContent === '重命名后', label);
    assert.equal(await page.inputValue('#cpb-pd-composer'),'未发送的文字');
    assert.equal(await page.textContent('[data-cpb-conv-id="agy"] .cpb-chat-title'),'示例对话');
  });

  await t.test('local pin, unpin, archive and restore operate without opening a thread', async t => {
    const page = await mountBridge(t);
    page.setDefaultTimeout(2500);
    const row = page.locator('[data-cpb-item]:has([data-cpb-recent="local"])');
    const click = async name => {
      await row.hover();
      await row.locator('[data-cpb-action='+name+']').click();
    };
    await click('pin');
    await page.waitForSelector('[data-cpb-pins] [data-cpb-recent="local"]');
    await click('unpin');
    await page.waitForSelector('[data-cpb-item=recent] [data-cpb-recent="local"]');
    await click('archive');
    await row.waitFor({state:'detached'});
    await page.click('#cpb-sidebar-proj-btn');
    await page.click('#cpb-archive');
    await page.click('[data-cpb-restore]');
    await row.waitFor();
    assert.equal(await page.locator('[data-cpb-restore]').count(),0);
    assert.deepEqual(await page.evaluate(()=>window.routes),[]);
    await page.click('#cpb-native-archive');
    assert.deepEqual(await page.evaluate(()=>window.routes),['/settings/archived-chats']);
  });

  await t.test('linked controls forward only to primary native buttons and never open a chat', async t => {
    const page = await mountBridge(t);
    page.setDefaultTimeout(2500);
    await page.evaluate(()=>{
      const entry=document.querySelector('[data-sidebar-archive-thread-id="paired"]');
      window.forwarded=[];
      for (const action of ['置顶聊天','归档聊天']) {
        const b=document.createElement('button');
        b.ariaLabel=action;
        b.onclick=()=>window.forwarded.push(action);
        entry.appendChild(b);
      }
    });
    const row=page.locator('[data-cpb-item]:has([data-cpb-recent="agy"])');
    await row.hover();
    await row.locator('[data-cpb-action=pin]').click();
    await row.locator('[data-cpb-action=archive]').click();
    assert.deepEqual(await page.evaluate(()=>[window.forwarded,window.routes,window.actions.includes('setSidebarState')]),
      [['置顶聊天','归档聊天'],[],false]);
  });

  await t.test('sidebar navigation and chat titles follow the native UI scale', async t => {
    const page = await mountBridge(t);
    for (const size of ['14px', '16px']) {
      const styles = await page.evaluate(size => {
        document.documentElement.style.setProperty('--font-ui-size', size);
        return ['#cpb-sidebar-proj-btn .cpb-sb-left', '[data-cpb-recent] > span'].map(selector => {
          const style = getComputedStyle(document.querySelector(selector));
          return [style.fontSize, style.fontWeight];
        });
      }, size);
      assert.deepEqual(styles, [[size, '430'], [size, '430']]);
    }
  });

  await t.test('recent rows show only conversation titles, including on hover', async t => {
    const page = await mountBridge(t);
    const row = page.locator('[data-cpb-recent="agy"]');
    assert.equal(await row.textContent(), '示例对话');
    assert.equal(await row.getAttribute('title'), '示例对话');
    assert.equal(await page.locator('[data-cpb-recent] small').count(), 0);
  });

  await t.test('first frame uses the destination project without waiting for a sidebar refresh', async t => {
    const page = await mountBridge(t, {hold:true, threadProjects:[
      {name:'项目一',dirPath:'/project',threadIds:['solo','paired','older']},
      {name:'项目二',dirPath:'/second',threadIds:['pin']},
    ]});
    const samples = await page.evaluate(async () => {
      const header = document.createElement('header');
      header.className = 'shell-header-controls';
      document.body.append(header);
      const router = document.querySelector('aside').__reactFiber$test.memoizedProps.value.router;
      const beforePaint = [];
      for (const id of ['solo','paired','pin','unrelated','older']) {
        await new Promise(resolve => requestAnimationFrame(() => {
          router.navigate('/local/' + id);
          header.innerHTML = '<button class="conversation-header-control"><span class="block truncate">原名</span></button>';
          // React may replace the title inside an animation frame. A second
          // animation frame would expose the bare title for one paint.
          queueMicrotask(() => {
            beforePaint.push(header.querySelector('#cpb-native-path button:last-of-type')?.textContent || '');
            resolve();
          });
        }));
      }
      return beforePaint;
    });
    assert.deepEqual(samples,['项目一','项目一','项目二','','项目一']);
    await page.click('#cpb-native-path button:last-of-type');
    assert.equal(await page.textContent('.cpb-detail-shell h1'),'项目一');
  });

  await t.test('native and linked titles keep their menu, navigate to project and clear on route changes', async t => {
    const page = await mountBridge(t,{path:true});
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend',
        '<header class="shell-header-controls"><div style="display:flex"><div class="pointer-events-auto no-drag"><button class="conversation-header-control"><span class="block truncate">原名</span></button></div></div></header>');
      window.titleButton = document.querySelector('.conversation-header-control');
      window.openedMenu = 0;
      window.titleButton.onclick = () => window.openedMenu++;
    });
    const parent = page.locator('#cpb-native-path button:last-of-type');
    for (const id of ['solo','agy']) {
      await page.click('[data-cpb-recent="'+id+'"]');
      await parent.waitFor();
      assert.equal(await parent.textContent(),'项目一');
      assert.equal(await parent.evaluate(el=>getComputedStyle(el).webkitAppRegion),'no-drag');
      assert.equal(await page.textContent('.conversation-header-control'),id==='agy'?'示例对话':'原名');
      await parent.click();
      assert.equal(await page.textContent('.cpb-detail-shell h1'),'项目一');
      await page.keyboard.press('Alt+Shift+P');
    }
    await page.click('.conversation-header-control');
    assert.deepEqual(await page.evaluate(()=>[window.openedMenu,window.sent,window.originalEditor.textContent]),[1,0,'我的草稿']);
    await page.click('#cpb-native-path button:first-child');
    await page.waitForSelector('.cpb-grid-shell');
    await page.keyboard.press('Alt+Shift+P');
    await page.evaluate(()=>{
      document.querySelector('aside').__reactFiber$test.memoizedProps.value.router.navigate('/local/other');
      document.body.append(document.createElement('div'));
    });
    await page.waitForSelector('#cpb-native-path',{state:'detached'});
    assert.equal(await page.evaluate(()=>window.titleButton===document.querySelector('.conversation-header-control')),true);
  });

  await t.test('linked header follows sidebar and releases the native label on navigation', async t => {
    const page = await mountBridge(t);
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
      '<header class="shell-header-controls"><button class="conversation-header-control"><span class="block truncate">原名</span></button></header>'));
    await page.click('[data-cpb-recent="agy"]');
    await page.waitForSelector('[data-cpb-alias="示例对话"]', {timeout: 2000});
    assert.equal(await page.textContent('[data-cpb-alias]'), '示例对话');
    await page.click('[data-cpb-recent="solo"]');
    assert.equal(await page.locator('[data-cpb-alias]').count(), 0);
    assert.equal(await page.textContent('header span'), '原名');
  });

  await t.test('past memory feedback never replaces an answer or hides real user text', async t => {
    const page = await mountBridge(t, {preferences:{expandTurns:true,hideMemoryFeedback:true}});
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', `<div data-content-search-turn-key="turn">
        <div data-turn-transcript="collapsed">
          <button data-turn-disclosure-button aria-expanded="false">用时</button>
          <div data-open="true" id="answer">完整答案</div>
          <div data-open="true" id="real"><div data-transcript-key="activity-standalone:user-message:1"><div data-user-message-bubble>〔bm-bridge 收尾检查〕用户原文</div></div></div>
          <div data-open="true" id="feedback"><div data-transcript-key="activity-standalone:user-message:2"><div data-user-message-bubble>〔bm-bridge 收尾检查〕提示</div>钩子反馈</div></div>
          <div data-open="true" id="ack"><div data-transcript-key="assistant-item"><div data-search-markdown><p>已记。</p></div></div></div>
        </div></div>`);
      document.querySelector('[data-turn-disclosure-button]').onclick = function () {
        this.setAttribute('aria-expanded', String(this.getAttribute('aria-expanded') !== 'true'));
      };
    });
    await page.waitForSelector('[data-turn-disclosure-button][aria-expanded=true]', {timeout: 2000});
    for (const id of ['answer','real']) assert.equal(await page.isVisible('#' + id), true);
    for (const id of ['ack','feedback']) assert.equal(await page.isVisible('#' + id), false);
    await page.click('[data-turn-disclosure-button]');
    await page.evaluate(() => { document.querySelector('#ack p').textContent = '这是需要保留的回答'; });
    await page.waitForSelector('#ack', {timeout: 2000});
    assert.equal(await page.getAttribute('[data-turn-disclosure-button]', 'aria-expanded'), 'false');
    await page.evaluate(() => window.__codexBridgeCleanup());
    assert.equal(await page.isVisible('#feedback'), true);
  });

  await t.test('mirrors exchanges around the native turn, safely and only on the linked route', async t => {
    const page = await mountBridge(t, {mirror: [
      {before:'t1', turns:[{question:'earlier',answer:'<img src=x> **text**'}]},
      {after:'t1', turns:[{question:'later',answer:'last'}]},
    ]});
    await page.evaluate(()=>{
      document.querySelector('main').insertAdjacentHTML('afterbegin',
        '<div data-content-search-turn-key="t1"><div data-response-update-thread="paired">original</div></div>');
    });
    await page.click('[data-cpb-recent="agy"]');
    await page.waitForSelector('.cpb-peer-history strong');
    assert.equal(await page.locator('.cpb-peer-history').first().evaluate(el => el.translate), false);
    assert.deepEqual(await page.locator('[data-content-search-turn-key] > *').evaluateAll(
      els=>els.map(el=>el.querySelector('.cpb-peer-question')?.textContent || el.textContent)),
      ['earlier','original','later']);
    assert.equal(await page.locator('.cpb-peer-history img').count(),0);
    await page.click('[data-cpb-recent="solo"]');
    await page.waitForSelector('.cpb-peer-history',{state:'detached'});
    assert.equal(await page.locator('.ProseMirror').textContent(),'我的草稿');
    assert.equal(await page.evaluate(()=>window.sent+window.writes),0);
  });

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
    await page.evaluate(() => document.querySelector('[data-sidebar-archive-thread-id="paired"]').insertAdjacentHTML(
      'afterbegin', '<button aria-label="归档聊天" onclick="window.archived=true"></button>'));
    await openProject(page);
    await page.click('[data-cpb-conv-id="agy"]');
    assert.equal(await page.getAttribute('#cpb-projects-view', 'data-open'), 'false');
    assert.equal(await page.evaluate(() => Boolean(window.archived)), false);
    assert.deepEqual(await page.evaluate(() => [window.rowClicks, window.news, window.sent]), [1, 0, 0]);
  });

  await t.test('titlebar buttons opt out of window dragging and return to the correct project', async t => {
    const page = await mountBridge(t);
    const checkButton = async selector => {
      const button = page.locator(selector);
      await button.waitFor();
      assert.equal(await button.evaluate(el => getComputedStyle(el).webkitAppRegion), 'no-drag');
    };
    await page.click('[data-cpb-recent="local"]');
    await page.waitForSelector('#cpb-followup-input');
    for (const selector of ['#cpb-r-grid', '#cpb-r-detail', '#cpb-r-copy']) await checkButton(selector);
    await page.click('#cpb-r-detail');
    assert.equal(await page.textContent('.cpb-detail-shell h1'), '项目一');
    await page.waitForSelector('[data-cpb-conv-id="local"]');
    await checkButton('#cpb-back-grid');
    await page.click('#cpb-back-grid');
    await page.click('[data-cpb-open-dir]');
    await page.click('[data-cpb-history]');
    await checkButton('#cpb-r-detail');
    await page.press('#cpb-r-detail', 'Enter');
    assert.equal(await page.textContent('.cpb-detail-shell h1'), '项目一');
    assert.deepEqual(await page.evaluate(() => [window.routes, window.sent]), [[], 0]);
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
