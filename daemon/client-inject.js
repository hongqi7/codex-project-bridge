/* Codex Project Bridge v2.0 — 1:1 Claude-Style Projects Workspace for Codex Desktop */
(() => {
  'use strict';

  const VERSION = '2.2.3';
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
      const timer = setTimeout(() => {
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

  async function navigateToCodexThread(codexId) {
    const safeId = String(codexId || '').trim();
    if (!safeId) return false;
    const router = findCodexRouter();
    if (router && getActiveCodexThreadIdFromRouter() !== safeId) {
      try {
        await router.navigate(`/local/${safeId}`);
      } catch { return false; }
    } else if (!router) {
      if (state.open) return false;
      const rowBtn = document.querySelector(
        `[data-sidebar-archive-thread-id="${CSS.escape(safeId)}"] button[data-interactive-row-button="true"]`
      );
      if (rowBtn) rowBtn.click();
    }
    // A route can change before React replaces the old thread's editor.
    let previous;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 120));
      const { tb, cc } = findVisibleNativeComposer();
      if (!isThreadEditor(safeId, tb, cc)) {
        previous = null;
        continue;
      }
      const text = composerText(tb, cc);
      if (previous?.tb === tb && previous.cc === cc && previous.text === text) return true;
      previous = { tb, cc, text };
    }
    return false;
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
      font-size: 13px;
      font-weight: 430;
      cursor: pointer;
      transition: background-color 110ms ease;
      box-sizing: border-box;
    }
    #cpb-sidebar-proj-btn:hover {
      background: rgba(26, 28, 31, 0.055);
    }
    #cpb-sidebar-proj-btn[data-active="true"] {
      background: rgba(26, 28, 31, 0.075);
      font-weight: 500;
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

    [data-cpb-recent] {
      display: flex;
      align-items: center;
      gap: 8px;
      height: var(--nav-item-height, var(--height-token-row, 30px));
      width: 100%;
      padding: 5px 8px;
      border: 0;
      border-radius: 9px;
      text-align: left;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 13px;
      cursor: pointer;
      box-sizing: border-box;
    }
    [data-cpb-recent]:hover, [data-cpb-recent][aria-current="page"] {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
    [data-cpb-recent] > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    [data-cpb-recent] span { flex: 1; }
    [data-cpb-recent] small { max-width: 32%; opacity: .6; font-size: 11px; }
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
    .cpb-nc-action-btn[data-mode="send"] {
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
    .cpb-chat-row {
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
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--cpb-card);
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
      background: #F3F3F0;
      color: var(--cpb-ink);
      align-self: flex-end;
      max-width: 78%;
      padding: 10px 16px;
      border-radius: 18px;
      border: none;
    }
    #cpb-projects-view.cpb-dark .cpb-msg-user {
      background: #2C2C2A;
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
    .cpb-md-h1, .cpb-md-h2, .cpb-md-h3 {
      font-weight: 650;
      margin: 10px 0 4px;
      white-space: normal;
    }
    .cpb-reader-footer {
      position: relative;
      flex-shrink: 0;
      padding: 6px 40px 20px;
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
    if (!aside) return;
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
      if (el.closest('#cpb-sidebar-proj-btn, [data-cpb-recent], #cpb-recent-fallback')) return false;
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
  const nativeRowSelector = '[data-sidebar-archive-thread-id], [data-thread-id], a[href^="/local/"]';

  function clearRecentRows() {
    document.querySelectorAll('[data-cpb-recent], #cpb-recent-fallback').forEach((el) => el.remove());
    document.querySelectorAll('[data-cpb-folded-recent]').forEach((el) => el.removeAttribute('data-cpb-folded-recent'));
  }
  onCleanup(clearRecentRows);

  function openRecentConversation(row) {
    if (state.open && state.level === 'reader' && state.activeConv?.source === row.source &&
        state.activeConv.id === row.id) {
      scrollReaderToLatest();
      return;
    }
    state.open = true;
    state.activeDir = row.dirPath;
    state.editingInst = false;
    state.context = null;
    state.conversations = [];
    if (!state.projects.some((p) => p.dirPath === row.dirPath)) {
      state.projects.push({ dirPath: row.dirPath, name: row.projectName });
    }
    viewEl.setAttribute('data-open', 'true');
    // The project list resolves legacy links before we read a paired conversation.
    const detail = loadProjectDetail(row.dirPath, { silent: true }).catch(() => {});
    loadConversationReader(row.source, row.id, { ready: row.linkedCodexIds.length ? detail : null })
      .catch((err) => showToast(err.message));
  }

  function syncRecentRows() {
    const aside = findSidebarAside();
    if (!aside) return;
    clearRecentRows();
    const { conversations, nativeTimes } = recentData;
    if (!conversations.length) return;
    const heading = Array.from(aside.querySelectorAll('h2,h3,button,span,div,[role="heading"]')).find((el) =>
      !el.children.length && !el.closest(nativeRowSelector) &&
      /^(最近|最近对话|最近聊天|Recent|Recents|Recent chats|Recent conversations)$/i.test(el.textContent.trim()));
    if (heading?.closest('[aria-expanded="false"]')) return;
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
      if (section?.contains(el) && (heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        native.push({ el, id, time: nativeTimes[id] || 0 });
        nativeIds.add(id);
      } else if (/^(置顶|Pinned)/i.test(el.closest('section')?.textContent.trim() || '')) {
        pinned.add(id);
      } else if (!heading) {
        nativeIds.add(id);
      }
    }

    const additions = conversations.filter((row) => {
      if (row.source === 'codex') return !nativeIds.has(row.id) && !pinned.has(row.id);
      return !row.linkedCodexIds.some((id) => pinned.has(id) || (!heading && nativeIds.has(id)));
    });
    if (!additions.length) return;
    const folded = new Set(additions.flatMap((row) => row.linkedCodexIds));
    for (const row of native) {
      if (folded.has(row.id)) row.el.setAttribute('data-cpb-folded-recent', '1');
    }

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
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.cpbRecent = row.id;
      btn.dataset.source = row.source;
      btn.title = `${row.projectName} · ${row.title}`;
      btn.innerHTML = `<span>${escapeHtml(row.title)}</span><small>${escapeHtml(row.projectName)}</small>`;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openRecentConversation(row);
      });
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

  function updateRecentSelection() {
    for (const btn of document.querySelectorAll('[data-cpb-recent]')) {
      const selected = state.open && state.level === 'reader' &&
        state.activeConv?.id === btn.dataset.cpbRecent && state.activeConv.source === btn.dataset.source;
      btn.setAttribute('aria-current', selected ? 'page' : 'false');
    }
  }

  async function refreshRecents() {
    if (document.hidden || !viewEl.isConnected) return;
    const request = ++recentRequest;
    try {
      const data = await rpc('listRecentConversations');
      if (request !== recentRequest || JSON.stringify(data) === JSON.stringify(recentData)) return;
      recentData = data;
      syncRecentRows();
    } catch {
      // The daemon may be reconnecting. Retain the last successful snapshot.
    }
  }

  // Clicking any OTHER sidebar item closes our projects overlay seamlessly
  const onDocClick = (e) => {
    const aside = findSidebarAside();
    if (!state.open || !aside) return;
    if (aside.contains(e.target) && !e.target.closest('#cpb-sidebar-proj-btn, [data-cpb-recent]')) {
      closeProjectsView();
    }
  };
  document.addEventListener('click', onDocClick, true);
  onCleanup(() => document.removeEventListener('click', onDocClick, true));

  // ------------------------------------------------------------------ Dispatch Message into Native Codex Composer
  function isThreadEditor(threadId, tb, cc) {
    const owner = tb?.closest('[data-thread-id]')?.dataset.threadId;
    return tb?.isConnected && getActiveCodexThreadIdFromRouter() === threadId &&
      (!owner || owner === threadId) && (!cc?.view?.dom || cc.view.dom === tb);
  }

  // Placeholder widgets live outside the editor document.
  function composerText(tb, cc) {
    const doc = cc?.view?.state?.doc || tb.pmViewDesc?.node;
    if (typeof doc?.textBetween === 'function' && doc.content) {
      return doc.textBetween(0, doc.content.size, '\n', (node) =>
        /^(hard_break|hardBreak)$/.test(node.type.name) ? '\n' : '\uFFFC');
    }
    if (typeof doc?.textContent === 'string') return doc.textContent;
    const widgets = '.ProseMirror-widget, [contenteditable="false"][aria-hidden="true"]';
    if (tb.querySelector(widgets)) {
      const copy = tb.cloneNode(true);
      copy.querySelectorAll(widgets).forEach((node) => node.remove());
      if (!comparableText(copy.textContent)) return '';
    }
    return tb.innerText;
  }

  function comparableText(text) {
    return text.replace(/[\u200B\uFEFF]/g, '').replace(/\u00A0/g, ' ').replace(/\r\n?/g, '\n').trim();
  }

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

  // While a native draft is displaced, retain a recovery copy for this tab and
  // thread. A route change or an intervening edit must never receive a restore.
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

  function syncDraftRecovery() {
    const button = viewEl.querySelector('#cpb-recover-draft');
    if (!button) return;
    const threadId = state.activeConv?.primaryCodexId;
    button.hidden = !threadId || sending.has('native') || !savedDrafts(threadId).length;
    button.onclick = () => {
      const input = viewEl.querySelector('#cpb-followup-input');
      if (!input || sending.has('native') || state.activeConv?.primaryCodexId !== threadId) return;
      if (input.value) return showToast('请先留空项目输入框，再取回草稿');
      const drafts = savedDrafts(threadId);
      if (!drafts.length) return;
      input.value = drafts.pop();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      storeDrafts(threadId, drafts);
      syncDraftRecovery();
    };
  }

  // A submitted prompt can linger after its reply. An edit (even retyping
  // the same words) or a different ProseMirror document means it's a draft.
  const nativeSubmissions = new WeakMap();
  function forgetSubmission(event) {
    nativeSubmissions.delete(event.target.closest?.('.ProseMirror'));
  }
  document.addEventListener('input', forgetSubmission, true);
  onCleanup(() => document.removeEventListener('input', forgetSubmission, true));

  async function dispatchToCodexChat(projectName, text, opts = {}) {
    const clean = String(text || '').trim();
    if (!clean) return { ok: false };
    const { targetCodexId, newChat = false, stillHere, turn } = opts;

    const aside = findSidebarAside();
    if (!newChat) {
      if (!targetCodexId || !(await navigateToCodexThread(targetCodexId))) {
        throw new Error('未能定位原 Codex 对话，已停止发送');
      }
    } else {
      // Only the explicit project-level new chat action may reach this branch.
      closeProjectsView();
      let startedInProject = false;
      if (projectName && aside) {
        const directBtn = Array.from(aside.querySelectorAll('button[aria-label]')).find((b) => {
          const lbl = b.getAttribute('aria-label') || '';
          return lbl === `在 ${projectName} 中开始新聊天` || lbl === `Start new chat in ${projectName}`;
        });
        if (directBtn) {
          directBtn.click();
          startedInProject = true;
          await new Promise((r) => setTimeout(r, 280));
        }
      }
      if (!startedInProject) {
        if (aside) {
          const newChatBtn = Array.from(aside.querySelectorAll('button')).find((b) => {
            const t = (b.textContent || '').trim();
            return t === '新聊天' || t === 'New chat' || t === 'New thread';
          });
          if (newChatBtn) newChatBtn.click();
        }
        await new Promise((r) => setTimeout(r, 260));
        if (projectName) {
          const pickerBtn = Array.from(document.querySelectorAll('button')).find((b) => {
            if (viewEl.contains(b) || aside?.contains(b)) return false;
            const lbl = (b.getAttribute('aria-label') || '').trim();
            const t = (b.textContent || '').trim();
            return lbl === '选择项目' || lbl === 'Select project' || t === '选择项目' || t === 'Select project' || t === 'Choose project';
          });
          if (pickerBtn) {
            pickerBtn.click();
            await new Promise((r) => setTimeout(r, 260));
            const opt = Array.from(document.querySelectorAll('[role="listbox"] [role="option"], [role="option"], [role="menuitem"]')).find((el) => {
              if (viewEl.contains(el) || aside?.contains(el)) return false;
              const t = (el.textContent || '').trim();
              return t === projectName || t.startsWith(projectName + '\n') || t.includes(projectName);
            });
            if (opt) {
              opt.click();
              await new Promise((r) => setTimeout(r, 200));
            } else {
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            }
          }
        }
      }
    }

    // Fill Codex's ACTIVE visible ProseMirror via official composerController.setText (works even behind overlay!)
    let { tb, cc, scope } = findVisibleNativeComposer();
    if (!tb) {
      await new Promise((r) => setTimeout(r, 260));
      ({ tb, cc, scope } = findVisibleNativeComposer());
    }
    const sameEditor = () => {
      const active = findVisibleNativeComposer();
      return active.tb === tb && active.cc === cc && isThreadEditor(targetCodexId, tb, cc);
    };
    const checkTarget = () => {
      if (!newChat && (!sameEditor() || !stillHere())) {
        throw new Error('原对话或输入框已切换，已停止发送');
      }
    };
    checkTarget();
    if (!tb || viewEl.contains(tb)) {
      try { await navigator.clipboard.writeText(clean); } catch {}
      showToast('已复制消息到剪贴板，按 ⌘V 粘贴发送');
      return { ok: false };
    }

    const read = () => composerText(tb, cc);
    const previous = nativeSubmissions.get(tb);
    const residual = !newChat && previous?.threadId === targetCodexId &&
      previous.turn?.answered && previous.doc === cc?.view?.state?.doc && previous.text === read();
    const original = newChat || residual ? '' : read();
    const originalDoc = residual ? null : cc?.view?.state?.doc;
    const expected = comparableText(clean);
    const matchesPrompt = () => comparableText(read()) === expected;
    const preserve = Boolean(comparableText(original)) && comparableText(original) !== expected;
    const hasAttachment = () => tb.closest('form')?.querySelector(
      '[data-attachment], [aria-label^="移除附件"], [aria-label^="删除附件"], [aria-label^="Remove attachment" i]'
    ) || tb.querySelector('img:not(.ProseMirror-separator), [data-attachment]');

    if (!newChat && (original.includes('\uFFFC') || hasAttachment())) {
      throw new Error('原生输入框含附件或引用，请先在原生视图处理，避免误发');
    }
    if (preserve) {
      const drafts = savedDrafts(targetCodexId);
      try {
        storeDrafts(targetCodexId, [...drafts, original]);
      } catch {
        throw new Error('无法暂存原生草稿，已保留原文并停止发送');
      }
    }

    let submitted = false;
    try {
      nativeSubmissions.delete(tb);
      writeComposerText(tb, cc, clean);
      // The button can still be disabled as the previous turn finishes.
      // Wait for readiness, never retry a click or submit changed content.
      let sendBtn;
      for (let attempt = 0; ; attempt++) {
        await new Promise((r) => setTimeout(r, attempt ? 75 : 200));
        checkTarget();
        if (!newChat && (!expected || !matchesPrompt() || hasAttachment())) {
          throw new Error('原生输入内容已变化，已停止发送');
        }
        const buttons = Array.from((tb.closest('form') || scope || document).querySelectorAll('button'));
        sendBtn = buttons.find((b) => {
          if (!b.getClientRects().length || viewEl.contains(b) || aside?.contains(b)) return false;
          const lbl = (b.getAttribute('aria-label') || '').trim();
          return ['发送', '发送消息', '提交', 'Send', 'Send message', 'Submit'].includes(lbl);
        });
        if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') break;
        if (newChat || attempt >= 20) {
          if (!newChat && (sendBtn || typeof cc?.requestSubmitWhenReady !== 'function')) {
            throw new Error('原生对话尚未就绪，请稍后再试');
          }
          sendBtn = null;
          break;
        }
      }
      if (!newChat && !preserve) {
        nativeSubmissions.set(tb, { threadId: targetCodexId, turn, doc: cc?.view?.state?.doc, text: read() });
      }
      if (sendBtn) {
        sendBtn.click();
      } else if (typeof cc?.requestSubmitWhenReady === 'function') {
        cc.requestSubmitWhenReady();
      } else {
        tb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      }
      submitted = true;
    } finally {
      // Only roll back our own edit. Never overwrite a new draft or restore
      // before Codex consumes the prompt, even if the send button was clicked.
      if (preserve || (!submitted && !newChat)) {
        try {
          for (let i = 0; submitted && i < 60 && sameEditor() && matchesPrompt(); i++) {
            await new Promise((r) => setTimeout(r, 50));
          }
          if (sameEditor() && !hasAttachment() && (!comparableText(read()) || (!submitted && matchesPrompt()))) {
            const view = cc?.view;
            if (originalDoc?.content && view?.dispatch && view.state.tr) {
              view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, originalDoc.content)
                .setMeta('addToHistory', false));
            } else {
              writeComposerText(tb, cc, original);
            }
          }
          if (preserve && sameEditor() && read() === original) {
            const drafts = savedDrafts(targetCodexId);
            if (drafts.at(-1) === original) storeDrafts(targetCodexId, drafts.slice(0, -1));
          }
        } catch {
          // A failed restore must not turn a submitted message into a retry.
          if (preserve) showToast('原生草稿已暂存，可在项目中取回');
        }
      }
    }

    setTimeout(refreshRecents, 500);
    if (newChat) showToast(`已发送到 Codex 对话（项目：${projectName}）`);
    return { ok: true };
  }

  // ------------------------------------------------------------------ Data Loading & Real-time Auto Refresh
  async function loadProjectsList({ silent = false } = {}) {
    const data = await rpc('listProjects');
    const next = data.projects || [];
    const prevSig = state.projects.map((p) => `${p.dirPath}:${p.chatCount}:${p.lastActiveMs}`).join('|');
    const nextSig = next.map((p) => `${p.dirPath}:${p.chatCount}:${p.lastActiveMs}`).join('|');
    state.projects = next;
    if (state.open && state.level === 'grid' && (!silent || (prevSig !== nextSig && document.activeElement?.id !== 'cpb-search-input'))) {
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
    const prevSig = state.conversations.map((c) => `${c.source}:${c.id}:${c.updatedAtMs}`).join('|');
    const nextConvs = convRes.conversations || [];
    const nextSig = nextConvs.map((c) => `${c.source}:${c.id}:${c.updatedAtMs}`).join('|');
    const ctxChanged = !state.context || state.context.raw !== ctx.raw || (state.context.files?.length !== ctx.files?.length);
    state.context = ctx;
    state.conversations = nextConvs;
    const composerFocused = document.activeElement?.id === 'cpb-pd-composer';
    const changed = prevSig !== nextSig || (ctxChanged && !state.editingInst);
    if (state.level === 'detail' && (!silent || (!composerFocused && changed))) {
      render();
    }
  }

  function pendingQuestionIndex(messages, turn) {
    if (!turn || turn.local) return -1;
    return messages.findIndex((msg, i) => i >= turn.baseMsgCount && msg.origin === 'codex' &&
      msg.role === 'user' && comparableText(msg.text) === comparableText(turn.text));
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
          return `<div class="cpb-msg-bubble cpb-msg-user"><div class="cpb-msg-body">${body}</div></div>`;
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
      if (pendingQuestionIndex(list, pendingTurn) < 0) {
        html += `<div class="cpb-msg-bubble cpb-msg-user"><div class="cpb-msg-body">${renderLightweightMarkdown(pendingTurn.text)}</div></div>`;
      }
      html += `<div class="cpb-pending-row">
        <span><span class="cpb-pending-dot"></span>正在原对话中由 Codex 回复，完成后自动呈现在下方…</span>
        ${pendingTurn.local ? '' : '<button type="button" class="cpb-pill-btn" data-cpb-peek-native="1" style="height:26px;font-size:12px;">切到原生视图看过程</button>'}
      </div>`;
    }
    return html;
  }

  function buildNativeComposerHtml({ inputId, projectName, projectDir, placeholder, draft = '', showTopTray = true, local = false }) {
    const nc = local ? null : readNativeComposerState();
    const hasText = Boolean(String(draft || '').trim());
    const trayHtml = showTopTray
      ? `<div class="cpb-nc-tray">
          <span class="cpb-nc-tray-item">${SVG_COMPUTER}<span>此计算机</span></span>
          <button type="button" class="cpb-nc-tray-item clickable" data-cpb-nc-folder="1" title="${escapeHtml(projectDir || '')}">${SVG_FOLDER}<span>${escapeHtml(projectName || '选择项目')}</span></button>
        </div>`
      : '';
    return `<div class="cpb-nc-outer" data-cpb-nc-root="1">
      ${trayHtml}
      <div class="cpb-nc-card">
        <textarea id="${inputId}" class="cpb-nc-input" rows="1" placeholder="${escapeHtml(placeholder || '随心输入')}">${escapeHtml(draft)}</textarea>
        <div class="cpb-nc-bar">
          <div class="cpb-nc-left">
            <button type="button" class="cpb-nc-icon-btn" data-cpb-nc-add="1" title="添加参考文件">${SVG_PLUS}</button>
            ${local ? '<span class="cpb-nc-tray-item">Codex CLI · 默认配置</span>' : `<button type="button" class="cpb-nc-perm-btn" data-cpb-nc-perm="1" title="更改权限">${escapeHtml(nc.permText)}</button>`}
          </div>
          <div class="cpb-nc-right">
            ${local ? '' : `<button type="button" class="cpb-nc-model-btn" data-cpb-nc-model="1" title="切换模型与推理档位">
              <span>${escapeHtml(nc.modelMain)}</span>${nc.modelEffort ? `<span class="cpb-nc-effort">${escapeHtml(nc.modelEffort)}</span>` : ''}
            </button>
            <button type="button" class="cpb-nc-icon-btn" data-cpb-nc-mic="1" title="听写">${SVG_MIC}</button>`}
            <button type="button" class="cpb-nc-action-btn" data-cpb-nc-action="1" data-mode="${hasText ? 'send' : 'voice'}" title="${hasText ? '发送到 Codex' : '开始语音 / 输入后发送'}">${hasText ? SVG_SEND : SVG_VOICE}</button>
          </div>
        </div>
      </div>
    </div>`;
  }

  function wireNativeComposer(rootEl, { inputId, onSubmit, onAddFile, onOpenFolder }) {
    if (!rootEl) return;
    const input = rootEl.querySelector(`#${inputId}`);
    const actionBtn = rootEl.querySelector('[data-cpb-nc-action]');
    const permBtnEl = rootEl.querySelector('[data-cpb-nc-perm]');
    const modelBtnEl = rootEl.querySelector('[data-cpb-nc-model]');
    const micBtnEl = rootEl.querySelector('[data-cpb-nc-mic]');
    const addBtnEl = rootEl.querySelector('[data-cpb-nc-add]');
    const folderBtnEl = rootEl.querySelector('[data-cpb-nc-folder]');

    const syncActionVisual = () => {
      if (!input || !actionBtn) return;
      const hasText = Boolean(input.value.trim());
      const nextMode = hasText || !micBtnEl ? 'send' : 'voice';
      if (!micBtnEl) actionBtn.disabled = !hasText;
      if (actionBtn.getAttribute('data-mode') !== nextMode) {
        actionBtn.setAttribute('data-mode', nextMode);
        actionBtn.innerHTML = nextMode === 'send' ? SVG_SEND : SVG_VOICE;
        actionBtn.title = hasText ? '发送到 Codex' : '输入内容后发送';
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

    if (input) {
      syncActionVisual();
      input.addEventListener('input', syncActionVisual);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && input.value.trim()) {
          e.preventDefault();
          e.stopPropagation();
          onSubmit(input.value.trim());
        }
      });
    }

    actionBtn?.addEventListener('click', () => {
      const val = (input?.value || '').trim();
      if (val) {
        onSubmit(val);
      } else if (!micBtnEl) {
        input?.focus();
      } else {
        const { voiceBtn } = findNativeComposerControls();
        if (voiceBtn) {
          closeProjectsView();
          voiceBtn.click();
        } else {
          input?.focus();
        }
      }
    });

    addBtnEl?.addEventListener('click', () => {
      if (typeof onAddFile === 'function') onAddFile();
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

  let pendingReplyTimer = 0;
  let readerRequest = 0;
  const sending = new Set();
  function clearPendingReplyWatch() {
    if (pendingReplyTimer) {
      clearInterval(pendingReplyTimer);
      pendingReplyTimer = 0;
    }
  }
  onCleanup(clearPendingReplyWatch);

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

  async function loadConversationReader(source, id, { silent = false, ready = null } = {}) {
    if (!silent) {
      clearPendingReplyWatch();
      state.pendingTurn = null;
      state.level = 'reader';
      state.activeConv = { source, id, title: '加载中…', messages: [], loading: true };
      render();
    }
    const request = ++readerRequest;
    if (ready) await ready;
    const data = await rpc('readConversation', { source, id });
    if (request !== readerRequest || state.level !== 'reader' || state.activeConv?.id !== id) return;
    const prevPending = state.pendingTurn;
    const prevTarget = state.activeConv?.primaryCodexId;
    const prev = state.activeConv?.messages || [];
    const changed = prev.length !== data.messages.length ||
      prev.some((msg, i) => msg.text !== data.messages[i].text || msg.role !== data.messages[i].role);
    state.activeConv = { ...data, loading: false };
    // Clear optimistic pending indicator once the new Codex assistant reply lands in DB
    if (data.dispatchPlan?.mode === 'in_place') {
      state.pendingTurn = data.pendingContinuation ? { ...data.pendingContinuation, local: true } : null;
    } else if (state.pendingTurn) {
      const question = pendingQuestionIndex(data.messages, state.pendingTurn);
      if (question >= 0 && data.messages.some((m, i) =>
        i > question && m.origin === 'codex' && m.role === 'assistant')) {
        state.pendingTurn.answered = true;
        state.pendingTurn = null;
        clearPendingReplyWatch();
      }
    }
    if (!silent || prevTarget !== data.primaryCodexId) {
      if (state.open) renderReader({ showLatest: !silent });
    } else if (changed || prevPending?.text !== state.pendingTurn?.text) {
      updateReaderMessages();
    }
  }

  function openProjectsGrid() {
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
    state.open = false;
    updateRecentSelection();
    viewEl.setAttribute('data-open', 'false');
    const btn = document.getElementById('cpb-sidebar-proj-btn');
    if (btn) btn.setAttribute('data-active', 'false');
  }

  // Real-time background sync refresh while Projects view is open (picks up new Antigravity & Codex Q&A within seconds)
  const autoRefreshTimer = setInterval(() => {
    refreshRecents();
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

  function renderGrid() {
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
              <button type="button" class="cpb-pill-btn cpb-pill-btn-dark" id="cpb-grid-new">新建项目</button>
            </div>
          </div>
          <div class="cpb-card-grid">${cardsHtml}</div>
        </div>
      </div>
    `;

    const searchInput = viewEl.querySelector('#cpb-grid-search');
    if (searchInput) {
      if (hadFocus) {
        searchInput.focus();
        if (typeof selStart === 'number') searchInput.setSelectionRange(selStart, selStart);
      }
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderGrid();
      });
    }
    viewEl.querySelector('#cpb-grid-sort')?.addEventListener('click', () => {
      state.sortMode = state.sortMode === 'recent' ? 'name' : 'recent';
      renderGrid();
    });
    viewEl.querySelector('#cpb-grid-new')?.addEventListener('click', async () => {
      try {
        const res = await rpc('createProject', {}, 120000);
        if (!res || res.canceled) return;
        showToast(`已创建互通项目「${res.name}」（反重力与 Codex 已同步）`);
        await loadProjectsList();
        state.level = 'detail';
        await loadProjectDetail(res.dirPath);
      } catch (err) {
        showToast(`创建失败：${err.message}`);
      }
    });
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
    const prose = ctx ? ctx.prose || '' : '';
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
            return `<button type="button" class="cpb-chat-row" data-cpb-conv-src="${escapeHtml(c.source)}" data-cpb-conv-id="${escapeHtml(c.id)}">
              <span class="cpb-chat-main">
                <span class="cpb-src-tag ${cls}">${lbl}</span>
                <span class="cpb-chat-title">${escapeHtml(c.title)}</span>
              </span>
              <span class="cpb-chat-time">${escapeHtml(formatTimeAgo(c.updatedAtMs))}</span>
            </button>`;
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

    const prevDraft = viewEl.querySelector('#cpb-pd-composer')?.value || '';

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

    viewEl.querySelector('#cpb-detail-more')?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.moreMenuOpen = !state.moreMenuOpen;
      viewEl.querySelector('#cpb-more-menu')?.classList.toggle('open', state.moreMenuOpen);
    });
    viewEl.querySelector('#cpb-act-open-dir')?.addEventListener('click', () => {
      state.moreMenuOpen = false;
      rpc('openPath', { targetPath: proj.dirPath }).catch(() => {});
    });
    viewEl.querySelector('#cpb-act-sync')?.addEventListener('click', async () => {
      state.moreMenuOpen = false;
      const res = await rpc('syncNow');
      showToast(`同步完成：新增到 Codex ${(res.addedToCodex || []).length}、反重力 ${(res.addedToAntigravity || []).length}`);
      loadProjectDetail(proj.dirPath, { silent: false }).catch(() => {});
    });
    viewEl.querySelector('#cpb-act-toggle-native')?.addEventListener('click', () => {
      state.moreMenuOpen = false;
      state.hideNativeSidebarProjects = !state.hideNativeSidebarProjects;
      localStorage.setItem('cpb_hide_native_projects', state.hideNativeSidebarProjects ? '1' : '0');
      syncNativeProjectsVisibility();
      renderDetail();
    });

    const triggerAddFiles = async () => {
      try {
        const res = await rpc('pickAndAddFiles', { dirPath: proj.dirPath }, 120000);
        if (res?.added?.length) {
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
      onSubmit: (text) => dispatchToCodexChat(proj.name, text, { newChat: true }),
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
        state.context = await rpc('saveInstructions', { dirPath: proj.dirPath, prose: ed.value });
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
        state.context = await rpc('removeFile', { dirPath: proj.dirPath, fileName: name });
        renderDetail();
        showToast(`已移除 ${name}`);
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

    viewEl.querySelectorAll('[data-cpb-conv-id]').forEach((row) => {
      row.addEventListener('click', () => {
        loadConversationReader(row.getAttribute('data-cpb-conv-src'), row.getAttribute('data-cpb-conv-id')).catch((err) =>
          showToast(err.message)
        );
      });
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
          <button hidden type="button" class="cpb-pill-btn" id="cpb-recover-draft" style="height:30px;font-size:12px;">取回原生草稿</button>
          ${conv.primaryCodexId ? `<button type="button" class="cpb-pill-btn" id="cpb-r-native" style="height:30px;font-size:12px;">切到原生视图</button>` : ''}
          <button type="button" class="cpb-pill-btn" id="cpb-r-copy" style="height:30px;font-size:12px;">复制上下文</button>
        </div>
      </div>
      <div class="cpb-scroll" style="padding-top:20px;">
        <div class="cpb-reader-shell">${msgsHtml}</div>
      </div>
      <div class="cpb-reader-footer">
        <div class="cpb-reader-composer-wrap">
          ${buildNativeComposerHtml({
            inputId: 'cpb-followup-input',
            projectName: proj.name,
            projectDir: proj.dirPath,
            placeholder: '随心输入',
            local: conv.dispatchPlan?.mode === 'in_place',
            draft: prevFollow,
            showTopTray: true,
          })}
        </div>
      </div>
    `;

    syncDraftRecovery();
    viewEl.querySelector('#cpb-r-grid')?.addEventListener('click', () => {
      clearPendingReplyWatch();
      state.pendingTurn = null;
      state.level = 'grid';
      render();
      loadProjectsList().catch(() => {});
    });
    viewEl.querySelector('#cpb-r-detail')?.addEventListener('click', () => {
      clearPendingReplyWatch();
      state.pendingTurn = null;
      state.level = 'detail';
      renderDetail();
      loadProjectDetail(proj.dirPath, { silent: true }).catch(() => {});
    });
    viewEl.querySelector('#cpb-r-native')?.addEventListener('click', () => {
      const cid = conv.primaryCodexId;
      closeProjectsView();
      if (cid) navigateToCodexThread(cid);
    });
    viewEl.querySelector('.cpb-reader-shell')?.addEventListener('click', (event) => {
      if (!event.target.closest('[data-cpb-peek-native]')) return;
      const cid = state.activeConv?.primaryCodexId;
      closeProjectsView();
      if (cid) navigateToCodexThread(cid);
    });
    viewEl.querySelector('#cpb-r-copy')?.addEventListener('click', async () => {
      if (!state.activeConv?.continuationPrompt) return;
      try {
        await navigator.clipboard.writeText(state.activeConv.continuationPrompt);
        showToast('已复制完整续聊上下文');
      } catch {}
    });

    wireNativeComposer(viewEl.querySelector('[data-cpb-nc-root]'), {
      inputId: 'cpb-followup-input',
      onSubmit: async (followUpText) => {
        const sendKey = conv.primaryCodexId ? 'native' : `agy:${conv.id}`;
        if (conv.loading || sending.has(sendKey) || state.pendingTurn) {
          showToast('请等待当前对话加载或回复完成');
          return;
        }
        const stillHere = () => state.open && state.level === 'reader' &&
          state.activeConv?.source === conv.source && state.activeConv?.id === conv.id;
        sending.add(sendKey);
        try {
          const fresh = await rpc('readConversation', {
            source: conv.source, id: conv.id, followUp: followUpText,
          });
          if (!stillHere()) return;
          const plan = fresh.dispatchPlan;
          if (!plan || fresh.id !== conv.id || fresh.source !== conv.source ||
              fresh.primaryCodexId !== conv.primaryCodexId || plan.mode !== conv.dispatchPlan?.mode) {
            throw new Error('对话绑定已变化，请重新打开原对话');
          }
          const local = plan.mode === 'in_place';
          if (!local && (plan.mode !== 'resume' || !plan.targetCodexId || plan.targetCodexId !== fresh.primaryCodexId)) {
            throw new Error('无法确认原对话，已停止发送');
          }
          const inputEl = viewEl.querySelector('#cpb-followup-input');
          if (inputEl?.value.trim() === followUpText) {
            inputEl.value = '';
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
          readerRequest++;
          state.activeConv = fresh;
          const turn = { text: followUpText, baseMsgCount: fresh.messages.length, local };
          state.pendingTurn = turn;
          updateReaderMessages({ showLatest: true });

          if (local) {
            const response = rpc('continueAntigravity', {
              id: conv.id, dirPath: proj.dirPath, followUp: followUpText,
            }, 16 * 60_000);
            refreshRecents();
            await response.finally(() => { refreshRecents(); });
            if (stillHere()) {
              await loadConversationReader(conv.source, conv.id, { silent: true })
                .catch(() => showToast('已保存回复，正在等待刷新'));
            }
            return;
          }

          await dispatchToCodexChat(proj.name, plan.prompt, { targetCodexId: plan.targetCodexId, stillHere, turn });
          if (plan.agyId) {
            await rpc('recordThreadLink', {
              agyId: plan.agyId, codexId: plan.targetCodexId, title: fresh.title,
              dirPath: proj.dirPath, syncedAgyCount: plan.agyMsgCount,
            }).catch(() => showToast('已提交，但未能更新同步进度'));
          }
          if (!stillHere() || state.pendingTurn !== turn) return;
          clearPendingReplyWatch();
          const startedAt = Date.now();
          pendingReplyTimer = setInterval(() => {
            if (!stillHere() || Date.now() - startedAt > 180000) {
              clearPendingReplyWatch();
              if (stillHere() && state.pendingTurn) {
                state.pendingTurn = null;
                updateReaderMessages();
                showToast('暂未读到回复，请检查原生对话');
              }
              return;
            }
            loadConversationReader(conv.source, conv.id, { silent: true }).catch(() => {});
          }, 1500);
        } catch (err) {
          if (stillHere()) {
            state.pendingTurn = null;
            const input = viewEl.querySelector('#cpb-followup-input');
            if (input && !input.value) {
              input.value = followUpText;
              input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            updateReaderMessages();
          }
          showToast(`发送失败：${err.message}`);
        } finally {
          sending.delete(sendKey);
          syncDraftRecovery();
        }
      },
      onAddFile: async () => {
        try {
          const res = await rpc('pickAndAddFiles', { dirPath: proj.dirPath }, 120000);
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
      if (state.level === 'reader') {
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

  const domObserver = new MutationObserver((changes) => {
    syncTheme();
    ensureSidebarProjectsButton();
    const aside = findSidebarAside();
    if (!aside) return;
    const sidebarChanged = changes.some((change) => {
      if (!aside.contains(change.target) && !change.target.contains(aside)) return false;
      if (change.type === 'attributes') {
        return ['aria-expanded', 'data-sidebar-archive-thread-id', 'data-thread-id'].includes(change.attributeName);
      }
      return [...change.addedNodes, ...change.removedNodes].some((node) =>
        !node.matches?.('[data-cpb-recent], #cpb-recent-fallback'));
    });
    if (sidebarChanged) syncRecentRows();
  });
  domObserver.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'data-theme', 'aria-expanded', 'data-sidebar-archive-thread-id', 'data-thread-id'],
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
