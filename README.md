# codex-project-bridge

Zero-patch Codex Desktop (macOS `/Applications/ChatGPT.app`) project workbench, bidirectional Antigravity ↔ Codex project synchronization, and unified cross-app conversation reader/continuation layer.

Built with Node.js `>= 22` ESM (`node:sqlite`, built-in `WebSocket`) and **zero production dependencies**.

## Features

1. **Zero-Patch Official App Auto-Attach (`lib/mac-bootstrap.mjs`)**: Never modifies `/Applications/ChatGPT.app` (`app.asar` / `webview.asar` / signature) and requires **no wrapper launcher app**. Just open the official Codex/ChatGPT app from Dock or Spotlight as usual — the background LaunchAgent detects a fresh cold launch (`<= 35s`), hands it off silently to loopback CDP (`127.0.0.1:9229`) with an isolated Chromium `--user-data-dir` (`~/Library/Application Support/Codex-CDP`) while keeping `CODEX_HOME=~/.codex` and the exact same official Dock icon.
2. **Bidirectional Project Sync (`lib/project-sync.mjs`)**: Keeps Antigravity (`~/.gemini/config/projects/*.json`) and Codex (`~/.codex/state_5.sqlite`, `~/.codex/.codex-global-state.sqlite`, `~/.codex/config.toml`) aligned without deleting existing records or overwriting Codex metadata.
3. **Shared Project Context (`lib/project-context.mjs`)**: Edits `<project>/AGENTS.md` and manages `<project>/.anti-claude/files/` while preserving Anti-Claude's managed reference block.
4. **Unified Cross-App Conversations & 1:1 Thread Linking (`lib/cross-chat.mjs`, `lib/thread-links.mjs`)**:
   - Read-only aggregation of Antigravity (`conversation_summaries.db` + `transcript_full.jsonl`) and Codex (`state_5.sqlite` + `thread_history_1.sqlite` + rollout `.jsonl`/`.jsonl.zst`).
   - 1:1 thread linking persisted in `~/.codex/project-bridge/thread-links.json` to fold paired continuation threads into a single unified timeline and strip internal handoff wrappers on display.
   - Codex conversations and linked conversations open directly in the existing native thread. Codex handles messages, drafts, attachments, live output and cancellation. The bridge does not submit follow-ups on your behalf.
   - Antigravity conversations without a Codex link use `codex exec --ephemeral`. Follow-ups stay in the original project reader without creating a separate Codex thread. Only the project-level new chat composer starts a new desktop thread.

5. **Sidebar Recents**. The bridge adds project shortcuts to **最近** for conversations among the 20 most recently active chats across projects and native Codex. New questions, saved replies, and incoming Antigravity updates move the same entry up. Shortcuts open the native thread when available. Native entries keep their place in the timeline, and linked conversations appear once. The sidebar refreshes on focus and every 4.5 seconds while visible.

6. **Pin and archive**. Hover over a shortcut in Recents or a project to pin, unpin or archive it. When the matching native row is available, the bridge uses the primary Codex thread’s controls. Otherwise it keeps the status locally in `~/.codex/project-bridge/sidebar-state.json`. This file stores IDs, actions and timestamps only. Under **项目 → 已归档**, restore local chats directly or open **Codex 原生归档** for native chats. Local organization leaves the original Antigravity history untouched.

## File Layout

```text
daemon/
  server.mjs          # Loopback CDP watcher, RPC bridge, periodic 30s project sync
  client-inject.js    # Injected 3-level Projects UI & native-style composer
lib/
  paths.mjs           # Path & file:// URI normalization
  project-context.mjs # AGENTS.md + .anti-claude/files/ read/write
  project-sync.mjs    # Antigravity <-> Codex SQLite/global-state/config.toml sync
  cross-chat.mjs      # Read-only dual-side conversation reader & delta payload builder
  continuations.mjs   # Ephemeral Codex CLI turns for unlinked Antigravity conversations
  bridge-history.mjs  # Private SQLite history keyed by Antigravity conversation ID
  thread-links.mjs    # 1:1 Antigravity <-> Codex binding & handoff wrapper cleaner
  macos-picker.mjs    # Native macOS folder/file picker & Finder reveal helpers
scripts/
  launch-codex-cdp.sh # LaunchServices launcher with CDP on 127.0.0.1:9229
  install.mjs         # LaunchAgent & Codex Workbench.app installer + doctor
test/
  project-context.test.mjs
  project-sync.test.mjs
  cross-chat.test.mjs
  continuations.test.mjs
  recents.test.mjs
  native-draft.test.mjs  # Browser regression tests when Playwright and Chromium are available
```

## Quick Start

```bash
npm test
node scripts/install.mjs install
node scripts/install.mjs doctor
```

## Continuing a synced conversation

Click a **双端** or **Codex** conversation in **项目** or **最近** to open its existing Codex thread. A failed lookup never starts a replacement thread. The native view shows what is stored in that Codex conversation.

To review Antigravity messages alongside Codex replies, choose **合并记录** beside the linked project conversation. This read-only view offers **复制上下文** and **打开 Codex**. New Antigravity text is not automatically inserted into native messages. If a previous version left a saved draft in this tab, **复制暂存草稿** copies it to the clipboard.

Antigravity-only conversations have no native thread. They open at the latest message in the project reader, where background updates respect your scroll position.

A connected daemon automatically reloads updates to its own `daemon/client-inject.js`. Hover over **项目** in the sidebar to check the loaded version (2.3.0). If you have multiple checkouts, the default macOS LaunchAgent points to the active daemon script in `ProgramArguments.1` of `~/Library/LaunchAgents/com.codex-project-bridge.daemon.plist`. Keep your existing launch method.

For unlinked conversations the daemon uses the Codex CLI bundled in ChatGPT.app or Codex.app, then falls back to `codex` on its PATH. Check that `npm run doctor` reports `ephemeralSupported: true` and that the CLI is signed in. These turns use the CLI's model and permissions in the selected project. The desktop model and permission controls apply to linked native threads only.

The bridge stores completed questions and answers in `~/.codex/project-bridge/continuations/history.sqlite`. Each ephemeral run receives a bounded excerpt of the original transcript and earlier replies. The reader shows the full saved exchange when reopened. The bridge leaves the Antigravity transcript and existing Codex threads intact. A failed CLI run never falls back to opening a new desktop chat.
