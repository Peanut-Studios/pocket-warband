# Game design

Items marked **(guess)** are design guesses made without the person's input. Change freely.

- **Title:** Pocket Warband **(guess)**
- **One-line pitch:** Draft a tiny warband, kit it out in the shop, and watch it fight its way through three stages and their bosses.
- **Core mechanic (the one verb):** *build* the team between fights; fights play themselves.
- **Run structure:** 3 stages x 3 fights (2 normal fights, then a boss) = 9 fights. **(guess)**
  - Start: pick 1 of 3 random starters, 10 gold, 3 hearts.
  - Win a fight: +5 gold (plus bonuses). Lose: +3 gold and lose a heart. A lost boss must be fought again.
  - Beat a stage boss: choose 1 of 2 random **relics** that boost the whole team. Beating the stage 3 boss wins the run.
  - Every run differs: random starter offer, random shop, random enemy line-ups, random relic offers.
- **Shop:** 4 random offers (unit 3g or item 3g), reroll 1g. Team holds up to 5 units. Buying a unit you already have levels it up (max level 3). Items go to the bag, then you click a unit to equip it (1 item per unit). Click two units to swap their places (the front unit gets hit first).
- **Battle:** fully automatic. Each unit attacks on its own timer and always hits the front enemy. A fight times out after 30 s (counts as a loss).
- **Units (16, four tags, 4 each):** Knight: Squire, Bulwark, Vanguard (Charge: triple first hit), Halberdier (Cleave: hits 2). Ranger: Archer, Scout, Nightbow (Deadeye: every 3rd shot crits), Arbalist (Pierce: ignores armor, hits 2). Beast: Wolf, Boar, Dire Wolf (Frenzy: speeds up per hit), Stalker (Pounce: hits the weakest enemy). Mage: Pyromancer (splash), Witch (heals), Frost Sage (slows), Hexer (curses attack).
- **Synergies:**
  - Tag bonus at 2 of a tag, big bonus at 4: Knight +1 armor / Shield Wall +3 armor +8 HP; Ranger 20% faster / Volley 45% faster and every 3rd shot crits; Beast +4 HP / Bloodlust +10 HP and heal 2 per hit; Mage +1 attack / Arcana +3 attack and every spell splashes. Reaching a tier shows a toast or a big banner.
  - Each item has a favoured tag and is much stronger on it (for example Longbow on a Ranger, Fang Collar on a Beast).
  - Relics: War Drum, Iron Banner, Blood Moon, Twin Crown (tag bonuses count one extra unit), Gold Idol, Phoenix Feather.
- **Win / lose / score:** score = fights won (max 9). Run ends at 0 hearts or after the stage 3 boss.
- **Controls:** mouse or tap (shop needs choices, so not one button). Space starts a fight or skips it, R rerolls, Esc cancels a swap. Battle speed 1x/2x/4x and a skip button.
- **Screen:** a web page in the Relic Road style. Top bar: stage and fight pips, gold, hearts, relics, wins. Left: the battle canvas (320x180 pixel art, scaled by whole numbers) with a scouting tag for the next fight, then your warband cards. Right: shop, bag, synergies, FIGHT. Modals for title, starter pick, relic pick and run end.
- **Art:** sprites from the Pixel Art Atlas (CC0, `art_sources/atlas`), copied into `game/assets/sprites` by `tools/import_art.py`. Units and enemies drawn at 2x, bosses at 4x, on a procedural backdrop per stage (Mossy Vale sunset, Bone Crypt night, Ember Throne). Bosses: Mossback Tusker, Bone Warden, Ember Wyrm. Hit flashes, projectiles, particles, screen shake and floating damage numbers.
- **Sound:** none in the first version **(guess, cut for scope)**.
- **Out of scope:** selling units, keyboard-only shop control, sound, saving a run in progress, more than one item per unit.
- **Scouting:** the shop shows the next enemy line-up on the battlefield, so you can plan for it.
- **Playtest bot:** picks a starter, buys units of one tag, buys and equips items on matching units, fights through the run, and picks relics. Checks: starter pick works, buying costs gold, a win pays gold, synergies and items change stats, a boss win gives a relic, the bot wins at least 4 fights, an idle player (never buys) loses the run, and two seeds give different runs. The browser smoke test lets the same bot play a whole run by clicking the real page.
