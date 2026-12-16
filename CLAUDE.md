# Game repo rules

This repo is one small game made from the studio template. Read `GAME.md` first: it is the design and the scope.

## Scope (jam rules)
- One core mechanic, one screen, a 1 to 3 minute loop. Ship in 2 to 4 days.
- Cut features before cutting polish. If it is not in `GAME.md`, it is out of scope.

## Engine and layout
- Godot 4 (version in `.godot-version`), GDScript with static types, Compatibility renderer (web).
- `scenes/` scenes, `scripts/` code, `assets/sprites` and `assets/audio` art and sound, `tests/` the playtest, `tools/` scripts.
- `scripts/game_state.gd` is an autoload: input actions, scores, saving. Add new input actions there, not in `project.godot`.
- Keep scene files small and readable; build repeated nodes in code.

## Pixel art rules
- Base resolution 320x180, integer scaling, nearest filtering. Never change these.
- Sprites are 16x16 (characters, items) or 8x8 (small props), PNG with transparency.
- Use only colors from `scripts/palette.gd` for anything drawn in code or made in this repo. Imported art packs (credited in `CREDITS.md`) keep their own colors.
- Every asset not made in this repo gets a line in `CREDITS.md` with its source and license. No asset without a known license.

## Done means
- `tools/verify.sh` passes: no script errors, the playtest passes, the web export builds.
- The playtest bot still plays the real mechanic. When the mechanic changes, update the bot and keep (or add) checks. Never delete a check to get green.
- `itch/cover.png` (630x500) is up to date: run `tools/cover.gd` after art changes. itch.io has no cover API, so tell the person to upload it by hand.
- Work on a `claude/*` branch and open a PR. It merges itself when CI passes (`automerge.yml`), and `main` auto-ships to itch.io. Never wait for the person to merge.

## Git
- Small commits with plain messages. PR description: what changed, how it was verified (paste the playtest output).
