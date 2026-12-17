// All game content: units, enemies, bosses, items, relics. Pure data, no logic.

export const TAGS = ['Knight', 'Ranger', 'Beast', 'Mage'];

// Each tag has 4 units. 2 of a tag turn on its bonus, 4 turn on its big bonus.
export const TIERS = [2, 4];
export const TAG_INFO = {
  Knight: { bonus: '+1 armor', big: 'SHIELD WALL: +3 armor, +8 HP', color: '#5ab0ff' },
  Ranger: { bonus: '+20% attack speed', big: 'VOLLEY: +45% speed, every 3rd shot crits', color: '#7aea5a' },
  Beast: { bonus: '+4 HP', big: 'BLOODLUST: +10 HP, heal 2 per hit', color: '#ff9a3a' },
  Mage: { bonus: '+1 attack', big: 'ARCANA: +3 attack, every spell splashes', color: '#ff5a8a' },
};

// hp, atk, cd (seconds between attacks), armor (damage taken -armor, min 1).
// ability: '' | 'splash' (also hits the 2nd enemy for half) | 'heal' (heals the
// most hurt ally 2 on each attack) | 'quake' (every 3rd attack hits every enemy).
// ranged: drawn with a projectile instead of a lunge.
// facing: which way the sprite PNG looks, 'left' or 'right' (side views only: a
// front-facing sprite never reads as facing the enemy). Check it by eye.
// The scene mirrors sprites so allies look right and enemies look left.
export const UNITS = {
  squire: { name: 'Squire', tag: 'Knight', hp: 14, atk: 3, cd: 1.0, armor: 0, ability: '', facing: 'left' },
  bulwark: { name: 'Bulwark', tag: 'Knight', hp: 22, atk: 2, cd: 1.3, armor: 1, ability: '', facing: 'left' },
  vanguard: { name: 'Vanguard', tag: 'Knight', hp: 15, atk: 3, cd: 1.1, armor: 0, ability: 'charge', facing: 'left' },
  halberd: { name: 'Halberdier', tag: 'Knight', hp: 16, atk: 3, cd: 1.3, armor: 0, ability: 'cleave', facing: 'left' },
  archer: { name: 'Archer', tag: 'Ranger', hp: 8, atk: 3, cd: 0.8, armor: 0, ability: '', ranged: 'arrow', facing: 'right' },
  scout: { name: 'Scout', tag: 'Ranger', hp: 9, atk: 2, cd: 0.6, armor: 0, ability: '', ranged: 'arrow', facing: 'left' },
  nightbow: { name: 'Nightbow', tag: 'Ranger', hp: 8, atk: 3, cd: 0.9, armor: 0, ability: 'crit', ranged: 'arrow', facing: 'right' },
  arbalist: { name: 'Arbalist', tag: 'Ranger', hp: 9, atk: 4, cd: 1.3, armor: 0, ability: 'pierce', ranged: 'bolt', facing: 'right' },
  wolf: { name: 'Wolf', tag: 'Beast', hp: 12, atk: 3, cd: 0.9, armor: 0, ability: '', facing: 'left' },
  boar: { name: 'Boar', tag: 'Beast', hp: 18, atk: 4, cd: 1.4, armor: 0, ability: '', facing: 'left' },
  direwolf: { name: 'Dire Wolf', tag: 'Beast', hp: 13, atk: 2, cd: 1.0, armor: 0, ability: 'frenzy', facing: 'left' },
  stalker: { name: 'Stalker', tag: 'Beast', hp: 11, atk: 3, cd: 0.9, armor: 0, ability: 'pounce', facing: 'left' },
  pyro: { name: 'Pyromancer', tag: 'Mage', hp: 7, atk: 4, cd: 1.2, armor: 0, ability: 'splash', ranged: 'fire', facing: 'left' },
  witch: { name: 'Witch', tag: 'Mage', hp: 8, atk: 2, cd: 1.0, armor: 0, ability: 'heal', ranged: 'hex', facing: 'right' },
  frost: { name: 'Frost Sage', tag: 'Mage', hp: 8, atk: 2, cd: 1.0, armor: 0, ability: 'frost', ranged: 'frost', facing: 'right' },
  hexer: { name: 'Hexer', tag: 'Mage', hp: 8, atk: 2, cd: 1.0, armor: 0, ability: 'curse', ranged: 'hex', facing: 'right' },
};

export const ABILITY_TEXT = {
  splash: 'Splash: also hits the enemy behind for half.',
  heal: 'Heals the most hurt ally 2 on each attack.',
  quake: 'Every 3rd attack hits every enemy.',
  charge: 'Charge: the first hit of each fight deals triple damage.',
  cleave: 'Cleave: hits the two front enemies.',
  crit: 'Deadeye: every 3rd shot is a critical hit (double damage).',
  pierce: 'Pierce: bolts ignore armor and hit the enemy behind too.',
  frenzy: 'Frenzy: attacks 10% faster after every hit (up to 6 times).',
  pounce: 'Pounce: leaps at the weakest enemy, wherever it stands.',
  frost: 'Frost: a hit enemy attacks 30% slower (once per enemy).',
  curse: 'Curse: each hit takes 1 attack from the enemy (down to 1).',
};
// Short label for the shop card.
export const ABILITY_NAME = { splash: 'Splash', heal: 'Heals allies', charge: 'Charge', cleave: 'Cleave', crit: 'Deadeye', pierce: 'Pierce', frenzy: 'Frenzy', pounce: 'Pounce', frost: 'Frost', curse: 'Curse' };

export const ENEMIES = {
  hog: { name: 'Bog Hog', hp: 10, atk: 2, cd: 1.0, armor: 0, ability: '', facing: 'left' },
  shade: { name: 'Shade', hp: 6, atk: 2, cd: 0.6, armor: 0, ability: '', facing: 'left' },
  brute: { name: 'Gorehorn', hp: 9, atk: 3, cd: 0.9, armor: 0, ability: '', facing: 'left' },
  skeleton: { name: 'Skeleton', hp: 12, atk: 3, cd: 1.1, armor: 1, ability: '', facing: 'left' },
};

// One boss per stage, with minions that stand in front of it.
// Phase 2 starts at half HP: the boss attacks faster and every `special.every`-th
// attack is a telegraphed screen-wide special that hits your whole warband.
export const BOSSES = [
  { id: 'boss_tusker', name: 'Mossback Tusker', hp: 90, atk: 5, cd: 1.2, armor: 0, ability: 'quake', minions: ['hog'], facing: 'left',
    special: { name: 'MUD STAMPEDE', every: 3, mult: 1.2, kind: 'mud', text: 'A stampede of mud hits your whole warband.' } },
  { id: 'boss_warden', name: 'Bone Warden', hp: 130, atk: 7, cd: 1.1, armor: 2, ability: '', minions: ['skeleton', 'skeleton'], facing: 'left',
    special: { name: 'BONE STORM', every: 3, mult: 0.8, kind: 'bone', text: 'A storm of bones hits your whole warband.' } },
  { id: 'boss_wyrm', name: 'Ember Wyrm', hp: 170, atk: 9, cd: 1.0, armor: 1, ability: 'splash', ranged: 'fire', minions: ['brute', 'shade', 'skeleton'], facing: 'left',
    special: { name: 'INFERNO', every: 3, mult: 0.8, kind: 'fire', text: 'Rains fire on your whole warband.' } },
];

export const PHASE2 = { at: 0.5, cdMult: 0.8 }; // boss enrages at half HP

// The look of each stage's battlefield (canvas backdrop).
export const STAGE_THEMES = [
  { name: 'Mossy Vale', sky: ['#1b1631', '#2e2347', '#53365c', '#8c4f63', '#d27b5f'], far: '#2b2240', mid: '#22303a', ground: '#3b4a2c', ground2: '#2c3822', road: '#6a5a40', fog: 'rgba(255,190,140,0.08)', weather: 'motes' },
  { name: 'Bone Crypt', sky: ['#07070d', '#0f0d18', '#181424', '#231d32', '#2f2640'], far: '#16121f', mid: '#1d1828', ground: '#2e2936', ground2: '#221e2a', road: '#463f50', fog: 'rgba(160,140,255,0.06)', weather: 'dust' },
  { name: 'Ember Throne', sky: ['#150405', '#2e0a08', '#5a140a', '#94300e', '#d8601a'], far: '#320c07', mid: '#240805', ground: '#3a1912', ground2: '#2a100c', road: '#5a2a1a', fog: 'rgba(255,120,40,0.08)', weather: 'embers' },
];

// Each item has a base effect and a stronger effect on units of its favoured tag.
// Effects are stat deltas: hp, atk, armor, cdMult, lifesteal, splashFull, gold.
export const ITEMS = {
  item_sword: { name: 'Iron Sword', tag: 'Knight', base: { atk: 2 }, fav: { atk: 3, armor: 1 } },
  item_bow: { name: 'Longbow', tag: 'Ranger', base: { atk: 1 }, fav: { atk: 1, cdMult: 0.7 } },
  item_collar: { name: 'Fang Collar', tag: 'Beast', base: { hp: 4 }, fav: { hp: 4, lifesteal: 2 } },
  item_staff: { name: 'Ember Staff', tag: 'Mage', base: { atk: 1 }, fav: { atk: 2, splashFull: 1 } },
  item_shield: { name: 'Oak Shield', tag: 'Knight', base: { armor: 1 }, fav: { armor: 2, hp: 6 } },
  item_coin: { name: 'Lucky Coin', tag: 'Ranger', base: { gold: 1 }, fav: { gold: 2, cdMult: 0.9 } },
};

export const RELICS = {
  relic_drum: { name: 'War Drum', text: 'Your team attacks 15% faster.' },
  relic_banner: { name: 'Iron Banner', text: 'Your team gets +6 HP.' },
  relic_moon: { name: 'Blood Moon', text: 'Your team heals 1 on every hit.' },
  relic_crown: { name: 'Twin Crown', text: 'Tag bonuses count one extra unit.' },
  relic_idol: { name: 'Gold Idol', text: '+3 gold for every win.' },
  relic_feather: { name: 'Phoenix Feather', text: 'The first ally to fall each fight revives.' },
};

export const RULES = {
  unitCost: 3,
  itemCost: 3,
  rerollCost: 1,
  startGold: 10,
  startHearts: 3,
  winGold: 5,
  lossGold: 3,
  teamMax: 5,
  shopSize: 4,
  maxLevel: 3,
  stages: 3,
  roundsPerStage: 3, // the last round of a stage is the boss
};

export function effectText(fx) {
  const parts = [];
  if (fx.atk) parts.push(`+${fx.atk} attack`);
  if (fx.hp) parts.push(`+${fx.hp} HP`);
  if (fx.armor) parts.push(`+${fx.armor} armor`);
  if (fx.cdMult) parts.push(`${Math.round((1 - fx.cdMult) * 100)}% faster`);
  if (fx.lifesteal) parts.push(`heals ${fx.lifesteal} per hit`);
  if (fx.splashFull) parts.push('full splash');
  if (fx.gold) parts.push(`+${fx.gold} gold per win`);
  return parts.join(', ');
}

// True when a sprite must be mirrored so it looks at the other side.
// Allies stand on the left and look right; enemies stand on the right and look left.
export function mustFlip(facing, ally) {
  return ally ? facing === 'left' : facing === 'right';
}

// Which way a sprite ends up looking once drawn.
export function drawnFacing(facing, ally) {
  if (facing !== 'left' && facing !== 'right') return 'front';
  if (!mustFlip(facing, ally)) return facing;
  return facing === 'left' ? 'right' : 'left';
}
