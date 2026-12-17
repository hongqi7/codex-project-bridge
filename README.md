# codex-project-bridge

Zero-patch Codex Desktop (macOS `/Applications/ChatGPT.app`) project workbench, bidirectional Antigravity ↔ Codex project synchronization, and unified cross-app conversation reader/continuation layer.

Built with Node.js `>= 22` ESM (`node:sqlite`, built-in `WebSocket`) and **zero production dependencies**.

## Features

1. **Zero-Patch CDP Injection**: Never modifies `/Applications/ChatGPT.app` (`app.asar` / `webview.asar` / signature). Uses an isolated Chromium `--user-data-dir` (`~/Library/Application Support/Codex-CDP`) to satisfy Chromium 136+ remote debugging restrictions while sharing `CODEX_HOME=~/.codex`.
2. **Bidirectional Project Sync (`lib/project-sync.mjs`)**: Keeps Antigravity (`~/.gemini/config/projects/*.json`) and Codex (`~/.codex/state_5.sqlite`, `~/.codex/.codex-global-state.sqlite`, `~/.codex/config.toml`) aligned without deleting existing records or overwriting Codex metadata.
3. **Shared Project Context (`lib/project-context.mjs`)**: Edits `<project>/AGENTS.md` and manages `<project>/.anti-claude/files/` while preserving Anti-Claude's managed reference block.
4. **Unified Cross-App Conversations & 1:1 Thread Linking (`lib/cross-chat.mjs`, `lib/thread-links.mjs`)**:
   - Read-only aggregation of Antigravity (`conversation_summaries.db` + `transcript_full.jsonl`) and Codex (`state_5.sqlite` + `thread_history_1.sqlite` + rollout `.jsonl`/`.jsonl.zst`).
   - 1:1 thread linking persisted in `~/.codex/project-bridge/thread-links.json` to fold paired continuation threads into a single unified timeline and strip internal handoff wrappers on display.
   - Previously linked conversations resume their saved Codex thread. The bridge checks the native route and composer before sending. If it cannot verify the target, it stops and preserves the question.
   - Antigravity conversations without a Codex link use `codex exec --ephemeral`. Follow-ups stay in the original project reader without creating a separate Codex thread. Only the project-level new chat composer starts a new desktop thread.

5. **Sidebar Recents**. The bridge adds project shortcuts to **最近** for conversations among the 20 most recently active chats across projects and native Codex. New questions, saved replies, and incoming Antigravity updates move the same entry up. Opening a shortcut returns to the latest messages in the project reader. Native entries keep their place in the timeline, and linked conversations appear once. The sidebar refreshes on focus and every 4.5 seconds while visible.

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

Open a conversation from **项目** or **最近** to see the latest message. While you scroll through older messages, background updates preserve your reading position. Click the active entry in **最近** to return to the bottom. **切到原生视图** opens the linked Codex chat in the desktop interface.

If your bridge daemon is already connected, it reloads changes to `daemon/client-inject.js` automatically. Keep your existing launch method for reader-only updates.

In a linked conversation, the bridge waits briefly for the native send button to become ready and submits once. It recognizes a leftover question only when the matching reply has arrived and the native editor is unchanged. A failed send keeps the reader in place for a retry. Hover over **项目** in the sidebar to check the loaded bridge version.

For linked conversations the bridge temporarily saves a different native text draft in tab-scoped session storage. It sends only the project question and restores the draft after Codex clears the editor. If you switch threads or edit the native composer during the operation, use **取回原生草稿** in the original reader with an empty input to recover the text before closing the tab. Native attachments or embedded references must be handled in the native view to avoid sending them unintentionally.

For unlinked conversations the daemon uses the Codex CLI bundled in ChatGPT.app or Codex.app, then falls back to `codex` on its PATH. Check that `npm run doctor` reports `ephemeralSupported: true` and that the CLI is signed in. These turns use the CLI's model and permissions in the selected project. The desktop model and permission controls apply to linked native threads only.

The bridge stores completed questions and answers in `~/.codex/project-bridge/continuations/history.sqlite`. Each ephemeral run receives a bounded excerpt of the original transcript and earlier replies. The reader shows the full saved exchange when reopened. The bridge leaves the Antigravity transcript and existing Codex threads intact. A failed CLI run never falls back to opening a new desktop chat.
