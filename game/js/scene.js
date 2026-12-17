// The battle canvas: a 320x180 pixel-art stage, scaled up by whole numbers.
// It only draws. The game hands it line-ups (fighter objects) and battle events.
//
// API (used by main.js):
//   new Scene(canvas, sprites, floatersEl); scene.scale = n
//   setTheme(stageIndex)
//   setLineup(allies, enemies, { intro })   intro: a fight starts (boss drops in)
//   handle(events)                          Battle.step events
//   update(dt); draw()
//   hit(px, py) -> actor under a canvas point (tooltips)
//   coinShower(n)                           victory coins over the warband
//   sparkle(allyIndex, 'join' | 'level' | 'equip')
//   boss() -> the boss fighter in the line-up, or null (for a DOM HP bar)
//   selected                                ally index to mark with an arrow
//   canvasBossBar                           draw a small HP bar over the boss too (default false)
import { STAGE_THEMES, mustFlip } from './data.js';
import { makeRng } from './rng.js';
import { Particles, disc, ring, line, drawBone, glowSprite, tinted } from './fx.js';

export const W = 320;
export const H = 180;
const GROUND = 146; // feet of the front row
const BOSS_X = 268;
const BOSS_SIZE = 96; // 6x

export async function loadSprites(ids, base = 'assets/sprites/') {
  const out = {};
  await Promise.all(ids.map((id) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      out[id] = { img, white: tinted(img, '#ffffff') };
      resolve();
    };
    img.onerror = () => reject(new Error(`missing sprite ${id}`));
    img.src = `${base}${id}.png`;
  })));
  return out;
}

// Per boss: aura colour (rgb for glows) and mote colours.
const BOSS_STYLE = {
  mud: { rgb: '140,220,80', motes: ['#9ae05a', '#c8a050', '#6ab04a', '#e0d890'], flash: '#d8b070', hover: 0 },
  bone: { rgb: '190,150,255', motes: ['#f0e8d8', '#b08aff', '#d8c8ff', '#8a6ad8'], flash: '#e8e0ff', hover: 0 },
  fire: { rgb: '255,120,40', motes: ['#ffd23a', '#ff7a2a', '#ff3a1a', '#fff0b0'], flash: '#ffb060', hover: 1 },
};
const ENRAGE = ['#ff2a1a', '#ff6a1a', '#ffd23a', '#ff4a2a'];
const FIRE = ['#ffd23a', '#ff9a3a', '#ff5a1a', '#fff0b0'];
const MUD = ['#5a3a1a', '#7a5a2a', '#9a7a42', '#c8a878'];

// Slot positions. Front unit (index 0) stands nearest the middle.
function slotPos(ally, i, isBoss) {
  if (isBoss && !ally) return { x: BOSS_X, y: GROUND - 4 };
  const dir = ally ? -1 : 1;
  const x = 160 + dir * (24 + i * 28);
  const y = GROUND - (i % 2 ? 10 : 0);
  return { x, y };
}

const ease = (k) => 1 - (1 - k) * (1 - k);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export class Scene {
  constructor(canvas, sprites, floatersEl) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.sp = sprites;
    this.floatersEl = floatersEl;
    this.scale = 2;
    this.t = 0;
    this.real = 0;
    this.actors = [];
    this.parts = new Particles();
    this.missiles = [];
    this.effects = [];
    this.delayed = [];
    this.timers = []; // real-time callbacks {at, fn}
    this.ambient = [];
    this.shake = 0;
    this.flashScreen = 0;
    this.flashColor = '#fff0c8';
    this.darken = 0;
    this.timeScale = 1;
    this.slowmo = 0;
    this.selected = -1;
    this.canvasBossBar = false;
    this.tints = {};
    this.themeIndex = -1;
    this.redVignette = this.makeVignette('160,0,0', 0.75);
    this.setTheme(0);
  }

  setTheme(i) {
    if (i === this.themeIndex) return;
    this.themeIndex = i;
    this.theme = STAGE_THEMES[i];
    this.backdrop = this.paintBackdrop(this.theme, i);
    const rng = makeRng(99 + i);
    const k = this.theme.weather;
    const make = (kind, n) => Array.from({ length: n }, () => ({ kind, x: rng.next() * W, y: rng.next() * H, p: rng.next() * 6.28, s: 0.5 + rng.next() }));
    if (k === 'embers') this.ambient = [...make('ember', 70), ...make('ash', 24)];
    else if (k === 'dust') this.ambient = [...make('dust', 44), ...make('wisp', 9)];
    else this.ambient = [...make('mote', 34), ...make('fly', 18)];
  }

  // allies / enemies: fighter objects from Run.buildTeam / buildEnemies.
  setLineup(allies, enemies, opts = {}) {
    this.missiles = [];
    this.delayed = [];
    this.timers = [];
    this.effects = this.effects.filter((e) => e.type === 'pillar' || e.type === 'glint');
    this.actors = [];
    this.darken = 0;
    this.timeScale = 1;
    this.slowmo = 0;
    const add = (f, i, ally) => {
      const p = slotPos(ally, i, f.isBoss);
      const boss = f.isBoss && !ally;
      this.actors.push({
        f, ally, index: i, x: p.x, y: p.y, anim: i * 1.7 + (ally ? 0 : 0.9),
        size: boss ? BOSS_SIZE : 32, boss, flash: 0, lunge: 0, dying: 0, shownHp: f.hp, enter: boss ? 1 : 0,
        drop: boss && opts.intro ? 0 : null, landed: false, enraged: f.phase === 2, charge: null, death: null,
        style: boss ? (BOSS_STYLE[f.special && f.special.kind] || BOSS_STYLE.fire) : null,
      });
    };
    allies.forEach((f, i) => add(f, i, true));
    enemies.forEach((f, i) => add(f, i, false));
  }

  actor(ref) { return ref ? this.actors.find((a) => a.ally === ref.ally && a.index === ref.index) : null; }

  boss() {
    const a = this.actors.find((x) => x.boss);
    return a ? a.f : null;
  }

  // Where an actor's body centre is drawn right now.
  center(a) {
    return { x: a.x, y: a.y - a.size * 0.5 + this.hover(a) };
  }

  hover(a) {
    if (!a.boss || !a.style.hover) return 0;
    return Math.round(-10 + Math.sin(this.t * 2) * 3);
  }

  // Battle events from Battle.step. Visuals for hits wait for the projectile.
  handle(events) {
    let pending = 0;
    let sp = null; // the special being unleashed in this batch
    for (const e of events) {
      if (e.type === 'attack') {
        sp = null;
        const a = this.actor(e.from);
        const b = this.actor(e.to);
        if (!a || !b) { pending = 0; continue; }
        if (e.ranged) {
          const ca = this.center(a);
          const cb = this.center(b);
          const dir = a.ally ? 1 : -1;
          this.missiles.push({ kind: e.ranged, big: a.boss, x0: ca.x + dir * (a.boss ? 24 : 8), y0: ca.y - (a.boss ? 14 : 2), x1: cb.x, y1: cb.y, t: 0, dur: 0.16, arc: e.ranged === 'arrow' ? 10 : e.ranged === 'bolt' ? 1 : 4 });
          pending = 0.16;
          if (a.boss) a.lunge = 0.6;
        } else {
          a.lunge = 1;
          a.lungeAmp = e.pounce ? 3 : 1;
          if (e.pounce) this.parts.burst(a.x, a.y - 8, 10, { type: 'streak', angle: 0, spread: 0.6, color: ['#ff9a3a', '#ffffff'], speed: 120, life: 0.2, g: 0 });
          this.dust(a.x - (a.ally ? 4 : -4), a.y, a.boss ? 8 : 3);
          pending = 0.06;
        }
      } else if (e.type === 'quake') {
        sp = null;
        const a = this.actor(e.from);
        if (a) { a.lunge = 1; this.groundSlam(a.x, a.y, 0.8); }
        pending = 0.1;
      } else if (e.type === 'charge') {
        const a = this.actor(e.from);
        if (a) a.charge = { t: 0, dur: Math.max(0.35, e.time || 1), kind: e.kind };
      } else if (e.type === 'special') {
        const a = this.actor(e.from);
        if (!a) continue;
        a.charge = null;
        sp = { kind: e.kind, ref: e.from, boss: a, n: 0 };
        this.unleash(a, e.kind, e.name);
        pending = 0.5;
      } else if (e.type === 'damage' && sp && e.to.ally && !e.from.ally && e.from.index === sp.ref.index) {
        const b = this.actor(e.to);
        const delay = b ? this.specialHit(sp, b) : 0.5;
        this.delayed.push({ t: delay, e: { ...e, special: sp.kind } });
        pending = delay;
        sp.n += 1;
      } else {
        this.delayed.push({ t: pending, e });
      }
    }
  }

  apply(e) {
    const a = e.to ? this.actor(e.to) : null;
    if (!a) return;
    const c = this.center(a);
    const cx = Math.round(c.x);
    const cy = Math.round(c.y);
    if (e.type === 'damage') {
      a.flash = 1;
      const big = e.boss || e.crit || e.amount >= 8;
      this.float(cx, a.y - a.size + this.hover(a) - 4, `${e.amount}${e.crit ? '!' : ''}`, a.ally ? 'hurt' : (e.crit ? 'crit huge' : big ? 'crit' : 'dmg'));
      if (e.crit) {
        this.effects.push({ type: 'ring', x: cx, y: cy, rx0: 3, rx1: 22, ratio: 1, t: 0, dur: 0.3, color: '#ffd23a', add: true, thick: 2 });
        this.parts.burst(cx, cy, 22, { type: 'glow', add: true, color: ['#ffd23a', '#fff0b0', '#ffffff'], speed: 130, g: 40, life: 0.5 });
        this.shake = Math.max(this.shake, 5);
      }
      const from = this.actor(e.from);
      if (e.special) {
        this.parts.burst(cx, cy, 12, { type: 'streak', color: ['#ff6a7a', '#ffffff', '#ffb0a0'], speed: 90, life: 0.35, g: 60 });
        if (e.special === 'mud') this.parts.burst(cx, cy, 14, { type: 'sq', size: 2, color: MUD, speed: 70, lift: -60, g: 260, life: 0.8, floor: a.y + 2 });
      } else if (from && !from.f.ranged) {
        const dir = from.ally ? 1 : -1;
        const r = from.boss ? 16 : 9;
        this.effects.push({ type: 'slash', x: cx - dir * 2, y: cy, dir, r, t: 0, dur: 0.14, color: from.boss ? '#ffd0d0' : '#ffffff' });
        this.parts.burst(cx, cy, from.boss ? 18 : 8, { type: 'streak', angle: dir > 0 ? 0 : Math.PI, spread: 2.2, color: a.ally ? ['#ff6a7a', '#ffffff'] : ['#ffffff', '#ffe08a', '#fff8d0'], speed: from.boss ? 140 : 100, life: 0.3, g: 80 });
        this.parts.burst(cx, cy + 4, 2, { type: 'smoke', color: '#c8bcd8', speed: 10, lift: -6, g: 0, life: 0.5, size: 2, grow: 4 });
        if (from.boss) this.shake = Math.max(this.shake, 4);
      } else {
        this.parts.burst(cx, cy, 6, { type: 'streak', color: a.ally ? ['#ff6a7a', '#ffffff'] : ['#ffffff', '#ffe08a'], speed: 70, life: 0.25, g: 60 });
      }
      if (big) this.shake = Math.max(this.shake, e.boss ? 3 : 2);
    } else if (e.type === 'heal') {
      this.float(cx, a.y - a.size - 4, `+${e.amount}`, 'heal');
      for (let i = 0; i < 6; i++) {
        this.parts.add({ type: i % 2 ? 'plus' : 'glow', add: true, x: cx + rand(-9, 9), y: cy + rand(-4, 8), vy: rand(-35, -18), life: rand(0.5, 0.9), color: pick(['#7aea5a', '#c8ffb0', '#3cba3a']), size: 1 });
      }
    } else if (e.type === 'revive') {
      this.float(cx, cy - 16, 'REVIVE!', 'gold');
      this.flashScreen = 0.5; this.flashColor = '#ffd27a';
      this.effects.push({ type: 'pillar', x: cx, w: 14, y: a.y, t: 0, dur: 0.9, rgb: '255,200,80' });
      this.parts.burst(cx, cy, 36, { type: 'glow', add: true, color: ['#ffd23a', '#ff9a3a', '#fff0b0'], speed: 80, g: -20, life: 0.9 });
    } else if (e.type === 'death') {
      if (a.boss) { this.bossDeath(a); return; }
      a.dying = 0.001;
      this.parts.burst(cx, cy, 26, { type: 'sq', size: 2, color: ['#ffffff', '#c8bcd8', '#ff5a5a', '#54466e'], speed: 90, lift: -40, g: 240, life: 0.8, floor: a.y + 1 });
      this.parts.burst(cx, cy, 10, { type: 'glow', add: true, color: ['#ffffff', '#ff8a6a'], speed: 50, g: 0, life: 0.4 });
      this.parts.add({ type: 'glow', add: true, x: cx, y: cy, vy: -16, g: -4, life: 1.6, color: a.ally ? '#8fd8ff' : '#d8c8ff', size: 2, wob: { f: 5, p: Math.random() * 6, a: 30 } });
      this.effects.push({ type: 'ring', x: cx, y: a.y, rx0: 2, rx1: 16, ratio: 0.3, t: 0, dur: 0.35, color: '#ffffff' });
    } else if (e.type === 'phase') {
      this.enrage(a);
    } else if (e.type === 'proc') {
      const col = { frost: ['#8fe8ff', '#ffffff', '#3ab0ff'], curse: ['#b05aff', '#ff9aff'], frenzy: ['#ff5a3a', '#ffd23a'] }[e.kind] || ['#ffd23a', '#ffffff'];
      this.float(cx, a.y - a.size - 14, e.text, e.kind === 'frost' ? 'heal' : 'gold');
      this.parts.burst(cx, cy, 12, { type: 'glow', add: true, color: col, speed: 60, g: -20, life: 0.6 });
      if (e.kind === 'frost' || e.kind === 'curse') this.effects.push({ type: 'ring', x: cx, y: a.y, rx0: 2, rx1: 12, ratio: 0.3, t: 0, dur: 0.4, color: col[0], add: true });
    }
  }

  // ---------- boss moments ----------

  enrage(a) {
    a.enraged = true;
    a.flash = 1;
    a.charge = null;
    const c = this.center(a);
    this.flashScreen = 1; this.flashColor = '#ff6a4a';
    this.shake = 12;
    for (let i = 0; i < 3; i++) this.effects.push({ type: 'ring', x: c.x, y: c.y, rx0: 6 + i * 6, rx1: 140 + i * 30, ratio: 0.85, t: -i * 0.08, dur: 0.6, color: pick(ENRAGE), add: true, thick: 2 });
    this.parts.burst(c.x, c.y, 120, { type: 'glow', add: true, color: ENRAGE, speed: 160, g: 30, life: 1.0, jitter: 30 });
    this.parts.burst(c.x, a.y, 40, { type: 'sq', size: 2, color: ['#3a2a2a', '#6a4a3a', '#2a1a1a'], speed: 90, lift: -80, g: 300, life: 1.0, floor: GROUND + 2 });
    this.float(c.x, c.y - 30, 'ENRAGED!', 'crit');
  }

  groundSlam(x, y, power) {
    this.shake = Math.max(this.shake, 6 + power * 6);
    this.effects.push({ type: 'ring', x, y: y + 1, rx0: 8, rx1: 120 * power + 40, ratio: 0.16, t: 0, dur: 0.5, color: '#e8d8b0', thick: 2 });
    this.dust(x, y, 18 + power * 20, 50 + power * 40);
    this.parts.burst(x, y, 20 + power * 20, { type: 'sq', size: 2, color: ['#6a5a40', '#4a3a2a', '#8a7a5a'], speed: 80 + power * 60, lift: -90, g: 320, life: 0.9, floor: GROUND + 4, jitter: 40, jitterY: 2 });
  }

  dust(x, y, n, spread = 6) {
    for (let i = 0; i < n; i++) {
      this.parts.add({ type: 'smoke', x: x + rand(-spread, spread), y: y - rand(0, 4), vx: rand(-25, 25), vy: rand(-14, -3), g: 0, drag: 0.15, life: rand(0.5, 1.0), color: pick(['#a89878', '#8a7a5a', '#c8b898']), size: rand(1, 2.5), grow: rand(2, 5), alpha: 0.45 });
    }
  }

  // A boss lets its special go: shared flash, shake and shockwave, then the kind's own show.
  unleash(a, kind, name) {
    const c = this.center(a);
    const st = BOSS_STYLE[kind] || BOSS_STYLE.fire;
    a.lunge = 1;
    a.flash = 0.8;
    this.flashScreen = 1; this.flashColor = st.flash;
    this.shake = 14;
    this.darken = Math.max(this.darken, 0.5);
    this.float(160, 46, name || 'SPECIAL', 'crit');
    for (let i = 0; i < 2; i++) this.effects.push({ type: 'ring', x: a.x - 20, y: GROUND + 1, rx0: 10, rx1: 300, ratio: 0.14, t: -i * 0.12, dur: 0.7, color: st.motes[i], thick: 2, add: true });
    this.parts.burst(c.x, c.y, 80, { type: 'glow', add: true, color: st.motes, speed: 180, g: 40, life: 0.9, jitter: 20 });
    if (kind === 'mud') {
      this.effects.push({ type: 'wave', x0: a.x - 30, x1: -60, t: 0, dur: 0.85 });
      this.parts.burst(a.x - 20, a.y, 50, { type: 'sq', size: 3, color: MUD, angle: -Math.PI * 0.75, spread: 1.2, speed: 200, g: 300, life: 1.2, floor: GROUND + 4 });
    } else if (kind === 'bone') {
      for (let i = 0; i < 26; i++) {
        const tx = rand(0, 200);
        this.missiles.push({ kind: 'bone', x0: c.x + rand(-20, 10), y0: c.y - rand(10, 30), x1: tx, y1: GROUND + rand(-4, 6), t: -rand(0, 0.35), dur: rand(0.45, 0.8), arc: rand(40, 80), spin: rand(8, 18) });
      }
    } else if (kind === 'fire') {
      this.effects.push({ type: 'sky', t: 0, dur: 1.4, rgb: '255,90,20' });
      for (let i = 0; i < 18; i++) {
        const tx = rand(-10, 240);
        this.missiles.push({ kind: 'meteor', x0: tx + rand(40, 90), y0: -rand(10, 60), x1: tx, y1: GROUND + rand(-6, 6), t: -rand(0, 0.7), dur: rand(0.45, 0.7), arc: 0 });
      }
    }
  }

  // One ally hit by a special: spawn what hits it, return when it lands.
  specialHit(sp, b) {
    const c = this.center(b);
    if (sp.kind === 'mud') {
      const x0 = sp.boss.x - 30;
      return Math.max(0.05, ((x0 - b.x) / (x0 + 60)) * 0.85);
    }
    if (sp.kind === 'bone') {
      const delay = 0.42 + sp.n * 0.06;
      const bc = this.center(sp.boss);
      for (let i = 0; i < 3; i++) {
        this.missiles.push({ kind: 'bone', x0: bc.x + rand(-16, 8), y0: bc.y - rand(8, 28), x1: c.x + rand(-3, 3), y1: c.y + rand(-3, 3), t: -i * 0.05, dur: delay - i * 0.05 + i * 0.05, arc: rand(30, 60), spin: rand(10, 20) });
      }
      return delay;
    }
    const delay = 0.5 + sp.n * 0.08;
    this.missiles.push({ kind: 'meteor', x0: c.x + rand(50, 80), y0: -30, x1: c.x, y1: c.y, t: 0, dur: delay, arc: 0 });
    return delay;
  }

  bossDeath(a) {
    a.death = { t: 0 };
    a.charge = null;
    a.enraged = false;
    this.timeScale = 0.3;
    this.slowmo = 1.4;
    this.flashScreen = 0.7; this.flashColor = '#ffffff';
    this.shake = 10;
    const boom = (big) => {
      const c = this.center(a);
      const x = c.x + rand(-a.size * 0.35, a.size * 0.35);
      const y = c.y + rand(-a.size * 0.35, a.size * 0.3);
      a.flash = 1;
      this.explode(x, y, big ? 1.4 : 0.8);
      this.shake = Math.max(this.shake, big ? 8 : 5);
    };
    for (let i = 0; i < 10; i++) this.timers.push({ at: this.real + 0.1 + i * 0.11, fn: () => boom(i % 3 === 2) });
    this.timers.push({ at: this.real + 1.3, fn: () => {
      const c = this.center(a);
      this.flashScreen = 1; this.flashColor = '#ffffff';
      this.shake = 16;
      this.parts.burst(c.x, c.y, 180, { type: 'glow', add: true, color: [...(a.style ? a.style.motes : FIRE), '#ffffff'], speed: 220, g: 60, life: 1.3, jitter: 30 });
      this.parts.burst(c.x, c.y, 60, { type: 'sq', size: 2, color: ['#ffffff', '#3a2f4f', '#c8bcd8'], speed: 160, lift: -60, g: 260, life: 1.2, floor: GROUND + 4 });
      for (let i = 0; i < 4; i++) this.effects.push({ type: 'ring', x: c.x, y: c.y, rx0: 10, rx1: 120 + i * 50, ratio: 0.9 - i * 0.2, t: -i * 0.08, dur: 0.7, color: i % 2 ? '#ffd23a' : '#ffffff', add: true, thick: 2 });
      for (let i = 0; i < 26; i++) {
        this.parts.add({ type: 'coin', x: c.x + rand(-10, 10), y: c.y, vx: rand(-140, 60), vy: rand(-180, -60), g: 320, life: rand(1.6, 2.4), floor: GROUND + rand(-8, 6), bounce: 0.45 });
      }
      this.dust(a.x, a.y, 30, 50);
      a.dying = 0.001;
      a.fastFade = true;
    } });
  }

  explode(x, y, power = 1) {
    this.parts.burst(x, y, Math.round(24 * power), { type: 'glow', add: true, color: FIRE, speed: 90 * power, g: -10, life: 0.6, jitter: 4 });
    this.parts.burst(x, y, Math.round(10 * power), { type: 'streak', color: ['#fff0b0', '#ffd23a'], speed: 140 * power, g: 120, life: 0.35 });
    this.parts.burst(x, y, Math.round(4 * power), { type: 'smoke', color: '#3a2f3a', speed: 20, lift: -15, g: 0, life: 0.9, size: 2, grow: 6 * power });
    this.effects.push({ type: 'ring', x, y, rx0: 2, rx1: 12 * power + 4, ratio: 0.9, t: 0, dur: 0.25, color: '#fff0b0', add: true });
  }

  // ---------- extras for the page ----------

  coinShower(n = 30) {
    for (let i = 0; i < n; i++) {
      this.parts.add({ type: 'coin', x: rand(6, 160), y: -rand(6, 70), vx: rand(-15, 15), vy: rand(10, 50), g: 260, life: rand(2.0, 2.8), floor: GROUND + rand(-12, 4), bounce: 0.45 });
    }
    for (let i = 0; i < 20; i++) {
      this.parts.add({ type: 'glow', add: true, x: rand(6, 160), y: rand(60, 140), vy: rand(-20, -5), life: rand(0.5, 1.4), color: pick(['#ffd23a', '#fff0b0']), size: 1 });
    }
  }

  sparkle(index, kind = 'join') {
    const a = this.actors.find((x) => x.ally && x.index === index);
    if (!a) return;
    const top = a.y - a.size;
    const cy = a.y - a.size / 2;
    if (kind === 'level') {
      this.effects.push({ type: 'pillar', x: a.x, w: 14, y: a.y, t: 0, dur: 1.0, rgb: '255,210,60' });
      this.effects.push({ type: 'ring', x: a.x, y: a.y, rx0: 4, rx1: 24, ratio: 0.3, t: 0, dur: 0.5, color: '#ffd23a', add: true, thick: 2 });
      for (let i = 0; i < 34; i++) {
        this.parts.add({ type: 'glow', add: true, x: a.x + rand(-8, 8), y: a.y - rand(0, 30), vy: rand(-90, -30), g: 10, life: rand(0.6, 1.2), color: pick(['#ffd23a', '#fff0b0', '#ffb030']), size: rand(1, 2) });
      }
      this.float(a.x, top - 6, 'LEVEL UP!', 'gold');
    } else if (kind === 'equip') {
      this.effects.push({ type: 'glint', x: a.x + 6, y: top + 8, t: 0, dur: 0.45 });
      this.parts.burst(a.x, cy, 10, { type: 'glow', add: true, color: ['#ffffff', '#fff0b0'], speed: 50, g: 0, life: 0.5 });
    } else {
      this.effects.push({ type: 'ring', x: a.x, y: cy, rx0: 4, rx1: 22, ratio: 1, t: 0, dur: 0.4, color: '#8fd8ff', add: true });
      this.parts.burst(a.x, cy, 28, { type: 'glow', add: true, color: ['#ffffff', '#8fd8ff', '#5ab0ff'], speed: 80, g: 0, life: 0.6 });
    }
  }

  float(x, y, text, kind) {
    if (!this.floatersEl) return;
    const el = document.createElement('div');
    el.className = `floater ${kind}`;
    el.textContent = text;
    el.style.left = `${x * this.scale}px`;
    el.style.top = `${y * this.scale}px`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 20}px`);
    this.floatersEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // Which actor is under a point in canvas pixels (for tooltips).
  hit(px, py) {
    for (const a of [...this.actors].sort((p, q) => q.y - p.y || (p.boss ? 1 : -1))) {
      if (a.dying || a.death) continue;
      const h = a.size / 2;
      const top = a.y - a.size + this.hover(a);
      if (px >= a.x - h && px <= a.x + h && py >= top && py <= a.y + this.hover(a)) return a;
    }
    return null;
  }

  // ---------- update ----------

  update(dt) {
    this.real += dt;
    const due = this.timers.filter((tm) => tm.at <= this.real);
    this.timers = this.timers.filter((tm) => tm.at > this.real);
    for (const tm of due) tm.fn();
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      if (this.slowmo <= 0) this.timeScale = 1;
    }
    dt *= this.timeScale;
    this.t += dt;

    for (const d of this.delayed) d.t -= dt;
    const ready = this.delayed.filter((d) => d.t <= 0);
    this.delayed = this.delayed.filter((d) => d.t > 0);
    for (const d of ready) this.apply(d.e);

    let charging = 0;
    for (const a of this.actors) {
      a.flash = Math.max(0, a.flash - dt * 6);
      a.lunge = Math.max(0, a.lunge - dt * 5);
      a.enter = Math.min(1, a.enter + dt * 3);
      if (a.dying) a.dying += dt * (a.fastFade ? 2.5 : 1.6);
      a.shownHp += (a.f.hp - a.shownHp) * Math.min(1, dt * 4);
      if (a.f.hp > a.shownHp) a.shownHp = a.f.hp;
      if (a.boss) this.updateBoss(a, dt);
      if (a.charge) charging = Math.max(charging, Math.min(1, a.charge.t / a.charge.dur));
    }
    this.actors = this.actors.filter((a) => a.dying < 1);
    this.chargeLevel = charging;
    const target = charging ? 0.15 + charging * 0.55 : 0;
    this.darken += (target - this.darken) * Math.min(1, dt * (charging ? 4 : 2.5));

    for (const m of this.missiles) this.updateMissile(m, dt);
    this.missiles = this.missiles.filter((m) => !m.done);

    for (const fx of this.effects) {
      fx.t += dt;
      if (fx.type === 'wave' && fx.t > 0) {
        const crest = fx.x0 + (fx.x1 - fx.x0) * Math.min(1, fx.t / fx.dur);
        for (let i = 0; i < 4; i++) {
          this.parts.add({ type: 'sq', x: crest + rand(-4, 6), y: GROUND + 2 - rand(14, 30), vx: rand(-90, -30), vy: rand(-90, -30), g: 360, life: rand(0.4, 0.8), color: pick(MUD), size: 2, floor: GROUND + rand(0, 6), bounce: 0.2 });
        }
        if (Math.random() < 0.6) this.parts.add({ type: 'smoke', x: crest + rand(0, 20), y: GROUND + rand(-2, 4), g: 0, life: 2.5, color: '#3a2a14', size: rand(2, 4), alpha: 0.5 });
      }
      if (fx.type === 'pillar' && fx.t > 0 && Math.random() < 0.8) {
        this.parts.add({ type: 'glow', add: true, x: fx.x + rand(-fx.w / 2, fx.w / 2), y: fx.y - rand(0, 20), vy: rand(-80, -40), life: 0.6, color: `rgb(${fx.rgb})`, size: 1 });
      }
    }
    this.effects = this.effects.filter((fx) => fx.t < fx.dur);

    this.parts.update(dt);
    this.updateAmbient(dt);
    this.shake = Math.max(0, this.shake - dt * 20);
    this.flashScreen = Math.max(0, this.flashScreen - dt * 2.2);
  }

  updateBoss(a, dt) {
    const c = this.center(a);
    const st = a.style;
    // intro drop
    if (a.drop !== null && a.drop < 1) {
      a.drop = Math.min(1, a.drop + dt / 0.55);
      if (a.drop >= 1 && !a.landed) {
        a.landed = true;
        this.groundSlam(a.x, a.y, 1.3);
        this.flashScreen = 0.5; this.flashColor = '#fff0c8';
        this.float(a.x, a.y - a.size - 6, 'BOSS!', 'crit');
      }
      return;
    }
    if (a.dying || a.death) {
      if (a.death && Math.random() < 0.7) {
        this.parts.add({ type: 'glow', add: true, x: c.x + rand(-30, 30), y: c.y + rand(-30, 30), vy: rand(-40, -10), life: 0.5, color: pick(FIRE), size: 1 });
      }
      return;
    }
    // aura motes, many more when enraged
    const rate = a.enraged ? 60 : 22;
    let n = rate * dt;
    while (n > 0) {
      if (Math.random() < n) {
        const enr = a.enraged && Math.random() < 0.75;
        this.parts.add({
          type: 'glow', add: true, x: c.x + rand(-a.size * 0.42, a.size * 0.42), y: a.y + this.hover(a) - rand(0, a.size * (enr ? 0.9 : 0.4)),
          vx: rand(-6, 6), vy: enr ? rand(-70, -30) : rand(-30, -10), g: 0, life: rand(0.6, 1.3),
          color: enr ? pick(ENRAGE) : pick(st.motes), size: enr ? rand(1, 2.4) : rand(0.6, 1.6),
          wob: { f: 4, p: Math.random() * 6, a: 12 }, back: Math.random() < 0.8,
        });
      }
      n -= 1;
    }
    // charge: particles rush into the boss
    if (a.charge) {
      a.charge.t += dt;
      const k = Math.min(1, a.charge.t / a.charge.dur);
      const m = Math.round((60 + 160 * k) * dt) + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < m; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = rand(45, 80);
        const sp = rand(90, 150);
        this.parts.add({ type: Math.random() < 0.3 ? 'streak' : 'glow', add: true, x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r * 0.8, vx: -Math.cos(ang) * sp, vy: -Math.sin(ang) * sp * 0.8, g: 0, life: r / sp, color: pick(a.enraged ? ENRAGE : st.motes), size: rand(1, 2) });
      }
      if (Math.random() < dt * 8) this.shake = Math.max(this.shake, 1 + k * 2);
    }
  }

  updateMissile(m, dt) {
    m.t += dt;
    if (m.t < 0) return;
    const k = Math.min(1, m.t / m.dur);
    const p = this.missilePos(m, k);
    if ((m.kind === 'arrow' || m.kind === 'bolt') && Math.random() < 0.8) this.parts.add({ type: 'px', x: p.x, y: p.y, life: 0.15, color: m.kind === 'bolt' ? '#c8d8ff' : '#e8dcc0' });
    else if (m.kind === 'frost') {
      if (Math.random() < 0.9) this.parts.add({ type: 'glow', add: true, x: p.x + rand(-2, 2), y: p.y + rand(-2, 2), vy: rand(-6, 6), life: 0.35, color: pick(['#8fe8ff', '#ffffff', '#3ab0ff']), size: 1 });
    }
    else if (m.kind === 'fire') {
      for (let i = 0; i < (m.big ? 3 : 1); i++) this.parts.add({ type: 'glow', add: true, x: p.x + rand(-1, 1), y: p.y + rand(-1, 1), vx: rand(-10, 10), vy: rand(-20, 0), life: rand(0.2, 0.35), color: pick(FIRE), size: m.big ? 2 : 1 });
    } else if (m.kind === 'hex') {
      if (Math.random() < 0.8) this.parts.add({ type: 'glow', add: true, x: p.x + rand(-2, 2), y: p.y + rand(-2, 2), vy: rand(-10, 10), life: 0.3, color: pick(['#b05aff', '#ff9aff', '#ffffff']), size: 1 });
    } else if (m.kind === 'meteor') {
      for (let i = 0; i < 3; i++) this.parts.add({ type: 'glow', add: true, x: p.x + rand(-2, 2), y: p.y + rand(-2, 2), vx: rand(10, 30), vy: rand(-30, -5), g: 0, life: rand(0.25, 0.5), color: pick(FIRE), size: rand(1, 2.5) });
      if (Math.random() < 0.4) this.parts.add({ type: 'smoke', x: p.x + 2, y: p.y - 2, vy: -6, g: 0, life: 0.6, color: '#3a2420', size: 1.5, grow: 4, alpha: 0.4 });
    }
    if (k >= 1 && !m.done) {
      m.done = true;
      const x = m.x1; const y = m.y1;
      if (m.kind === 'arrow') this.parts.burst(x, y, 4, { type: 'streak', color: '#e8dcc0', speed: 50, life: 0.2, g: 60 });
      else if (m.kind === 'bolt') this.parts.burst(x, y, 10, { type: 'streak', angle: 0, spread: 0.8, color: ['#c8d8ff', '#ffffff'], speed: 140, life: 0.25, g: 20 });
      else if (m.kind === 'frost') {
        this.parts.burst(x, y, 16, { type: 'shard', color: ['#8fe8ff', '#ffffff', '#3ab0ff'], speed: 70, lift: -30, g: 200, life: 0.6, floor: GROUND + 4 });
        this.effects.push({ type: 'ring', x, y, rx0: 2, rx1: 12, ratio: 1, t: 0, dur: 0.25, color: '#8fe8ff', add: true });
      }
      else if (m.kind === 'fire') this.explode(x, y, m.big ? 1.2 : 0.5);
      else if (m.kind === 'hex') {
        this.parts.burst(x, y, 14, { type: 'glow', add: true, color: ['#b05aff', '#ff9aff', '#ffffff'], speed: 60, g: -10, life: 0.5 });
        this.effects.push({ type: 'ring', x, y, rx0: 2, rx1: 10, ratio: 1, t: 0, dur: 0.25, color: '#d08aff', add: true });
      } else if (m.kind === 'bone') {
        this.parts.burst(x, y, 7, { type: 'shard', color: ['#f0e8d8', '#c8bcb0', '#ffffff'], speed: 80, lift: -40, g: 300, life: 0.7, floor: GROUND + 4 });
        this.dust(x, Math.min(y + 6, GROUND + 2), 2, 4);
      } else if (m.kind === 'meteor') {
        this.explode(x, y, 1.5);
        this.dust(x, Math.min(y + 6, GROUND + 2), 4, 8);
        this.shake = Math.max(this.shake, 4);
      }
    }
  }

  missilePos(m, k) {
    return {
      x: m.x0 + (m.x1 - m.x0) * k,
      y: m.y0 + (m.y1 - m.y0) * (m.kind === 'meteor' ? k * k : k) - Math.sin(k * Math.PI) * (m.arc || 0),
    };
  }

  updateAmbient(dt) {
    const t = this.t;
    for (const w of this.ambient) {
      if (w.kind === 'ember') { w.y -= (10 + w.s * 14) * dt; w.x += Math.sin(t * 1.3 + w.p) * 8 * dt; }
      else if (w.kind === 'ash') { w.y += (5 + w.s * 6) * dt; w.x += Math.sin(t + w.p) * 5 * dt; }
      else if (w.kind === 'dust') { w.y += (4 + w.s * 6) * dt; w.x += 6 * dt; }
      else if (w.kind === 'wisp') { w.x += (4 + w.s * 4) * dt; w.y += Math.sin(t * 0.8 + w.p) * 6 * dt; }
      else if (w.kind === 'fly') { w.x += Math.sin(t * 0.9 + w.p) * 10 * dt; w.y += Math.cos(t * 1.3 + w.p * 2) * 7 * dt; }
      else { w.y += Math.sin(t * 0.7 + w.p) * 3 * dt; w.x += (3 + w.s * 3) * dt; }
      if (w.y < -2) w.y = H + 2; if (w.y > H + 2) w.y = -2; if (w.x > W + 2) w.x = -2; if (w.x < -2) w.x = W + 2;
      if (w.kind === 'fly' && w.y < 70) w.y = 150;
    }
  }

  // ---------- draw ----------

  draw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000000';
    c.fillRect(0, 0, W, H);
    const sx = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0;
    const sy = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0;
    c.translate(sx, sy);
    c.drawImage(this.backdrop, 0, 0);
    for (const fx of this.effects) if (fx.type === 'sky' && fx.t > 0) this.drawSky(c, fx);
    this.drawAmbient(c, true);

    const bosses = this.actors.filter((a) => a.boss);
    for (const a of bosses) this.drawAura(c, a);
    if (this.chargeLevel) this.drawDanger(c, this.chargeLevel);

    const order = [...this.actors].sort((a, b) => (a.boss === b.boss ? a.y - b.y : a.boss ? -1 : 1));
    for (const a of order) this.drawShadow(c, a);
    this.parts.draw(c, this.sp, 'back');
    for (const fx of this.effects) if (fx.type === 'ring' && fx.ratio < 0.4) this.drawEffect(c, fx);
    for (const a of order) this.drawActor(c, a);
    for (const fx of this.effects) if (!(fx.type === 'ring' && fx.ratio < 0.4) && fx.type !== 'sky') this.drawEffect(c, fx);
    for (const m of this.missiles) this.drawMissile(c, m);
    this.parts.draw(c, this.sp, 'front');
    for (const a of order) if (!a.dying && !a.death && (!a.boss || this.canvasBossBar) && (a.drop === null || a.drop >= 1)) this.drawBar(c, a);
    this.drawAmbient(c, false);
    c.drawImage(this.vignette, 0, 0);
    if (this.darken > 0.01) {
      c.globalAlpha = this.darken * 0.55;
      c.fillStyle = '#05020a';
      c.fillRect(-8, -8, W + 16, H + 16);
      c.globalAlpha = Math.min(1, this.darken * 1.3) * (0.75 + 0.25 * Math.sin(this.t * 14));
      c.drawImage(this.redVignette, 0, 0);
      c.globalAlpha = 1;
    }
    if (this.flashScreen > 0) {
      c.globalAlpha = Math.min(1, this.flashScreen) * 0.65;
      c.fillStyle = this.flashColor;
      c.fillRect(-8, -8, W + 16, H + 16);
      c.globalAlpha = 1;
    }
  }

  drawAura(c, a) {
    if (a.dying) return;
    const cc = this.center(a);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    c.globalCompositeOperation = 'lighter';
    const g = glowSprite(a.style.rgb, 64, 0.7);
    c.globalAlpha = 0.45 + 0.25 * pulse;
    c.drawImage(g, Math.round(cc.x - 64), Math.round(cc.y - 64));
    if (a.enraged) {
      const r = glowSprite('255,40,20', 84, 0.8);
      c.globalAlpha = 0.55 + 0.35 * Math.sin(this.t * 9);
      c.drawImage(r, Math.round(cc.x - 84), Math.round(cc.y - 78));
    }
    if (a.charge) {
      const k = Math.min(1, a.charge.t / a.charge.dur);
      const r = glowSprite('255,255,220', 40 + Math.round(k * 30), 0.7);
      c.globalAlpha = k * (0.6 + 0.4 * Math.sin(this.t * 30));
      c.drawImage(r, Math.round(cc.x - r.width / 2), Math.round(cc.y - r.height / 2));
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  drawDanger(c, k) {
    const blink = 0.5 + 0.5 * Math.sin(this.t * (10 + k * 20));
    c.globalAlpha = (0.18 + 0.4 * k) * blink;
    c.fillStyle = '#ff2a1a';
    for (let x = -20; x < 170; x += 10) {
      for (let y = 0; y < 22; y++) c.fillRect(x + (y >> 1), 130 + y, 5, 1);
    }
    c.globalAlpha = (0.5 + 0.5 * k) * blink;
    c.fillRect(0, 129, 168, 1);
    c.fillRect(0, 152, 168, 1);
    c.globalAlpha = 1;
  }

  drawSky(c, fx) {
    const k = fx.t / fx.dur;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = Math.sin(Math.min(1, k) * Math.PI) * 0.35;
    c.fillStyle = `rgb(${fx.rgb})`;
    c.fillRect(0, 0, W, 120);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  drawShadow(c, a) {
    const hov = this.hover(a);
    const w = a.size * 0.7 * (1 + hov / 60) * (a.drop !== null && a.drop < 1 ? 0.4 + a.drop * 0.6 : 1);
    c.globalAlpha = a.dying ? Math.max(0, 0.35 * (1 - a.dying)) : (a.boss ? 0.45 : 0.35);
    c.fillStyle = '#000000';
    const h = a.boss ? 4 : 3;
    c.fillRect(Math.round(a.x - w / 2), a.y - (h >> 1), Math.round(w), h);
    c.fillRect(Math.round(a.x - w / 2) + 2, a.y - (h >> 1) - 1, Math.round(w) - 4, h + 2);
    c.globalAlpha = 1;
  }

  tint(id, color) {
    const key = `${id}|${color}`;
    if (!this.tints[key] && this.sp[id]) this.tints[key] = tinted(this.sp[id].img, color);
    return this.tints[key];
  }

  drawActor(c, a) {
    const s = this.sp[a.f.id];
    if (!s) return;
    const dir = a.ally ? 1 : -1;
    let w = a.size;
    let h = a.size;
    let ox = 0;
    let oy = 0;
    if (a.boss) {
      oy = this.hover(a) + (a.dying ? 0 : Math.round(Math.sin(this.t * (a.enraged ? 4.5 : 2.4)) * 2));
      if (a.drop !== null && a.drop < 1) {
        const k = a.drop;
        oy -= Math.round((1 - k * k) * 170);
      }
      if (a.charge) {
        const k = Math.min(1, a.charge.t / a.charge.dur);
        const amp = 1 + Math.round(k * 2);
        ox += Math.round((Math.random() - 0.5) * 2 * amp);
        oy += Math.round((Math.random() - 0.5) * amp);
      }
      if (a.death) {
        ox += Math.round((Math.random() - 0.5) * 6);
        oy += Math.round((Math.random() - 0.5) * 4);
      }
    } else {
      oy = a.dying ? 0 : Math.round(Math.sin(this.t * 3.2 + a.anim) * 1.2);
    }
    const lunge = Math.round(Math.sin(a.lunge * Math.PI) * (a.boss ? 12 : 7) * (a.lungeAmp || 1)) * dir;
    const enter = Math.round((1 - a.enter) * (1 - a.enter) * 30) * -dir;
    const x = Math.round(a.x - w / 2 + lunge + enter + ox);
    let y = Math.round(a.y - h + oy);
    let alpha = 1;
    if (a.dying) {
      alpha = Math.max(0, 1 - a.dying);
      y += Math.round(a.dying * (a.boss ? 2 : 6));
    }
    if (this.selected === a.index && a.ally && !a.dying) {
      const k = Math.round(Math.sin(this.t * 6) * 1.5);
      c.fillStyle = '#8fd8ff';
      c.fillRect(Math.round(a.x) - 3, y - 9 + k, 7, 2);
      c.fillRect(Math.round(a.x) - 2, y - 7 + k, 5, 2);
      c.fillRect(Math.round(a.x) - 1, y - 5 + k, 3, 2);
    }
    const flip = mustFlip(a.f.facing, a.ally);
    c.save();
    if (flip) { c.translate(x + w, y); c.scale(-1, 1); } else c.translate(x, y);
    c.globalAlpha = alpha;
    c.drawImage(s.img, 0, 0, w, h);
    if (a.boss && a.enraged && !a.dying) {
      c.globalAlpha = alpha * (0.12 + 0.16 * (0.5 + 0.5 * Math.sin(this.t * 8)));
      c.drawImage(this.tint(a.f.id, '#ff1a0a'), 0, 0, w, h);
    }
    if (a.boss && a.charge) {
      const k = Math.min(1, a.charge.t / a.charge.dur);
      c.globalAlpha = alpha * k * (0.06 + 0.14 * (0.5 + 0.5 * Math.sin(this.t * 24)));
      c.drawImage(s.white, 0, 0, w, h);
    }
    let flash = a.death ? Math.max(a.flash, 0.15 + 0.3 * Math.max(0, Math.sin(this.t * 40))) : a.flash;
    if (a.boss) flash = Math.min(0.28, flash * 0.4);
    if (flash > 0) {
      c.globalAlpha = alpha * Math.min(1, flash);
      c.drawImage(s.white, 0, 0, w, h);
    }
    c.restore();
    c.globalAlpha = 1;
    if (a.boss && !a.dying && !a.death && (a.drop === null || a.drop >= 1)) {
      // glowing eyes line on the ground: a red rim light under the boss
      c.fillStyle = a.enraged ? '#ff3a1a' : '#ff5a5a';
      c.globalAlpha = 0.25 + 0.15 * Math.sin(this.t * 3);
      c.fillRect(x + 4, a.y - 1, w - 8, 2);
      c.globalAlpha = 1;
    }
  }

  drawBar(c, a) {
    const w = a.boss ? 60 : 20;
    const x = Math.round(a.x - w / 2);
    const y = Math.round(a.y - a.size - 6 + this.hover(a));
    const frac = Math.max(0, a.f.hp / a.f.maxHp);
    const lag = Math.max(0, Math.min(1, a.shownHp / a.f.maxHp));
    c.fillStyle = '#000000';
    c.fillRect(x - 1, y - 1, w + 2, 5);
    c.fillStyle = '#2a1520';
    c.fillRect(x, y, w, 3);
    c.fillStyle = '#ffe6b0';
    c.fillRect(x, y, Math.round(w * lag), 3);
    c.fillStyle = a.ally ? '#7aea5a' : '#e8384a';
    c.fillRect(x, y, Math.round(w * frac), 3);
    c.fillStyle = a.ally ? '#c8ffb0' : '#ff8a9a';
    c.fillRect(x, y, Math.round(w * frac), 1);
    if (a.f.level > 1) {
      c.fillStyle = '#ffd23a';
      for (let i = 0; i < a.f.level; i++) c.fillRect(x + i * 3, y - 3, 2, 2);
    }
  }

  drawEffect(c, fx) {
    if (fx.t < 0) return;
    const k = Math.min(1, fx.t / fx.dur);
    if (fx.type === 'ring') {
      const rx = fx.rx0 + (fx.rx1 - fx.rx0) * ease(k);
      if (fx.add) c.globalCompositeOperation = 'lighter';
      c.globalAlpha = (1 - k) * 0.9;
      c.fillStyle = fx.color;
      ring(c, fx.x, fx.y, rx, rx * fx.ratio, fx.thick || 1);
    } else if (fx.type === 'slash') {
      c.globalAlpha = 1 - k;
      c.fillStyle = fx.color;
      const r = fx.r;
      const a0 = -1.1 + k * 0.6;
      for (let i = 0; i <= 14; i++) {
        const a = a0 + (i / 14) * 2.2;
        const th = i > 3 && i < 11 ? 2 : 1;
        c.fillRect(Math.round(fx.x - fx.dir * Math.cos(a) * r * 0.6), Math.round(fx.y + Math.sin(a) * r), th, th);
      }
    } else if (fx.type === 'pillar') {
      c.globalCompositeOperation = 'lighter';
      const fade = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      for (let i = 0; i < 4; i++) {
        const ww = Math.round(fx.w * (1 - i * 0.22));
        c.globalAlpha = fade * 0.18;
        c.fillStyle = `rgb(${fx.rgb})`;
        c.fillRect(Math.round(fx.x - ww / 2), 0, ww, fx.y + 2);
      }
      c.globalAlpha = fade * 0.7;
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(fx.x) - 1, 0, 2, fx.y + 2);
    } else if (fx.type === 'glint') {
      const len = Math.round(Math.sin(k * Math.PI) * 7);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 1;
      c.fillStyle = '#ffffff';
      c.fillRect(fx.x - len, fx.y, len * 2 + 1, 1);
      c.fillRect(fx.x, fx.y - len, 1, len * 2 + 1);
      c.fillStyle = '#fff0b0';
      c.fillRect(fx.x - 1, fx.y - 1, 3, 3);
    } else if (fx.type === 'wave') {
      this.drawWave(c, fx, k);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  drawWave(c, fx, k) {
    const crest = Math.round(fx.x0 + (fx.x1 - fx.x0) * k);
    const base = GROUND + 6;
    const fade = k > 0.85 ? (1 - k) / 0.15 : 1;
    for (let x = Math.max(0, crest - 8); x < Math.min(W, crest + 90); x++) {
      const d = x - crest;
      let h;
      if (d < 0) h = 34 * Math.exp(-(d * d) / 18);
      else h = 34 * Math.exp(-(d * d) / 260) + 6 * Math.max(0, 1 - d / 90);
      h = Math.round(h * (0.7 + 0.3 * Math.sin(k * 6)) * fade);
      if (h < 1) continue;
      c.globalAlpha = 0.95;
      c.fillStyle = '#4a3014';
      c.fillRect(x, base - h, 1, h);
      c.fillStyle = '#6a4a22';
      c.fillRect(x, base - h, 1, Math.max(1, Math.round(h * 0.55)));
      c.fillStyle = '#9a7a42';
      c.fillRect(x, base - h, 1, Math.max(1, Math.round(h * 0.18)));
      c.fillStyle = (x + Math.round(this.t * 40)) % 5 < 2 ? '#e0c898' : '#c8a878';
      c.fillRect(x, base - h - 1, 1, 1);
    }
    c.globalAlpha = 1;
  }

  drawMissile(c, m) {
    if (m.t < 0 || m.done) return;
    const k = Math.min(1, m.t / m.dur);
    const p = this.missilePos(m, k);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const dir = Math.sign(m.x1 - m.x0) || 1;
    if (m.kind === 'bolt') {
      c.fillStyle = '#8a9ab8';
      c.fillRect(Math.round(x - 5 * dir), y, 8, 2);
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(x + 3 * dir), y - 1, 2, 4);
    } else if (m.kind === 'arrow') {
      c.fillStyle = '#e8dcc0';
      c.fillRect(Math.round(x - 4 * dir), y, 6, 1);
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(x + 2 * dir), y - 1, 1, 3);
    } else if (m.kind === 'bone') {
      c.fillStyle = '#f0e8d8';
      drawBone(c, x, y, m.t * (m.spin || 12));
    } else if (m.kind === 'meteor' || (m.kind === 'fire' && m.big)) {
      c.globalCompositeOperation = 'lighter';
      const g = glowSprite('255,120,40', 10, 0.9);
      c.drawImage(g, x - 10, y - 10);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#ff5a1a';
      disc(c, x, y, 3);
      c.fillStyle = '#ffd23a';
      disc(c, x, y, 2);
      c.fillStyle = '#fff0b0';
      c.fillRect(x - 1, y - 1, 2, 2);
    } else {
      const col = m.kind === 'fire' ? ['#ff9a3a', '#ffd23a'] : m.kind === 'frost' ? ['#3ab0ff', '#e8fbff'] : ['#b05aff', '#ff9aff'];
      c.globalCompositeOperation = 'lighter';
      c.drawImage(glowSprite(m.kind === 'fire' ? '255,140,40' : m.kind === 'frost' ? '120,220,255' : '190,90,255', 6, 0.8), x - 6, y - 6);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = col[0];
      c.fillRect(x - 2, y - 2, 5, 5);
      c.fillStyle = col[1];
      c.fillRect(x - 1, y - 1, 3, 3);
    }
  }

  drawAmbient(c, back) {
    const t = this.t;
    this.ambient.forEach((w, i) => {
      if ((i % 3 === 0) !== back) return;
      const x = Math.round(w.x);
      const y = Math.round(w.y);
      if (w.kind === 'fly') {
        const on = 0.5 + 0.5 * Math.sin(t * 2.5 + w.p * 3);
        if (on < 0.15) return;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = on * 0.35;
        c.fillStyle = '#c8ff6a';
        c.fillRect(x - 1, y - 1, 3, 3);
        c.globalAlpha = on;
        c.fillStyle = '#f0ffb0';
        c.fillRect(x, y, 1, 1);
      } else if (w.kind === 'ember') {
        c.globalCompositeOperation = 'lighter';
        const fl = 0.5 + 0.5 * Math.sin(t * 6 + w.p * 5);
        c.globalAlpha = 0.4 + 0.5 * fl;
        c.fillStyle = w.s > 1.1 ? '#ffd23a' : '#ff7a2a';
        c.fillRect(x, y, 1, w.s > 1.3 ? 2 : 1);
      } else if (w.kind === 'wisp') {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.25 + 0.2 * Math.sin(t + w.p);
        c.fillStyle = '#9a8aff';
        c.fillRect(x - 1, y, 3, 1);
        c.fillRect(x, y - 1, 1, 3);
        c.globalAlpha = 0.15;
        c.fillRect(x - 4, y, 3, 1);
      } else {
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + w.p);
        c.fillStyle = w.kind === 'ash' ? '#6a5a5a' : w.kind === 'dust' ? '#8c80a8' : '#ffd8a0';
        c.fillRect(x, y, 1, 1);
      }
    });
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  makeVignette(rgb, strength) {
    const v = document.createElement('canvas');
    v.width = W; v.height = H;
    const vc = v.getContext('2d');
    const rg = vc.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, 200);
    rg.addColorStop(0, `rgba(${rgb},0)`);
    rg.addColorStop(1, `rgba(${rgb},${strength})`);
    vc.fillStyle = rg;
    vc.fillRect(0, 0, W, H);
    return v;
  }

  // Painted once per stage into an offscreen canvas.
  paintBackdrop(th, index) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const rng = makeRng(7 + index * 31);
    // sky bands with a dithered seam
    const horizon = 112;
    const bands = th.sky.length;
    for (let b = 0; b < bands; b++) {
      const y0 = Math.round((b / bands) * horizon);
      const y1 = Math.round(((b + 1) / bands) * horizon);
      c.fillStyle = th.sky[b];
      c.fillRect(0, y0, W, y1 - y0);
      if (b > 0) {
        c.fillStyle = th.sky[b - 1];
        for (let x = 0; x < W; x += 2) { c.fillRect(x + (y0 % 2), y0, 1, 1); c.fillRect(x, y0 + 1, 1, 1); c.fillRect(x + 1, y0 + 3, 1, 1); }
      }
    }
    // stars
    if (index === 1) {
      for (let i = 0; i < 60; i++) {
        c.fillStyle = rng.next() < 0.3 ? '#ffffff' : '#7a6e9a';
        c.fillRect(rng.int(0, W - 1), rng.int(0, 80), 1, 1);
      }
    }
    // sun or moon with a glow
    const sun = [{ x: 236, y: 70, r: 16, c: '#ffd27a', g: 'rgba(255,200,120,0.12)' }, { x: 250, y: 34, r: 11, c: '#d8d0f0', g: 'rgba(200,190,255,0.08)' }, { x: 160, y: 92, r: 30, c: '#ff7a2a', g: 'rgba(255,110,40,0.14)' }][index];
    for (let r = sun.r * 3; r > sun.r; r -= 4) { c.fillStyle = sun.g; disc(c, sun.x, sun.y, r); }
    c.fillStyle = sun.c;
    disc(c, sun.x, sun.y, sun.r);
    if (index === 1) { c.fillStyle = th.sky[1]; disc(c, sun.x + 5, sun.y - 3, sun.r - 2); }
    // far ridge
    const ridge = (color, base, amp, step, seed) => {
      const r = makeRng(seed);
      c.fillStyle = color;
      let h = base - r.next() * amp;
      for (let x = 0; x < W; x += step) {
        const nh = base - r.next() * amp;
        for (let i = 0; i < step; i++) {
          const yy = Math.round(h + ((nh - h) * i) / step);
          c.fillRect(x + i, yy, 1, H - yy);
        }
        h = nh;
      }
    };
    ridge(th.far, 100, 46, 16, 11 + index);
    ridge(th.mid, 114, 22, 8, 23 + index);
    // tree line (silhouettes, then a few real trees)
    const sil = this.silhouette(index === 2 ? 'tree_alt' : 'tree', th.mid);
    for (let x = -8; x < W; x += 9 + rng.int(0, 6)) {
      const big = rng.next() < 0.4;
      c.drawImage(sil, x, big ? 88 : 98, big ? 32 : 24, big ? 32 : 24);
    }
    // ground
    c.fillStyle = th.ground;
    c.fillRect(0, 118, W, H - 118);
    c.fillStyle = th.ground2;
    for (let i = 0; i < 700; i++) c.fillRect(rng.int(0, W), rng.int(119, H), rng.int(1, 3), 1);
    // road
    c.fillStyle = th.road;
    c.fillRect(0, 134, W, 18);
    c.fillStyle = th.ground2;
    for (let x = 0; x < W; x += 2) { if (rng.next() < 0.5) c.fillRect(x, 134, 2, 1); if (rng.next() < 0.5) c.fillRect(x, 151, 2, 1); }
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 90; i++) c.fillRect(rng.int(0, W), rng.int(136, 150), rng.int(1, 4), 1);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 60; i++) c.fillRect(rng.int(0, W), rng.int(136, 150), 1, 1);
    // front props
    if (this.sp.grass && index === 0) for (let x = 0; x < W; x += 18 + rng.int(0, 22)) c.drawImage(this.sp.grass.img, x, 116 + rng.int(0, 2), 16, 16);
    if (this.sp.tree) {
      const t = index === 0 ? this.sp.tree.img : this.silhouette('tree_alt', th.far);
      c.drawImage(t, 2, 86, 32, 32); c.drawImage(t, 288, 84, 32, 32);
    }
    // horizon fog
    const g = c.createLinearGradient(0, 90, 0, 130);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, th.fog);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 90, W, 40);

    // vignette, shared
    if (!this.vignette) this.vignette = this.makeVignette('5,3,9', 0.6);
    return cv;
  }

  silhouette(id, color) {
    const s = this.sp[id];
    if (!s) {
      const cv = document.createElement('canvas');
      cv.width = 16; cv.height = 16;
      return cv;
    }
    return tinted(s.img, color);
  }
}
