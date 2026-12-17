// DOM rendering for everything around the canvas. Reads the game, never changes it.
import { mustFlip, TAGS, TIERS, TAG_INFO, ABILITY_NAME, UNITS, ITEMS, RELICS, BOSSES, ENEMIES, RULES, ABILITY_TEXT, STAGE_THEMES, effectText } from './data.js';

export const $ = (id) => document.getElementById(id);
const spr = (id, cls = 'px') => `<img src="assets/sprites/${id}.png" class="${cls}" alt="">`;
// A player unit, mirrored where needed so it looks right, like on the battlefield.
const uspr = (id, cls = 'px') => spr(id, `${cls}${mustFlip(UNITS[id].facing, true) ? ' flip' : ''}`);
export const esc = (h) => h.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const coin = '<img src="assets/sprites/coin.png" class="px coin-s" alt="">';

export function unitStats(f) {
  const speed = (1 / f.cd).toFixed(1);
  return `<b>${f.maxHp}</b> HP · <b>${f.atk}</b> ATK · ${speed}/s${f.armor ? ` · <b>${f.armor}</b> armor` : ''}`;
}

export function unitTip(id, f) {
  const d = UNITS[id];
  const ab = d.ability ? `<br>${ABILITY_TEXT[d.ability]}` : '';
  const stats = f ? `<br>${unitStats(f)}` : `<br>${d.hp} HP · ${d.atk} ATK · ${(1 / d.cd).toFixed(1)}/s`;
  return `<h4>${d.name}</h4><span class="tag-${d.tag}">${d.tag}</span> (${TIERS[0]}): ${TAG_INFO[d.tag].bonus}.<br><span class="tag-${d.tag}">${d.tag}</span> (${TIERS[1]}): ${TAG_INFO[d.tag].big}.${stats}${ab}`;
}

export function itemTip(id) {
  const it = ITEMS[id];
  return `<h4>${it.name}</h4>Any unit: ${effectText(it.base)}.<br>On a <span class="tag-${it.tag}">${it.tag}</span>: <em>${effectText(it.fav)}</em>.`;
}

export function relicTip(id) { return `<h4>${RELICS[id].name}</h4>${RELICS[id].text}`; }

export function enemyName(id) {
  const b = BOSSES.find((x) => x.id === id);
  return b ? b.name : ENEMIES[id].name;
}

export function renderTop(g) {
  const r = g.run;
  const th = STAGE_THEMES[r.stage - 1];
  $('stageName').textContent = `Stage ${r.stage} of ${RULES.stages} · ${th.name}`;
  let pips = '';
  for (let s = 1; s <= RULES.stages; s++) {
    for (let k = 1; k <= RULES.roundsPerStage; k++) {
      const boss = k === RULES.roundsPerStage;
      const n = (s - 1) * RULES.roundsPerStage + k;
      const cur = (r.stage - 1) * RULES.roundsPerStage + r.round;
      const res = g.history[n];
      const cls = res === 'won' ? 'done' : n === cur && !r.over ? 'now' : res === 'lost' ? 'lost' : '';
      pips += `<div class="pip ${boss ? 'boss' : ''} ${cls}" data-tip="${boss ? `<h4>Boss</h4>${BOSSES[s - 1].name}` : `Stage ${s}, fight ${k}`}"></div>`;
    }
    if (s < RULES.stages) pips += '<div class="pip-gap"></div>';
  }
  $('pips').innerHTML = pips;
  setBump('gold', `${r.gold}`);
  let hearts = '';
  for (let i = 0; i < RULES.startHearts; i++) hearts += spr('heart', `px ${i < r.hearts ? '' : 'gone'}`);
  $('hearts').innerHTML = hearts;
  $('wins').textContent = `${r.wins}`;
  $('relics').innerHTML = r.relics.length
    ? r.relics.map((id) => `<span data-tip="${esc(relicTip(id))}">${spr(id)}</span>`).join('')
    : '<span class="none">none yet</span>';
  $('relicChip').dataset.tip = '<h4>Relics</h4>Beat a stage boss to choose one. They boost the whole team.';
}

function setBump(id, text) {
  const el = $(id);
  if (el.textContent !== text) {
    el.textContent = text;
    el.parentElement.classList.remove('bump');
    void el.parentElement.offsetWidth;
    el.parentElement.classList.add('bump');
  }
}

export function renderTeam(g) {
  const r = g.run;
  const built = r.buildTeam();
  const busy = g.phase !== 'shop';
  let html = '';
  for (let i = 0; i < RULES.teamMax; i++) {
    const u = r.team[i];
    if (!u) { html += `<div class="slot empty">${i === 0 ? 'Front' : 'Empty'}</div>`; continue; }
    const d = UNITS[u.id];
    const f = built[i];
    const itm = u.item
      ? `<div class="itm ${ITEMS[u.item].tag === d.tag ? 'fav' : ''}" data-tip="${esc(itemTip(u.item))}">${spr(u.item)}</div>` : '';
    const cls = [g.selected === i ? 'sel' : '', !busy && (r.bag || (g.selected >= 0 && g.selected !== i)) ? 'target' : ''].join(' ');
    html += `<div class="slot ${cls}" data-slot="${i}" data-tip="${esc(unitTip(u.id, f))}">
      <span class="pos">${i === 0 ? 'FRONT' : `#${i + 1}`}</span><span class="lvl">${'★'.repeat(u.level)}</span>
      ${uspr(u.id, 'px spr')}<span class="nm tag-${d.tag}">${d.name}</span>
      <span class="st">♥<i>${f.maxHp}</i> ⚔<i>${f.atk}</i>${f.armor ? ` ⛨<i>${f.armor}</i>` : ''}</span>${itm}</div>`;
  }
  $('team').innerHTML = html;
  $('teamHint').textContent = r.bag ? `Click a unit to give it the ${ITEMS[r.bag].name}.`
    : g.selected >= 0 ? 'Click another unit to swap places, or the same one to cancel.'
      : 'Click two units to swap places. The front unit is hit first.';
}

export function renderShop(g) {
  const r = g.run;
  const busy = g.phase !== 'shop';
  $('shop').innerHTML = r.shop.map((o, i) => {
    const block = r.buyBlock(i);
    const cost = o.kind === 'unit' ? RULES.unitCost : RULES.itemCost;
    let nm; let ds; let tip;
    if (o.kind === 'unit') {
      const d = UNITS[o.id];
      nm = `${d.name} <span class="tagpill tag-${d.tag}">${d.tag.toUpperCase()}</span>`;
      ds = `${d.hp} HP · ${d.atk} ATK · ${(1 / d.cd).toFixed(1)}/s${d.ability ? `<br><em>${ABILITY_NAME[d.ability]}</em>` : ''}`;
      tip = unitTip(o.id);
    } else {
      const it = ITEMS[o.id];
      nm = `${it.name} <span class="tagpill tag-${it.tag}">ITEM</span>`;
      ds = `${effectText(it.base)}<br>On <span class="tag-${it.tag}">${it.tag}</span>: <em>${effectText(it.fav)}</em>`;
      tip = itemTip(o.id);
    }
    const owned = o.kind === 'unit' && !o.sold && r.findUnit(o.id) >= 0 && block !== 'Max level';
    const label = o.sold ? 'SOLD' : block && block !== 'Need gold' ? block.toUpperCase() : `BUY ${coin}${cost}`;
    return `<div class="offer ${o.sold ? 'sold' : ''} ${owned ? 'owned' : ''} ${g.dealt ? 'new' : ''}" style="animation-delay:${i * 50}ms" data-tip="${esc(tip)}">
      <div class="art">${o.kind === 'unit' ? uspr(o.id) : spr(o.id)}</div><div><div class="nm">${nm}</div><div class="ds">${ds}</div></div>
      <button class="btn small ${block ? '' : 'good'} buy" data-buy="${i}" ${block || busy ? 'disabled' : ''}>${label}</button></div>`;
  }).join('');
  g.dealt = false;
  $('rerollBtn').disabled = busy || r.gold < RULES.rerollCost;
  $('bag').classList.toggle('full', !!r.bag);
  $('bagSlot').innerHTML = r.bag ? spr(r.bag) : '';
  $('bagText').innerHTML = r.bag ? `<em>${ITEMS[r.bag].name}</em>: click a unit to equip` : 'Empty. Bought items wait here.';
  const fb = $('fightBtn');
  fb.disabled = busy || !r.team.length;
  const boss = r.isBossRound() ? BOSSES[r.stage - 1].name : '';
  fb.innerHTML = busy ? 'FIGHTING…' : `FIGHT!<small>${boss ? `BOSS: ${boss.toUpperCase()}` : `FIGHT ${r.round} OF ${RULES.roundsPerStage}`}</small>`;
}

export function renderSynergies(g) {
  const counts = g.run.tagCounts();
  $('syn').innerHTML = TAGS.map((t) => {
    const n = counts[t];
    const tier = n >= TIERS[1] ? 2 : n >= TIERS[0] ? 1 : 0;
    const pips = [0, 1, 2, 3].map((k) => `<span class="${k < n ? 'f' : ''} ${k === TIERS[0] - 1 || k === TIERS[1] - 1 ? 'mark' : ''}"></span>`).join('');
    const info = TAG_INFO[t];
    const tip = `<h4>${t}</h4>${TIERS[0]}: ${info.bonus}<br>${TIERS[1]}: ${info.big}`;
    const txt = tier === 2 ? `<em class="big">${info.big}</em>` : tier === 1 ? `<em>${info.bonus}</em> · ${TIERS[1]}: ${info.big.split(':')[0]}` : `${TIERS[0]}: ${info.bonus}`;
    return `<div class="synrow tag-${t} ${tier ? 'on' : ''} ${tier === 2 ? 'max' : ''}" data-tip="${esc(tip)}"><span class="tn">${t.toUpperCase()}</span><span class="tp">${pips}</span><span class="tb">${txt}</span></div>`;
  }).join('');
}

export function renderScout(g) {
  const r = g.run;
  if (g.phase !== 'shop' || !r.nextEnemies.length) { $('scoutTag').innerHTML = ''; return; }
  const counts = {};
  for (const id of r.nextEnemies) counts[id] = (counts[id] || 0) + 1;
  const parts = Object.entries(counts).map(([id, n]) => {
    const b = BOSSES.some((x) => x.id === id);
    return `<span class="${b ? 'boss' : ''}">${enemyName(id)}${n > 1 ? ` ×${n}` : ''}</span>`;
  });
  $('scoutTag').innerHTML = `NEXT: ${parts.join(', ')}`;
}

export function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = text;
  const box = $('toasts');
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 2900);
}

export function banner(text, kind = '', sub = '') {
  const el = $('banner');
  el.className = `banner ${kind}`;
  el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  void el.offsetWidth;
  el.classList.add('show');
}

export function modal(html) {
  $('modalCard').innerHTML = html;
  $('modal').classList.add('on');
}

export function closeModal() { $('modal').classList.remove('on'); }

export function titleHtml(best) {
  return `<div class="hero-row">${['vanguard', 'archer', 'direwolf', 'pyro', 'halberd', 'nightbow', 'boar', 'frost'].map((id) => uspr(id)).join('')}</div>
    <h1>POCKET<br>WARBAND</h1>
    <p>Draft a tiny warband. Kit it out. Watch it fight.</p>
    <ul class="how">
      <li>Pick a <em>starter</em>, then buy units and items in the <em>shop</em>.</li>
      <li>Buy a unit you already own to <em>level it up</em> (up to ★★★).</li>
      <li>2 of a tag gives a <em>synergy</em>, 4 of a tag a <em>big</em> one. Items are stronger on their favoured tag.</li>
      <li>Fights play themselves. Win for gold, lose and you drop a heart.</li>
      <li>Beat the <em>boss</em> of each stage to choose a relic. Clear 3 stages to win.</li>
    </ul>
    <button class="btn gold fight" data-act="new">NEW RUN</button>
    <div class="best">${best ? `BEST: ${best} WIN${best === 1 ? '' : 'S'}` : 'NO RUNS YET'}</div>`;
}

export function starterHtml(offer) {
  return `<h2>CHOOSE YOUR FIRST HERO</h2><p>Every run offers three different starters.</p><div class="row">${offer.map((id, i) => {
    const d = UNITS[id];
    return `<div class="pick" data-starter="${i}">${uspr(id)}<span class="nm tag-${d.tag}">${d.name}</span><span class="tagpill tag-${d.tag}">${d.tag.toUpperCase()}</span>
      <div class="stats">♥<i>${d.hp}</i> ⚔<i>${d.atk}</i> ⏱<i>${(1 / d.cd).toFixed(1)}/s</i></div>
      <div class="ds">${d.ability ? ABILITY_TEXT[d.ability] : `${d.tag} bonus: ${TAG_INFO[d.tag].bonus}.`}</div></div>`;
  }).join('')}</div>`;
}

export function relicHtml(offer, bossName) {
  return `<h2>${bossName.toUpperCase()} FALLS!</h2><p>Claim a relic. It boosts your whole warband for the rest of the run.</p><div class="row">${offer.map((id, i) =>
    `<div class="pick" data-relic="${i}">${spr(id)}<span class="nm">${RELICS[id].name}</span><div class="ds">${RELICS[id].text}</div></div>`).join('')}</div>`;
}

export function overHtml(r, best, newBest) {
  const win = r.victory;
  return `<div class="hero-row">${r.team.map((u) => uspr(u.id)).join('')}</div>
    <h1 style="color:${win ? 'var(--good)' : 'var(--bad)'}">${win ? 'VICTORY!' : 'DEFEAT'}</h1>
    <p>${win ? `The ${BOSSES[BOSSES.length - 1].name} is no more. Your warband is the stuff of songs.` : `Your warband fell in stage ${r.stage}.`}</p>
    <div class="stats-grid"><div>FIGHTS WON<b>${r.wins}</b></div><div>STAGE<b>${r.stage} / ${RULES.stages}</b></div><div>${newBest ? 'NEW BEST!' : 'BEST'}<b>${best}</b></div></div>
    <div class="row relic-row">${r.relics.map((id) => `<span data-tip="${esc(relicTip(id))}">${spr(id, 'px')}</span>`).join('')}</div>
    <button class="btn gold fight" data-act="new">PLAY AGAIN</button>`;
}

// ---------- boss presentation ----------
const BOSS_LINES = {
  boss_tusker: 'The bog shakes when it charges.',
  boss_warden: 'A thousand years of guarding bones.',
  boss_wyrm: 'The throne burns. So will you.',
};

let chip = 1; // lagging "damage chip" fraction of the boss bar
let shownBoss = '';

// f: the boss fighter (or null to hide the bar). Call every frame.
export function renderBossBar(f, dt) {
  const bar = $('bossBar');
  if (!f) { bar.classList.remove('on'); shownBoss = ''; return; }
  const def = BOSSES.find((b) => b.id === f.id);
  if (shownBoss !== f.id) {
    shownBoss = f.id;
    chip = Math.max(0, f.hp / f.maxHp);
    $('bbName').textContent = (def ? def.name : f.name).toUpperCase();
  }
  bar.classList.add('on');
  const frac = Math.max(0, Math.min(1, f.hp / f.maxHp));
  if (frac > chip) chip = frac;
  else chip += (frac - chip) * Math.min(1, dt * 2.5);
  $('bbFill').style.width = `${frac * 100}%`;
  $('bbChip').style.width = `${chip * 100}%`;
  const dead = f.hp <= 0;
  const p2 = (f.phase || 1) === 2;
  bar.classList.toggle('p2', p2 && !dead);
  bar.classList.toggle('dead', dead);
  $('bbPhase').textContent = dead ? 'DEFEATED' : p2 ? 'PHASE 2 · ENRAGED' : 'PHASE 1';
  const sp = f.special || (def && def.special);
  $('bbSpecial').innerHTML = dead ? '' : p2 && sp
    ? `<b class="k-${sp.kind}">${sp.name}</b> every ${sp.every === 2 ? '2nd' : sp.every === 3 ? '3rd' : `${sp.every}th`} attack`
    : sp ? `Enrages at half HP · <b class="k-${sp.kind}">${sp.name}</b>` : '';
}

export function bossIntro(bossId, stage) {
  const def = BOSSES.find((b) => b.id === bossId);
  if (!def) return;
  const el = $('bossIntro');
  el.innerHTML = `<div class="bi-card k-${def.special ? def.special.kind : 'fire'}"><div class="bi-stage">STAGE ${stage} BOSS</div>
    <div class="bi-name">${def.name.toUpperCase()}</div><div class="bi-line">${BOSS_LINES[bossId] || ''}</div></div>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

let warnTimer = 0;
export function warn(text, kind, seconds) {
  const el = $('warn');
  el.className = `warn on k-${kind}`;
  el.innerHTML = `<span>⚠ ${text} ⚠</span>`;
  warnTimer = seconds;
}
export function tickWarn(dt) {
  if (warnTimer <= 0) return;
  warnTimer -= dt;
  if (warnTimer <= 0) $('warn').classList.remove('on');
}
export function clearWarn() { warnTimer = 0; $('warn').classList.remove('on'); }

export function shake(id, cls) {
  const el = $(id);
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
