#!/usr/bin/env bash
# The gate every change must pass: import, playtest, web export.
# Usage: tools/verify.sh   (set GODOT=/path/to/godot if it is not on PATH)
set -euo pipefail
cd "$(dirname "$0")/.."
GODOT="${GODOT:-$(command -v godot || echo "$HOME/.local/godot/godot")}"
LOG="$(mktemp)"
fail_on_errors() {
  if grep -E "SCRIPT ERROR|Parse Error|ERROR:" "$LOG" >/dev/null; then
    echo "verify: errors in Godot output:"; grep -E -A2 "SCRIPT ERROR|Parse Error|ERROR:" "$LOG"; exit 1
  fi
}

echo "== import"
"$GODOT" --headless --path . --import 2>&1 | tee "$LOG" >/dev/null || true
fail_on_errors

echo "== playtest"
"$GODOT" --headless --path . --fixed-fps 60 -s tests/playtest.gd 2>&1 | tee "$LOG"
status=${PIPESTATUS[0]}
fail_on_errors
[ "$status" -eq 0 ] || { echo "verify: playtest failed"; exit 1; }

echo "== web export"
rm -rf build/web && mkdir -p build/web
"$GODOT" --headless --path . --export-release "Web" build/web/index.html 2>&1 | tee "$LOG" >/dev/null
fail_on_errors
[ -f build/web/index.html ] && [ -f build/web/index.wasm ] || { echo "verify: export missing files"; exit 1; }
big=$(find build/web -type f -size +25M)
[ -z "$big" ] || echo "verify: warning, files over 25 MiB (too big for Cloudflare): $big"
du -sh build/web
echo "verify: PASS"
