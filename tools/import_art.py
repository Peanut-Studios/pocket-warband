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
    "vanguard": ("knight", 7),  # lunging, plume trails right: faces left
    "halberd": ("knight", 9),  # halberd held out left, plume right: faces left
    "nightbow": ("archer", 4),  # dark archer aiming right
    "arbalist": ("archer", 9),  # crossbow aimed right
    "direwolf": ("wolf", 6),  # red-eyed wolf, head left
    "stalker": ("wolf", 4),  # prowling wolf, head left
    "pyro": ("mage", 0),  # fire-staff wizard, turned left
    "witch": ("witch", 4),
    "frost": ("mage", 4),  # blue wizard, turned right
    "hexer": ("witch", 5),  # staff witch, turned right
    # enemies
    "hog": ("boar", 2),  # grey bog hog, side view, head left
    "shade": ("imp", 2),  # side-view shadow beast
    "brute": ("imp", 8),  # side-view horned beast
    "skeleton": ("skeleton", 4),  # crouched side view
    # bosses
    "boss_tusker": ("boar", 4),  # moss-backed boar, side view, head left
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

# Hue shifts (degrees) so two similar atlas sprites read apart: the Pyromancer's
# blue robe and hat turn red. Only clearly blue pixels move.
RECOLOR = {"pyro": 140}
# Warm tints for grey sprites (hue 0-1, saturation): the Stalker becomes a sandy
# jackal so it does not look like the other wolves.
TINT = {"stalker": (0.08, 0.5)}


def tint(img: Image.Image, hue: float, sat: float) -> Image.Image:
    import colorsys
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s < 0.45 and v > 0.2:  # greys only; keep outlines and eyes
                r2, g2, b2 = colorsys.hsv_to_rgb(hue, sat, min(1, v * 1.25))
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return img


def recolor(img: Image.Image, shift: int) -> Image.Image:
    import colorsys
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s > 0.25 and 0.5 < h < 0.75:  # blues only
                h = (h + shift / 360) % 1
                r2, g2, b2 = colorsys.hsv_to_rgb(h, s, v)
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return img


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
        if name in RECOLOR:
            img = recolor(img, RECOLOR[name])
        if name in TINT:
            img = tint(img, *TINT[name])
        img.save(OUT / f"{name}.png")
        rows.append(f"{name}: atlas row {Path(files[idx]).stem}")
    print(f"wrote {len(PICKS)} sprites")
    print("\n".join(rows))


if __name__ == "__main__":
    main()
