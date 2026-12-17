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
   - In-place continuation via Codex React Router (`/local/<threadId>`) and active `composerController.setText`.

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
  thread-links.mjs    # 1:1 Antigravity <-> Codex binding & handoff wrapper cleaner
  macos-picker.mjs    # Native macOS folder/file picker & Finder reveal helpers
scripts/
  launch-codex-cdp.sh # LaunchServices launcher with CDP on 127.0.0.1:9229
  install.mjs         # LaunchAgent & Codex Workbench.app installer + doctor
test/
  project-context.test.mjs
  project-sync.test.mjs
  cross-chat.test.mjs
```

## Quick Start

```bash
npm test
node scripts/install.mjs install
node scripts/install.mjs doctor
```
