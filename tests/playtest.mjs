// Automated playtest. Run: node tests/playtest.mjs
// Rule checks on Run, then the bot plays whole runs with real battles.
// Exit code 0 = pass, 1 = fail. Update the bot when the mechanic changes;
// never delete checks to make it pass.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { UNITS, ENEMIES, BOSSES, RULES, drawnFacing } from '../game/js/data.js';
import { Run } from '../game/js/run.js';
import { Battle, TIME_LIMIT } from '../game/js/battle.js';
import { Bot } from '../game/js/bot.js';

const SEED = 12345;
const MIN_WINS = 4;
const STEP = 1 / 60;
const failures = [];

function check(ok, what) {
  if (ok) console.log(`ok   ${what}`);
  else { console.log(`FAIL ${what}`); failures.push(what); }
}

function checkRules() {
  const a = new Run(SEED);
  const b = new Run(SEED + 1);
  check(a.starterOffer.length === 3, '3 starters offered');
  let differs = a.starterOffer.join() !== b.starterOffer.join();
  a.pickStarter(0); b.pickStarter(0);
  differs = differs || JSON.stringify(a.shop) !== JSON.stringify(b.shop);
  check(differs, 'two seeds give different runs');
  check(a.team.length === 1 && a.shop.length === RULES.shopSize, 'starter joins the team and the shop opens');
  check(a.nextEnemies.length >= 2, 'the shop scouts the next enemy line-up');
  const c = new Run(SEED); c.pickStarter(0);
  check(JSON.stringify(c.nextEnemies) === JSON.stringify(a.nextEnemies), 'the same seed gives the same run');

  // Buying a unit costs gold; buying a duplicate levels it up.
  const r = new Run(SEED);
  r.pickStarter(0);
  const starter = r.team[0].id;
  r.shop[0] = { kind: 'unit', id: starter, sold: false };
  r.shop[1] = { kind: 'item', id: 'item_sword', sold: false };
  const gold = r.gold;
  check(r.buy(0) && r.gold === gold - RULES.unitCost, `buying a unit costs ${RULES.unitCost} gold`);
  check(r.team.length === 1 && r.team[0].level === 2, 'buying a duplicate levels it up');
  check(!r.buy(0) && r.buyBlock(0) === 'Sold', 'a sold offer cannot be bought again');
  check(r.buy(1) && r.bag === 'item_sword', 'bought item goes to the bag');
  check(r.equip(0) && r.team[0].item === 'item_sword' && r.bag === '', 'item equips from the bag');
  r.gold = 0;
  check(!r.reroll(), 'reroll needs gold');
  r.shop[2] = { kind: 'unit', id: 'boar', sold: false };
  check(r.buyBlock(2) === 'Need gold', 'shop says why an offer cannot be bought');
  r.team = [{ id: 'squire', level: 1, item: '' }, { id: 'wolf', level: 1, item: '' }];
  r.swap(0, 1);
  check(r.team[0].id === 'wolf' && r.team[1].id === 'squire', 'swapping changes the front unit');

  // Tag synergy: two Knights get +1 armor, three get +2.
  const k = new Run(SEED);
  k.team = [{ id: 'squire', level: 1, item: '' }];
  const armor1 = k.buildTeam()[0].armor;
  k.team.push({ id: 'bulwark', level: 1, item: '' });
  const armor2 = k.buildTeam()[0].armor;
  k.team.push({ id: 'squire', level: 1, item: '' });
  const armor3 = k.buildTeam()[0].armor;
  check(armor2 === armor1 + 1 && armor3 === armor1 + 2, `Knight synergy armor ${armor1}/${armor2}/${armor3}`);
  const m = new Run(SEED);
  m.team = [{ id: 'imp', level: 1, item: '' }, { id: 'witch', level: 1, item: '' }];
  check(m.buildTeam()[0].atk === UNITS.imp.atk + 1, 'Mage synergy +1 attack');

  // Item/character synergy: an item is stronger on its favoured tag.
  const onFav = new Run(SEED); onFav.team = [{ id: 'archer', level: 1, item: 'item_bow' }];
  const offFav = new Run(SEED); offFav.team = [{ id: 'boar', level: 1, item: 'item_bow' }];
  check(onFav.buildTeam()[0].cd < UNITS.archer.cd * 0.75, 'Longbow speeds up a Ranger');
  check(Math.abs(offFav.buildTeam()[0].cd - UNITS.boar.cd) < 1e-9, 'Longbow does not speed up a Beast');
  const collar = new Run(SEED); collar.team = [{ id: 'wolf', level: 1, item: 'item_collar' }];
  check(collar.buildTeam()[0].lifesteal === 2, 'Fang Collar gives a Beast lifesteal');

  // Relics boost the whole team; Twin Crown turns on tag bonuses early.
  const rel = new Run(SEED);
  rel.team = [{ id: 'wolf', level: 1, item: '' }, { id: 'squire', level: 1, item: '' }];
  const hpBefore = rel.buildTeam()[1].maxHp;
  rel.relics = ['relic_banner'];
  check(rel.buildTeam()[1].maxHp === hpBefore + 6, 'Iron Banner adds 6 HP');
  rel.relics = ['relic_crown'];
  check(rel.tagTier('Knight') === 1, 'Twin Crown counts one extra unit');

  // Rewards: a win pays gold, a loss costs a heart, a boss win offers relics.
  const w = new Run(SEED);
  w.pickStarter(0);
  const g0 = w.gold;
  w.finishFight(true);
  check(w.gold === g0 + RULES.winGold && w.round === 2, `a win pays ${RULES.winGold} gold and advances`);
  w.finishFight(false);
  check(w.hearts === RULES.startHearts - 1, 'a loss costs a heart');
  check(w.isBossRound(), 'third fight of a stage is the boss');
  check(w.buildEnemies().at(-1).isBoss, 'boss round puts a boss in the enemy line');
  check(!w.finishFight(false) && w.isBossRound(), 'losing to a boss means fighting it again');
  check(w.finishFight(true) && w.relicOffer.length === 2, 'beating a boss offers 2 relics');
  w.pickRelic(0);
  check(w.relics.length === 1 && w.stage === 2 && w.round === 1, 'picking a relic starts the next stage');

  // Phoenix Feather revives the first ally to fall.
  const ph = new Run(SEED);
  ph.team = [{ id: 'archer', level: 1, item: '' }];
  const ally = ph.buildTeam();
  const foe = [{ ...ally[0], id: 'goblin', name: 'Goblin', hp: 200, maxHp: 200, atk: 50, cd: 0.5, timer: 0 }];
  const fight = new Battle(ally, foe, true);
  let revived = false;
  while (fight.result === 0) { fight.step(STEP); if (fight.events.some((e) => e.type === 'revive')) revived = true; }
  check(revived && fight.result === -1, 'Phoenix Feather revives once, then the ally can fall');
}

// Every fighter looks at the other side once drawn: allies right, enemies left.
function checkFacing() {
  const ok = (f) => ['left', 'right', 'front'].includes(f);
  const undeclared = [...Object.entries(UNITS), ...Object.entries(ENEMIES), ...BOSSES.map((b) => [b.id, b])]
    .filter(([, d]) => !ok(d.facing)).map(([id]) => id);
  check(undeclared.length === 0, `every sprite declares its facing${undeclared.length ? ` (missing: ${undeclared.join(', ')})` : ''}`);
  const r = new Run(SEED);
  r.team = Object.keys(UNITS).slice(0, RULES.teamMax).map((id) => ({ id, level: 1, item: '' }));
  const allies = [...r.team.map((u) => u.id), ...Object.keys(UNITS)].map((id) => drawnFacing(UNITS[id].facing, true));
  check(r.buildTeam().every((f) => drawnFacing(f.facing, true) !== 'left') && !allies.includes('left'), 'no ally looks away from the enemy');
  const away = [];
  for (let stage = 1; stage <= RULES.stages; stage++) {
    for (let round = 1; round <= RULES.roundsPerStage; round++) {
      r.stage = stage; r.round = round; r.nextEnemies = r.scoutEnemies();
      for (const f of r.buildEnemies()) if (drawnFacing(f.facing, false) === 'right') away.push(f.id);
    }
  }
  for (const id of Object.keys(ENEMIES)) if (drawnFacing(ENEMIES[id].facing, false) === 'right') away.push(id);
  check(away.length === 0, `no enemy or boss looks away from your warband${away.length ? ` (${[...new Set(away)].join(', ')})` : ''}`);
  // The facing values are only as good as the eye check behind them: a swapped sprite must be looked at again.
  const reviewed = JSON.parse(fs.readFileSync('tests/facing_reviewed.json', 'utf8'));
  const stale = [...Object.keys(UNITS), ...Object.keys(ENEMIES), ...BOSSES.map((b) => b.id)].filter((id) => {
    const sha = crypto.createHash('sha1').update(fs.readFileSync(`game/assets/sprites/${id}.png`)).digest('hex').slice(0, 12);
    return reviewed[id] !== sha;
  });
  check(stale.length === 0, `facing was checked by eye for every current sprite${stale.length ? ` (look again at: ${stale.join(', ')}, then update tests/facing_reviewed.json)` : ''}`);
}

// Plays one whole run with the bot. Battles run at 60 steps per second like the game.
function playRun(seed, bot) {
  const run = new Run(seed);
  let battles = 0;
  let battleTime = 0;
  let maxTeam = 0;
  let phase = 'starter';
  for (let guard = 0; guard < 5000 && !run.over; guard++) {
    if (phase === 'battle') {
      const fight = new Battle(run.buildTeam(), run.buildEnemies(), run.relics.includes('relic_feather'));
      while (fight.result === 0) fight.step(STEP);
      battles += 1;
      battleTime += fight.elapsed;
      phase = run.finishFight(fight.result === 1) ? 'relic' : 'shop';
      continue;
    }
    const act = bot.decide(run, phase);
    if (act.type === 'starter') { run.pickStarter(act.index); phase = 'shop'; }
    else if (act.type === 'relic') { run.pickRelic(act.index); phase = 'shop'; }
    else if (act.type === 'buy') run.buy(act.index);
    else if (act.type === 'equip') run.equip(act.index);
    else if (act.type === 'reroll') run.reroll();
    else if (act.type === 'swap') run.swap(act.a, act.b);
    else if (act.type === 'fight') phase = 'battle';
    maxTeam = Math.max(maxTeam, run.team.length);
  }
  return { run, battles, battleTime, maxTeam };
}

function botPlaysARun() {
  const bot = new Bot();
  const { run, battles, battleTime, maxTeam } = playRun(SEED, bot);
  console.log(`bot: battles=${battles} wins=${run.wins} stage=${run.stage} victory=${run.victory} gold=${run.gold} relics=${run.relics.join(',')} bought=${bot.bought} equipped=${bot.equipped} team=${run.team.map((u) => `${u.id}${u.level}${u.item ? `+${u.item}` : ''}`).join(' ')}`);
  check(run.over, 'the run ends');
  check(run.wins >= MIN_WINS, `bot wins at least ${MIN_WINS} fights (got ${run.wins})`);
  check(bot.bought >= 3 && maxTeam >= 3, 'bot builds a team of 3+ in the shop');
  check(bot.equipped >= 1, 'bot equips an item');
  check(bot.relicsPicked >= 1 && run.relics.length === bot.relicsPicked, 'boss wins give relics');
  const avg = battleTime / Math.max(1, battles);
  check(avg > 3 && avg < TIME_LIMIT, `fights last 3-30 s on average (${avg.toFixed(1)} s)`);
}

function idlePlayerLoses() {
  const { run } = playRun(SEED, new Bot({ shopping: false }));
  check(run.over && !run.victory && run.hearts <= 0, `idle player loses the run (${run.wins} wins)`);
}

// Balance report over many seeds. Not a pass/fail check except for sanity bounds.
function balance(n = 200) {
  let victories = 0; let wins = 0; let stage3 = 0;
  for (let s = 1; s <= n; s++) {
    const { run } = playRun(s * 7919, new Bot());
    if (run.victory) victories += 1;
    if (run.stage === 3) stage3 += 1;
    wins += run.wins;
  }
  console.log(`balance: ${n} bot runs, victory ${Math.round((victories / n) * 100)}%, reached stage 3 ${Math.round((stage3 / n) * 100)}%, avg wins ${(wins / n).toFixed(1)}`);
  check(victories > 0 && victories < n, 'the bot can win a run, but not every run');
}

checkRules();
checkFacing();
botPlaysARun();
idlePlayerLoses();
balance();
if (failures.length) { console.log(`PLAYTEST FAIL (${failures.length})`); process.exit(1); }
console.log('PLAYTEST PASS');
