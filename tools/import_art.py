#!/usr/bin/env python3
"""Copies the chosen sprites from art_sources/ into game/assets/sprites/ under game names.

Usage: python3 tools/import_art.py   (needs Pillow)
Change a pick by editing PICKS: (folder under art_sources/atlas, index in sorted file list).
Sprites are copied as they are; the game mirrors them at draw time using `facing` in game/js/data.js.
"""
import os
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ATLAS = ROOT / "art_sources" / "atlas"
OUT = ROOT / "game" / "assets" / "sprites"

PICKS = {
    # player units
    "squire": ("knight", 1),
    "bulwark": ("knight", 8),
    "archer": ("archer", 6),  # running and aiming right: reads clearly as facing right
    "scout": ("ranger", 3),  # hooded, side profile
    "wolf": ("wolf", 2),
    "boar": ("boar", 0),
    "imp": ("imp", 0),
    "witch": ("witch", 4),
    # enemies
    "slime": ("slime", 8),  # eyes to one side: reads as a side view
    "shade": ("imp", 2),  # side-view shadow beast
    "brute": ("imp", 8),  # side-view horned beast
    "skeleton": ("skeleton", 4),  # crouched side view
    # bosses
    "boss_toad": ("giant_toad", 7),  # toad on a mossy rock, side view
    "boss_warden": ("skeleton_king", 1),  # pointing its blade, side view
    "boss_wyrm": ("undead", 3),  # fire drake, side view
    # items
    "item_sword": ("sword", 0),
    "item_bow": ("bow", 3),
    "item_collar": ("collar", 2),
    "item_staff": ("staff", 2),
    "item_shield": ("shield", 6),
    "item_coin": ("coin", 0),
    # relics
    "relic_drum": ("war_drum", 0),
    "relic_banner": ("banner", 1),
    "relic_moon": ("moon", 5),
    "relic_crown": ("crown", 0),
    "relic_idol": ("idol", 2),
    "relic_feather": ("feather", 3),
    # icons and scenery
    "coin": ("coin", 0),
    "heart": ("heart", 0),
    "floor": ("floor_tile", 1),
    "floor_alt": ("cobblestone", 1),
    "tree": ("tree", 0),
    "tree_alt": ("tree", 3),
    "grass": ("grass", 2),
}

FLIP: set[str] = set()  # mirroring happens in the game (data.js facing)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        if old.stem not in PICKS:
            old.unlink()
            imp = old.with_suffix(".png.import")
            if imp.exists():
                imp.unlink()
    rows = []
    for name, (folder, idx) in PICKS.items():
        files = sorted(os.listdir(ATLAS / folder))
        src = ATLAS / folder / files[idx]
        img = Image.open(src).convert("RGBA")
        assert img.size == (16, 16), f"{src} is {img.size}"
        if name in FLIP:
            img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        img.save(OUT / f"{name}.png")
        rows.append(f"{name}: atlas row {Path(files[idx]).stem}")
    print(f"wrote {len(PICKS)} sprites")
    print("\n".join(rows))


if __name__ == "__main__":
    main()
