// Automated playtest. Run: node tests/playtest.mjs
// Rule checks on Run, then the bot plays whole runs with real battles.
// Exit code 0 = pass, 1 = fail. Update the bot when the mechanic changes;
// never delete checks to make it pass.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { UNITS, ENEMIES, BOSSES, RULES, PHASE2, TAGS, TIERS, ABILITY_TEXT, drawnFacing } from '../game/js/data.js';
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

  // Every tag has enough units to reach its big bonus.
  for (const t of TAGS) {
    const n = Object.values(UNITS).filter((u) => u.tag === t).length;
    check(n >= TIERS[1], `${t} has ${n} units, enough for the ${TIERS[1]}-unit big bonus`);
  }
  for (const [id, u] of Object.entries(UNITS)) if (u.ability) check(!!ABILITY_TEXT[u.ability], `${id}'s ability is explained`);

  // Tag synergy: 2 Knights get +1 armor, 4 get the Shield Wall (+3 armor, +8 HP).
  const k = new Run(SEED);
  k.team = [{ id: 'squire', level: 1, item: '' }];
  const armor1 = k.buildTeam()[0].armor;
  k.team.push({ id: 'bulwark', level: 1, item: '' });
  const armor2 = k.buildTeam()[0].armor;
  k.team.push({ id: 'vanguard', level: 1, item: '' });
  const armor3 = k.buildTeam()[0].armor;
  k.team.push({ id: 'halberd', level: 1, item: '' });
  const four = k.buildTeam()[0];
  check(armor2 === armor1 + 1 && armor3 === armor2 && four.armor === armor1 + 3 && four.maxHp === UNITS.squire.hp + 8,
    `Knight synergy armor ${armor1}/${armor2}/${armor3}/${four.armor}, Shield Wall HP ${four.maxHp}`);
  const m = new Run(SEED);
  m.team = [{ id: 'pyro', level: 1, item: '' }, { id: 'witch', level: 1, item: '' }];
  check(m.buildTeam()[0].atk === UNITS.pyro.atk + 1, 'Mage synergy +1 attack');
  m.team.push({ id: 'frost', level: 1, item: '' }, { id: 'hexer', level: 1, item: '' });
  const arc = m.buildTeam();
  check(arc[0].atk === UNITS.pyro.atk + 3 && arc.every((f) => f.arcana), 'Arcana: 4 Mages get +3 attack and all splash');
  const rg = new Run(SEED);
  rg.team = ['archer', 'scout', 'nightbow', 'arbalist'].map((id) => ({ id, level: 1, item: '' }));
  const vol = rg.buildTeam();
  check(vol.every((f) => f.volley) && Math.abs(vol[0].cd - UNITS.archer.cd * 0.55) < 1e-9, 'Volley: 4 Rangers are 45% faster and crit every 3rd shot');
  const bs = new Run(SEED);
  bs.team = ['wolf', 'boar', 'direwolf', 'stalker'].map((id) => ({ id, level: 1, item: '' }));
  check(bs.buildTeam().every((f) => f.lifesteal === 2) && bs.buildTeam()[0].maxHp === UNITS.wolf.hp + 10, 'Bloodlust: 4 Beasts get +10 HP and heal 2 per hit');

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
  rel.team = ['squire', 'bulwark', 'vanguard'].map((id) => ({ id, level: 1, item: '' }));
  check(rel.tagTier('Knight') === 2, 'Twin Crown lets 3 Knights reach the Shield Wall');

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
  const foe = [{ ...ally[0], id: 'brute', name: 'Gorehorn', hp: 200, maxHp: 200, atk: 50, cd: 0.5, timer: 0 }];
  const fight = new Battle(ally, foe, true);
  let revived = false;
  while (fight.result === 0) { fight.step(STEP); if (fight.events.some((e) => e.type === 'revive')) revived = true; }
  check(revived && fight.result === -1, 'Phoenix Feather revives once, then the ally can fall');
}

// The new abilities do what their text says, in a real Battle.
function duel(id, foes, steps = 1, setup = null) {
  const r = new Run(SEED);
  r.team = [{ id, level: 1, item: '' }];
  const ally = r.buildTeam();
  if (setup) setup(ally[0]);
  const enemy = foes.map((f, i) => ({ ...ally[0], ...f, id: `dummy${i}`, name: 'Dummy', maxHp: f.hp, ability: '', ranged: '', special: null, isBoss: false, timer: 99, cd: 99, lifesteal: 0, volley: false, arcana: false, frosted: false }));
  const b = new Battle(ally, enemy);
  ally[0].timer = 0;
  const events = [];
  for (let i = 0; i < steps; i++) { b.step(STEP); events.push(...b.events); ally[0].timer = Math.min(ally[0].timer, 0); }
  return { ally: ally[0], enemy, events };
}

function checkAbilities() {
  const dmg = (ev, idx) => ev.filter((e) => e.type === 'damage' && e.to.index === idx && !e.to.ally).reduce((s, e) => s + e.amount, 0);
  const ch = duel('vanguard', [{ hp: 100, armor: 0, atk: 1 }]);
  check(dmg(ch.events, 0) === UNITS.vanguard.atk * 3 && ch.events.some((e) => e.type === 'proc' && e.text === 'CHARGE!'), 'Vanguard: the first hit deals triple damage');
  const cl = duel('halberd', [{ hp: 100, armor: 0, atk: 1 }, { hp: 100, armor: 0, atk: 1 }]);
  check(dmg(cl.events, 0) === UNITS.halberd.atk && dmg(cl.events, 1) === UNITS.halberd.atk, 'Halberdier: cleave hits the two front enemies');
  const cr = duel('nightbow', [{ hp: 100, armor: 0, atk: 1 }], 3);
  const hits = cr.events.filter((e) => e.type === 'damage').map((e) => e.amount);
  check(hits.length === 3 && hits[2] === hits[0] * 2 && cr.events.some((e) => e.crit), `Nightbow: every 3rd shot is a crit (${hits.join(',')})`);
  const pc = duel('arbalist', [{ hp: 100, armor: 3, atk: 1 }, { hp: 100, armor: 3, atk: 1 }]);
  check(dmg(pc.events, 0) === UNITS.arbalist.atk && dmg(pc.events, 1) === UNITS.arbalist.atk, 'Arbalist: bolts ignore armor and pierce to the enemy behind');
  const fr = duel('direwolf', [{ hp: 999, armor: 0, atk: 1 }], 8);
  check(fr.ally.frenzy === 6 && Math.abs(fr.ally.cd - UNITS.direwolf.cd * 0.9 ** 6) < 1e-9, 'Dire Wolf: frenzy speeds it up 6 times, then stops');
  const po = duel('stalker', [{ hp: 100, armor: 0, atk: 1 }, { hp: 5, armor: 0, atk: 1 }]);
  check(dmg(po.events, 1) > 0 && dmg(po.events, 0) === 0, 'Stalker: pounces on the weakest enemy');
  const fz = duel('frost', [{ hp: 100, armor: 0, atk: 1 }], 2);
  check(fz.enemy[0].frosted && Math.abs(fz.enemy[0].cd - 99 * 1.3) < 1e-9, 'Frost Sage: slows a hit enemy once');
  const cu = duel('hexer', [{ hp: 100, armor: 0, atk: 2 }], 3);
  check(cu.enemy[0].atk === 1, 'Hexer: curse lowers attack, never below 1');
}

// Every fighter looks at the other side once drawn: allies right, enemies left.
function checkFacing() {
  const ok = (f) => ['left', 'right', 'front'].includes(f);
  // Strict: side views only. A front-facing sprite never reads as facing the enemy.
  const notSide = [...Object.entries(UNITS), ...Object.entries(ENEMIES), ...BOSSES.map((b) => [b.id, b])]
    .filter(([, d]) => d.facing !== 'left' && d.facing !== 'right').map(([id]) => id);
  check(notSide.length === 0, `every unit, enemy and boss is a side view ('left' or 'right')${notSide.length ? ` (not: ${notSide.join(', ')})` : ''}`);
  const allyWrong = Object.keys(UNITS).filter((id) => drawnFacing(UNITS[id].facing, true) !== 'right');
  check(allyWrong.length === 0, `every ally is drawn looking right, at the enemy${allyWrong.length ? ` (not: ${allyWrong.join(', ')})` : ''}`);
  const foeWrong = [...Object.entries(ENEMIES), ...BOSSES.map((b) => [b.id, b])]
    .filter(([, d]) => drawnFacing(d.facing, false) !== 'left').map(([id]) => id);
  check(foeWrong.length === 0, `every enemy and boss is drawn looking left, at your warband${foeWrong.length ? ` (not: ${foeWrong.join(', ')})` : ''}`);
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

// A strong late-game warband, used to fight each boss.
const STRONG_TEAM = [
  { id: 'bulwark', level: 3, item: 'item_shield' },
  { id: 'squire', level: 3, item: 'item_sword' },
  { id: 'wolf', level: 3, item: 'item_collar' },
  { id: 'archer', level: 3, item: 'item_bow' },
  { id: 'witch', level: 3, item: 'item_staff' },
];

// Fights one stage's boss (with its minions) and checks the phase-2 rules on every step.
// hpMult makes the boss tankier so the fight runs long enough to see specials.
function bossFight(stage, team, hpMult = 1, allyHpMult = 1, startFrac = 1) {
  const r = new Run(SEED);
  r.team = team.map((u) => ({ ...u }));
  r.stage = stage; r.round = RULES.roundsPerStage; r.nextEnemies = r.scoutEnemies();
  const allies = r.buildTeam();
  for (const f of allies) { f.maxHp *= allyHpMult; f.hp = f.maxHp; }
  const enemies = r.buildEnemies();
  const bossIdx = enemies.findIndex((f) => f.isBoss);
  const boss = enemies[bossIdx];
  boss.maxHp = Math.round(boss.maxHp * hpMult); boss.hp = Math.round(boss.maxHp * startFrac);
  const fight = new Battle(allies, enemies, false);
  const cd1 = boss.cd;
  const out = { name: boss.name, phases: 0, phaseOk: true, cdOk: true, earlyPhase: false, specials: 0, charges: 0,
    unannounced: 0, missed: 0, specialInPhase1: 0, quakeInPhase1: 0, result: 0 };
  let charged = false;
  const isBoss = (ref) => ref && !ref.ally && ref.index === bossIdx;
  while (fight.result === 0) {
    const alive = new Set(allies.map((f, i) => (f.hp > 0 ? i : -1)).filter((i) => i >= 0));
    const phaseBefore = boss.phase;
    fight.step(STEP);
    const ev = fight.events;
    for (let k = 0; k < ev.length; k++) {
      const e = ev[k];
      if (e.type === 'death' && e.to.ally) alive.delete(e.to.index);
      if (e.type === 'phase' && isBoss(e.to)) {
        out.phases += 1;
        if (boss.hp > boss.maxHp * PHASE2.at) out.phaseOk = false;
        if (Math.abs(boss.cd - cd1 * PHASE2.cdMult) > 1e-9) out.cdOk = false;
      }
      if (e.type === 'quake' && isBoss(e.from) && phaseBefore === 1 && out.phases === 0) out.quakeInPhase1 += 1;
      if (e.type === 'charge' && isBoss(e.from)) { out.charges += 1; charged = true; }
      if (e.type === 'special' && isBoss(e.from)) {
        out.specials += 1;
        if (out.phases === 0) out.specialInPhase1 += 1;
        if (!charged) out.unannounced += 1;
        charged = false;
        const expected = new Set(alive);
        const hitSet = new Set();
        for (let j = k + 1; j < ev.length && ['damage', 'death', 'revive', 'phase'].includes(ev[j].type); j++) {
          if (ev[j].type === 'damage' && isBoss(ev[j].from) && ev[j].to.ally) hitSet.add(ev[j].to.index);
        }
        for (const i of expected) if (!hitSet.has(i)) out.missed += 1;
      }
    }
    // Still in phase 1 and alive: HP must be above the threshold.
    if (boss.phase === 1 && boss.hp > 0 && boss.hp <= boss.maxHp * PHASE2.at) out.earlyPhase = true;
  }
  out.result = fight.result;
  return out;
}

function checkBosses() {
  for (let stage = 1; stage <= RULES.stages; stage++) {
    // A real fight with real stats, then a long one (boss x8 HP starting just above half,
    // allies x10 HP) so the boss enrages early and fires several specials.
    for (const hpMult of [1, 8]) {
      const b = bossFight(stage, STRONG_TEAM, hpMult, hpMult > 1 ? 10 : 1, hpMult > 1 ? 0.55 : 1);
      const tag = `${b.name}${hpMult > 1 ? ' (long fight)' : ''}`;
      console.log(`boss: ${tag} result=${b.result} phase2=${b.phases} charges=${b.charges} specials=${b.specials} quakes(p1)=${b.quakeInPhase1}`);
      check(b.phases === 1 && b.phaseOk && !b.earlyPhase, `${tag} enters phase 2 exactly once, only at or below half HP`);
      check(b.cdOk, `${tag} attacks faster in phase 2 (interval x${PHASE2.cdMult})`);
      check(b.specialInPhase1 === 0, `${tag} never uses its special in phase 1`);
      check(b.unannounced === 0, `${tag}: every special is telegraphed by a charge first`);
      check(b.missed === 0, `${tag}: every special hits every ally alive when it fires`);
      if (hpMult > 1) check(b.specials >= 2, `${tag} fires its special at least twice in a long fight (${b.specials})`);
    }
  }
  // The Tusker's quake is its phase-1 attack.
  const tusker = bossFight(1, STRONG_TEAM.slice(0, 2).map((u) => ({ ...u, level: 1, item: '' })), 2);
  check(tusker.quakeInPhase1 >= 1, `Mossback Tusker quakes in phase 1 (${tusker.quakeInPhase1})`);
}

// Plays one whole run with the bot. Battles run at 60 steps per second like the game.
function playRun(seed, bot, stats = null) {
  const run = new Run(seed);
  let battles = 0;
  let battleTime = 0;
  let maxTeam = 0;
  let phase = 'starter';
  for (let guard = 0; guard < 5000 && !run.over; guard++) {
    if (phase === 'battle') {
      const fight = new Battle(run.buildTeam(), run.buildEnemies(), run.relics.includes('relic_feather'));
      let sawPhase = false; let sawSpecial = false;
      while (fight.result === 0) {
        fight.step(STEP);
        for (const e of fight.events) { if (e.type === 'phase') sawPhase = true; if (e.type === 'special') sawSpecial = true; }
      }
      if (stats && run.isBossRound()) {
        stats.bossFights += 1;
        if (sawPhase) stats.phase2 += 1;
        if (sawSpecial) stats.special += 1;
        if (fight.result === 1) stats.bossWins += 1;
      }
      if (stats) { stats.fights += 1; stats.time += fight.elapsed; }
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

// Balance over many seeded runs. The bounds are real checks: retune data.js when they fail.
function balance(n = 200) {
  let victories = 0; let wins = 0; let stage3 = 0;
  const stats = { bossFights: 0, phase2: 0, special: 0, bossWins: 0, fights: 0, time: 0 };
  for (let s = 1; s <= n; s++) {
    const { run } = playRun(s * 7919, new Bot(), stats);
    if (run.victory) victories += 1;
    if (run.stage === 3) stage3 += 1;
    wins += run.wins;
  }
  const pct = (a, b) => Math.round((a / Math.max(1, b)) * 100);
  const victory = pct(victories, n); const reached = pct(stage3, n);
  const avg = stats.time / Math.max(1, stats.fights);
  console.log(`balance: ${n} bot runs, victory ${victory}%, reached stage 3 ${reached}%, avg wins ${(wins / n).toFixed(1)}, avg fight ${avg.toFixed(1)} s`);
  console.log(`bosses: ${stats.bossFights} boss fights, phase 2 in ${pct(stats.phase2, stats.bossFights)}%, a special in ${pct(stats.special, stats.bossFights)}%, boss won by bot ${pct(stats.bossWins, stats.bossFights)}%`);
  check(victories > 0 && victories < n, 'the bot can win a run, but not every run');
  check(victory >= 25 && victory <= 40, `bot victory rate is 25-40% (${victory}%)`);
  check(reached >= 60 && reached <= 80, `bot reaches stage 3 in 60-80% of runs (${reached}%)`);
  check(avg > 3 && avg < TIME_LIMIT, `fights over all runs average 3-30 s (${avg.toFixed(1)} s)`);
  check(pct(stats.phase2, stats.bossFights) >= 60, `most boss fights reach phase 2 (${pct(stats.phase2, stats.bossFights)}%)`);
  check(pct(stats.special, stats.bossFights) >= 50, `most boss fights see at least one special (${pct(stats.special, stats.bossFights)}%)`);
}

checkRules();
checkAbilities();
checkFacing();
checkBosses();
botPlaysARun();
idlePlayerLoses();
balance();
if (failures.length) { console.log(`PLAYTEST FAIL (${failures.length})`); process.exit(1); }
console.log('PLAYTEST PASS');
