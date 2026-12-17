# Codex Project Bridge — Code Map

Zero-patch Codex Desktop project workbench (`AGENTS.md` editor + `.anti-claude/files/` reference files), bidirectional Antigravity ↔ Codex project list sync, and unified cross-app conversation reader with 1:1 thread linking and in-place continuation. Node.js 22.13+ ESM, zero production dependencies.

## Architecture

- `lib/paths.mjs`: Resolves default local paths (`~/.codex`, `~/.gemini/config/projects`, `~/.gemini/antigravity`) and normalizes `file://` URIs.
- `lib/project-context.mjs`: Reads/writes `<project>/AGENTS.md` and `<project>/.anti-claude/files/`, preserving the `<!-- BEGIN anti-claude-project -->` managed block so Antigravity and Codex stay 100% compatible.
- `lib/project-sync.mjs`: Incremental bidirectional sync between `~/.gemini/config/projects/*.json` (deterministic UUIDs by dir path) and `~/.codex/state_5.sqlite` (`projects`, `project_roots`, `project_idempotency_keys`) + `~/.codex/.codex-global-state.sqlite` sidebar settings + `~/.codex/config.toml` trusted projects. Never deletes existing rows or overwrites Codex metadata.
- `lib/thread-links.mjs`: Persists 1:1 Antigravity ↔ Codex conversation bindings in `~/.codex/project-bridge/thread-links.json`, auto-detects legacy continuation clones, and strips internal handoff wrappers for clean display.
- `lib/cross-chat.mjs`: Strictly read-only reader for Antigravity (`conversation_summaries.db` + `brain/<id>/.../transcript_full.jsonl`) and Codex (`state_5.sqlite` + `thread_history_1.sqlite` + `.jsonl`/`.jsonl.zst` rollout fallback), unified timeline merging (`readUnifiedConversation`), and routing through `buildSmartCodexPayload()`.
- `daemon/server.mjs`: Background LaunchAgent (`com.codex-project-bridge.daemon`). Runs periodic 30s project sync and attaches over loopback CDP (`127.0.0.1:9239`) via `Runtime.addBinding` (`__codexBridgeSend`) to inject `daemon/client-inject.js`.
- `daemon/client-inject.js`: Injects a 3-level Claude-style Projects workspace (`项目 >` sidebar entry, 2-col project cards, project detail with `AGENTS.md` / reference files / unified recents, and conversation reader with native-style composer + React Router `/local/<id>` & `composerController.setText` in-place continuation).
- `lib/mac-bootstrap.mjs` & `scripts/install.mjs`: Watches for fresh cold launches (`<= 35s`) of the official `/Applications/ChatGPT.app` (or `/Applications/Codex.app`) and seamlessly hands them off to loopback CDP (`127.0.0.1:9239`) with `--user-data-dir=~/Library/Application Support/Codex-CDP` while keeping `CODEX_HOME=~/.codex` — users open the official app directly with no wrapper app.

## Commands

```bash
npm test                           # Run node:test unit suite
npm run sync                       # Trigger one-shot bidirectional project sync
node scripts/install.mjs install   # Install LaunchAgent + cold-boot auto-attach + run initial sync
node scripts/install.mjs doctor    # Check daemon, CDP, CLI ephemeral support, and project sync health
```
