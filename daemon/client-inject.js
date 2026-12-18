/* Codex Project Bridge — 1:1 Claude-Style Projects Workspace for Codex Desktop */
(() => {
  'use strict';

  const VERSION = '2.6.0';
  const prefs = window.__cpbPreferences || {};
  const GEN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (typeof window.__codexBridgeCleanup === 'function') {
    try { window.__codexBridgeCleanup(); } catch {}
  }
  // Unconditionally purge any orphaned DOM nodes from prior failed/raced injections
  document.querySelectorAll('#cpb-sidebar-proj-btn, #cpb-projects-view, #cpb-toast, #cpb-projects-v2-style').forEach((el) => {
    try { el.remove(); } catch {}
  });

  const cleanupFns = [];
  const onCleanup = (fn) => cleanupFns.push(fn);

  // ------------------------------------------------------------------ RPC Bridge (CDP Runtime.addBinding)
  let reqSeq = 1;
  const pending = new Map();

  window.__codexBridgeDeliver = (raw) => {
    let msg;
    try { msg = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (msg.ok) entry.resolve(msg.data);
    else entry.reject(new Error(msg.error || 'Bridge RPC failed'));
  };

  function rpc(action, params = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (typeof window.__codexBridgeSend !== 'function') {
        reject(new Error('Bridge binding not ready'));
        return;
      }
      const id = `cpb_${Date.now()}_${reqSeq++}`;
      const timer = timeoutMs && setTimeout(() => {
        pending.delete(id);
        reject(new Error(`RPC timeout: ${action}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        window.__codexBridgeSend(JSON.stringify({ id, action, params }));
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  }

  // ------------------------------------------------------------------ Icons (match Anti-Claude)
  const SVG_FOLDER = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 4.4c0-.7.55-1.25 1.25-1.25h2.7l1.3 1.35h5.1c.7 0 1.25.55 1.25 1.25v5.85c0 .7-.55 1.25-1.25 1.25H3.45c-.7 0-1.25-.55-1.25-1.25V4.4Z"/></svg>`;
  const SVG_CHEVRON_R = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg>`;
  const SVG_SEARCH = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.2" cy="7.2" r="4.6"/><path d="m10.8 10.8 2.9 2.9"/></svg>`;
  const SVG_SORT = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3v10m0 0-2-2m2 2 2-2M11 13V3m0 0-2 2m2-2 2 2"/></svg>`;
  const SVG_PLUS = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>`;
  const SVG_EDIT = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M11.4 2.4a1.55 1.55 0 0 1 2.2 2.2L5.5 12.7l-3 .8.8-3 8.1-8.1Z"/></svg>`;
  const SVG_SEND = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12.6V3.6m0 0-3.6 3.6M8 3.6l3.6 3.6"/></svg>`;
  const SVG_MORE = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="3.5" cy="8" r="1.15"/><circle cx="8" cy="8" r="1.15"/><circle cx="12.5" cy="8" r="1.15"/></svg>`;
  const SVG_COMPUTER = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3" width="11.6" height="7.8" rx="1.4"/><path d="M1.4 12.6h13.2"/></svg>`;
  const SVG_MIC = `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="7.4" y="3" width="5.2" height="8.8" rx="2.6"/><path d="M4.6 9.8a5.4 5.4 0 0 0 10.8 0M10 15.2v2.4"/></svg>`;
  const SVG_VOICE = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="6.1" width="1.5" height="3.8" rx="0.75"/><rect x="6" y="3.2" width="1.5" height="9.6" rx="0.75"/><rect x="9" y="4.8" width="1.5" height="6.4" rx="0.75"/><rect x="12" y="6.1" width="1.5" height="3.8" rx="0.75"/></svg>`;

  // ------------------------------------------------------------------ Helpers
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTimeAgo(ms) {
    if (!ms) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return '刚刚';
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day} 天前`;
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function renderLightweightMarkdown(raw) {
    const cleaned = String(raw || '').replace(/\r\n/g, '\n').trim().replace(/\n{3,}/g, '\n\n');
    let text = escapeHtml(cleaned);
    const codeBlocks = [];
    text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, body) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre class="cpb-md-pre"><code>${body.replace(/\n+$/, '')}</code></pre>`);
      return `@@CODEBLOCK_${idx}@@`;
    });
    text = text.replace(/`([^`\n]+)`/g, '<code class="cpb-md-code">$1</code>');
    text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="cpb-md-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/^###\s+(.+)$/gm, '<div class="cpb-md-h3">$1</div>');
    text = text.replace(/^##\s+(.+)$/gm, '<div class="cpb-md-h2">$1</div>');
    text = text.replace(/^#\s+(.+)$/gm, '<div class="cpb-md-h1">$1</div>');
    text = text.replace(/(<\/div>)\n+/g, '$1');
    text = text.replace(/@@CODEBLOCK_(\d+)@@\n?/g, (_, i) => codeBlocks[Number(i)] || '');
    return text;
  }

  function findVisibleNativeComposer() {
    const view = document.getElementById('cpb-projects-view');
    const tbs = Array.from(document.querySelectorAll('div.ProseMirror[contenteditable="true"]')).filter(
      (el) => !view || !view.contains(el)
    );
    const tb =
      tbs.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 40 && r.height > 10;
      }) ||
      null;
    if (!tb) return { tb: null, cc: null, scope: null };
    let cc = null;
    const fKey = tb.parentElement && Object.keys(tb.parentElement).find((k) => k.startsWith('__reactFiber$'));
    let f = fKey ? tb.parentElement[fKey] : null;
    for (let i = 0; i < 18 && f && !cc; i++) {
      if (f.memoizedProps?.composerController?.view) cc = f.memoizedProps.composerController;
      f = f.return;
    }
    let scope = tb;
    for (let i = 0; i < 8 && scope?.parentElement; i++) scope = scope.parentElement;
    return { tb, cc, scope };
  }

  function findCodexRouter() {
    const root = document.querySelector('aside.app-shell-left-panel') || document.querySelector('aside') || document.body.firstElementChild;
    if (!root) return null;
    const fKey = Object.keys(root).find((k) => k.startsWith('__reactFiber$'));
    let f = fKey ? root[fKey] : null;
    let steps = 0;
    while (f && steps < 400) {
      const v = f.memoizedProps?.value;
      if (v && v.router && typeof v.router.navigate === 'function') return v.router;
      f = f.return;
      steps++;
    }
    return null;
  }

  function getActiveCodexThreadIdFromRouter() {
    const router = findCodexRouter();
    const p = String(router?.state?.location?.pathname || '');
    const m = p.match(/^\/local\/([a-zA-Z0-9_-]+)\/?$/i);
    return m ? m[1] : '';
  }

  const threadButton = 'button:is([data-app-action-sidebar-thread-row], [data-thread-title], :has([data-thread-title]))';

  // Navigating to an existing chat must not depend on an active or empty
  // composer. Codex owns the entire conversation, including in-progress turns.
  async function navigateToCodexThread(id) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) return false;
    const router = findCodexRouter();
    if (router) {
      if (getActiveCodexThreadIdFromRouter() === id) return true;
      try {
        await router.navigate(`/local/${id}`);
        // Some desktop versions commit the route after navigate() resolves.
        for (let i = 0; i < 12; i++) {
          if (getActiveCodexThreadIdFromRouter() === id) return true;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return getActiveCodexThreadIdFromRouter() === id;
      } catch { return false; }
    }
    const row = findSidebarAside()?.querySelector(
      `[data-sidebar-archive-thread-id="${id}"] ${threadButton}, a[href="/local/${id}"]`
    );
    if (!row || row.matches(':disabled,[aria-disabled="true"]')) return false;
    row.click();
    return true;
  }

  function findNativeComposerControls() {
    const aside = document.querySelector('aside.app-shell-left-panel') || document.querySelector('aside');
    const view = document.getElementById('cpb-projects-view');
    const { scope } = findVisibleNativeComposer();
    if (!scope || (view && view.contains(scope))) return { permBtn: null, modelBtn: null, micBtn: null, voiceBtn: null };
    const btns = Array.from(scope.querySelectorAll('button')).filter(
      (b) => (!view || !view.contains(b)) && (!aside || !aside.contains(b))
    );
    const permBtn = btns.find((b) => /更改权限|permission|access/i.test(b.getAttribute('aria-label') || '')) || null;
    const micBtn = btns.find((b) => /听写|dictat/i.test(b.getAttribute('aria-label') || '')) || null;
    const voiceBtn = btns.find((b) => /语音|voice/i.test(b.getAttribute('aria-label') || '')) || null;
    const modelBtn =
      btns.find(
        (b) =>
          b !== permBtn &&
          b !== micBtn &&
          b !== voiceBtn &&
          /GPT|o[134]|Astra|Codex|Claude/i.test(b.textContent || '')
      ) || null;
    return { permBtn, modelBtn, micBtn, voiceBtn };
  }

  function readNativeComposerState() {
    const { permBtn, modelBtn } = findNativeComposerControls();
    const permText = permBtn ? (permBtn.textContent || '').replace(/\s+/g, ' ').trim() : '完全访问';
    let modelMain = 'GPT-6.3 Astra';
    let modelEffort = '高';
    if (modelBtn) {
      const raw = (modelBtn.innerText || modelBtn.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      // Deduplicate doubled hidden spans if innerText didn't filter
      const half = raw.length % 2 === 0 ? raw.slice(0, raw.length / 2) : '';
      const clean = half && raw === half + half ? half.trim() : raw;
      const m = clean.match(/^(.*?)\s+(低|中|高|极高|Low|Medium|High|Extra|XHigh)$/i);
      if (m) {
        modelMain = m[1].trim();
        modelEffort = m[2].trim();
      } else if (clean) {
        modelMain = clean;
        modelEffort = '';
      }
    }
    return { permText: permText || '完全访问', modelMain, modelEffort };
  }

  function isDarkTheme() {
    const html = document.documentElement;
    if (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark') return true;
    if (html.classList.contains('light') || html.getAttribute('data-theme') === 'light') return false;
    try {
      const bg = getComputedStyle(document.body).backgroundColor || '';
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]) < 128;
    } catch {}
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // ------------------------------------------------------------------ Styles (1:1 Anti-Claude Light/Dark)
  const styleEl = document.createElement('style');
  styleEl.id = 'cpb-projects-v2-style';
  styleEl.textContent = `
.cpb-peer-history { display:block; width:100%; min-width:0; color:inherit; font:inherit; line-height:1.65; text-align:start; overflow-wrap:anywhere; user-select:text; }
.cpb-peer-history article { padding:16px 8px 10px; }
.cpb-peer-history small { display:flex; align-items:center; gap:10px; margin:0 0 14px; font-size:12px; opacity:.65; }
.cpb-peer-history small::after { content:''; flex:1; height:1px; background:currentColor; opacity:.18; }
.cpb-peer-history .cpb-peer-question { margin:0 0 18px auto; padding:9px 15px; border-radius:18px; width:fit-content; max-width:82%; background:color-mix(in srgb,currentColor 7%,transparent); white-space:pre-wrap; }
.cpb-peer-history :is(p,h4) { margin:0 0 .6em; white-space:pre-wrap; }
.cpb-peer-history h4 { font-weight:600; }
.cpb-peer-history code,.cpb-peer-history pre { padding:2px 5px; background:color-mix(in srgb,currentColor 7%,transparent); border-radius:5px; font-size:.92em; }
.cpb-peer-history pre { padding:10px; overflow:auto; }
.cpb-peer-history table { width:100%; border-collapse:collapse; margin:.8em 0; }
.cpb-peer-history td { padding:7px 3px; border-bottom:1px solid color-mix(in srgb,currentColor 14%,transparent); }
.cpb-peer-history tr:first-child { font-weight:600; }
    [data-cpb-memory-feedback] { display: none !important; }
    #cpb-sidebar-proj-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: var(--nav-item-height, var(--height-token-row, 30px));
      padding: 5px 8px;
      margin: 0;
      border: none;
      border-radius: 10px;
      background: transparent;
      color: inherit;
      font-family: inherit;
      cursor: pointer;
      transition: background-color 110ms ease;
      box-sizing: border-box;
    }
    #cpb-sidebar-proj-btn:hover {
      background: rgba(26, 28, 31, 0.055);
    }
    #cpb-sidebar-proj-btn[data-active="true"] {
      background: rgba(26, 28, 31, 0.075);
    }
    html.dark #cpb-sidebar-proj-btn:hover,
    body.dark #cpb-sidebar-proj-btn:hover {
      background: rgba(255, 255, 255, 0.07);
    }
    html.dark #cpb-sidebar-proj-btn[data-active="true"],
    body.dark #cpb-sidebar-proj-btn[data-active="true"] {
      background: rgba(255, 255, 255, 0.11);
    }
    #cpb-sidebar-proj-btn .cpb-sb-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    #cpb-sidebar-proj-btn .cpb-sb-chev {
      opacity: 0.45;
      display: inline-flex;
    }

    [data-cpb-item] { position: relative; min-width: 0; width: 100%; }
    [data-cpb-item]:is(:hover,:focus-within) > [data-cpb-recent] {
      padding-inline-end: 54px;
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
    .cpb-row-actions {
      display: inline-flex; flex: none; align-items: center; gap: 1px;
      opacity: 0; pointer-events: none; transition: opacity 90ms;
    }
    [data-cpb-item] > .cpb-row-actions {
      position: absolute; right: 4px; top: 50%; transform: translateY(-50%);
    }
    :is([data-cpb-item],.cpb-chat-entry):is(:hover,:focus-within) > .cpb-row-actions {
      pointer-events: auto; opacity: 1;
    }
    .cpb-row-actions > button {
      display: grid; place-items: center; width: 23px; height: 23px; padding: 0;
      border: 0; border-radius: 6px; cursor: pointer; background: transparent;
      color: inherit; opacity: .65;
    }
    .cpb-row-actions > button:hover, .cpb-row-actions > button:focus-visible {
      background: color-mix(in srgb, currentColor 10%, transparent); opacity: 1;
    }
    .cpb-archived-row { display:flex; align-items:center; gap:10px; padding:12px 0; border-bottom:1px solid var(--cpb-border); }
    .cpb-archived-row > span { flex:1; min-width:0; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    [data-cpb-recent] {
      display: flex;
      align-items: center;
      height: var(--nav-item-height, var(--height-token-row, 30px));
      width: 100%;
      padding: 5px 8px;
      border: 0;
      border-radius: 9px;
      text-align: left;
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
      box-sizing: border-box;
    }
    [data-cpb-recent]:hover, [data-cpb-recent][aria-current="page"] {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
    [data-cpb-recent] > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* Use the same typography as native navigation and thread labels. */
    #cpb-sidebar-proj-btn, [data-cpb-recent], [data-cpb-pins] > div:not([data-cpb-item]),
    #cpb-recent-fallback > div:not([data-cpb-item]) {
      font-size: var(--font-ui-size, var(--text-base, 14px));
      font-weight: var(--font-ui-weight, 430);
      line-height: 1.5;
    }
    [data-cpb-recent] { line-height: calc(20 / 14); }
    #cpb-sidebar-proj-btn, [data-cpb-recent] {
      color: var(--color-text, inherit);
    }
    #cpb-sidebar-proj-btn[data-active="true"], [data-cpb-recent][aria-current="page"] {
      color: var(--color-text-emphasis, inherit);
    }
    [data-cpb-pins] > div:not([data-cpb-item]), #cpb-recent-fallback > div:not([data-cpb-item]) {
      font-weight: 500;
    }
    [data-cpb-folded-recent],
    [data-cpb-hidden-native-projects="1"] {
      display: none !important;
    }
    [data-radix-popper-content-wrapper] {
      z-index: 2147482600 !important;
    }

    /* Full Right-Pane Projects View (leaves sidebar intact!) */
    #cpb-projects-view {
      --cpb-bg: #FFFFFF;
      --cpb-card: #F6F6F3;
      --cpb-card-hover: #EFEFEA;
      --cpb-surface: #FFFFFF;
      --cpb-border: rgba(20, 20, 19, 0.09);
      --cpb-border-strong: rgba(20, 20, 19, 0.14);
      --cpb-ink: #141413;
      --cpb-ink-2: #262422;
      --cpb-muted: #73726C;
      --cpb-tag-bg: #EFEFEB;
      --cpb-btn-dark-bg: #141413;
      --cpb-btn-dark-fg: #FFFFFF;
      --cpb-agy: #C96442;
      --cpb-agy-bg: rgba(201, 100, 66, 0.10);
      --cpb-codex: #0E7C66;
      --cpb-codex-bg: rgba(14, 124, 102, 0.10);

      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      left: var(--cpb-sb-width, 260px);
      z-index: 2147482000;
      background: var(--cpb-bg);
      color: var(--cpb-ink);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "SF Pro Text", sans-serif;
      display: none;
      flex-direction: column;
      overflow: hidden;
      border-left: 1px solid var(--cpb-border);
    }
    #cpb-projects-view.cpb-dark {
      --cpb-bg: #212120;
      --cpb-card: #282826;
      --cpb-card-hover: #30302D;
      --cpb-surface: #252524;
      --cpb-border: rgba(255, 255, 255, 0.085);
      --cpb-border-strong: rgba(255, 255, 255, 0.14);
      --cpb-ink: #ECECE8;
      --cpb-ink-2: #DFDFDA;
      --cpb-muted: #989790;
      --cpb-tag-bg: #32322F;
      --cpb-btn-dark-bg: #ECECE8;
      --cpb-btn-dark-fg: #141413;
      --cpb-agy: #E07A57;
      --cpb-agy-bg: rgba(224, 122, 87, 0.16);
      --cpb-codex: #34B399;
      --cpb-codex-bg: rgba(52, 179, 153, 0.16);
    }
    #cpb-projects-view[data-open="true"] {
      display: flex;
    }

    .cpb-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 36px 48px 56px;
    }
    .cpb-grid-shell {
      max-width: 920px;
      margin: 0 auto;
    }
    .cpb-grid-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 24px;
    }
    .cpb-h1 {
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.02em;
      margin: 0;
      color: var(--cpb-ink);
    }
    .cpb-grid-controls {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .cpb-search-wrap {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid var(--cpb-border-strong);
      background: var(--cpb-surface);
      color: var(--cpb-muted);
    }
    .cpb-search-wrap input {
      border: none;
      background: transparent;
      color: var(--cpb-ink);
      font-size: 13px;
      width: 170px;
      outline: none;
    }
    .cpb-pill-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 34px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid var(--cpb-border-strong);
      background: var(--cpb-surface);
      color: var(--cpb-ink);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 110ms ease;
    }
    .cpb-pill-btn[hidden] { display: none; }
    .cpb-pill-btn:hover { background: var(--cpb-card); }
    .cpb-pill-btn-dark {
      background: var(--cpb-btn-dark-bg);
      color: var(--cpb-btn-dark-fg);
      border-color: transparent;
    }
    .cpb-pill-btn-dark:hover { opacity: 0.9; background: var(--cpb-btn-dark-bg); }

    /* Level 1: 2-column project cards (1:1 Figure 2) */
    .cpb-card-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 780px) {
      .cpb-card-grid { grid-template-columns: 1fr; }
    }
    .cpb-proj-card {
      text-align: left;
      padding: 18px 20px;
      border-radius: 12px;
      border: 1px solid var(--cpb-border);
      background: var(--cpb-card);
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease, transform 120ms ease;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-height: 78px;
      box-sizing: border-box;
    }
    .cpb-proj-card:hover {
      background: var(--cpb-card-hover);
      border-color: var(--cpb-border-strong);
      transform: translateY(-1px);
    }
    .cpb-proj-card-name {
      font-size: 14.5px;
      font-weight: 550;
      color: var(--cpb-ink);
      line-height: 1.35;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cpb-proj-card-meta {
      font-size: 12.5px;
      color: var(--cpb-muted);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    /* Level 2: Project Detail (1:1 Figure 1) */
    .cpb-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 28px 8px;
      flex-shrink: 0;
    }
    /* The native titlebar's drag region overlaps the project overlay. */
    #cpb-projects-view .cpb-topbar button {
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    #cpb-native-path {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 0 1 auto;
      min-width: 0;
      max-width: min(42vw, 440px);
      color: var(--color-text-secondary, color-mix(in srgb, currentColor 65%, transparent));
      font-size: var(--text-conversation-title, 13px);
      white-space: nowrap;
      pointer-events: auto;
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    #cpb-native-path button {
      flex: none;
      color: inherit;
      font: inherit;
      background: transparent;
      border: 0;
      border-radius: 5px;
      cursor: pointer;
      padding: 3px 5px;
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    #cpb-native-path button:last-of-type {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #cpb-native-path button:is(:hover,:focus-visible) {
      color: var(--color-text-primary, inherit);
      background: color-mix(in srgb, currentColor 9%, transparent);
    }
    .cpb-crumb {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      color: var(--cpb-muted);
    }
    .cpb-crumb button {
      border: none;
      background: transparent;
      color: var(--cpb-muted);
      font-size: 13px;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 5px;
    }
    .cpb-crumb button:hover {
      color: var(--cpb-ink);
      background: var(--cpb-card);
    }
    .cpb-crumb-cur {
      color: var(--cpb-ink);
      font-weight: 500;
      max-width: 420px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cpb-detail-shell {
      max-width: 1020px;
      margin: 0 auto;
    }
    .cpb-detail-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 22px;
      position: relative;
    }
    .cpb-more-btn {
      width: 30px;
      height: 30px;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: var(--cpb-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .cpb-more-btn:hover { background: var(--cpb-card); color: var(--cpb-ink); }
    .cpb-more-menu {
      position: absolute;
      right: 0;
      top: 36px;
      min-width: 190px;
      background: var(--cpb-surface);
      border: 1px solid var(--cpb-border-strong);
      border-radius: 10px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.16);
      padding: 5px;
      z-index: 20;
      display: none;
      flex-direction: column;
      gap: 2px;
    }
    .cpb-more-menu.open { display: flex; }
    .cpb-more-menu button {
      border: none;
      background: transparent;
      color: var(--cpb-ink);
      font-size: 12.5px;
      text-align: left;
      padding: 7px 10px;
      border-radius: 7px;
      cursor: pointer;
    }
    .cpb-more-menu button:hover { background: var(--cpb-card); }

    .cpb-detail-cols {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 338px;
      gap: 36px;
      align-items: start;
    }
    @media (max-width: 900px) {
      .cpb-detail-cols { grid-template-columns: 1fr; }
    }

    /* Native Codex Composer 1:1 Replica (shared by Level 2 Project Detail & Level 3 Reader) */
    .cpb-nc-outer {
      width: 100%;
      display: flex;
      flex-direction: column;
    }
    .cpb-nc-tray {
      display: flex;
      align-items: center;
      gap: 14px;
      margin: 0 12px -12px;
      padding: 7px 14px 17px;
      border-radius: 16px 16px 0 0;
      background: #F4F4F3;
      color: var(--cpb-ink-2);
      font-size: 12.5px;
      line-height: 1.2;
      position: relative;
      z-index: 1;
    }
    #cpb-projects-view.cpb-dark .cpb-nc-tray {
      background: #242422;
    }
    .cpb-nc-tray-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: none;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 12.5px;
      padding: 2px 4px;
      border-radius: 6px;
      cursor: default;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 280px;
    }
    .cpb-nc-tray-item.clickable {
      cursor: pointer;
      color: var(--cpb-muted);
    }
    .cpb-nc-tray-item.clickable:hover {
      background: rgba(20, 20, 19, 0.05);
      color: var(--cpb-ink);
    }
    #cpb-projects-view.cpb-dark .cpb-nc-tray-item.clickable:hover {
      background: rgba(255, 255, 255, 0.07);
    }
    .cpb-nc-card {
      position: relative;
      z-index: 2;
      background: var(--cpb-surface);
      border-radius: 22px;
      padding: 13px 10px 8px 14px;
      box-shadow: rgba(0, 0, 0, 0.05) 0px 0px 0px 1px, rgba(0, 0, 0, 0.04) 0px 2px 8px 0px, rgba(0, 0, 0, 0.028) 0px 4px 40px 4px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: box-shadow 120ms ease;
    }
    .cpb-nc-card.drag-over {
      box-shadow: #2C67C5 0px 0px 0px 1.5px, rgba(44, 103, 197, 0.14) 0px 4px 20px 0px !important;
    }
    .cpb-nc-media-strip {
      display: none;
      flex-wrap: wrap;
      gap: 8px;
      padding: 2px 6px 4px;
    }
    .cpb-nc-media-strip.has-items {
      display: flex;
    }
    .cpb-nc-media-chip {
      position: relative;
      width: 56px;
      height: 56px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid var(--cpb-border);
      background: var(--cpb-card);
      flex-shrink: 0;
    }
    .cpb-nc-media-chip img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .cpb-nc-media-del {
      position: absolute;
      top: 3px;
      right: 3px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: none;
      background: rgba(20, 20, 19, 0.72);
      color: #FFFFFF;
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .cpb-nc-media-del:hover {
      background: rgba(20, 20, 19, 0.92);
    }
    .cpb-nc-add-wrap {
      position: relative;
      display: inline-flex;
    }
    .cpb-nc-add-menu {
      position: absolute;
      left: 0;
      bottom: 34px;
      min-width: 164px;
      background: var(--cpb-surface);
      border: 1px solid var(--cpb-border);
      border-radius: 11px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14);
      padding: 4px;
      display: none;
      flex-direction: column;
      z-index: 30;
    }
    .cpb-nc-add-menu.open {
      display: flex;
    }
    .cpb-nc-add-menu button {
      border: none;
      background: transparent;
      color: var(--cpb-ink);
      text-align: left;
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 12.5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .cpb-nc-add-menu button:hover {
      background: var(--cpb-card);
    }
    #cpb-projects-view.cpb-dark .cpb-nc-card {
      background: #2A2A28;
      box-shadow: rgba(255, 255, 255, 0.09) 0px 0px 0px 1px, rgba(0, 0, 0, 0.32) 0px 4px 20px 0px;
    }
    .cpb-nc-input {
      width: 100%;
      min-height: 38px;
      max-height: 190px;
      padding: 2px 6px;
      border: none;
      resize: none;
      background: transparent;
      color: var(--cpb-ink);
      font-family: inherit;
      font-size: 14px;
      line-height: 1.55;
      outline: none;
      box-sizing: border-box;
    }
    .cpb-nc-input::placeholder {
      color: var(--cpb-muted);
      opacity: 0.72;
    }
    .cpb-nc-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 30px;
    }
    .cpb-nc-left,
    .cpb-nc-right {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .cpb-nc-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 9999px;
      border: none;
      background: transparent;
      color: var(--cpb-ink-2);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 110ms ease, color 110ms ease;
    }
    .cpb-nc-icon-btn:hover {
      background: rgba(26, 28, 31, 0.06);
      color: var(--cpb-ink);
    }
    #cpb-projects-view.cpb-dark .cpb-nc-icon-btn:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .cpb-nc-perm-btn {
      height: 28px;
      padding: 0 8px;
      border-radius: 9999px;
      border: none;
      background: transparent;
      color: #923B0F;
      font-family: inherit;
      font-size: 13px;
      font-weight: 430;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: background-color 110ms ease;
    }
    #cpb-projects-view.cpb-dark .cpb-nc-perm-btn {
      color: #E59A6B;
    }
    .cpb-nc-perm-btn:hover {
      background: rgba(146, 59, 15, 0.07);
    }
    .cpb-nc-model-btn {
      height: 28px;
      padding: 0 8px;
      border-radius: 9999px;
      border: none;
      background: transparent;
      color: var(--cpb-ink);
      font-family: inherit;
      font-size: 13px;
      font-weight: 450;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: background-color 110ms ease;
    }
    .cpb-nc-model-btn:hover {
      background: rgba(26, 28, 31, 0.06);
    }
    #cpb-projects-view.cpb-dark .cpb-nc-model-btn:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .cpb-nc-effort {
      color: var(--cpb-muted);
      font-weight: 400;
    }
    .cpb-nc-action-btn {
      width: 28px;
      height: 28px;
      border-radius: 9999px;
      border: none;
      background: #2C67C5;
      color: #FFFFFF;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-left: 2px;
      transition: background-color 120ms ease, transform 100ms ease;
    }
    .cpb-nc-action-btn:hover {
      filter: brightness(1.06);
    }
    .cpb-nc-action-btn[data-cpb-nc-action="send"] {
      background: var(--cpb-btn-dark-bg);
      color: var(--cpb-btn-dark-fg);
    }
    .cpb-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--cpb-muted);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .cpb-icon-btn:hover { background: var(--cpb-card); color: var(--cpb-ink); }

    /* Recents list (1:1 Figure 1 + Cross-app badges) */
    .cpb-recents {
      margin-top: 26px;
    }
    .cpb-recents-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .cpb-recents-title {
      font-size: 13px;
      color: var(--cpb-muted);
    }
    .cpb-filter-group {
      display: inline-flex;
      gap: 4px;
    }
    .cpb-filter-btn {
      border: none;
      background: transparent;
      color: var(--cpb-muted);
      font-size: 12px;
      padding: 3px 8px;
      border-radius: 6px;
      cursor: pointer;
    }
    .cpb-filter-btn.active {
      background: var(--cpb-card);
      color: var(--cpb-ink);
      font-weight: 500;
    }
    .cpb-chat-entry { display: flex; align-items: center; gap: 6px; }
    .cpb-chat-entry [data-cpb-history] { flex-shrink: 0; }
    .cpb-chat-row {
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      width: 100%;
      padding: 13px 8px;
      border: none;
      border-bottom: 1px solid var(--cpb-border);
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
      border-radius: 7px;
      transition: background-color 110ms ease;
    }
    .cpb-chat-row:hover { background: var(--cpb-card); }
    .cpb-chat-main {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .cpb-src-tag {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1.5px 7px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .cpb-src-agy { background: var(--cpb-agy-bg); color: var(--cpb-agy); }
    .cpb-src-codex { background: var(--cpb-codex-bg); color: var(--cpb-codex); }
    .cpb-src-dual { background: rgba(79, 70, 229, 0.10); color: #4F46E5; }
    #cpb-projects-view.cpb-dark .cpb-src-dual { background: rgba(129, 140, 248, 0.16); color: #A5B4FC; }
    .cpb-pending-row {
      display: flex;
      align-items: center;
      gap: 4px;
      color: var(--cpb-muted);
      font-size: 13px;
    }
    .cpb-pending-dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #2C67C5;
      margin-right: 8px;
      animation: cpbPulse 1.1s ease-in-out infinite;
    }
    @keyframes cpbPulse {
      0%, 100% { opacity: 0.35; transform: scale(0.85); }
      50% { opacity: 1; transform: scale(1.1); }
    }
    .cpb-chat-title {
      font-size: 14px;
      color: var(--cpb-ink-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cpb-chat-time {
      font-size: 12.5px;
      color: var(--cpb-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Right Sidecard (1:1 Figure 1 three-section single card) */
    .cpb-sidecard {
      background: var(--cpb-surface);
      border: 1px solid var(--cpb-border);
      border-radius: 16px;
      overflow: hidden;
    }
    .cpb-sec {
      padding: 16px 18px;
      border-bottom: 1px solid var(--cpb-border);
    }
    .cpb-sec:last-child { border-bottom: none; }
    .cpb-sec-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .cpb-sec-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 14px;
      font-weight: 600;
      color: var(--cpb-ink);
    }
    .cpb-file-tag {
      font-size: 11px;
      font-weight: 500;
      color: var(--cpb-muted);
      background: var(--cpb-tag-bg);
      padding: 2px 7px;
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .cpb-inst-preview {
      font-size: 13px;
      line-height: 1.6;
      color: var(--cpb-ink-2);
      display: -webkit-box;
      -webkit-line-clamp: 6;
      -webkit-box-orient: vertical;
      overflow: hidden;
      white-space: pre-wrap;
      cursor: pointer;
    }
    .cpb-muted-note {
      font-size: 13px;
      line-height: 1.55;
      color: var(--cpb-muted);
    }
    #cpb-inst-editor {
      width: 100%;
      min-height: 210px;
      padding: 10px 11px;
      border-radius: 9px;
      border: 1px solid var(--cpb-border-strong);
      background: var(--cpb-card);
      color: var(--cpb-ink);
      font-family: ui-monospace, SFMono-Regular, Menlo, "PingFang SC", monospace;
      font-size: 12.5px;
      line-height: 1.55;
      resize: vertical;
      outline: none;
      box-sizing: border-box;
    }
    .cpb-editor-bar {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 8px;
    }
    .cpb-ctx-chip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--cpb-card);
      margin-bottom: 6px;
      font-size: 12.5px;
    }
    .cpb-ctx-chip:last-child { margin-bottom: 0; }
    .cpb-ctx-name {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      border: none;
      background: transparent;
      color: var(--cpb-ink);
      text-align: left;
      cursor: pointer;
      padding: 0;
      font-size: 12.5px;
      font-weight: 500;
    }
    .cpb-ctx-name:hover { text-decoration: underline; }
    .cpb-ctx-meta {
      font-size: 11px;
      color: var(--cpb-muted);
      white-space: nowrap;
    }
    .cpb-ctx-del {
      border: none;
      background: transparent;
      color: var(--cpb-muted);
      cursor: pointer;
      font-size: 14px;
      padding: 0 3px;
    }
    .cpb-ctx-del:hover { color: var(--cpb-ink); }

    /* Level 3: Full-Page Conversation Reader + Native-Style Live Composer */
    .cpb-reader-shell {
      max-width: 760px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
      padding-bottom: 24px;
    }
    .cpb-msg-bubble {
      font-size: 14px;
      line-height: 1.68;
      word-break: break-word;
      white-space: normal;
    }
    .cpb-msg-user {
      background: #e7f2ff;
      color: #123458;
      align-self: flex-end;
      max-width: 78%;
      padding: 10px 16px;
      border-radius: 18px;
      border: none;
    }
    #cpb-projects-view.cpb-dark .cpb-msg-user {
      background: #193654;
      color: #e7f2ff;
    }
    .cpb-msg-agent {
      background: transparent;
      color: var(--cpb-ink);
      align-self: stretch;
      padding: 2px 2px;
    }
    .cpb-msg-role {
      font-size: 12px;
      font-weight: 550;
      color: var(--cpb-muted);
      margin-bottom: 6px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .cpb-msg-body {
      white-space: pre-wrap;
      word-break: break-word;
    }
    .cpb-md-pre {
      background: var(--cpb-card);
      border: 1px solid var(--cpb-border);
      border-radius: 10px;
      padding: 10px 12px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
      line-height: 1.5;
      margin: 8px 0;
      white-space: pre;
    }
    .cpb-md-code {
      background: var(--cpb-tag-bg);
      padding: 1px 5px;
      border-radius: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
    }
    .cpb-md-link {
      color: #2C67C5;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    #cpb-projects-view.cpb-dark .cpb-md-link {
      color: #7BAEE6;
    }
    .cpb-msg-imgs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 6px;
    }
    .cpb-msg-img {
      max-width: 220px;
      max-height: 160px;
      border-radius: 10px;
      border: 1px solid var(--cpb-border);
      object-fit: cover;
      display: block;
    }
    .cpb-md-h1, .cpb-md-h2, .cpb-md-h3 {
      font-weight: 650;
      margin: 10px 0 4px;
      white-space: normal;
    }
    .cpb-reader-footer {
      position: relative;
      flex-shrink: 0;
      padding: 8px 40px 26px;
      background: var(--cpb-bg);
    }
    .cpb-reader-footer::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: -24px;
      height: 24px;
      pointer-events: none;
      background: linear-gradient(to bottom, transparent, var(--cpb-bg));
    }
    .cpb-reader-composer-wrap {
      max-width: 760px;
      margin: 0 auto;
    }

    #cpb-toast {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%);
      z-index: 2147483005;
      background: #141413;
      color: #FFFFFF;
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 12.5px;
      box-shadow: 0 6px 22px rgba(0, 0, 0, 0.26);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.16s ease;
    }
    #cpb-toast.show { opacity: 1; }
  `;
  document.head.appendChild(styleEl);
  onCleanup(() => styleEl.remove());

  // ------------------------------------------------------------------ State
  const state = {
    open: false,
    level: 'grid', // 'grid' | 'detail' | 'reader'
    projects: [],
    searchQuery: '',
    sortMode: 'recent', // 'recent' | 'name'
    activeDir: '',
    context: null,
    editingInst: false,
    conversations: [],
    convFilter: 'all',
    activeConv: null,
    hideNativeSidebarProjects: localStorage.getItem('cpb_hide_native_projects') !== '0',
    moreMenuOpen: false,
  };

  // ------------------------------------------------------------------ Mount Right-Pane View + Toast
  const viewEl = document.createElement('section');
  viewEl.id = 'cpb-projects-view';
  viewEl.setAttribute('data-open', 'false');
  document.body.appendChild(viewEl);
  onCleanup(() => viewEl.remove());

  const toastEl = document.createElement('div');
  toastEl.id = 'cpb-toast';
  document.body.appendChild(toastEl);
  onCleanup(() => toastEl.remove());

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
  }

  function syncTheme() {
    viewEl.classList.toggle('cpb-dark', isDarkTheme());
  }
  syncTheme();

  // ------------------------------------------------------------------ Sidebar Integration
  let sidebarRo = null;
  let observedAside = null;

  function findSidebarAside() {
    return document.querySelector('aside.app-shell-left-panel') || document.querySelector('aside');
  }

  function syncSidebarGeometry() {
    const aside = findSidebarAside();
    if (!aside || (aside === observedAside && sidebarRo)) return;
    const w = Math.round(aside.getBoundingClientRect().width);
    if (w > 60) {
      viewEl.style.setProperty('--cpb-sb-width', `${w}px`);
    }
    if (aside !== observedAside) {
      if (sidebarRo) sidebarRo.disconnect();
      observedAside = aside;
      if (typeof ResizeObserver === 'function') {
        sidebarRo = new ResizeObserver(() => {
          const nw = Math.round(aside.getBoundingClientRect().width);
          if (nw > 60) viewEl.style.setProperty('--cpb-sb-width', `${nw}px`);
        });
        sidebarRo.observe(aside);
      }
    }
  }
  onCleanup(() => { if (sidebarRo) sidebarRo.disconnect(); });

  function syncNativeProjectsVisibility() {
    const aside = findSidebarAside();
    if (!aside) return;
    // Restore any previously marked containers first when toggled off
    aside.querySelectorAll('[data-cpb-hidden-native-projects="1"]').forEach((el) => {
      if (!state.hideNativeSidebarProjects) el.removeAttribute('data-cpb-hidden-native-projects');
    });
    if (!state.hideNativeSidebarProjects) return;

    // Locate the native "项目" / "Projects" section header inside sidebar
    const headerNode = Array.from(aside.querySelectorAll('button, div, span')).find((el) => {
      if (el.closest('#cpb-sidebar-proj-btn, [data-cpb-item], [data-cpb-pins], #cpb-recent-fallback')) return false;
      if (el.children.length > 0) return false;
      const txt = (el.textContent || '').trim();
      return txt === '项目' || txt === 'Projects';
    });
    if (!headerNode) return;

    // Primary path: Codex wraps the entire native Projects group (header + folder rows) in its own <section>
    const sec = headerNode.closest('section');
    if (sec && aside.contains(sec)) {
      const secTxt = sec.textContent || '';
      if (!secTxt.includes('置顶') && !secTxt.includes('Pinned') && !secTxt.includes('新聊天') && !secTxt.includes('New chat')) {
        // Clear any stale inner marker and hide the entire native <section>
        sec.querySelectorAll('[data-cpb-hidden-native-projects="1"]').forEach((el) => el.removeAttribute('data-cpb-hidden-native-projects'));
        sec.setAttribute('data-cpb-hidden-native-projects', '1');
        return;
      }
    }

    // Fallback walk if Codex changes <section> to a generic <div> wrapper
    let box = headerNode.parentElement;
    for (let i = 0; i < 6 && box && box !== aside; i++) {
      const parent = box.parentElement;
      if (!parent || parent === aside || parent.tagName === 'NAV') break;
      const txt = box.textContent || '';
      if (txt.includes('置顶') || txt.includes('Pinned') || txt.includes('新聊天') || txt.includes('New chat')) break;
      if (txt.includes('暂无聊天') || box.querySelectorAll('[aria-label*="项目操作"], [aria-label*="开始新聊天"]').length >= 1) {
        box.setAttribute('data-cpb-hidden-native-projects', '1');
        break;
      }
      box = parent;
    }
  }

  function ensureSidebarProjectsButton() {
    const aside = findSidebarAside();
    if (!aside) return;
    syncSidebarGeometry();
    syncNativeProjectsVisibility();

    let btn = document.getElementById('cpb-sidebar-proj-btn');
    if (btn && aside.contains(btn) && btn.dataset.cpbGen === GEN_ID) {
      btn.setAttribute('data-active', state.open ? 'true' : 'false');
      return;
    }
    if (btn) btn.remove();

    // Find top navigation stack (where "插件" / "更多" / "新聊天" live)
    const anchorLabels = ['插件', 'Plugins', '代码审查', 'Code review', '资料空间', '新聊天', 'New chat'];
    let anchorBtn = null;
    for (const lbl of anchorLabels) {
      anchorBtn = Array.from(aside.querySelectorAll('button')).find(
        (b) => b.id !== 'cpb-sidebar-proj-btn' && (b.textContent || '').trim() === lbl
      );
      if (anchorBtn) break;
    }
    if (!anchorBtn || !anchorBtn.parentElement) return;

    btn = document.createElement('button');
    btn.id = 'cpb-sidebar-proj-btn';
    btn.title = `Codex Project Bridge ${VERSION}`;
    btn.dataset.cpbGen = GEN_ID;
    btn.type = 'button';
    btn.setAttribute('data-active', state.open ? 'true' : 'false');
    btn.innerHTML = `<span class="cpb-sb-left">${SVG_FOLDER}<span>项目</span></span><span class="cpb-sb-chev">${SVG_CHEVRON_R}</span>`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openProjectsGrid();
    });

    // Insert right after the anchor button in the same nav list
    const container = anchorBtn.parentElement;
    if (anchorBtn.nextSibling) container.insertBefore(btn, anchorBtn.nextSibling);
    else container.appendChild(btn);
  }

  // Project shortcuts share the native Recents timeline. Only the bridge's own
  // buttons are inserted or removed. React retains ownership of native rows.
  let recentData = { conversations: [], nativeTimes: {} };
  let recentRequest = 0;
  let observedThread = '';
  const threadProjects = new Map();
  function indexThreadProjects(data) {
    threadProjects.clear();
    for (const { name, dirPath, threadIds } of data.threadProjects || []) {
      const project = { name, dirPath };
      for (const id of threadIds) threadProjects.set(id, project);
    }
    // An older daemon can still supply the currently open project.
    const current = data.activeProject;
    if (current?.threadId && !threadProjects.has(current.threadId)) {
      threadProjects.set(current.threadId, current);
    }
  }
  const nativeRowSelector = '[data-sidebar-archive-thread-id], [data-thread-id], a[href^="/local/"]';

  const isEnglish = () => /^en/i.test(document.documentElement.lang || navigator.language);
  const tr = (zh, en) => isEnglish() ? en : zh;
  const actionNames = {
    pin: ['置顶聊天', 'Pin chat'], unpin: ['取消置顶聊天', 'Unpin chat'],
    archive: ['归档聊天', 'Archive chat'], restore: ['恢复', 'Restore'],
  };
  const nativeId = row => row.source === 'codex' ? row.id : row.primaryCodexId;
  const sameRow = (a,b) => a.id === b.id && a.source === b.source;
  const localPinned = row => (recentData.pinned || []).some(r => sameRow(r,row));
  function nativeEntry(row) {
    const id = nativeId(row);
    if (!id) return null;
    return [...(findSidebarAside()?.querySelectorAll('[data-sidebar-archive-thread-id]') || [])].find(el =>
      el.dataset.sidebarArchiveThreadId === id &&
      (!el.dataset.appActionSidebarThreadHostId || el.dataset.appActionSidebarThreadHostId === 'local') &&
      !el.closest('[data-cpb-hidden-native-projects]'));
  }
  function findAction(el, action) {
    return el && [...el.querySelectorAll('button[aria-label]')].find(b =>
      actionNames[action].some(s => s.toLowerCase() === b.ariaLabel?.toLowerCase()));
  }

  const busyRows = new Set();
  async function organize(row, action) {
    const key = row.source + ':' + row.id;
    if (busyRows.has(key)) return;
    busyRows.add(key);
    try {
      // Never forward a click to a secondary thread, a title match or a remote host.
      const entry = nativeEntry(row);
      const native = action !== 'restore' && !localPinned(row) && entry;
      if (row.nativePin && !entry && !localPinned(row)) {
        throw new Error(tr('请展开侧栏置顶区操作这条聊天', 'Expand Pinned to manage this chat.'));
      }
      if (native) {
        const control = findAction(entry, action);
        if (!control || control.disabled || control.ariaDisabled === 'true' ||
            entry.dataset.sidebarThreadActionsDisabled === 'true') {
          throw new Error(tr('原生操作暂不可用，请稍后重试', 'Native action unavailable. Try again later.'));
        }
        control.click();
      } else {
        await rpc('setSidebarState', {id: row.id, source: row.source, action});
        if (action === 'archive') showToast(tr('已归档，可在「项目 → 已归档」恢复', 'Archived. Restore under Projects → Archived.'));
        if (action === 'restore') showToast(tr('已恢复对话', 'Chat restored'));
      }
      await refreshRecents();
      if (state.open && state.level === 'detail' && !state.editingInst) {
        await loadProjectDetail(state.activeDir, {silent:true});
      }
      if (state.open && state.level === 'grid' && state.showArchive) renderGrid();
    } catch (err) {
      showToast(err.message);
    } finally {
      busyRows.delete(key);
    }
  }

  function rowActions(row, pinned) {
    const group = document.createElement('span');
    group.className = 'cpb-row-actions';
    for (const action of [pinned ? 'unpin' : 'pin', 'archive']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.cpbAction = action;
      button.title = tr(...actionNames[action]);
      button.setAttribute('aria-label', button.title);
      const sample = [...document.querySelectorAll('aside [data-sidebar-archive-thread-id] button[aria-label]')]
        .find(b => actionNames[action].includes(b.ariaLabel))?.querySelector('svg');
      if (sample) button.appendChild(sample.cloneNode(true));
      else {
        const path = action === 'archive' ? 'M2 3h12v3H2zM3 6v7h10V6M6.5 8.5h3'
          : 'M2 14l4-4M3 7l6 6 1-4 4-3-4-4-3 4z' + (pinned ? 'M2 2l12 12' : '');
        button.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"><path d="' + path + '"/></svg>';
      }
      button.addEventListener('click', e => {
        e.stopPropagation();
        organize(row, action);
      });
      group.appendChild(button);
    }
    return group;
  }

  function sidebarRow(row, pinned = false) {
    const wrapper = document.createElement('div');
    wrapper.dataset.cpbItem = pinned ? 'pinned' : 'recent';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.cpbRecent = row.id;
    btn.dataset.source = row.source;
    btn.title = row.title;
    const label = document.createElement('span');
    label.textContent = row.title;
    btn.appendChild(label);
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openConversation(row, { recent: true });
    });
    wrapper.append(btn, rowActions(row, pinned));
    return wrapper;
  }

  function mountPins(aside, heading, rows) {
    if (!rows.length) return;
    const section = [...aside.querySelectorAll('section')].find(s => /^(置顶|Pinned)/i.test(s.textContent.trim()));
    const host = document.createElement('div');
    host.dataset.cpbPins = '';
    if (section) {
      if (section.querySelector('h2 button[aria-expanded="false"]')) return;
      section.appendChild(host);
    } else {
      const anchor = heading?.closest('section,h2') || aside.querySelector('#cpb-sidebar-proj-btn');
      if (!anchor) return;
      const title = document.createElement('div');
      title.textContent = tr('置顶','Pinned');
      title.style.cssText = 'padding:8px;opacity:.6';
      host.appendChild(title);
      (heading?.closest('section') || anchor).before(host);
    }
    for (const row of rows) host.appendChild(sidebarRow(row,true));
  }

  function clearRecentRows() {
    document.querySelectorAll('[data-cpb-item], [data-cpb-pins], #cpb-recent-fallback').forEach((el) => el.remove());
    document.querySelectorAll('[data-cpb-folded-recent]').forEach((el) => el.removeAttribute('data-cpb-folded-recent'));
  }
  onCleanup(clearRecentRows);

  let openRequest = 0;
  async function openConversation(row, { recent = false, history = false } = {}) {
    const request = ++openRequest;
    readerRequest++;
    try {
      let target = row.source === 'codex' ? row.id : row.primaryCodexId;
      if (!history && (target || row.linked || row.linkedCodexIds?.length || row.source === 'codex')) {
        // Older daemons omit the primary ID in Recents. A legacy conversation
        // may have several links, so never pick the first ID by position.
        if (!target && row.source === 'antigravity') {
          const data = await rpc('listConversations', { dirPath: row.dirPath });
          if (request !== openRequest) return;
          target = data.conversations.find((c) => c.source === row.source && c.id === row.id)?.primaryCodexId;
          if (!target) {
            const conv = await rpc('readConversation', { source: row.source, id: row.id });
            if (request !== openRequest) return;
            if (conv.source === row.source && conv.id === row.id) target = conv.primaryCodexId;
          }
        }
        const opened = await navigateToCodexThread(target);
        if (request !== openRequest) return;
        if (!opened) throw new Error('无法打开原 Codex 对话，请在侧栏中检查该对话');
        closeProjectsView();
        return;
      }
      if (state.open && state.level === 'reader' && state.activeConv?.source === row.source &&
          state.activeConv.id === row.id) {
        scrollReaderToLatest();
        return;
      }
      if (recent) {
        state.showArchive = false;
        state.open = true;
        state.activeDir = row.dirPath;
        state.editingInst = false;
        state.context = null;
        state.conversations = [];
        if (!state.projects.some((p) => p.dirPath === row.dirPath)) {
          state.projects.push({ dirPath: row.dirPath, name: row.projectName });
        }
        viewEl.setAttribute('data-open', 'true');
        loadProjectDetail(row.dirPath, { silent: true }).catch(() => {});
      }
      await loadConversationReader(row.source, row.id, { history });
    } catch (err) {
      if (request === openRequest) showToast(err.message);
    }
  }

  function syncRecentRows() {
    const aside = findSidebarAside();
    if (!aside) return;
    clearRecentRows();
    const { conversations, nativeTimes } = recentData;
    const localPins = recentData.pinned || [];
    const heading = Array.from(aside.querySelectorAll('h2,h3,button,span,div,[role="heading"]')).find((el) =>
      !el.children.length && !el.closest(nativeRowSelector) &&
      /^(最近|最近对话|最近聊天|Recent|Recents|Recent chats|Recent conversations)$/i.test(el.textContent.trim()));
    const collapsed = heading?.closest('[aria-expanded="false"]');
    let section = heading?.closest('section');
    if (heading && !section) {
      section = heading.parentElement;
      while (section.parentElement && section !== aside && !section.querySelector(nativeRowSelector)) {
        section = section.parentElement;
      }
    }
    const native = [];
    const nativeIds = new Set();
    const pinned = new Set();
    for (const el of aside.querySelectorAll(nativeRowSelector)) {
      if (el.closest('[data-cpb-hidden-native-projects]') || el.parentElement.closest(nativeRowSelector)) continue;
      const id = el.dataset.sidebarArchiveThreadId || el.dataset.threadId || el.getAttribute('href')?.split('/')[2];
      if (!id) continue;
      if (el.dataset.appActionSidebarThreadPinned === 'true') {
        pinned.add(id);
      } else if (section?.contains(el) && (heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        native.push({ el, id, time: nativeTimes[id] || 0 });
        nativeIds.add(id);
      } else if (/^(置顶|Pinned)/i.test(el.closest('section')?.textContent.trim() || '')) {
        pinned.add(id);
      } else if (!heading) {
        nativeIds.add(id);
      }
    }

    const pins = localPins.filter(r => !pinned.has(nativeId(r)));
    mountPins(aside, heading, pins);
    const additions = collapsed ? [] : conversations.filter((row) => {
      if (row.source === 'codex') return !nativeIds.has(row.id) && !pinned.has(row.id);
      return !row.linkedCodexIds.some((id) => pinned.has(id) || (!heading && nativeIds.has(id)));
    });
    const folded = new Set([...additions, ...pins, ...(recentData.archived || [])]
      .flatMap(row => row.source === 'codex' ? [row.id] : row.linkedCodexIds));
    for (const row of native) {
      if (folded.has(row.id)) row.el.setAttribute('data-cpb-folded-recent', '1');
    }

    if (!additions.length) { updateRecentSelection(); return; }
    let fallback;
    if (!native.length) {
      const anchor = heading?.closest('button,h2,h3,[role="heading"]') || heading ||
        aside.querySelector('section:last-of-type') || aside.querySelector('#cpb-sidebar-proj-btn');
      if (!anchor) return;
      fallback = document.createElement('div');
      fallback.id = 'cpb-recent-fallback';
      if (!heading) fallback.innerHTML = '<div style="padding:8px;opacity:.6;font-size:12px">最近</div>';
      anchor.after(fallback);
    }

    let tail = native.at(-1)?.el;
    for (const row of additions) {
      const btn = sidebarRow(row);
      const before = native.find((n) => !folded.has(n.id) && n.time < row.updatedAtMs);
      if (fallback) fallback.appendChild(btn);
      else if (before) before.el.before(btn);
      else {
        tail.after(btn);
        tail = btn;
      }
    }
    updateRecentSelection();
  }

  // Preserve the native title button, menu and stored thread name. Only the
  // visible label of the linked thread follows the bridge's sidebar alias.
  const titleSelector = 'header.shell-header-controls button.conversation-header-control span.block.truncate';
  const nativeTitles = new WeakMap();
  const nativePath = document.createElement('nav');
  nativePath.id = 'cpb-native-path';
  nativePath.setAttribute('aria-label', tr('项目路径', 'Project path'));
  nativePath.innerHTML = '<button type="button"></button><span aria-hidden="true">/</span>' +
    '<button type="button"></button><span aria-hidden="true">/</span>';
  const [allProjects, parentProject] = nativePath.querySelectorAll('button');
  allProjects.textContent = tr('项目', 'Projects');
  allProjects.onclick = () => {
    state.showArchive = false;
    openProjectsGrid();
  };
  parentProject.onclick = () => {
    const project = threadProjects.get(getActiveCodexThreadIdFromRouter());
    if (!project || project.dirPath !== parentProject.title) return;
    openRequest++;
    readerRequest++;
    syncTheme();
    syncSidebarGeometry();
    state.showArchive = false;
    state.open = true;
    state.level = 'detail';
    state.convFilter = 'all';
    state.projects = [project, ...state.projects.filter(p => p.dirPath !== project.dirPath)];
    viewEl.setAttribute('data-open', 'true');
    ensureSidebarProjectsButton();
    loadProjectDetail(project.dirPath).catch(err => showToast(err.message));
  };
  onCleanup(() => nativePath.remove());

  function syncNativePath(anchor, id) {
    const project = threadProjects.get(id);
    if (!anchor || !project?.dirPath) {
      if (nativePath.isConnected) nativePath.remove();
      return;
    }
    if (parentProject.textContent !== project.name) parentProject.textContent = project.name;
    if (parentProject.title !== project.dirPath) parentProject.title = project.dirPath;
    if (nativePath.nextElementSibling !== anchor) anchor.before(nativePath);
  }
  function restoreTitle(label) {
    const saved = nativeTitles.get(label);
    if (saved && label.firstChild === saved.node && saved.node.data === label.dataset.cpbAlias) {
      saved.node.data = saved.original;
    }
    nativeTitles.delete(label);
    label.removeAttribute('data-cpb-alias');
  }
  // Mirror the actual local sidebar caption, including a rename that hasn't
  // reached session_index.jsonl yet. Never match titles or mutate the composer.
  function syncProjectTitles() {
    if (!state.open || state.level !== 'detail') return;
    const titles = new Map();
    for (const entry of findSidebarAside()?.querySelectorAll('[data-sidebar-archive-thread-id]') || []) {
      const host = entry.dataset.appActionSidebarThreadHostId;
      if ((host && host !== 'local') || entry.closest('[data-cpb-hidden-native-projects],[data-cpb-folded-recent]')) continue;
      const label = entry.querySelector('[data-thread-title] [data-marquee-content], [data-thread-title]');
      const name = (label?.querySelector('[data-marquee-content]') || label)?.textContent.trim();
      if (name && !/^# Files mentioned by the user:/i.test(name)) titles.set(entry.dataset.sidebarArchiveThreadId, name);
    }
    for (const el of viewEl.querySelectorAll('[data-cpb-conv-src="codex"]')) {
      const id = el.dataset.cpbConvId;
      const name = titles.get(id) || state.conversations.find(c => c.source === 'codex' && c.id === id)?.title;
      const label = el.querySelector('.cpb-chat-title');
      if (label && name && label.textContent !== name) label.textContent = name;
    }
  }

  function syncThreadTitle() {
    syncProjectTitles();
    const id = getActiveCodexThreadIdFromRouter();
    let anchor = null;
    const aliases = recentData.aliases || recentData.conversations;
    const row = id && aliases.find(r => r.source === 'antigravity' &&
      (r.primaryCodexId === id || r.linkedCodexIds?.includes(id)));
    const pinSelector = 'aside [data-app-action-sidebar-thread-pinned="true"] [data-thread-title] [data-marquee-content] span:only-child > span:only-child';
    for (const label of document.querySelectorAll(titleSelector + ',' + pinSelector + ',[data-cpb-alias]')) {
      const ownerId = label.closest('[data-sidebar-archive-thread-id]')?.dataset.sidebarArchiveThreadId;
      let title = (ownerId ? aliases.find(r => r.linkedCodexIds?.includes(ownerId)) : row)?.title || '';
      if (!ownerId && label.matches(titleSelector)) {
        // Other panes can remain mounted under the same shell.
        let matches = true;
        let fiber = label[Object.keys(label).find(k => k.startsWith('__reactFiber$'))];
        for (let depth = 0; fiber && depth < 32; depth++, fiber = fiber.return) {
          const owner = fiber.memoizedProps?.threadId;
          if (!owner) continue;
          matches = owner === id || fiber.alternate?.memoizedProps?.threadId === id;
          break;
        }
        if (!matches) title = '';
        else if (!anchor && !label.isContentEditable) {
          const button = label.closest('button');
          // Keep the path outside the original dropdown and its event handlers.
          anchor = button.parentElement.matches('.pointer-events-auto.no-drag') ? button.parentElement : button;
        }
      }
      const node = label.firstChild;
      if (!title || !label.matches(ownerId ? pinSelector : titleSelector) || label.isContentEditable ||
          node?.nodeType !== Node.TEXT_NODE || label.childNodes.length !== 1) {
        if (label.hasAttribute('data-cpb-alias')) restoreTitle(label);
        continue;
      }
      const saved = nativeTitles.get(label);
      if (!saved || saved.node !== node || node.data !== label.dataset.cpbAlias) {
        nativeTitles.set(label, { node, original: node.data });
      }
      if (label.dataset.cpbAlias !== title) label.dataset.cpbAlias = title;
      if (node.data !== title) node.data = title;
    }
    syncNativePath(anchor, id);
    if (id !== observedThread && !document.hidden) {
      observedThread = id;
      if (id && !threadProjects.has(id)) refreshRecents();
    }
  }

  // A historical Stop hook may have pushed the actual final answer into
  // activity. Expand once, leaving manual disclosure controls usable.
  const manualTurns = new Set();
  const expandedButtons = new WeakSet();
  const turnKey = t => t.closest('[data-content-search-turn-key]')?.dataset.contentSearchTurnKey;
  const trackDisclosure = e => {
    if (!e.isTrusted) return;
    const turn = e.target.closest?.('[data-turn-disclosure-button]')?.closest('[data-turn-transcript]');
    const key = turn && turnKey(turn);
    if (!key) return;
    manualTurns.add(key);
    if (manualTurns.size > 500) manualTurns.delete(manualTurns.values().next().value);
  };
  document.addEventListener('click', trackDisclosure, true);
  onCleanup(() => document.removeEventListener('click', trackDisclosure, true));

  function syncTurn(turn) {
    const button = turn.querySelector('[data-turn-disclosure-button]');
    if (prefs.expandTurns && button && button.getAttribute('aria-expanded') === 'false' &&
        turn.dataset.turnTranscript !== 'live' && !button.disabled &&
        !expandedButtons.has(button) && !manualTurns.has(turnKey(turn))) {
      expandedButtons.add(button);
      button.click();
    }
    if (!prefs.hideMemoryFeedback) return;
    const hidden = new Set();
    for (const row of turn.querySelectorAll('[data-transcript-key*="standalone:user-message"]')) {
      const bubble = row.querySelector('[data-user-message-bubble]');
      if (!/^〔bm-bridge (收尾检查|断链拦截)〕/.test(bubble?.textContent.trim() || '')) continue;
      if (!/钩子反馈|Hook feedback/i.test(row.textContent.slice(bubble.textContent.length))) continue;
      const region = row.closest('[data-turn-transcript] > [data-open]');
      if (!region) continue;
      hidden.add(region);
      const last = turn.querySelector('[data-transcript-key="assistant-item"]');
      const ack = last?.querySelector('[data-search-markdown] p');
      if (ack && /^(已记|已记录|已补记)[。.]?$/.test(ack.textContent.trim()) &&
          last.querySelectorAll('[data-search-markdown] p').length === 1 &&
          !last.querySelector('ul,ol,pre,table') && (row.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        const end = last.closest('[data-turn-transcript] > [data-open]');
        if (end) hidden.add(end);
      }
    }
    for (const el of turn.querySelectorAll('[data-cpb-memory-feedback]')) {
      if (!hidden.has(el)) el.removeAttribute('data-cpb-memory-feedback');
    }
    for (const el of hidden) el.setAttribute('data-cpb-memory-feedback', '');
  }

  let pendingFrame = 0;
  let titlesDirty = false;
  const pendingTurns = new Set();
  function scheduleNativeSync(records) {
    let headerChanged = false;
    for (const rec of records) {
      const parent = rec.target.nodeType === 1 ? rec.target : rec.target.parentElement;
      if (parent?.closest('aside')) titlesDirty = true;
      if (!headerChanged && parent?.closest('header.shell-header-controls')) headerChanged = true;
      if (rec.type === 'characterData' && !parent?.matches(titleSelector) && !parent?.closest('[data-thread-title]')) continue;
      const turn = parent?.closest('[data-turn-transcript]');
      if (turn && (prefs.expandTurns || prefs.hideMemoryFeedback)) pendingTurns.add(turn);
      for (const node of rec.addedNodes) {
        if (node.nodeType !== 1 || turn) continue;
        if (!headerChanged && (node.matches('header.shell-header-controls') ||
            node.querySelector('header.shell-header-controls'))) headerChanged = true;
        if (node.matches('[data-turn-transcript]')) pendingTurns.add(node);
        node.querySelectorAll('[data-turn-transcript]').forEach(t => pendingTurns.add(t));
      }
    }
    // A native title can mount during a frame. Insert its path in this
    // mutation batch, before paint, even when a transcript frame is queued.
    if (headerChanged) syncThreadTitle();
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      if (titlesDirty || observedThread !== getActiveCodexThreadIdFromRouter()) syncThreadTitle();
      titlesDirty = false;
      for (const turn of pendingTurns) if (turn.isConnected) syncTurn(turn);
      pendingTurns.clear();
      if (peerData.length) paintPeerTurns();
      if (getActiveCodexThreadIdFromRouter() !== peerOwner) refreshPeerTurns();
    });
  }
  const nativeObserver = new MutationObserver(scheduleNativeSync);
  nativeObserver.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['data-turn-transcript', 'aria-expanded', 'data-transcript-key'] });
  scheduleNativeSync([{ target: document.body, addedNodes: [document.body] }]);
  onCleanup(() => {
    nativeObserver.disconnect();
    cancelAnimationFrame(pendingFrame);
    document.querySelectorAll('[data-cpb-alias]').forEach(restoreTitle);
    document.querySelectorAll('[data-cpb-memory-feedback]').forEach(el => el.removeAttribute('data-cpb-memory-feedback'));
  });

  function updateRecentSelection() {
    syncThreadTitle();
    if (getActiveCodexThreadIdFromRouter() !== peerOwner) refreshPeerTurns();
    const active = !state.open && getActiveCodexThreadIdFromRouter();
    for (const btn of document.querySelectorAll('[data-cpb-recent]')) {
      const row = [...recentData.conversations, ...(recentData.pinned || [])].find((r) => r.id === btn.dataset.cpbRecent && r.source === btn.dataset.source);
      if (!row) continue;
      const selected = state.open
        ? state.level === 'reader' && state.activeConv?.id === row.id && state.activeConv.source === row.source
        : active && (row.source === 'codex' ? row.id === active : row.linkedCodexIds.includes(active));
      btn.setAttribute('aria-current', selected ? 'page' : 'false');
    }
  }

  async function refreshRecents() {
    if (document.hidden || !viewEl.isConnected) return;
    const request = ++recentRequest;
    observedThread = getActiveCodexThreadIdFromRouter();
    try {
      const data = await rpc('listRecentConversations', { threadId: observedThread });
      if (request !== recentRequest || JSON.stringify(data) === JSON.stringify(recentData)) return;
      recentData = data;
      indexThreadProjects(data);
      syncRecentRows();
      syncThreadTitle();
      refreshPeerTurns();
    } catch {
      // The daemon may be reconnecting. Retain the last successful snapshot.
    }
  }

  // Clicking any OTHER sidebar item closes our projects overlay seamlessly
  const onDocClick = (e) => {
    if (!e.isTrusted && startingChat) return;
    if (!e.isTrusted && e.target.closest?.(`[data-sidebar-archive-thread-id] button:not(${threadButton})`)) return;
    const aside = findSidebarAside();
    if (!aside) return;
    if (aside.contains(e.target) && !e.target.closest('#cpb-sidebar-proj-btn, [data-cpb-item]')) {
      closeProjectsView();
    }
  };
  document.addEventListener('click', onDocClick, true);
  onCleanup(() => document.removeEventListener('click', onDocClick, true));

  // ------------------------------------------------------------------ Dispatch Message into Native Codex Composer
  async function attachImagesToNativeComposer(tb, images, stillCurrent) {
    if (!tb || !Array.isArray(images) || !images.length) return 0;
    const dt = new DataTransfer();
    let count = 0;
    for (const img of images) {
      try {
        if (img.file instanceof File) {
          dt.items.add(img.file);
          count += 1;
        } else if (typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:')) {
          const resp = await fetch(img.dataUrl);
          const blob = await resp.blob();
          dt.items.add(new File([blob], img.name || `image-${count + 1}.png`, { type: img.mimeType || blob.type || 'image/png' }));
          count += 1;
        }
      } catch {}
    }
    if (count !== images.length || !stillCurrent()) return 0;
    tb.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
    await new Promise((r) => setTimeout(r, 380));
    return count;
  }

  // ------------------------------------------------------------------ Explicit new project chat
  function writeComposerText(tb, cc, text) {
    if (typeof cc?.setText === 'function') {
      cc.setText(text);
      return;
    }
    tb.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(tb);
    sel.removeAllRanges();
    sel.addRange(range);
    if (!document.execCommand('insertText', false, text)) {
      tb.textContent = text;
      tb.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    }
  }

  // Earlier versions might have left a displaced draft in this tab.
  function draftKey(threadId) {
    return `cpb:native-drafts:${threadId}`;
  }

  function savedDrafts(threadId) {
    if (!threadId) return [];
    try {
      const drafts = JSON.parse(sessionStorage.getItem(draftKey(threadId)) || '[]');
      return Array.isArray(drafts) ? drafts.filter((text) => typeof text === 'string') : [];
    } catch {
      return [];
    }
  }

  function storeDrafts(threadId, drafts) {
    if (drafts.length) sessionStorage.setItem(draftKey(threadId), JSON.stringify(drafts));
    else sessionStorage.removeItem(draftKey(threadId));
  }

  function syncDraftRecovery(threadId) {
    const button = viewEl.querySelector('#cpb-recover-draft');
    if (!button) return;
    button.hidden = !savedDrafts(threadId).length;
    button.onclick = async () => {
      const drafts = savedDrafts(threadId);
      if (!drafts.length) return;
      try {
        await navigator.clipboard.writeText(drafts.at(-1));
        storeDrafts(threadId, drafts.slice(0, -1));
        button.hidden = drafts.length === 1;
        showToast('已复制旧版暂存的草稿');
      } catch { showToast('无法复制，草稿仍保留在当前标签页'); }
    };
  }

  let startingChat = false;
  function selectedProjectId(tb) {
    const parent = tb.parentElement;
    const key = Object.keys(parent).find(k => k.startsWith('__reactFiber$'));
    // React can leave the previous props on the alternate tree. Reject
    // disagreement unless the mounted tree can be identified.
    let fiber = parent[key];
    let root = fiber;
    while (root?.return) root = root.return;
    if (root?.stateNode?.current && root.stateNode.current !== root) fiber = fiber.alternate;
    let selected = '';
    for (let i = 0; fiber && i < 120; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (props?.isHomeLayout === false || props?.isThreadHistoryLoading || props?.isThreadHandoffInProgress) return '';
      const id = props?.selectedProject?.projectId;
      if (id && selected && selected !== id) return '';
      if (id) selected = id;
    }
    return selected;
  }

  function nativeAttachmentCount(scope) {
    // A preview and its remove button can describe the same file.
    const controls = scope.querySelectorAll('[aria-label*="移除附件"],[aria-label*="Remove attachment"],[aria-label*="移除图片"],[aria-label*="Remove image"]');
    return Math.max(controls.length, scope.querySelectorAll('[data-testid*="attachment-preview"]').length);
  }

  async function startProjectChat(project, text, images) {
    if (startingChat) return;
    startingChat = true;
    const request = openRequest;
    const current = () => viewEl.isConnected && state.open && state.level === 'detail' &&
      request === openRequest && state.activeDir === project.dirPath;
    const waitFor = async fn => {
      for (let n = 0; n < 40 && current(); n++) {
        const result = fn();
        if (result) return result;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error('未能确认新聊天和目标项目，未发送');
    };
    try {
      // Breadcrumbs may only carry the folder name. Resolve the native IDs
      // from this exact directory, never from a partial label.
      const {projects} = await rpc('listProjects');
      if (!current()) return;
      const target = projects.find(p => p.dirPath === project.dirPath);
      const ids = [target?.codexId, target?.legacyId].filter(Boolean);
      const aside = findSidebarAside();
      if (!aside || !ids.length) throw new Error('未找到原生项目，未发送');
      const available = el => !el.disabled && el.getAttribute('aria-disabled') !== 'true';
      const label = el => (el.ariaLabel || el.textContent || '').trim();
      const buttons = [...aside.querySelectorAll('button')].filter(available);
      const direct = buttons.find(b => ids.includes(b.closest('[data-app-action-sidebar-project-id]')?.dataset.appActionSidebarProjectId)
        && /^(在 .+ 中(?:开始|开启)新聊天|Start new (?:chat|thread) in .+)$/.test(label(b)));
      if (!direct && projects.filter(p => p.name === target.name).length !== 1)
        throw new Error('存在同名项目，请使用原生项目入口');
      const start = direct || buttons.find(b => /^(新聊天|New chat|New thread)$/.test(label(b)));
      if (!start) throw new Error('没有可用的新聊天按钮，未发送');
      const isNew = () => /^\/(?:new(?:-thread)?\/?)?$/.test(findCodexRouter()?.state?.location?.pathname || '');
      const destination = () => {
        if (!current() || !isNew()) return;
        const {tb, cc} = findVisibleNativeComposer();
        const scope = tb?.closest('form, [data-composer-body]');
        if (scope && ids.includes(selectedProjectId(tb))) return {tb,cc,scope};
      };
      start.click();
      await waitFor(isNew);
      if (!direct && !destination()) {
        const outside = el => !viewEl.contains(el) && !aside.contains(el) && available(el) && el.getClientRects().length;
        const picker = await waitFor(() => destination() ? true :
          [...document.querySelectorAll('button')].find(b => outside(b) && /^(选择项目|Select project|Choose project)$/.test(label(b))));
        if (picker !== true) {
          picker.click();
          const option = await waitFor(() => {
            const rows = [...document.querySelectorAll('[role=option],[role=menuitem]')].filter(outside);
            const matches = rows.filter(el => ids.includes(el.dataset.projectId) ||
              (!el.dataset.projectId && label(el) === target.name));
            return matches.length === 1 && matches[0];
          });
          if (!current() || !isNew() || !option.isConnected) return;
          option.click();
        }
      }
      const {tb, cc, scope} = await waitFor(destination);
      if (tb.textContent.trim() || nativeAttachmentCount(scope))
        throw new Error('原生输入框已有草稿或附件，未覆盖');
      if (destination()?.tb !== tb) return;
      if (text) writeComposerText(tb, cc, text);
      if (images.length && (destination()?.tb !== tb || (await attachImagesToNativeComposer(tb, images, () => destination()?.tb === tb)) !== images.length))
        throw new Error('图片尚未准备好，未发送');
      const send = await waitFor(() => {
        if (destination()?.tb !== tb) throw new Error('目标项目已变化，已停止发送');
        if (nativeAttachmentCount(scope) !== images.length) return;
        if (tb.innerText.trim() !== text && tb.textContent.trim() !== text) return;
        return [...scope.querySelectorAll('button')].find(b => available(b) && b.getClientRects().length &&
          /^(发送|发送消息|提交|Send|Send message|Submit)$/.test(label(b)));
      });
      if (destination()?.tb !== tb || !scope.contains(send) || !available(send) ||
          nativeAttachmentCount(scope) !== images.length)
        throw new Error('发送前目标已变化，已停止发送');
      send.click();
      closeProjectsView();
      refreshRecents();
      return true;
    } catch (err) {
      if (current()) showToast(err.message);
    } finally { startingChat = false; }
  }

  // ------------------------------------------------------------------ Data Loading & Real-time Auto Refresh
  async function loadProjectsList({ silent = false } = {}) {
    const data = await rpc('listProjects');
    const next = data.projects || [];
    const prevSig = state.projects.map((p) => `${p.dirPath}:${p.chatCount}:${p.lastActiveMs}`).join('|');
    const nextSig = next.map((p) => `${p.dirPath}:${p.chatCount}:${p.lastActiveMs}`).join('|');
    state.projects = next;
    if (state.open && state.level === 'grid' && (!silent || (prevSig !== nextSig && document.activeElement?.id !== 'cpb-grid-search'))) {
      render();
    }
  }

  async function loadProjectDetail(dirPath, { silent = false } = {}) {
    state.activeDir = dirPath;
    if (!silent) {
      state.editingInst = false;
      state.moreMenuOpen = false;
      state.context = null;
      state.conversations = [];
      render();
    }
    const [ctx, convRes] = await Promise.all([
      rpc('readContext', { dirPath }),
      rpc('listConversations', { dirPath }),
    ]);
    if (state.activeDir !== dirPath) return;
    const signature = (c) => `${c.source}:${c.id}:${c.primaryCodexId}:${c.updatedAtMs}:${c.localPin}:${c.nativePin}`;
    const prevSig = state.conversations.map(signature).join('|');
    const nextConvs = convRes.conversations || [];
    const nextSig = nextConvs.map(signature).join('|');
    const ctxChanged = !state.context || state.context.raw !== ctx.raw || (state.context.files?.length !== ctx.files?.length);
    if (silent && (state.editingInst || startingChat)) return;
    state.context = ctx;
    state.conversations = nextConvs;
    syncProjectTitles();
    const composerFocused = document.activeElement?.id === 'cpb-pd-composer';
    const changed = prevSig !== nextSig || (ctxChanged && !state.editingInst);
    if (state.level === 'detail' && (!silent || (!composerFocused && changed))) {
      render();
    }
  }

  function renderUserImagesHtml(images) {
    if (!Array.isArray(images) || !images.length) return '';
    return `<div class="cpb-msg-imgs">${images
      .filter((img) => img && typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:image/'))
      .map((img) => `<img class="cpb-msg-img" src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.name || 'image')}" />`)
      .join('')}</div>`;
  }

  function renderMessageBubblesHtml(msgs, isAgy, pendingTurn = null) {
    const list = Array.isArray(msgs) ? msgs : [];
    if (!list.length && !pendingTurn) {
      return `<div class="cpb-muted-note" style="padding:36px 0;text-align:center;">该对话暂无可提取的明文问答记录。</div>`;
    }
    const defaultRoleLabel = isAgy ? 'Antigravity（反重力）' : 'Codex';
    let html = list
      .map((m) => {
        const body = renderLightweightMarkdown(m.text);
        if (m.role === 'user') {
          return `<div class="cpb-msg-bubble cpb-msg-user">${renderUserImagesHtml(m.images)}<div class="cpb-msg-body">${body}</div></div>`;
        }
        const roleLabel =
          m.origin === 'codex'
            ? 'Codex'
            : m.origin === 'antigravity'
              ? 'Antigravity（反重力）'
              : defaultRoleLabel;
        return `<div class="cpb-msg-bubble cpb-msg-agent"><div class="cpb-msg-role">${roleLabel}</div><div class="cpb-msg-body">${body}</div></div>`;
      })
      .join('');
    if (pendingTurn) {
      html += `<div class="cpb-msg-bubble cpb-msg-user">${renderUserImagesHtml(pendingTurn.images)}<div class="cpb-msg-body">${renderLightweightMarkdown(pendingTurn.text)}</div></div>
        <div class="cpb-pending-row" role="status"><span class="cpb-pending-dot"></span>正在回复…</div>`;
    }
    return html;
  }

  const stagedComposerImages = new Map();
  const mediaKey = inputId => JSON.stringify([inputId, state.activeDir,
    inputId === 'cpb-followup-input' ? state.activeConv?.id : null]);

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
  }

  function buildNativeComposerHtml({ inputId, projectName, projectDir, placeholder, draft = '', showTopTray = true }) {
    const nc = readNativeComposerState();
    const staged = stagedComposerImages.get(mediaKey(inputId)) || [];
    const hasPayload = Boolean(String(draft || '').trim()) || staged.length > 0;
    const trayHtml = showTopTray
      ? `<div class="cpb-nc-tray">
          <span class="cpb-nc-tray-item">${SVG_COMPUTER}<span>此计算机</span></span>
          <button type="button" class="cpb-nc-tray-item clickable" data-cpb-nc-folder="1" title="${escapeHtml(projectDir || '')}">${SVG_FOLDER}<span>${escapeHtml(projectName || '选择项目')}</span></button>
        </div>`
      : '';
    const mediaHtml = staged
      .map(
        (img) => `<div class="cpb-nc-media-chip" title="${escapeHtml(img.name)}">
          <img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.name)}" />
          <button type="button" class="cpb-nc-media-del" data-cpb-rm-img="${escapeHtml(img.id)}" aria-label="移除图片">×</button>
        </div>`
      )
      .join('');
    return `<div class="cpb-nc-outer" data-cpb-nc-root="1">
      ${trayHtml}
      <div class="cpb-nc-card" data-cpb-nc-card="1">
        <div class="cpb-nc-media-strip${staged.length ? ' has-items' : ''}" data-cpb-nc-media="1">${mediaHtml}</div>
        <textarea id="${inputId}" class="cpb-nc-input" rows="1" placeholder="${escapeHtml(placeholder || '随心输入')}">${escapeHtml(draft)}</textarea>
        <input type="file" accept="image/*" multiple data-cpb-nc-img-picker="1" style="display:none;" />
        <div class="cpb-nc-bar">
          <div class="cpb-nc-left">
            <div class="cpb-nc-add-wrap">
              <button type="button" class="cpb-nc-icon-btn" data-cpb-nc-add="1" title="添加图片或项目参考文件">${SVG_PLUS}</button>
              <div class="cpb-nc-add-menu" data-cpb-nc-add-menu="1">
                <button type="button" data-cpb-add-img-opt="1">添加图片到本条消息</button>
                <button type="button" data-cpb-add-ref-opt="1">添加项目参考文件</button>
              </div>
            </div>
            <button type="button" class="cpb-nc-perm-btn" data-cpb-nc-perm="1" title="更改权限">${escapeHtml(nc.permText)}</button>
          </div>
          <div class="cpb-nc-right">
            <button type="button" class="cpb-nc-model-btn" data-cpb-nc-model="1" title="切换模型与推理档位">
              <span>${escapeHtml(nc.modelMain)}</span>${nc.modelEffort ? `<span class="cpb-nc-effort">${escapeHtml(nc.modelEffort)}</span>` : ''}
            </button>
            <button type="button" class="cpb-nc-icon-btn" data-cpb-nc-mic="1" title="听写">${SVG_MIC}</button>
            <button type="button" class="cpb-nc-action-btn" data-cpb-nc-action="${hasPayload ? 'send' : 'voice'}" title="${hasPayload ? '发送到 Codex' : '开始语音 / 输入或粘贴图片后发送'}">${hasPayload ? SVG_SEND : SVG_VOICE}</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function wireNativeComposer(rootEl, { inputId, onSubmit, onAddFile, onOpenFolder }) {
    if (!rootEl) return;
    const cardEl = rootEl.querySelector('[data-cpb-nc-card]');
    const mediaStrip = rootEl.querySelector('[data-cpb-nc-media]');
    const imgPicker = rootEl.querySelector('[data-cpb-nc-img-picker]');
    const input = rootEl.querySelector(`#${inputId}`);
    const actionBtn = rootEl.querySelector('[data-cpb-nc-action]');
    const permBtnEl = rootEl.querySelector('[data-cpb-nc-perm]');
    const modelBtnEl = rootEl.querySelector('[data-cpb-nc-model]');
    const micBtnEl = rootEl.querySelector('[data-cpb-nc-mic]');
    const addBtnEl = rootEl.querySelector('[data-cpb-nc-add]');
    const addMenuEl = rootEl.querySelector('[data-cpb-nc-add-menu]');
    const folderBtnEl = rootEl.querySelector('[data-cpb-nc-folder]');

    const key = mediaKey(inputId);
    const getStaged = () => stagedComposerImages.get(key) || [];
    const setStaged = (arr) => {
      if (arr.length) stagedComposerImages.set(key, arr);
      else stagedComposerImages.delete(key);
      renderMediaStrip();
      syncActionVisual();
    };

    const renderMediaStrip = () => {
      if (!mediaStrip) return;
      const list = getStaged();
      mediaStrip.classList.toggle('has-items', list.length > 0);
      mediaStrip.innerHTML = list
        .map(
          (img) => `<div class="cpb-nc-media-chip" title="${escapeHtml(img.name)}">
            <img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.name)}" />
            <button type="button" class="cpb-nc-media-del" data-cpb-rm-img="${escapeHtml(img.id)}" aria-label="移除图片">×</button>
          </div>`
        )
        .join('');
      mediaStrip.querySelectorAll('[data-cpb-rm-img]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const rmId = b.getAttribute('data-cpb-rm-img');
          setStaged(getStaged().filter((x) => x.id !== rmId));
        });
      });
    };

    const ingestImageFiles = async (files) => {
      const imgFiles = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith('image/'));
      if (!imgFiles.length) return false;
      const cur = [...getStaged()];
      let added = 0;
      for (const file of imgFiles) {
        if (cur.length >= 8) {
          showToast('单条消息最多附加 8 张图片');
          break;
        }
        if (file.size > 12 * 1024 * 1024) {
          showToast(`图片 ${file.name || ''} 超过 12 MB，已跳过`);
          continue;
        }
        try {
          const dataUrl = await readFileAsDataUrl(file);
          cur.push({
            id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name || `screenshot-${cur.length + 1}.png`,
            mimeType: file.type || 'image/png',
            dataUrl,
            file,
          });
          added += 1;
        } catch {}
      }
      if (added > 0) setStaged(cur);
      return added > 0;
    };

    const syncActionVisual = () => {
      if (!input || !actionBtn) return;
      const hasPayload = Boolean(input.value.trim()) || getStaged().length > 0;
      const nextMode = hasPayload ? 'send' : 'voice';
      actionBtn.disabled = false;
      if (actionBtn.getAttribute('data-cpb-nc-action') !== nextMode) {
        actionBtn.setAttribute('data-cpb-nc-action', nextMode);
        actionBtn.innerHTML = nextMode === 'send' ? SVG_SEND : SVG_VOICE;
        actionBtn.title = hasPayload ? '发送到 Codex' : '开始语音 / 输入或粘贴图片后发送';
      }
      input.style.height = 'auto';
      input.style.height = `${Math.min(190, Math.max(38, input.scrollHeight))}px`;
    };

    const syncNativeLabelsSoon = () => {
      setTimeout(() => {
        if (!rootEl.isConnected) return;
        const nc = readNativeComposerState();
        if (permBtnEl) permBtnEl.textContent = nc.permText;
        if (modelBtnEl) {
          modelBtnEl.innerHTML = `<span>${escapeHtml(nc.modelMain)}</span>${nc.modelEffort ? `<span class="cpb-nc-effort">${escapeHtml(nc.modelEffort)}</span>` : ''}`;
        }
      }, 360);
    };

    const submitNow = () => {
      const val = (input?.value || '').trim();
      const imgs = [...getStaged()];
      if (!val && !imgs.length) return false;
      const accepted = () => setStaged(getStaged().filter(img => !imgs.includes(img)));
      Promise.resolve(onSubmit(val, imgs, accepted)).then(sent => {
        if (sent === true) accepted();
      }).catch(err => showToast(err.message));
      return true;
    };

    renderMediaStrip();
    if (input) {
      syncActionVisual();
      input.addEventListener('input', syncActionVisual);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (input.value.trim() || getStaged().length > 0)) {
          e.preventDefault();
          e.stopPropagation();
          submitNow();
        }
      });
      input.addEventListener('paste', async (e) => {
        const items = e.clipboardData?.items ? Array.from(e.clipboardData.items) : [];
        const imgFiles = [];
        for (const it of items) {
          if (it.kind === 'file' && it.type && it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) imgFiles.push(f);
          }
        }
        if (!imgFiles.length && e.clipboardData?.files?.length) {
          for (const f of Array.from(e.clipboardData.files)) {
            if (f.type && f.type.startsWith('image/')) imgFiles.push(f);
          }
        }
        if (imgFiles.length) {
          e.preventDefault();
          await ingestImageFiles(imgFiles);
        }
      });
    }

    if (cardEl) {
      cardEl.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          cardEl.classList.add('drag-over');
        }
      });
      cardEl.addEventListener('dragleave', (e) => {
        if (!cardEl.contains(e.relatedTarget)) cardEl.classList.remove('drag-over');
      });
      cardEl.addEventListener('drop', async (e) => {
        cardEl.classList.remove('drag-over');
        const files = e.dataTransfer?.files;
        if (!files || !files.length) return;
        const hasImg = Array.from(files).some((f) => f.type && f.type.startsWith('image/'));
        if (hasImg) {
          e.preventDefault();
          await ingestImageFiles(files);
          input?.focus();
        }
      });
    }

    imgPicker?.addEventListener('change', async () => {
      if (imgPicker.files?.length) {
        await ingestImageFiles(imgPicker.files);
        imgPicker.value = '';
        input?.focus();
      }
    });

    actionBtn?.addEventListener('click', () => {
      if (submitNow()) return;
      const { voiceBtn } = findNativeComposerControls();
      if (voiceBtn) {
        closeProjectsView();
        voiceBtn.click();
      } else {
        input?.focus();
      }
    });

    addBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (addMenuEl) addMenuEl.classList.toggle('open');
      else if (typeof onAddFile === 'function') onAddFile();
    });
    rootEl.querySelector('[data-cpb-add-img-opt]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      addMenuEl?.classList.remove('open');
      imgPicker?.click();
    });
    rootEl.querySelector('[data-cpb-add-ref-opt]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      addMenuEl?.classList.remove('open');
      if (typeof onAddFile === 'function') onAddFile();
    });
    rootEl.addEventListener('click', () => {
      addMenuEl?.classList.remove('open');
    });
    folderBtnEl?.addEventListener('click', () => {
      if (typeof onOpenFolder === 'function') onOpenFolder();
    });

    permBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      const { permBtn } = findNativeComposerControls();
      if (permBtn) {
        permBtn.click();
        syncNativeLabelsSoon();
      } else {
        showToast('请先在左侧点一次「新聊天」后即可直接切换权限');
      }
    });

    modelBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      const { modelBtn } = findNativeComposerControls();
      if (modelBtn) {
        modelBtn.click();
        syncNativeLabelsSoon();
      } else {
        showToast('请先在左侧点一次「新聊天」后即可直接切换模型');
      }
    });

    micBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      const { micBtn } = findNativeComposerControls();
      if (micBtn) {
        closeProjectsView();
        micBtn.click();
      } else {
        input?.focus();
      }
    });
  }

  let readerRequest = 0;
  const sending = new Set();

  function scrollReaderToLatest() {
    const scroll = viewEl.querySelector('.cpb-reader-shell')?.parentElement;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  function nearReaderBottom(scroll) {
    return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 100;
  }

  function updateReaderMessages({ showLatest = false } = {}) {
    const shell = viewEl.querySelector('.cpb-reader-shell');
    if (!shell) return renderReader({ showLatest });
    const scroll = shell.parentElement;
    const follow = showLatest || nearReaderBottom(scroll);
    const top = scroll.scrollTop;
    const conv = state.activeConv;
    shell.innerHTML = renderMessageBubblesHtml(conv.messages, conv.source === 'antigravity', state.pendingTurn);
    scroll.scrollTop = follow ? scroll.scrollHeight : top;
  }

  async function loadConversationReader(source, id, { silent = false, history = false } = {}) {
    if (!silent) {
      state.pendingTurn = null;
      state.level = 'reader';
      state.activeConv = { source, id, title: '加载中…', messages: [], loading: true };
      render();
    }
    const request = ++readerRequest;
    const data = await rpc('readConversation', { source, id, revision: silent ? state.activeConv?.revision : undefined });
    if (data.unchanged) return;
    if (request !== readerRequest || !state.open || state.level !== 'reader' || state.activeConv?.id !== id) return;
    if (!silent && !history && data.primaryCodexId) {
      // A link appeared since the last sidebar snapshot.
      state.level = 'detail';
      renderDetail();
      return openConversation(data);
    }
    const prevPending = state.pendingTurn;
    const prevTarget = state.activeConv?.primaryCodexId;
    // Don't unmount an unsent local draft if a link appears during a refresh.
    if (silent && !prevTarget && data.primaryCodexId && viewEl.querySelector('#cpb-followup-input')?.value) return;
    const prev = state.activeConv?.messages || [];
    const changed = (data.revision && data.revision !== state.activeConv?.revision) || prev.length !== data.messages.length ||
      prev.some((msg, i) => msg.text !== data.messages[i].text || msg.role !== data.messages[i].role);
    state.activeConv = { ...data, history: silent ? state.activeConv.history : history, loading: false };
    state.pendingTurn = data.pendingContinuation || null;
    if (!silent || prevTarget !== data.primaryCodexId) {
      if (state.open) renderReader({ showLatest: !silent });
    } else if (changed || prevPending?.text !== state.pendingTurn?.text) {
      updateReaderMessages();
    }
  }

  function openProjectsGrid() {
    openRequest++;
    syncTheme();
    syncSidebarGeometry();
    state.open = true;
    state.level = 'grid';
    viewEl.setAttribute('data-open', 'true');
    ensureSidebarProjectsButton();
    render();
    loadProjectsList().catch(() => {});
  }

  function closeProjectsView() {
    state.showArchive = false;
    openRequest++;
    readerRequest++;
    state.open = false;
    updateRecentSelection();
    viewEl.setAttribute('data-open', 'false');
    const btn = document.getElementById('cpb-sidebar-proj-btn');
    if (btn) btn.setAttribute('data-active', 'false');
  }

  // Real-time background sync refresh while Projects view is open (picks up new Antigravity & Codex Q&A within seconds)
  const autoRefreshTimer = setInterval(() => {
    refreshRecents();
    if (!state.open && !document.hidden) updateRecentSelection();
    if (!state.open || document.hidden) return;
    if (state.level === 'grid') {
      loadProjectsList({ silent: true }).catch(() => {});
    } else if (state.level === 'detail' && state.activeDir && !state.editingInst) {
      loadProjectDetail(state.activeDir, { silent: true }).catch(() => {});
    } else if (state.level === 'reader' && state.activeConv && !state.activeConv.loading) {
      loadConversationReader(state.activeConv.source, state.activeConv.id, { silent: true }).catch(() => {});
    }
  }, 4500);
  onCleanup(() => clearInterval(autoRefreshTimer));

  const onFocusRefresh = () => {
    refreshRecents();
    if (!state.open) return;
    if (state.level === 'grid') loadProjectsList({ silent: true }).catch(() => {});
    else if (state.level === 'detail' && state.activeDir && !state.editingInst) loadProjectDetail(state.activeDir, { silent: true }).catch(() => {});
    else if (state.level === 'reader' && state.activeConv && !state.activeConv.loading) loadConversationReader(state.activeConv.source, state.activeConv.id, { silent: true }).catch(() => {});
  };
  window.addEventListener('focus', onFocusRefresh);
  onCleanup(() => window.removeEventListener('focus', onFocusRefresh));

  // ------------------------------------------------------------------ Render Views
  function getActiveProject() {
    return state.projects.find((p) => p.dirPath === state.activeDir) || { name: state.activeDir.split('/').pop() || '项目', dirPath: state.activeDir };
  }

  function render() {
    if (!state.open) return;
    if (state.level === 'grid') renderGrid();
    else if (state.level === 'detail') renderDetail();
    else renderReader();
  }

  function renderArchive() {
    const archived = recentData.archived || [];
    viewEl.innerHTML = `
      <div class="cpb-scroll"><div class="cpb-grid-shell">
        <div class="cpb-grid-header">
          <button class="cpb-pill-btn" id="cpb-archive-back">‹ ${tr('项目','Projects')}</button>
          <h1 class="cpb-h1">${tr('已归档','Archived')}</h1>
          <button class="cpb-pill-btn" id="cpb-native-archive">${tr('Codex 原生归档','Codex archives')} ↗</button>
        </div>
        <p class="cpb-muted-note">${tr('这里可以恢复本机归档的对话。已关联的原生聊天请到「Codex 原生归档」恢复。','Restore local chats here. For native chats, open Codex archives.')}</p>
        ${archived.map((row,i) => `<div class="cpb-archived-row">
          <span>${escapeHtml(row.title)}</span>
          <button class="cpb-pill-btn" data-cpb-restore="${i}">${tr(...actionNames.restore)}</button>
        </div>`).join('') || `<p class="cpb-muted-note">${tr('暂无本机归档','No locally archived chats')}</p>`}
      </div></div>`;
    viewEl.querySelector('#cpb-archive-back').onclick = () => { state.showArchive = false; renderGrid(); };
    viewEl.querySelector('#cpb-native-archive').onclick = async () => {
      try {
        const router = findCodexRouter();
        if (!router) throw new Error();
        await router.navigate('/settings/archived-chats');
        closeProjectsView();
      } catch { showToast(tr('请从设置中的数据控制打开已归档聊天', 'Open archived chats in Settings → Data controls')); }
    };
    viewEl.querySelectorAll('[data-cpb-restore]').forEach(btn => {
      btn.onclick = () => organize(archived[Number(btn.dataset.cpbRestore)], 'restore');
    });
  }

  function renderGrid(cardsOnly = false) {
    if (state.showArchive) return renderArchive();
    updateRecentSelection();
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.projects
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.dirPath.toLowerCase().includes(q))
      .slice()
      .sort((a, b) => {
        if (state.sortMode === 'name') return a.name.localeCompare(b.name, 'zh-Hans-CN');
        return (b.lastActiveMs || 0) - (a.lastActiveMs || 0);
      });

    const cardsHtml = filtered.length
      ? filtered
          .map((p) => {
            const timeTxt = p.lastActiveMs ? formatTimeAgo(p.lastActiveMs) : '本地项目';
            const cnt = Number(p.chatCount || 0);
            const sub = `${timeTxt} · ${cnt} 个对话`;
            return `<button type="button" class="cpb-proj-card" data-cpb-open-dir="${escapeHtml(p.dirPath)}">
              <div class="cpb-proj-card-name">${escapeHtml(p.name)}</div>
              <div class="cpb-proj-card-meta">${escapeHtml(sub)}</div>
            </button>`;
          })
          .join('')
      : `<div class="cpb-muted-note" style="padding:36px 0;text-align:center;">暂无匹配的项目</div>`;

    if (cardsOnly) {
      viewEl.querySelector('.cpb-card-grid').innerHTML = cardsHtml;
      bindProjectCards();
      return;
    }
    const prevSearch = viewEl.querySelector('#cpb-grid-search');
    const hadFocus = prevSearch && document.activeElement === prevSearch;
    const selStart = hadFocus ? prevSearch.selectionStart : null;

    viewEl.innerHTML = `
      <div class="cpb-scroll">
        <div class="cpb-grid-shell">
          <div class="cpb-grid-header">
            <h1 class="cpb-h1">项目</h1>
            <div class="cpb-grid-controls">
              <label class="cpb-search-wrap">
                ${SVG_SEARCH}
                <input id="cpb-grid-search" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="搜索项目…" />
              </label>
              <button type="button" class="cpb-pill-btn" id="cpb-grid-sort">
                ${SVG_SORT}<span>${state.sortMode === 'recent' ? '最近活跃' : '按名称'}</span>
              </button>
              <button type="button" class="cpb-pill-btn" id="cpb-archive">${tr('已归档','Archived')}</button>
              <button type="button" class="cpb-pill-btn cpb-pill-btn-dark" id="cpb-grid-new">新建项目</button>
            </div>
          </div>
          <div class="cpb-card-grid">${cardsHtml}</div>
        </div>
      </div>
    `;

    viewEl.querySelector('#cpb-archive').onclick = async () => {
      await refreshRecents();
      if (!state.open || state.level !== 'grid') return;
      state.showArchive = true;
      renderArchive();
    };
    const searchInput = viewEl.querySelector('#cpb-grid-search');
    if (searchInput) {
      if (hadFocus) {
        searchInput.focus();
        if (typeof selStart === 'number') searchInput.setSelectionRange(selStart, selStart);
      }
      searchInput.addEventListener('input', (e) => {
        if (!e.isComposing) {
          state.searchQuery = e.target.value;
          renderGrid(true);
        }
      });
      searchInput.addEventListener('compositionend', () => {
        state.searchQuery = searchInput.value;
        renderGrid(true);
      });
    }
    viewEl.querySelector('#cpb-grid-sort')?.addEventListener('click', () => {
      state.sortMode = state.sortMode === 'recent' ? 'name' : 'recent';
      renderGrid();
    });
    viewEl.querySelector('#cpb-grid-new')?.addEventListener('click', async () => {
      try {
        const res = await rpc('createProject', {}, 0);
        if (!res || res.canceled) return;
        showToast(`已创建互通项目「${res.name}」（反重力与 Codex 已同步）`);
        await loadProjectsList();
        state.level = 'detail';
        await loadProjectDetail(res.dirPath);
      } catch (err) {
        showToast(`创建失败：${err.message}`);
      }
    });
    bindProjectCards();
  }

  function bindProjectCards() {
    viewEl.querySelectorAll('[data-cpb-open-dir]').forEach((card) => {
      card.addEventListener('click', () => {
        const dir = card.getAttribute('data-cpb-open-dir');
        if (!dir) return;
        state.level = 'detail';
        loadProjectDetail(dir).catch((err) => showToast(err.message));
      });
    });
  }

  function renderDetail() {
    updateRecentSelection();
    const proj = getActiveProject();
    const ctx = state.context;
    const oldEditor = viewEl.querySelector('#cpb-inst-editor');
    const prose = state.editingInst && oldEditor ? oldEditor.value : ctx?.prose || '';
    const files = ctx && Array.isArray(ctx.files) ? ctx.files : [];
    const tasks = ctx && Array.isArray(ctx.scheduledTasks) ? ctx.scheduledTasks : [];

    const filteredConvs = state.conversations.filter((c) => {
      if (state.convFilter === 'all') return true;
      if (c.linked) return true; // Dual-side linked conversation belongs to both Antigravity & Codex
      return c.source === state.convFilter;
    });
    const chatsHtml = filteredConvs.length
      ? filteredConvs
          .map((c) => {
            const cls = c.linked ? 'cpb-src-dual' : c.source === 'antigravity' ? 'cpb-src-agy' : 'cpb-src-codex';
            const lbl = c.linked ? '双端' : c.source === 'antigravity' ? '反重力' : 'Codex';
            return `<div class="cpb-chat-entry"><button type="button" class="cpb-chat-row" data-cpb-conv-src="${escapeHtml(c.source)}" data-cpb-conv-id="${escapeHtml(c.id)}">
              <span class="cpb-chat-main">
                <span class="cpb-src-tag ${cls}">${lbl}</span>
                <span class="cpb-chat-title">${escapeHtml(c.title)}</span>
              </span>
              <span class="cpb-chat-time">${escapeHtml(formatTimeAgo(c.updatedAtMs))}</span>
            </button>
            ${c.linked ? '<button type="button" class="cpb-filter-btn" data-cpb-history>合并记录</button>' : ''}
            </div>`;
          })
          .join('')
      : `<div class="cpb-muted-note" style="padding:20px 6px;">这个项目下还没有历史对话，在上方输入内容即可直接开始。</div>`;

    const instHtml = state.editingInst
      ? `<textarea id="cpb-inst-editor">${escapeHtml(prose)}</textarea>
         <div class="cpb-editor-bar">
           <button type="button" class="cpb-pill-btn" id="cpb-inst-cancel" style="height:28px;font-size:12px;">取消</button>
           <button type="button" class="cpb-pill-btn cpb-pill-btn-dark" id="cpb-inst-save" style="height:28px;font-size:12px;">保存 (⌘S)</button>
         </div>`
      : prose
        ? `<div class="cpb-inst-preview" id="cpb-inst-preview" title="点击编辑 AGENTS.md">${escapeHtml(prose)}</div>`
        : `<div class="cpb-muted-note" id="cpb-inst-preview" style="cursor:pointer;">编写项目指令，保存后直接写入项目根目录 AGENTS.md（与反重力实时共用）</div>`;

    const filesHtml = files.length
      ? files
          .map(
            (f) => `<div class="cpb-ctx-chip">
              <button type="button" class="cpb-ctx-name" data-cpb-open-file="${escapeHtml(f.path)}" title="${escapeHtml(f.path)}">${escapeHtml(f.name)}</button>
              <span class="cpb-ctx-meta">按需读取 ${escapeHtml(f.sizeLabel)}</span>
              <button type="button" class="cpb-ctx-del" data-cpb-del-file="${escapeHtml(f.name)}" title="移除">×</button>
            </div>`
          )
          .join('')
      : `<div class="cpb-muted-note">尚未添加参考文件。点击右上角 + 添加，与反重力实时共享。</div>`;

    const schedHtml = tasks.length
      ? tasks
          .map((t) => `<div class="cpb-ctx-chip"><span class="cpb-ctx-name" style="cursor:default;">${escapeHtml(t.name || '定时任务')}</span><span class="cpb-ctx-meta">${escapeHtml(t.frequency || 'manual')}</span></div>`)
          .join('')
      : `<div class="cpb-muted-note">为这个项目设置定期自动执行的任务。</div>`;

    const previousComposer = viewEl.querySelector('#cpb-pd-composer');
    const prevDraft = previousComposer?.cpbProjectDir === proj.dirPath ? previousComposer.value : '';

    viewEl.innerHTML = `
      <div class="cpb-topbar">
        <nav class="cpb-crumb">
          <button type="button" id="cpb-back-grid">项目</button>
          <span>/</span>
          <span class="cpb-crumb-cur">${escapeHtml(proj.name)}</span>
        </nav>
      </div>
      <div class="cpb-scroll" style="padding-top:12px;">
        <div class="cpb-detail-shell">
          <div class="cpb-detail-title-row">
            <h1 class="cpb-h1">${escapeHtml(proj.name)}</h1>
            <button type="button" class="cpb-more-btn" id="cpb-detail-more" title="更多操作">${SVG_MORE}</button>
            <div class="cpb-more-menu ${state.moreMenuOpen ? 'open' : ''}" id="cpb-more-menu">
              <button type="button" id="cpb-act-open-dir">在 Finder 打开文件夹</button>
              <button type="button" id="cpb-act-sync">立即双向同步项目</button>
              <button type="button" id="cpb-act-toggle-native">${state.hideNativeSidebarProjects ? '在侧栏显示原生文件夹' : '隐藏侧栏原生文件夹'}</button>
            </div>
          </div>

          <div class="cpb-detail-cols">
            <div>
              ${buildNativeComposerHtml({
                inputId: 'cpb-pd-composer',
                projectName: proj.name,
                projectDir: proj.dirPath,
                placeholder: '随心输入',
                draft: prevDraft,
                showTopTray: true,
              })}

              <div class="cpb-recents">
                <div class="cpb-recents-hdr">
                  <span class="cpb-recents-title">最近对话（共 ${state.conversations.length} 条）</span>
                  <div class="cpb-filter-group">
                    <button type="button" class="cpb-filter-btn ${state.convFilter === 'all' ? 'active' : ''}" data-cpb-filter="all">全部</button>
                    <button type="button" class="cpb-filter-btn ${state.convFilter === 'antigravity' ? 'active' : ''}" data-cpb-filter="antigravity">反重力</button>
                    <button type="button" class="cpb-filter-btn ${state.convFilter === 'codex' ? 'active' : ''}" data-cpb-filter="codex">Codex</button>
                  </div>
                </div>
                <div>${chatsHtml}</div>
              </div>
            </div>

            <aside class="cpb-sidecard">
              <div class="cpb-sec">
                <div class="cpb-sec-hdr">
                  <span class="cpb-sec-title">项目指令 <span class="cpb-file-tag">AGENTS.md</span></span>
                  <button type="button" class="cpb-icon-btn" id="cpb-edit-inst-btn" title="编辑 AGENTS.md">${prose ? SVG_EDIT : SVG_PLUS}</button>
                </div>
                ${instHtml}
              </div>

              <div class="cpb-sec">
                <div class="cpb-sec-hdr">
                  <span class="cpb-sec-title">参考文件</span>
                  <button type="button" class="cpb-icon-btn" id="cpb-add-files-btn" title="添加参考文件">${SVG_PLUS}</button>
                </div>
                ${filesHtml}
              </div>

              <div class="cpb-sec">
                <div class="cpb-sec-hdr">
                  <span class="cpb-sec-title">定时任务</span>
                  <button type="button" class="cpb-icon-btn" id="cpb-sched-btn" title="打开 Codex 自动化">${SVG_PLUS}</button>
                </div>
                ${schedHtml}
              </div>
            </aside>
          </div>
        </div>
      </div>
    `;

    viewEl.querySelector('#cpb-back-grid')?.addEventListener('click', () => {
      state.level = 'grid';
      render();
      loadProjectsList().catch(() => {});
    });

    const setMoreOpen = (open) => {
      state.moreMenuOpen = open;
      viewEl.querySelector('#cpb-more-menu')?.classList.toggle('open', open);
    };
    viewEl.querySelector('#cpb-detail-more')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setMoreOpen(!state.moreMenuOpen);
    });
    viewEl.querySelector('#cpb-act-open-dir')?.addEventListener('click', () => {
      setMoreOpen(false);
      rpc('openPath', { targetPath: proj.dirPath }).catch(() => {});
    });
    viewEl.querySelector('#cpb-act-sync')?.addEventListener('click', async () => {
      setMoreOpen(false);
      try {
        if (state.editingInst) return showToast('请先保存或取消项目指令编辑');
        const res = await rpc('syncNow');
        if (res.error) throw new Error(res.error);
        showToast(`同步完成：新增到 Codex ${(res.addedToCodex || []).length}、反重力 ${(res.addedToAntigravity || []).length}`);
        if (state.level === 'detail' && state.activeDir === proj.dirPath && !state.editingInst) {
          await loadProjectDetail(proj.dirPath, { silent:false });
        }
      } catch (err) { showToast('同步失败：' + err.message); }
    });
    viewEl.querySelector('#cpb-act-toggle-native')?.addEventListener('click', () => {
      setMoreOpen(false);
      state.hideNativeSidebarProjects = !state.hideNativeSidebarProjects;
      localStorage.setItem('cpb_hide_native_projects', state.hideNativeSidebarProjects ? '1' : '0');
      syncNativeProjectsVisibility();
      renderDetail();
    });

    viewEl.querySelector('#cpb-pd-composer').cpbProjectDir = proj.dirPath;
    const triggerAddFiles = async () => {
      if (state.editingInst) return showToast('请先保存或取消项目指令编辑');
      try {
        const res = await rpc('pickAndAddFiles', { dirPath: proj.dirPath }, 0);
        if (res?.added?.length && state.open && state.level === 'detail' && state.activeDir === proj.dirPath && !state.editingInst) {
          state.context = res.context;
          renderDetail();
          showToast(`已添加 ${res.added.length} 个参考文件（双端已同步）`);
        }
      } catch (err) {
        showToast(`添加失败：${err.message}`);
      }
    };
    wireNativeComposer(viewEl.querySelector('[data-cpb-nc-root]'), {
      inputId: 'cpb-pd-composer',
      onSubmit: (text, images) => startProjectChat(proj, text, images),
      onAddFile: triggerAddFiles,
      onOpenFolder: () => rpc('openPath', { targetPath: proj.dirPath }).catch(() => {}),
    });
    viewEl.querySelector('#cpb-add-files-btn')?.addEventListener('click', triggerAddFiles);

    const openInstEditor = () => {
      state.editingInst = true;
      renderDetail();
      viewEl.querySelector('#cpb-inst-editor')?.focus();
    };
    viewEl.querySelector('#cpb-edit-inst-btn')?.addEventListener('click', openInstEditor);
    viewEl.querySelector('#cpb-inst-preview')?.addEventListener('click', openInstEditor);
    viewEl.querySelector('#cpb-inst-cancel')?.addEventListener('click', () => {
      state.editingInst = false;
      renderDetail();
    });
    const doSaveInst = async () => {
      const ed = viewEl.querySelector('#cpb-inst-editor');
      if (!ed) return;
      try {
        const saved = await rpc('saveInstructions', { dirPath: proj.dirPath, prose: ed.value, expectedRaw: ctx?.raw ?? '' });
        if (!ed.isConnected) return;
        state.context = saved;
        state.editingInst = false;
        renderDetail();
        showToast('已保存项目根目录 AGENTS.md（反重力与 Codex 实时同步）');
      } catch (err) {
        showToast(`保存失败：${err.message}`);
      }
    };
    viewEl.querySelector('#cpb-inst-save')?.addEventListener('click', doSaveInst);
    viewEl.querySelector('#cpb-inst-editor')?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        doSaveInst();
      }
    });

    viewEl.querySelectorAll('[data-cpb-open-file]').forEach((b) => {
      b.addEventListener('click', () => rpc('openPath', { targetPath: b.getAttribute('data-cpb-open-file') }).catch(() => {}));
    });
    viewEl.querySelectorAll('[data-cpb-del-file]').forEach((b) => {
      b.addEventListener('click', async () => {
        const name = b.getAttribute('data-cpb-del-file');
        if (state.editingInst) return showToast('请先保存或取消项目指令编辑');
        if (!window.confirm(`从项目中删除参考文件「${name}」的副本？`)) return;
        try {
          const updated = await rpc('removeFile', { dirPath: proj.dirPath, fileName: name });
          if (state.activeDir !== proj.dirPath || state.level !== 'detail') return;
          state.context = updated;
          renderDetail();
          showToast(`已移除 ${name}`);
        } catch (err) { showToast('移除失败：' + err.message); }
      });
    });

    viewEl.querySelector('#cpb-sched-btn')?.addEventListener('click', () => {
      closeProjectsView();
      const aside = findSidebarAside();
      const autoBtn = aside && Array.from(aside.querySelectorAll('button')).find((b) => /自动化|Automation|更多|More/.test(b.textContent || ''));
      if (autoBtn) autoBtn.click();
    });

    viewEl.querySelectorAll('[data-cpb-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        state.convFilter = b.getAttribute('data-cpb-filter') || 'all';
        renderDetail();
      });
    });

    syncProjectTitles();
    viewEl.querySelectorAll('[data-cpb-conv-id]').forEach((row, index) => {
      const conv = filteredConvs[index];
      row.parentElement.appendChild(rowActions(conv, conv.localPin || conv.nativePin || !!findAction(nativeEntry(conv), 'unpin')));
      row.addEventListener('click', () => openConversation(conv));
      row.parentElement.querySelector('[data-cpb-history]')?.addEventListener('click', () =>
        openConversation(conv, { history: true }));
    });
  }

  function renderReader({ showLatest = false } = {}) {
    // Rebuilding the reader replaces its scroll container. Keep the reading
    // position on background updates, even if the native binding changes.
    const previous = viewEl.querySelector('.cpb-reader-shell')?.parentElement;
    const readingTop = !showLatest && previous && !nearReaderBottom(previous) ? previous.scrollTop : null;
    updateRecentSelection();
    const proj = getActiveProject();
    const conv = state.activeConv || { source: 'antigravity', title: '', messages: [] };
    const isAgy = conv.source === 'antigravity';
    const badgeCls = conv.linked ? 'cpb-src-dual' : isAgy ? 'cpb-src-agy' : 'cpb-src-codex';
    const badgeLbl = conv.linked ? '双端对话' : isAgy ? '反重力对话' : 'Codex 对话';
    const msgs = conv.messages || [];

    const msgsHtml = conv.loading
      ? `<div class="cpb-muted-note" style="padding:36px 0;text-align:center;">正在实时同步对话内容…</div>`
      : renderMessageBubblesHtml(msgs, isAgy, state.pendingTurn);

    const local = !conv.loading && !conv.history && conv.source === 'antigravity' &&
      !conv.primaryCodexId && conv.dispatchPlan?.mode === 'in_place';
    const prevFollow = conv.loading ? '' : viewEl.querySelector('#cpb-followup-input')?.value || '';

    viewEl.innerHTML = `
      <div class="cpb-topbar" style="border-bottom:1px solid var(--cpb-border);padding-bottom:12px;">
        <nav class="cpb-crumb">
          <button type="button" id="cpb-r-grid">项目</button>
          <span>/</span>
          <button type="button" id="cpb-r-detail">${escapeHtml(proj.name)}</button>
          <span>/</span>
          <span class="cpb-src-tag ${badgeCls}">${badgeLbl}</span>
          <span class="cpb-crumb-cur">${escapeHtml(conv.title || '历史对话')}</span>
        </nav>
        <div style="display:flex;gap:8px;">
          <button hidden type="button" class="cpb-pill-btn" id="cpb-recover-draft" style="height:30px;font-size:12px;">复制暂存草稿</button>
          ${conv.primaryCodexId ? `<button type="button" class="cpb-pill-btn" id="cpb-r-native" style="height:30px;font-size:12px;">打开 Codex</button>` : ''}
          <button type="button" class="cpb-pill-btn" id="cpb-r-copy" style="height:30px;font-size:12px;">复制上下文</button>
        </div>
      </div>
      <div class="cpb-scroll" style="padding-top:20px;">
        <div class="cpb-reader-shell">${msgsHtml}</div>
      </div>
      ${local ? `<div class="cpb-reader-footer">
        <div class="cpb-reader-composer-wrap">
          ${buildNativeComposerHtml({
            inputId: 'cpb-followup-input',
            projectName: proj.name,
            projectDir: proj.dirPath,
            placeholder: '随心输入',
            draft: prevFollow,
            showTopTray: true,
          })}
        </div>
      </div>` : ''}
    `;

    syncDraftRecovery(conv.primaryCodexId);
    viewEl.querySelector('#cpb-r-grid')?.addEventListener('click', () => {
      state.pendingTurn = null;
      state.level = 'grid';
      render();
      loadProjectsList().catch(() => {});
    });
    viewEl.querySelector('#cpb-r-detail')?.addEventListener('click', () => {
      state.pendingTurn = null;
      state.level = 'detail';
      renderDetail();
      loadProjectDetail(proj.dirPath, { silent: true }).catch(() => {});
    });
    viewEl.querySelector('#cpb-r-native')?.addEventListener('click', () => openConversation(conv));
    viewEl.querySelector('#cpb-r-copy')?.addEventListener('click', async () => {
      if (!state.activeConv?.continuationPrompt) return;
      try {
        await navigator.clipboard.writeText(state.activeConv.continuationPrompt);
        showToast('已复制完整续聊上下文');
      } catch {}
    });

    wireNativeComposer(viewEl.querySelector('[data-cpb-nc-root]'), {
      inputId: 'cpb-followup-input',
      onSubmit: async (followUpText, images = [], accepted) => {
        const sendKey = conv.id;
        if (conv.loading || sending.has(sendKey) || state.pendingTurn) {
          showToast('请等待当前对话加载或回复完成');
          return;
        }
        const stillHere = () => state.open && state.level === 'reader' &&
          state.activeConv?.source === conv.source && state.activeConv?.id === conv.id;
        const effectiveText = String(followUpText || '').trim();
        const displayQuestion = effectiveText || '请查看我附上的图片并结合上下文回复。';
        const imagePayload = Array.isArray(images)
          ? images.map(({ name, mimeType, dataUrl }) => ({ name, mimeType, dataUrl }))
          : [];
        sending.add(sendKey);
        try {
          const fresh = await rpc('readConversation', {
            source: conv.source, id: conv.id, followUp: displayQuestion,
          });
          if (!stillHere()) return;
          if (fresh.id !== conv.id || fresh.source !== 'antigravity' ||
              fresh.primaryCodexId || fresh.dispatchPlan?.mode !== 'in_place') {
            throw new Error('对话绑定已变化，请重新打开原对话');
          }
          accepted();
          const inputEl = viewEl.querySelector('#cpb-followup-input');
          if (inputEl?.value.trim() === followUpText) {
            inputEl.value = '';
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
          readerRequest++;
          state.activeConv = fresh;
          state.pendingTurn = { text: displayQuestion, images: imagePayload };
          updateReaderMessages({ showLatest: true });
          const response = rpc('continueAntigravity', {
            id: conv.id, dirPath: proj.dirPath, followUp: effectiveText, images: imagePayload,
          }, 16 * 60_000);
          refreshRecents();
          await response.finally(() => { refreshRecents(); });
          if (stillHere()) {
            await loadConversationReader(conv.source, conv.id, { silent: true })
              .catch(() => showToast('已保存回复，正在等待刷新'));
          }
        } catch (err) {
          if (stillHere()) {
            state.pendingTurn = null;
            if (Array.isArray(images) && images.length) {
              const key = mediaKey('cpb-followup-input');
              stagedComposerImages.set(key, [...new Set([...images, ...(stagedComposerImages.get(key) || [])])]);
            }
            renderReader();
            const input = viewEl.querySelector('#cpb-followup-input');
            if (input && !input.value && effectiveText) {
              input.value = effectiveText;
              input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            updateReaderMessages();
          }
          showToast(`发送失败：${err.message}`);
        } finally {
          sending.delete(sendKey);
        }
      },
      onAddFile: async () => {
        try {
          const res = await rpc('pickAndAddFiles', { dirPath: proj.dirPath }, 0);
          if (res?.added?.length) showToast(`已添加 ${res.added.length} 个参考文件到项目`);
        } catch (err) {
          showToast(`添加失败：${err.message}`);
        }
      },
      onOpenFolder: () => rpc('openPath', { targetPath: proj.dirPath }).catch(() => {}),
    });

    // Size the composer before positioning the last message above it.
    if (!conv.loading) {
      if (readingTop === null) scrollReaderToLatest();
      else viewEl.querySelector('.cpb-scroll').scrollTop = readingTop;
    }
  }

  // ------------------------------------------------------------------ Keyboard & Observer Lifecycle
  const onKeyDown = (e) => {
    if (e.altKey && e.shiftKey && (e.code === 'KeyP' || e.key.toLowerCase() === 'p')) {
      e.preventDefault();
      if (state.open) closeProjectsView();
      else openProjectsGrid();
      return;
    }
    if (state.open && e.key === 'Escape' && !state.editingInst) {
      if (state.showArchive) { state.showArchive = false; renderGrid(); return; }
      if (state.level === 'reader') {
        openRequest++;
        state.level = 'detail';
        renderDetail();
      } else if (state.level === 'detail') {
        state.level = 'grid';
        render();
      } else {
        closeProjectsView();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown, true);
  onCleanup(() => window.removeEventListener('keydown', onKeyDown, true));

  // Remote transcript text is untrusted. Create text nodes and a small subset
  // of Markdown without interpreting HTML, links, resources or commands.
  function peerBlock(turns, sourceName) {
    const box = document.createElement('div');
    box.className = 'cpb-peer-history';
    box.translate = false;
    const add = (parent, tag, text) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    function inline(parent, text) {
      for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
        if (part.startsWith('**') && part.endsWith('**')) add(parent,'strong',part.slice(2,-2));
        else if (part.startsWith('`') && part.endsWith('`')) add(parent,'code',part.slice(1,-1));
        else parent.appendChild(document.createTextNode(part));
      }
    }
    for (const turn of turns) {
      const item = add(box,'article');
      const time = turn.at ? new Date(turn.at).toLocaleString([], {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
      add(item,'small',[sourceName(turn),time].filter(Boolean).join(' · '));
      add(item,'div',turn.question).className = 'cpb-peer-question';
      const body = add(item,'div');
      let table, pre;
      for (const line of turn.answer.split('\n')) {
        if (line.startsWith('```')) { pre = pre ? null : add(body,'pre'); continue; }
        if (pre) { pre.appendChild(document.createTextNode(line+'\n')); continue; }
        if (/^\|.*\|\s*$/.test(line)) {
          if (/^[\s|:-]+$/.test(line)) continue;
          table ||= add(body,'table');
          const tr = add(table,'tr');
          for (const col of line.trim().slice(1,-1).split('|')) inline(add(tr,'td'),col.trim());
          continue;
        }
        table = null;
        if (!line.trim()) continue;
        const p = add(body, /^#{1,6} /.test(line) ? 'h4' : 'p');
        inline(p,line.replace(/^#{1,6} /,'').replace(/^[-*] /,'• '));
      }
    }
    return box;
  }
  let peerPending = false;
  let peerOwner = '';
  let peerData = [];
  const peerNodes = new Map();
  function clearPeerNodes(keep = new Set()) {
    for (const [key, entry] of peerNodes) if (!keep.has(key)) {
      entry.node.remove();
      peerNodes.delete(key);
    }
  }
  function paintPeerTurns() {
    if (!peerData.length || peerOwner !== getActiveCodexThreadIdFromRouter()) return clearPeerNodes();
    const keep = new Set();
    for (const block of peerData) {
      const anchor = block.before || block.after;
      if (!anchor || !/^[\w-]+$/.test(anchor)) continue;
      const host = document.querySelector('[data-content-search-turn-key="'+anchor+'"]');
      if (!host || host.querySelector('[data-response-update-thread]')?.dataset.responseUpdateThread !== peerOwner) continue;
      const key = (block.before ? 'before:' : 'after:') + anchor;
      keep.add(key);
      const old = peerNodes.get(key);
      if (old?.host===host && old.node.isConnected && old.block===block) continue;
      old?.node.remove();
      const node = peerBlock(block.turns,t=>t.origin==='codex' ? 'Codex' : 'Antigravity');
      const viewport = host.closest('.thread-scroll-container');
      const bottom = viewport && viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<80;
      if (block.before) host.prepend(node);
      else host.appendChild(node);
      peerNodes.set(key,{host,node,block});
      if (bottom && !block.before) viewport.scrollTop=viewport.scrollHeight;
    }
    clearPeerNodes(keep);
  }
  async function refreshPeerTurns() {
    const id = getActiveCodexThreadIdFromRouter();
    if (id !== peerOwner) { clearPeerNodes(); peerOwner=id; peerData=[]; }
    if (!id || peerPending || document.hidden ||
        !recentData.aliases?.some(r=>r.linkedCodexIds?.includes(id))) return;
    peerPending = true;
    try {
      const data = await rpc('linkedTimeline',{id},8000);
      if (!viewEl.isConnected || id !== getActiveCodexThreadIdFromRouter() || !Array.isArray(data)) return;
      if (JSON.stringify(peerData)!==JSON.stringify(data)) peerData=data;
      paintPeerTurns();
    } catch {} finally { peerPending=false; }
  }
  const peerTimer = setInterval(refreshPeerTurns,3000);
  onCleanup(()=>{clearInterval(peerTimer);clearPeerNodes();});

  let sidebarFrame = 0;
  onCleanup(() => cancelAnimationFrame(sidebarFrame));
  const domObserver = new MutationObserver((changes) => {
    if (changes.some(c => c.target === document.documentElement || c.target === document.body)) syncTheme();
    const aside = observedAside?.isConnected ? observedAside : findSidebarAside();
    if (!aside) return;
    const sidebarChanged = changes.some((change) => {
      if (!aside.contains(change.target) && !change.target.contains(aside)) return false;
      if (change.type === 'attributes') {
        return ['aria-expanded', 'data-app-action-sidebar-thread-pinned', 'data-sidebar-archive-thread-id', 'data-thread-id'].includes(change.attributeName);
      }
      return [...change.addedNodes, ...change.removedNodes].some((node) =>
        !node.matches?.('[data-cpb-item], [data-cpb-pins], #cpb-recent-fallback'));
    });
    if ((aside !== observedAside || sidebarChanged) && !sidebarFrame) sidebarFrame = requestAnimationFrame(() => {
      sidebarFrame = 0;
      ensureSidebarProjectsButton();
      syncRecentRows();
    });
  });
  domObserver.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'data-theme', 'aria-expanded', 'data-app-action-sidebar-thread-pinned', 'data-sidebar-archive-thread-id', 'data-thread-id'],
  });
  onCleanup(() => domObserver.disconnect());

  ensureSidebarProjectsButton();
  refreshRecents();

  window.__codexBridgeVersion = VERSION;
  window.__codexBridgeCleanup = () => {
    // LIFO teardown so observers/timers disconnect before DOM nodes are removed
    for (const fn of cleanupFns.splice(0).reverse()) {
      try { fn(); } catch {}
    }
    document.querySelectorAll('#cpb-sidebar-proj-btn, #cpb-projects-view, #cpb-toast, #cpb-projects-v2-style').forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll('[data-cpb-hidden-native-projects="1"]').forEach((el) => {
      el.removeAttribute('data-cpb-hidden-native-projects');
    });
    for (const [, p] of pending) clearTimeout(p.timer);
    pending.clear();
    delete window.__codexBridgeDeliver;
    delete window.__codexBridgeCleanup;
  };
})();
