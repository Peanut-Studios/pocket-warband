# Godot game template

Starting point for every game in the studio. One repo per game, made from this template.

The sample game is a one-button runner: jump over blocks, one point per block.

## Commands
```bash
tools/install_godot.sh   # Godot + web export templates (Linux), version from .godot-version
tools/verify.sh          # import, automated playtest, web export to build/web
tools/ship.sh            # butler push build/web to itch.io (needs BUTLER_API_KEY, ITCH_USER, ITCH_GAME)
```

## New game
1. Create the repo from this template (GitHub "Use this template", or `gh repo create <you>/<game> --private --template <you>/godot-game-template`).
2. Create the game page on itch.io (see below) and set the repo variables `ITCH_USER` and `ITCH_GAME` and the secret `BUTLER_API_KEY`.
3. Fill in `GAME.md`, then replace `scripts/game.gd` and update `tests/playtest.gd`.

## itch.io, once per game
1. Create a new project. Kind of project: HTML. Visibility: Draft.
2. After the first push from `main`, edit the page: tick "This file will be played in the browser" on the `html5` upload, and set the viewport to 960x540.
3. Publish (or keep it restricted) when you are happy with it.

## CI
`.github/workflows/build.yml` runs `verify.sh` on every PR and push, uploads the web build as an artifact, and pushes to itch.io from `main` once `ITCH_GAME` is set.
