#!/usr/bin/env bash
# Create a new game repo from the template and wire it to itch.io.
# Usage: tools/new_game.sh <repo-name> <itch-game-slug>
# Needs: gh (logged in), ITCH_USER, BUTLER_API_KEY in the environment.
set -euo pipefail
name="${1:?repo name}"; slug="${2:?itch.io game slug}"
owner="$(gh api user --jq .login)"
: "${ITCH_USER:?set ITCH_USER}" "${BUTLER_API_KEY:?set BUTLER_API_KEY}"
gh repo create "$owner/$name" --private --template "$owner/godot-game-template" --clone
gh variable set ITCH_USER -R "$owner/$name" --body "$ITCH_USER"
gh variable set ITCH_GAME -R "$owner/$name" --body "$slug"
gh secret set BUTLER_API_KEY -R "$owner/$name" --body "$BUTLER_API_KEY"
echo "Created $owner/$name. Create the itch.io page '$slug' (Kind: HTML, Draft) before the first push to main."
