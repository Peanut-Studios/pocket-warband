// Wires the rules (Run, Battle), the canvas (Scene) and the page (ui.js) together.
import { UNITS, ITEMS, RELICS, BOSSES, ENEMIES, RULES, TAGS, TAG_INFO } from './data.js';
import { Run } from './run.js';
import { Battle } from './battle.js';
import { Scene, loadSprites, W, H } from './scene.js';
import * as ui from './ui.js';

const { $ } = ui;
const STEP = 1 / 60;
const params = new URLSearchParams(location.search);
const BEST_KEY = 'pocket-warband.best';

const game = {
  phase: 'title', // title | starter | shop | battle | result | relic | over
  run: null,
  battle: null,
  selected: -1,
  speed: 1,
  history: {}, // fight number -> 'won' | 'lost'
  dealt: true,
  resultTimer: 0,
};

function bestScore() { return Number(localStorage.getItem(BEST_KEY) || 0); }

function fightNumber() { return (game.run.stage - 1) * RULES.roundsPerStage + game.run.round; }

function render() {
  ui.renderTop(game);
  ui.renderTeam(game);
  ui.renderShop(game);
  ui.renderSynergies(game);
  ui.renderScout(game);
  $('speedBox').classList.toggle('on', game.phase === 'battle');
  scene.selected = game.phase === 'shop' ? game.selected : -1;
}

function showPreview() {
  scene.setTheme(game.run.stage - 1);
  game.preview = game.run.buildEnemies();
  scene.setLineup(game.run.buildTeam(), game.preview);
}

// The boss on screen (shop preview or fight), for the DOM boss bar.
function currentBoss() {
  if (game.battle && ['battle', 'ending', 'result', 'wait', 'relic', 'over'].includes(game.phase)) {
    return game.battle.enemy.find((f) => f.isBoss) || null;
  }
  if (game.phase === 'shop' || game.phase === 'title') {
    const fromScene = typeof scene.boss === 'function' ? scene.boss() : null;
    const f = fromScene && fromScene.f && fromScene.f.maxHp ? fromScene.f : fromScene;
    return (f && f.isBoss ? f : null) || (game.preview || []).find((e) => e.isBoss) || null;
  }
  return null;
}

function sparkle(index, kind) {
  if (typeof scene.sparkle === 'function' && index >= 0) scene.sparkle(index, kind);
}

function newRun() {
  const seed = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 1e9);
  game.run = new Run(seed);
  game.history = {};
  game.selected = -1;
  game.phase = 'starter';
  log('');
  ui.modal(ui.starterHtml(game.run.starterOffer));
  render();
}

function pickStarter(i) {
  game.run.pickStarter(i);
  game.phase = 'shop';
  game.dealt = true;
  ui.closeModal();
  showPreview();
  render();
  ui.toast(`${UNITS[game.run.team[0].id].name} leads your warband.`, 'gold');
}

function buy(i) {
  const r = game.run;
  const o = r.shop[i];
  if (game.phase !== 'shop') return;
  const before = TAGS.map((t) => r.tagTier(t));
  if (!r.buy(i)) return;
  let spark = null;
  TAGS.forEach((t, k) => {
    const tier = r.tagTier(t);
    if (tier <= before[k]) return;
    if (tier === 2) ui.banner(TAG_INFO[t].big.split(':')[0], `huge k-tag-${t}`, `${t} big bonus:${TAG_INFO[t].big.split(':')[1]}`);
    else ui.toast(`<b>${t} synergy!</b> ${TAG_INFO[t].bonus}`, 'gold');
  });
  if (o.kind === 'unit') {
    const at = r.findUnit(o.id);
    const u = r.team[at];
    ui.toast(u.level > 1 ? `${UNITS[o.id].name} levels up to ${'★'.repeat(u.level)}` : `${UNITS[o.id].name} joins the warband`, 'good');
    spark = [at, u.level > 1 ? 'level' : 'join'];
  } else {
    ui.toast(`${ITEMS[o.id].name} is in your bag. Click a unit to equip it.`, 'gold');
    game.selected = -1;
  }
  showPreview();
  if (spark) sparkle(spark[0], spark[1]);
  render();
}

function reroll() {
  if (game.phase !== 'shop' || !game.run.reroll()) return;
  game.dealt = true;
  render();
}

function clickSlot(i) {
  const r = game.run;
  if (game.phase !== 'shop' || i >= r.team.length) return;
  let equipped = false;
  if (r.bag) {
    const name = ITEMS[r.bag].name;
    r.equip(i);
    equipped = true;
    ui.toast(`${UNITS[r.team[i].id].name} equips the ${name}`, 'good');
  } else if (game.selected < 0) {
    game.selected = i;
  } else {
    if (game.selected !== i) r.swap(game.selected, i);
    game.selected = -1;
  }
  showPreview();
  if (equipped) sparkle(i, 'equip');
  render();
}

function startFight() {
  const r = game.run;
  if (game.phase !== 'shop' || !r.team.length) return;
  game.phase = 'battle';
  game.selected = -1;
  const allies = r.buildTeam();
  const enemies = r.buildEnemies();
  game.battle = new Battle(allies, enemies, r.relics.includes('relic_feather'));
  scene.setLineup(allies, enemies, { intro: true });
  ui.clearWarn();
  const bossDef = r.isBossRound() ? BOSSES[r.stage - 1] : null;
  if (bossDef) {
    ui.bossIntro(bossDef.id, r.stage);
    ui.shake('stageWrap', 'shake');
  } else {
    ui.banner('FIGHT!', '', `Stage ${r.stage} · fight ${r.round}`);
  }
  log(bossDef ? `<span class="bad">${bossDef.name}</span> blocks the road!` : 'Steel meets steel...');
  render();
}

function log(html) { $('log').innerHTML = html; }

function describe(events) {
  const b = game.battle;
  const name = (ref) => {
    const f = (ref.ally ? b.ally : b.enemy)[ref.index];
    return f ? f.name : '?';
  };
  for (const e of events) {
    if (e.type === 'death') log(e.to.ally ? `<span class="bad">${name(e.to)} falls!</span>` : `<span class="good">${name(e.to)} is defeated!</span>`);
    else if (e.type === 'revive') log(`<span class="gold">The Phoenix Feather revives ${name(e.to)}!</span>`);
    else if (e.type === 'quake') log(`<span class="bad">${name(e.from)} slams the ground!</span>`);
    else if (e.type === 'phase') {
      const f = b.enemy[e.to.index];
      const sp = f && f.special;
      ui.banner('ENRAGED!', `huge enrage ${sp ? `k-${sp.kind}` : ''}`, sp ? sp.text : 'It attacks faster!');
      ui.shake('stageWrap', 'shake');
      log(`<span class="bad">${name(e.to)} is ENRAGED!</span> Phase 2: it attacks faster.`);
    } else if (e.type === 'charge') {
      ui.warn(e.name, e.kind, Math.max(0.6, (e.time || 1) / game.speed));
      log(`<span class="bad">${name(e.from)} gathers power...</span> <span class="gold">${e.name}</span> incoming!`);
    } else if (e.type === 'special') {
      ui.clearWarn();
      ui.banner(`${e.name}!`, `huge k-${e.kind}`, 'It hits your whole warband');
      ui.shake('stagePanel', 'bigshake');
      log(`<span class="bad">${e.name}!</span> ${name(e.from)} hits your whole warband.`);
    }
  }
}

function finishBattle() {
  const r = game.run;
  const won = game.battle.result === 1;
  const gold = won ? r.winGold() : RULES.lossGold;
  const wasBoss = r.isBossRound();
  game.history[fightNumber()] = won ? 'won' : 'lost';
  const timedOut = !won && game.battle.ally.some((f) => f.hp > 0);
  ui.clearWarn();
  if (won && typeof scene.coinShower === 'function') scene.coinShower(wasBoss ? 60 : 24);
  ui.banner(won ? 'VICTORY' : 'DEFEAT', won ? 'win' : 'lose', won ? `+${gold} gold` : `${timedOut ? 'Out of time. ' : ''}-1 heart · +${gold} gold`);
  log(won ? `<span class="good">Victory!</span> <span class="gold">+${gold} gold</span>` : `<span class="bad">Defeat.</span> You lose a heart.`);
  const bossName = BOSSES[r.stage - 1].name;
  const needsRelic = r.finishFight(won);
  game.phase = 'result';
  game.resultTimer = 1.6;
  game.after = () => {
    if (r.over) {
      const best = Math.max(bestScore(), r.wins);
      const newBest = r.wins > bestScore();
      localStorage.setItem(BEST_KEY, String(best));
      game.phase = 'over';
      ui.modal(ui.overHtml(r, best, newBest));
    } else if (needsRelic) {
      game.phase = 'relic';
      ui.modal(ui.relicHtml(r.relicOffer, bossName));
    } else {
      toShop(wasBoss && !won ? `The ${bossName} still blocks the road.` : '');
    }
    render();
  };
  render();
}

function toShop(msg) {
  game.phase = 'shop';
  game.dealt = true;
  showPreview();
  if (msg) ui.toast(msg, 'bad');
  log(game.run.isBossRound() ? `<span class="bad">Boss ahead:</span> ${BOSSES[game.run.stage - 1].name}. Prepare well.` : 'The shop restocks. Spend your gold.');
}

function pickRelic(i) {
  const id = game.run.relicOffer[i];
  game.run.pickRelic(i);
  ui.closeModal();
  ui.toast(`<b>${RELICS[id].name}</b>: ${RELICS[id].text}`, 'gold');
  toShop('');
  render();
  ui.banner(`STAGE ${game.run.stage}`, '', $('stageName').textContent.split(' · ')[1]);
}

function skip() {
  if (game.phase === 'battle') {
    while (game.battle.result === 0) game.battle.step(STEP);
    scene.setLineup(game.battle.ally.filter((f) => f.hp > 0), game.battle.enemy.filter((f) => f.hp > 0));
    finishBattle();
  } else if (game.phase === 'ending') {
    finishBattle();
  } else if (game.phase === 'result') {
    game.resultTimer = 0;
  }
}

function toggleSpeed() {
  game.speed = game.speed === 1 ? 2 : game.speed === 2 ? 4 : 1;
  $('speedBtn').textContent = `${game.speed}x`;
}

// ---------- loop ----------
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game.phase === 'battle') {
    acc += dt * game.speed;
    while (acc >= STEP && game.phase === 'battle') {
      acc -= STEP;
      game.battle.step(STEP);
      scene.handle(game.battle.events);
      describe(game.battle.events);
      if (game.battle.result !== 0) { game.endDelay = 0.9; game.phase = 'ending'; }
    }
  } else if (game.phase === 'ending') {
    game.endDelay -= dt;
    if (game.endDelay <= 0) finishBattle();
  } else if (game.phase === 'result') {
    game.resultTimer -= dt;
    if (game.resultTimer <= 0) { game.phase = 'wait'; game.after(); }
  }
  scene.update(dt * (game.phase === 'battle' ? Math.min(game.speed, 2) : 1));
  scene.draw();
  ui.renderBossBar(currentBoss(), dt);
  ui.tickWarn(dt);
  requestAnimationFrame(frame);
}

// ---------- input ----------
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-buy],[data-slot],[data-starter],[data-relic],[data-act]');
  if (!t) return;
  if (t.dataset.buy !== undefined) buy(Number(t.dataset.buy));
  else if (t.dataset.slot !== undefined) clickSlot(Number(t.dataset.slot));
  else if (t.dataset.starter !== undefined) pickStarter(Number(t.dataset.starter));
  else if (t.dataset.relic !== undefined) pickRelic(Number(t.dataset.relic));
  else if (t.dataset.act === 'new') newRun();
});
$('rerollBtn').addEventListener('click', reroll);
$('fightBtn').addEventListener('click', startFight);
$('speedBtn').addEventListener('click', toggleSpeed);
$('skipBtn').addEventListener('click', skip);
document.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (game.phase === 'shop') startFight(); else skip();
  } else if (ev.code === 'KeyR') reroll();
  else if (ev.code === 'Escape') { game.selected = -1; render(); }
});

// Tooltips: any element with data-tip, plus fighters on the canvas.
const tip = $('tip');
function showTip(html, x, y) {
  tip.innerHTML = html;
  tip.classList.add('on');
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - r.width - 8, x + 14)}px`;
  tip.style.top = `${Math.min(window.innerHeight - r.height - 8, y + 16)}px`;
}
document.addEventListener('mousemove', (ev) => {
  const el = ev.target.closest('[data-tip]');
  if (el) { showTip(el.dataset.tip, ev.clientX, ev.clientY); return; }
  if (ev.target.id === 'scene' || ev.target.closest('#stageWrap')) {
    const rect = $('scene').getBoundingClientRect();
    const a = scene.hit(((ev.clientX - rect.left) / rect.width) * W, ((ev.clientY - rect.top) / rect.height) * H);
    if (a) {
      const f = a.f;
      const title = a.ally ? UNITS[f.id].name : (BOSSES.find((b) => b.id === f.id) || ENEMIES[f.id]).name;
      showTip(`<h4>${title}${f.level > 1 ? ` ${'★'.repeat(f.level)}` : ''}</h4>${f.hp} / ${f.maxHp} HP · ${f.atk} ATK · ${(1 / f.cd).toFixed(1)}/s${f.armor ? ` · ${f.armor} armor` : ''}`, ev.clientX, ev.clientY);
      return;
    }
  }
  tip.classList.remove('on');
});

// Whole-number scale for the canvas so pixels stay square.
function fit() {
  const wide = window.innerWidth > 1060;
  const avail = wide ? window.innerWidth - 32 - 14 - 420 : window.innerWidth - 40;
  const availH = window.innerHeight - 70 - 200;
  const s = Math.max(1, Math.min(4, Math.floor(avail / W), Math.max(2, Math.floor(availH / H))));
  $('stageWrap').style.setProperty('--s', s);
  document.documentElement.style.setProperty('--s', s);
  scene.scale = s;
}

// ---------- boot ----------
const ids = [...Object.keys(UNITS), ...Object.keys(ENEMIES), ...BOSSES.map((b) => b.id), ...Object.keys(ITEMS), ...Object.keys(RELICS), 'tree', 'tree_alt', 'grass', 'coin', 'heart'];
const sprites = await loadSprites(ids);
await document.fonts.ready;
const scene = new Scene($('scene'), sprites, $('floaters'));
fit();
window.addEventListener('resize', fit);

// The title screen shows a random warband idling on the road.
game.run = new Run(Math.floor(Math.random() * 1e9));
game.run.pickStarter(0);
for (const id of ['archer', 'wolf']) game.run.team.push({ id, level: 1, item: '' });
showPreview();
render();
ui.modal(ui.titleHtml(bestScore()));
requestAnimationFrame(frame);

// Hooks for the browser smoke test (tests/smoke.cjs).
window.__pw = {
  game,
  newRun, pickStarter, buy, reroll, clickSlot, startFight, skip, pickRelic,
  fastForward() { if (game.phase === 'battle') skip(); if (game.phase === 'result') { game.phase = 'wait'; game.after(); } },
};
document.body.dataset.ready = '1';
