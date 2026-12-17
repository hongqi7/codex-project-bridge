#!/bin/bash
# Zero-patch launcher for Codex Desktop with local CDP enabled (shares ~/.codex, isolated Chromium profile)
set -euo pipefail

PORT="${CODEX_CDP_PORT:-9239}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
NODE_BIN="$(command -v node)"
DEFAULT_PROFILE="$HOME/Library/Application Support/Codex"
CDP_PROFILE="$HOME/Library/Application Support/Codex-CDP"
APP_BIN="/Applications/ChatGPT.app/Contents/MacOS/ChatGPT"

if [ ! -x "$APP_BIN" ]; then
  echo "Error: $APP_BIN not found." >&2
  exit 1
fi

# Already running with CDP? Just activate the window.
if curl -fsS --max-time 1 "http://127.0.0.1:${PORT}/json/list" 2>/dev/null | grep -q 'app://-/'; then
  osascript -e 'tell application "ChatGPT" to activate' >/dev/null 2>&1 || true
  echo "Codex CDP instance is already active on 127.0.0.1:${PORT}."
  exit 0
fi

if nc -z 127.0.0.1 "$PORT" 2>/dev/null; then
  echo "Port already in use. Set CODEX_CDP_PORT." >&2
  exit 1
fi
# Check if standard Codex without CDP is running
if pgrep -x "ChatGPT" >/dev/null 2>&1; then
  if [ "${1:-}" = "--restart" ]; then
    osascript -e 'tell application "ChatGPT" to quit' >/dev/null 2>&1 || true
    for _ in $(seq 1 20); do
      pgrep -x "ChatGPT" >/dev/null 2>&1 || break
      sleep 0.3
    done
  else
    echo "Notice: Standard Codex/ChatGPT is running without CDP."
    echo "Quit Codex (Cmd+Q) first or re-run with --restart to switch to CDP workbench mode."
    exit 2
  fi
fi

# One-time seed of lightweight Chromium profile (Default + Local State, ~15MB) so cookies/prefs carry over
if [ ! -d "$CDP_PROFILE/Default" ] && [ -d "$DEFAULT_PROFILE/Default" ]; then
  mkdir -p "$CDP_PROFILE"
  cp -R "$DEFAULT_PROFILE/Default" "$CDP_PROFILE/Default"
  [ -f "$DEFAULT_PROFILE/Local State" ] && cp "$DEFAULT_PROFILE/Local State" "$CDP_PROFILE/Local State"
fi

mkdir -p "$CDP_PROFILE"
export CODEX_HOME="${CODEX_HOME:-$HOME/.codex}"
export CODEX_ELECTRON_USER_DATA_PATH="$CDP_PROFILE"

# Sync Antigravity <-> Codex projects cleanly while Codex desktop is closed (avoids in-memory state overwrite)
"$NODE_BIN" "$REPO_ROOT/daemon/server.mjs" --sync-once >/dev/null 2>&1 || true

/usr/bin/open -n \
  --env "CODEX_HOME=$CODEX_HOME" \
  --env "CODEX_ELECTRON_USER_DATA_PATH=$CDP_PROFILE" \
  /Applications/ChatGPT.app \
  --args \
  --user-data-dir="$CDP_PROFILE" \
  --remote-debugging-port="$PORT" \
  --remote-debugging-address=127.0.0.1

echo "Launched Codex Desktop via LaunchServices with CDP on 127.0.0.1:${PORT} (CODEX_HOME=$CODEX_HOME)."
