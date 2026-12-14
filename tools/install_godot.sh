#!/usr/bin/env bash
# Installs the Godot editor and the web export templates (Linux x86_64).
# Usage: tools/install_godot.sh   (GODOT_VERSION defaults to the value in .godot-version)
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${GODOT_VERSION:-$(cat .godot-version)}"
DEST="${GODOT_HOME:-$HOME/.local/godot}"
TEMPLATES="$HOME/.local/share/godot/export_templates/${VERSION}.stable"
BASE="https://github.com/godotengine/godot/releases/download/${VERSION}-stable"
BIN="$DEST/Godot_v${VERSION}-stable_linux.x86_64"

mkdir -p "$DEST" "$TEMPLATES"
if [ ! -x "$BIN" ]; then
  curl -fsSL -o "$DEST/godot.zip" "$BASE/Godot_v${VERSION}-stable_linux.x86_64.zip"
  unzip -oq "$DEST/godot.zip" -d "$DEST" && rm "$DEST/godot.zip"
fi
if [ ! -f "$TEMPLATES/web_nothreads_release.zip" ]; then
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/t.tpz" "$BASE/Godot_v${VERSION}-stable_export_templates.tpz"
  unzip -oq "$tmp/t.tpz" 'templates/web_nothreads_*' 'templates/version.txt' -d "$tmp"
  mv "$tmp"/templates/* "$TEMPLATES/" && rm -rf "$tmp"
fi
ln -sf "$BIN" "$DEST/godot"
echo "$DEST/godot"
