# Pocket Warband

A pixel art auto battler roguelite: pick a starter, shop for units and items, watch your warband fight through three stages and their bosses. Design and scope: `GAME.md`.

Made from the studio's Godot template.

## Commands
```bash
tools/install_godot.sh   # Godot + web export templates (Linux), version from .godot-version
tools/verify.sh          # import, automated playtest, web export to build/web
tools/ship.sh            # butler push build/web to itch.io (needs BUTLER_API_KEY, ITCH_USER, ITCH_GAME)
python3 tools/import_art.py     # copy the picked sprites from art_sources/ into assets/sprites (needs Pillow)
godot --headless --path . --fixed-fps 60 -s tools/balance.gd -- 100   # bot plays 100 runs, prints win spread
xvfb-run -a godot --path . --rendering-driver opengl3 -s tools/screens.gd   # screenshots to build/screens
xvfb-run -a godot --path . --rendering-driver opengl3 -s tools/cover.gd     # itch.io cover to itch/cover.png (art in tools/cover_art.gd)
```

Code: `scripts/data.gd` (all content), `scripts/run.gd` (run rules), `scripts/battle.gd` (auto battle), `scripts/game.gd` (screen and clicks), `tests/bot.gd` (playtest bot).

## New game
1. Create the repo from this template (GitHub "Use this template", or `gh repo create <you>/<game> --private --template <you>/godot-game-template`).
2. Create the game page on itch.io (see below) and set the repo variables `ITCH_USER` and `ITCH_GAME` and the secret `BUTLER_API_KEY`.
3. Fill in `GAME.md`, then replace `scripts/game.gd` and update `tests/playtest.gd`.

## itch.io, once per game
1. Create a new project. Kind of project: HTML. Visibility: Draft.
2. After the first push from `main`, edit the page: tick "This file will be played in the browser" on the `html5` upload, and set the viewport to 960x540.
3. Publish (or keep it restricted) when you are happy with it.

## Auto-merge
PRs from `claude/*` branches merge themselves once the `build` check passes (`.github/workflows/automerge.yml`), then the main build ships to itch.io. Label a PR `hold` to stop that.

## Cover
itch.io has no API for the cover image, so upload `itch/cover.png` (630x500) by hand: Edit game, Cover image.

## CI
`.github/workflows/build.yml` runs `verify.sh` on every PR and push, uploads the web build as an artifact, and pushes to itch.io from `main` once `ITCH_GAME` is set.
