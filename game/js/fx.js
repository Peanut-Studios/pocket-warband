// Particle system and small pixel-drawing helpers for the battle canvas.
// Everything snaps to whole pixels. Additive particles use 'lighter' blending.

export const MAX_PARTICLES = 1500;

// A particle is a plain object. Fields (all optional except x, y, life):
// type: 'px' | 'sq' | 'glow' | 'streak' | 'smoke' | 'plus' | 'coin' | 'bone' | 'shard'
// x, y, vx, vy, g (gravity), drag (per second, 0..1 kept), life, max, color,
// size, grow (size per second), add (additive), floor (bounce y), bounce, spin, wob.
export class Particles {
  constructor() { this.list = []; }

  get count() { return this.list.length; }

  add(p) {
    if (this.list.length >= MAX_PARTICLES) return null;
    p.max = p.max || p.life;
    p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g ?? 0; p.drag = p.drag ?? 1;
    p.size = p.size || 1; p.age = 0;
    this.list.push(p);
    return p;
  }

  // Many particles around (x, y) in random directions.
  burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const ang = o.angle !== undefined ? o.angle + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2) : Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 60) * (0.3 + Math.random() * 0.9);
      const color = Array.isArray(o.color) ? o.color[(Math.random() * o.color.length) | 0] : o.color;
      this.add({
        type: o.type || 'px', x: x + (Math.random() - 0.5) * (o.jitter ?? 0), y: y + (Math.random() - 0.5) * (o.jitterY ?? o.jitter ?? 0),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + (o.lift ?? 0), g: o.g ?? 140, drag: o.drag ?? 0.2,
        life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.6), color, size: o.size ?? 1, grow: o.grow ?? 0,
        add: !!o.add, floor: o.floor, bounce: o.bounce ?? 0.35, spin: o.spin,
      });
    }
  }

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.life -= dt;
      const k = Math.pow(p.drag, dt);
      p.vx *= k; p.vy *= k;
      p.vy += p.g * dt;
      if (p.wob) p.vx += Math.sin(p.age * p.wob.f + p.wob.p) * p.wob.a * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.grow) p.size = Math.max(0.5, p.size + p.grow * dt);
      if (p.floor !== undefined && p.y > p.floor && p.vy > 0) {
        p.y = p.floor;
        p.vy = -p.vy * p.bounce;
        p.vx *= 0.7;
        if (Math.abs(p.vy) < 12) { p.vy = 0; p.g = 0; }
      }
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  // layer: 'back' (drawn behind actors), 'front', or undefined for all.
  draw(c, sprites, layer) {
    // normal blending first, then additive glow on top
    for (const pass of [false, true]) {
      c.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (const p of this.list) {
        if (!!p.add !== pass) continue;
        if (layer && (layer === 'back') !== !!p.back) continue;
        const fade = Math.min(1, p.life / Math.min(0.35, p.max * 0.5));
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        c.globalAlpha = fade * (p.alpha ?? 1);
        c.fillStyle = p.color;
        switch (p.type) {
          case 'sq': {
            const s = Math.max(1, Math.round(p.size));
            c.fillRect(x - (s >> 1), y - (s >> 1), s, s);
            break;
          }
          case 'glow': {
            const s = Math.max(1, Math.round(p.size));
            c.globalAlpha = fade * 0.35 * (p.alpha ?? 1);
            c.fillRect(x - s, y - s + 1, s * 2 + 1, s * 2 - 1);
            c.fillRect(x - s + 1, y - s, s * 2 - 1, s * 2 + 1);
            c.globalAlpha = fade * (p.alpha ?? 1);
            c.fillRect(x - (s >> 1), y - (s >> 1), Math.max(1, s), Math.max(1, s));
            break;
          }
          case 'streak': {
            const sp = Math.hypot(p.vx, p.vy) || 1;
            const len = Math.min(6, Math.max(2, sp / 25));
            const dx = p.vx / sp; const dy = p.vy / sp;
            for (let i = 0; i < len; i++) c.fillRect(Math.round(p.x - dx * i), Math.round(p.y - dy * i), 1, 1);
            break;
          }
          case 'smoke': {
            c.globalAlpha = fade * (p.alpha ?? 0.5);
            disc(c, x, y, Math.max(1, Math.round(p.size)));
            break;
          }
          case 'plus': {
            c.fillRect(x - 1, y, 3, 1);
            c.fillRect(x, y - 1, 1, 3);
            break;
          }
          case 'coin': {
            const s = sprites && sprites.coin;
            const w = [8, 6, 2, 6][Math.floor(p.age * 12) % 4];
            if (s) c.drawImage(s.img, x - (w >> 1), y - 4, w, 8);
            else c.fillRect(x - 2, y - 2, 4, 4);
            break;
          }
          case 'bone': {
            drawBone(c, x, y, p.age * (p.spin || 10));
            break;
          }
          case 'shard': {
            const s = Math.max(1, Math.round(p.size));
            c.fillRect(x, y, s + 1, s);
            break;
          }
          default:
            c.fillRect(x, y, 1, 1);
        }
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }
}

// Filled pixel disc.
export function disc(c, cx, cy, r) {
  for (let y = -r; y <= r; y++) {
    const w = Math.round(Math.sqrt(r * r - y * y));
    c.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

// Pixel ellipse outline.
export function ring(c, cx, cy, rx, ry, thick = 1) {
  const n = Math.max(24, Math.round((rx + ry) * 2.2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    c.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), thick, thick);
  }
}

// Pixel line.
export function line(c, x0, y0, x1, y1, w = 1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) {
    c.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w);
  }
}

// A small spinning bone (about 7 px long) in bone white.
export function drawBone(c, x, y, ang) {
  const dx = Math.cos(ang) * 3;
  const dy = Math.sin(ang) * 3;
  const fill = c.fillStyle;
  c.fillStyle = '#3a2f4f';
  line(c, x - dx + 1, y - dy + 1, x + dx + 1, y + dy + 1);
  c.fillStyle = fill === '#000000' ? '#f0e8d8' : fill;
  line(c, x - dx, y - dy, x + dx, y + dy);
  c.fillRect(Math.round(x - dx) - 1, Math.round(y - dy) - 1, 2, 2);
  c.fillRect(Math.round(x + dx), Math.round(y + dy), 2, 2);
}

// Soft radial glow sprite (drawn additively). rgb like '255,120,40'.
const glowCache = new Map();
export function glowSprite(rgb, r, strength = 0.6) {
  const key = `${rgb}|${r}|${strength}`;
  if (glowCache.has(key)) return glowCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = r * 2; cv.height = r * 2;
  const c = cv.getContext('2d');
  // banded (posterized) glow so it stays pixel-art looking
  const bands = 6;
  for (let b = bands; b >= 1; b--) {
    const rr = Math.round((r * b) / bands);
    c.fillStyle = `rgba(${rgb},${(strength * (bands - b + 1)) / bands / 2.2})`;
    disc(c, r, r, rr);
  }
  glowCache.set(key, cv);
  return cv;
}

// A sprite's silhouette in one colour (for hit flash, enrage tint, shadows).
export function tinted(img, color) {
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, img.width, img.height);
  return cv;
}
