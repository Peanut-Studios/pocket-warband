# Pocket Warband

A pixel art auto battler roguelite: pick a starter, shop for units and items, watch your warband fight through three stages and their bosses. Design and scope: `GAME.md`.

Made from the studio's web template: an HTML/CSS interface around a small pixel-art canvas. The whole game is about 0.5 MB.

## Commands
```bash
npm run dev               # serve game/ on http://127.0.0.1:8080/ (add ?seed=123 for a fixed run)
node tests/playtest.mjs   # rule checks + the bot plays whole runs + balance over 200 seeds
node tests/smoke.mjs      # the bot plays a whole run in Chromium by clicking; screenshots to build/screens
tools/verify.sh           # everything above + the web build in build/web
node tools/cover.mjs      # itch.io cover (630x500) to itch/cover.png, from tools/cover.html
tools/ship.sh             # butler push build/web to itch.io (needs BUTLER_API_KEY, ITCH_USER, ITCH_GAME)
python3 tools/import_art.py   # copy the picked sprites from art_sources/ into game/assets/sprites (needs Pillow)
```
Playwright: `npm ci && npx playwright install chromium` (CI does this).

Code: `game/js/data.js` (all content), `run.js` (run rules), `battle.js` (auto battle), `scene.js` (canvas), `ui.js` (page), `main.js` (wiring), `bot.js` (playtest bot).

## itch.io, once per game
1. Create a new project. Kind of project: HTML. Visibility: Draft.
2. After the first push from `main`, edit the page: tick "This file will be played in the browser" on the `html5` upload, set the viewport to 1280x720, and tick "Fullscreen button".
3. Publish (or keep it restricted) when you are happy with it.

## Auto-merge
PRs from `claude/*` branches merge themselves once the `build` check passes (`.github/workflows/automerge.yml`), then the main build ships to itch.io. Label a PR `hold` to stop that.

## Cover
itch.io has no API for the cover image, so upload `itch/cover.png` (630x500) by hand: Edit game, Cover image.

## CI
`.github/workflows/build.yml` runs `verify.sh` on every PR and push, uploads the web build and screenshots as artifacts, and pushes to itch.io from `main`.
