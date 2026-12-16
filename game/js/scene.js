// The battle canvas: a 320x180 pixel-art stage, scaled up by whole numbers.
// It only draws. The game hands it line-ups (fighter objects) and battle events.
import { STAGE_THEMES, mustFlip } from './data.js';
import { makeRng } from './rng.js';

export const W = 320;
export const H = 180;
const GROUND = 146; // feet of the front row

export async function loadSprites(ids, base = 'assets/sprites/') {
  const out = {};
  await Promise.all(ids.map((id) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const white = document.createElement('canvas');
      white.width = img.width; white.height = img.height;
      const c = white.getContext('2d');
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, img.width, img.height);
      out[id] = { img, white };
      resolve();
    };
    img.onerror = () => reject(new Error(`missing sprite ${id}`));
    img.src = `${base}${id}.png`;
  })));
  return out;
}

// Slot positions. Front unit (index 0) stands nearest the middle.
function slotPos(ally, i, isBoss) {
  const dir = ally ? -1 : 1;
  const x = 160 + dir * (24 + i * 28) + (isBoss ? dir * 20 : 0);
  const y = GROUND - (i % 2 ? 10 : 0);
  return { x, y };
}

export class Scene {
  constructor(canvas, sprites, floatersEl) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.sp = sprites;
    this.floatersEl = floatersEl;
    this.scale = 2;
    this.t = 0;
    this.actors = [];
    this.projectiles = [];
    this.particles = [];
    this.delayed = [];
    this.weather = [];
    this.shake = 0;
    this.flashScreen = 0;
    this.selected = -1;
    this.themeIndex = -1;
    this.setTheme(0);
  }

  setTheme(i) {
    if (i === this.themeIndex) return;
    this.themeIndex = i;
    this.theme = STAGE_THEMES[i];
    this.backdrop = this.paintBackdrop(this.theme, i);
    const rng = makeRng(99 + i);
    this.weather = Array.from({ length: 34 }, () => ({ x: rng.next() * W, y: rng.next() * H, p: rng.next() * 6.28, s: 0.5 + rng.next() }));
  }

  // allies / enemies: fighter objects from Run.buildTeam / buildEnemies.
  setLineup(allies, enemies) {
    this.projectiles = [];
    this.delayed = [];
    this.actors = [];
    const add = (f, i, ally) => {
      const p = slotPos(ally, i, f.isBoss);
      this.actors.push({
        f, ally, index: i, x: p.x, y: p.y, hx: p.x, phase: i * 1.7 + (ally ? 0 : 0.9),
        size: f.isBoss ? 64 : 32, flash: 0, lunge: 0, dying: 0, shownHp: f.hp, enter: 0,
      });
    };
    allies.forEach((f, i) => add(f, i, true));
    enemies.forEach((f, i) => add(f, i, false));
  }

  actor(ref) { return this.actors.find((a) => a.ally === ref.ally && a.index === ref.index); }

  // Battle events from Battle.step. Visuals for ranged hits wait for the projectile.
  handle(events) {
    let pending = 0;
    for (const e of events) {
      if (e.type === 'attack') {
        const a = this.actor(e.from);
        const b = this.actor(e.to);
        if (!a || !b) continue;
        if (e.ranged) {
          this.projectiles.push({ kind: e.ranged, x0: a.x, y0: a.y - a.size / 2, x1: b.x, y1: b.y - b.size / 2, t: 0, dur: 0.16 });
          pending = 0.16;
        } else {
          a.lunge = 1;
          pending = 0.06;
        }
      } else if (e.type === 'quake') {
        const a = this.actor(e.from);
        if (a) a.lunge = 1;
        this.shake = Math.max(this.shake, 5);
        for (let i = 0; i < 26; i++) this.spark(40 + Math.random() * 240, GROUND + 4, '#8a7a5a', 1.4, -40);
        pending = 0.1;
      } else {
        this.delayed.push({ t: pending, e });
      }
    }
  }

  apply(e) {
    const a = e.to ? this.actor(e.to) : null;
    if (!a) return;
    const cx = a.x;
    const cy = a.y - a.size * 0.6;
    if (e.type === 'damage') {
      a.flash = 1;
      const big = e.boss || e.amount >= 8;
      this.float(cx, cy - 6, `${e.amount}`, a.ally ? 'hurt' : (big ? 'crit' : 'dmg'));
      for (let i = 0; i < 6; i++) this.spark(cx, cy, a.ally ? '#ff6a7a' : '#ffffff', 1, 0);
      if (big) this.shake = Math.max(this.shake, e.boss ? 3 : 2);
    } else if (e.type === 'heal') {
      this.float(cx, cy - 6, `+${e.amount}`, 'heal');
      for (let i = 0; i < 4; i++) this.spark(cx + (Math.random() - 0.5) * 14, cy + 4, '#7aea5a', 0.6, -30);
    } else if (e.type === 'revive') {
      this.float(cx, cy - 12, 'REVIVE!', 'gold');
      this.flashScreen = 0.5;
      for (let i = 0; i < 24; i++) this.spark(cx, cy, i % 2 ? '#ffd23a' : '#ff9a3a', 1.6, -20);
    } else if (e.type === 'death') {
      a.dying = 0.001;
      const n = e.boss ? 60 : 18;
      for (let i = 0; i < n; i++) this.spark(cx, cy, ['#ffffff', '#c8bcd8', '#ff5a5a', '#54466e'][i % 4], e.boss ? 2.4 : 1.3, -30);
      if (e.boss) { this.shake = 8; this.flashScreen = 0.8; }
    }
  }

  spark(x, y, color, power, lift) {
    const ang = Math.random() * Math.PI * 2;
    const sp = (20 + Math.random() * 50) * power;
    this.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + lift, life: 0.4 + Math.random() * 0.4, max: 0.8, color });
  }

  float(x, y, text, kind) {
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
    for (const a of [...this.actors].sort((p, q) => q.y - p.y)) {
      if (a.dying) continue;
      const h = a.size / 2;
      if (px >= a.x - h && px <= a.x + h && py >= a.y - a.size && py <= a.y) return a;
    }
    return null;
  }

  update(dt) {
    this.t += dt;
    for (const d of this.delayed) d.t -= dt;
    const due = this.delayed.filter((d) => d.t <= 0);
    this.delayed = this.delayed.filter((d) => d.t > 0);
    for (const d of due) this.apply(d.e);
    for (const a of this.actors) {
      a.flash = Math.max(0, a.flash - dt * 6);
      a.lunge = Math.max(0, a.lunge - dt * 5);
      a.enter = Math.min(1, a.enter + dt * 3);
      if (a.dying) a.dying += dt * 1.6;
      a.shownHp += (a.f.hp - a.shownHp) * Math.min(1, dt * 4);
      if (a.f.hp > a.shownHp) a.shownHp = a.f.hp;
    }
    this.actors = this.actors.filter((a) => a.dying < 1);
    for (const p of this.projectiles) p.t += dt;
    this.projectiles = this.projectiles.filter((p) => p.t < p.dur);
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.vx *= 0.96;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flashScreen = Math.max(0, this.flashScreen - dt * 2);
    for (const w of this.weather) {
      const k = this.theme.weather;
      if (k === 'embers') { w.y -= (8 + w.s * 10) * dt; w.x += Math.sin(this.t + w.p) * 6 * dt; }
      else if (k === 'dust') { w.y += (4 + w.s * 6) * dt; w.x += 6 * dt; }
      else { w.y += Math.sin(this.t * 0.7 + w.p) * 3 * dt; w.x += (3 + w.s * 3) * dt; }
      if (w.y < -2) w.y = H + 2; if (w.y > H + 2) w.y = -2; if (w.x > W + 2) w.x = -2;
    }
  }

  draw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    const sx = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0;
    const sy = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0;
    c.translate(sx, sy);
    c.drawImage(this.backdrop, 0, 0);
    this.drawWeather(c, true);

    const order = [...this.actors].sort((a, b) => a.y - b.y);
    for (const a of order) this.drawShadow(c, a);
    for (const a of order) this.drawActor(c, a);
    for (const p of this.projectiles) this.drawProjectile(c, p);
    for (const p of this.particles) {
      c.globalAlpha = Math.min(1, p.life / 0.3);
      c.fillStyle = p.color;
      c.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    c.globalAlpha = 1;
    for (const a of order) if (!a.dying) this.drawBar(c, a);
    this.drawWeather(c, false);
    c.drawImage(this.vignette, 0, 0);
    if (this.flashScreen > 0) {
      c.fillStyle = `rgba(255,240,200,${this.flashScreen * 0.5})`;
      c.fillRect(-4, -4, W + 8, H + 8);
    }
  }

  drawShadow(c, a) {
    const w = a.size * 0.7;
    c.globalAlpha = a.dying ? Math.max(0, 0.35 * (1 - a.dying)) : 0.35;
    c.fillStyle = '#000000';
    c.fillRect(Math.round(a.x - w / 2), a.y - 2, Math.round(w), 3);
    c.fillRect(Math.round(a.x - w / 2) + 2, a.y - 3, Math.round(w) - 4, 5);
    c.globalAlpha = 1;
  }

  drawActor(c, a) {
    const s = this.sp[a.f.id];
    if (!s) return;
    const dir = a.ally ? 1 : -1;
    const bob = a.dying ? 0 : Math.round(Math.sin(this.t * 3.2 + a.phase) * 1.2);
    const lunge = Math.round(Math.sin(a.lunge * Math.PI) * 7) * dir;
    const enter = Math.round((1 - a.enter) * (1 - a.enter) * 30) * -dir;
    const x = Math.round(a.x - a.size / 2 + lunge + enter);
    let y = Math.round(a.y - a.size + bob);
    if (a.dying) {
      c.globalAlpha = Math.max(0, 1 - a.dying);
      y += Math.round(a.dying * 6);
    }
    if (this.selected === a.index && a.ally && !a.dying) {
      const k = Math.round(Math.sin(this.t * 6) * 1.5);
      c.fillStyle = '#8fd8ff';
      c.fillRect(Math.round(a.x) - 3, y - 9 + k, 7, 2);
      c.fillRect(Math.round(a.x) - 2, y - 7 + k, 5, 2);
      c.fillRect(Math.round(a.x) - 1, y - 5 + k, 3, 2);
    }
    const flip = mustFlip(a.f.facing, a.ally);
    const alpha = c.globalAlpha;
    c.save();
    if (flip) { c.translate(x + a.size, y); c.scale(-1, 1); } else c.translate(x, y);
    c.globalAlpha = alpha;
    c.drawImage(s.img, 0, 0, a.size, a.size);
    if (a.flash > 0) {
      c.globalAlpha = a.flash;
      c.drawImage(s.white, 0, 0, a.size, a.size);
    }
    c.restore();
    c.globalAlpha = 1;
    if (a.f.isBoss && !a.dying) {
      c.fillStyle = '#ff5a5a';
      c.globalAlpha = 0.25 + 0.15 * Math.sin(this.t * 3);
      c.fillRect(x - 2, y + a.size - 3, a.size + 4, 2);
      c.globalAlpha = 1;
    }
  }

  drawBar(c, a) {
    const w = a.f.isBoss ? 44 : 20;
    const x = Math.round(a.x - w / 2);
    const y = Math.round(a.y - a.size - 6);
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

  drawProjectile(c, p) {
    const k = p.t / p.dur;
    const x = p.x0 + (p.x1 - p.x0) * k;
    const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * (p.kind === 'arrow' ? 10 : 4);
    const dir = Math.sign(p.x1 - p.x0) || 1;
    if (p.kind === 'arrow') {
      c.fillStyle = '#e8dcc0';
      c.fillRect(Math.round(x - 4 * dir), Math.round(y), 6, 1);
      c.fillStyle = '#ffffff';
      c.fillRect(Math.round(x + 2 * dir), Math.round(y) - 1, 1, 3);
    } else {
      const col = p.kind === 'fire' ? ['#ff9a3a', '#ffd23a'] : ['#b05aff', '#ff9aff'];
      c.fillStyle = col[0];
      c.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 5);
      c.fillStyle = col[1];
      c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
      if (Math.random() < 0.6) this.particles.push({ x, y, vx: -dir * 10, vy: -8, life: 0.25, max: 0.25, color: col[0] });
    }
  }

  drawWeather(c, back) {
    const k = this.theme.weather;
    const col = k === 'embers' ? '#ff9a3a' : k === 'dust' ? '#8c80a8' : '#ffd8a0';
    this.weather.forEach((w, i) => {
      if ((i % 3 === 0) !== back) return;
      c.globalAlpha = 0.35 + 0.35 * Math.sin(this.t * 2 + w.p);
      c.fillStyle = col;
      c.fillRect(Math.round(w.x), Math.round(w.y), 1, 1);
    });
    c.globalAlpha = 1;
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
        for (let x = 0; x < W; x += 2) { c.fillRect(x + ((y0 / 1) % 2), y0, 1, 1); c.fillRect(x, y0 + 1, 1, 1); c.fillRect(x + 1, y0 + 3, 1, 1); }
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
    for (let r = sun.r * 3; r > sun.r; r -= 4) { c.fillStyle = sun.g; this.disc(c, sun.x, sun.y, r); }
    c.fillStyle = sun.c;
    this.disc(c, sun.x, sun.y, sun.r);
    if (index === 1) { c.fillStyle = th.sky[1]; this.disc(c, sun.x + 5, sun.y - 3, sun.r - 2); }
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
    if (!this.vignette) {
      const v = document.createElement('canvas');
      v.width = W; v.height = H;
      const vc = v.getContext('2d');
      const rg = vc.createRadialGradient(W / 2, H / 2, 70, W / 2, H / 2, 210);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, 'rgba(5,3,9,0.6)');
      vc.fillStyle = rg;
      vc.fillRect(0, 0, W, H);
      this.vignette = v;
    }
    return cv;
  }

  silhouette(id, color) {
    const s = this.sp[id];
    const cv = document.createElement('canvas');
    cv.width = 16; cv.height = 16;
    if (!s) return cv;
    const c = cv.getContext('2d');
    c.drawImage(s.img, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, 16, 16);
    return cv;
  }

  disc(c, cx, cy, r) {
    for (let y = -r; y <= r; y++) {
      const w = Math.round(Math.sqrt(r * r - y * y));
      c.fillRect(cx - w, cy + y, w * 2, 1);
    }
  }
}
