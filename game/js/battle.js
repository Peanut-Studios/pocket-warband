// Automatic fight between two lines of fighters. Index 0 is the front.
// Call step(dt) until result !== 0. Pure logic: the scene reads `events`.
import { PHASE2 } from './data.js';

export const TIME_LIMIT = 30;

export function makeFighter(src, id) {
  return {
    id, name: src.name, maxHp: src.hp, hp: src.hp, atk: src.atk, cd: src.cd, armor: src.armor || 0,
    ability: src.ability || '', ranged: src.ranged || '', lifesteal: 0, splashFull: false,
    isBoss: false, level: 1, item: '', tag: src.tag || '', facing: src.facing || 'front',
    special: src.special || null, phase: 1,
    volley: false, arcana: false, // Ranger / Mage big bonuses
    timer: 0, attacks: 0, frenzy: 0, frosted: false,
  };
}

export const alive = (f) => f.hp > 0;

export class Battle {
  constructor(allies, enemies, revive = false) {
    this.ally = allies;
    this.enemy = enemies;
    this.result = 0; // 1 = allies won, -1 = allies lost (or time ran out)
    this.elapsed = 0;
    this.allyRevive = revive;
    // What happened this step, for the scene: {type, from, to, side, amount, ...}
    this.events = [];
    // Stagger first attacks so the line does not swing in unison.
    allies.forEach((f, i) => { f.timer = f.cd * (0.5 + 0.1 * i); });
    enemies.forEach((f, i) => { f.timer = f.cd * (0.6 + 0.1 * i); });
  }

  step(dt) {
    this.events = [];
    if (this.result !== 0) return;
    this.elapsed += dt;
    this.tickSide(this.ally, this.enemy, true, dt);
    this.tickSide(this.enemy, this.ally, false, dt);
    if (!this.enemy.some(alive)) this.result = 1;
    else if (!this.ally.some(alive) || this.elapsed >= TIME_LIMIT) this.result = -1;
    if (this.result !== 0) this.events.push({ type: 'end', result: this.result });
  }

  tickSide(side, foes, isAlly, dt) {
    for (const f of side) {
      if (!alive(f)) continue;
      f.timer -= dt;
      if (f.timer > 0) continue;
      f.timer += f.cd;
      this.attack(f, side, foes, isAlly);
    }
  }

  attack(f, side, foes, isAlly) {
    const targets = foes.filter(alive);
    if (!targets.length) return;
    f.attacks += 1;
    const from = { ally: isAlly, index: side.indexOf(f) };
    let dealt = 0;
    const sp = f.phase === 2 ? f.special : null;
    if (sp && f.attacks % sp.every === 0) {
      // Phase 2 special: telegraphed one attack earlier, hits every living foe.
      this.events.push({ type: 'special', from, name: sp.name, kind: sp.kind });
      const dmg = Math.max(1, Math.round(f.atk * sp.mult));
      for (const t of targets) dealt += this.hit(f, t, dmg, foes, !isAlly, from);
    } else if (f.ability === 'quake' && f.attacks % 3 === 0) {
      this.events.push({ type: 'quake', from });
      for (const t of targets) dealt += this.hit(f, t, f.atk, foes, !isAlly, from);
    } else {
      // Pounce leaps at the weakest enemy; everyone else hits the front one.
      let target = targets[0];
      if (f.ability === 'pounce') target = targets.reduce((lo, t) => (t.hp < lo.hp ? t : lo), targets[0]);
      let dmg = f.atk;
      let crit = '';
      if (f.ability === 'charge' && f.attacks === 1) { dmg *= 3; crit = 'CHARGE!'; }
      else if ((f.ability === 'crit' || f.volley) && f.attacks % 3 === 0) { dmg *= 2; crit = f.ability === 'crit' ? 'DEADEYE!' : 'VOLLEY!'; }
      this.events.push({ type: 'attack', from, to: { ally: !isAlly, index: foes.indexOf(target) }, ranged: f.ranged, pounce: f.ability === 'pounce' && target !== targets[0] });
      if (crit) this.events.push({ type: 'proc', from, to: from, text: crit });
      const pierce = f.ability === 'pierce';
      dealt += this.hit(f, target, dmg, foes, !isAlly, from, { crit: !!crit, pierce });
      const second = targets.filter((t) => t !== target && alive(t))[0];
      if (second && (f.ability === 'cleave' || pierce)) dealt += this.hit(f, second, dmg, foes, !isAlly, from, { pierce });
      else if (second && (f.ability === 'splash' || f.arcana)) {
        const splash = f.splashFull ? f.atk : Math.max(1, Math.round(f.atk * 0.5));
        dealt += this.hit(f, second, splash, foes, !isAlly, from);
      }
      if (f.ability === 'frost' && alive(target) && !target.frosted) {
        target.frosted = true;
        target.cd *= 1.3;
        this.events.push({ type: 'proc', from, to: { ally: !isAlly, index: foes.indexOf(target) }, text: 'SLOWED', kind: 'frost' });
      }
      if (f.ability === 'curse' && alive(target) && target.atk > 1) {
        target.atk -= 1;
        this.events.push({ type: 'proc', from, to: { ally: !isAlly, index: foes.indexOf(target) }, text: '-1 ATK', kind: 'curse' });
      }
      if (f.ability === 'frenzy' && f.frenzy < 6) {
        f.frenzy += 1;
        f.cd *= 0.9;
        if (f.frenzy === 6) this.events.push({ type: 'proc', from, to: from, text: 'FRENZY!', kind: 'frenzy' });
      }
    }
    if (sp && f.attacks % sp.every === sp.every - 1) this.events.push({ type: 'charge', from, name: sp.name, kind: sp.kind, time: f.cd });
    if (f.lifesteal > 0 && dealt > 0 && f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + f.lifesteal);
      this.events.push({ type: 'heal', to: from, amount: f.lifesteal });
    }
    if (f.ability === 'heal') {
      let hurt = null;
      for (const a of side) {
        if (alive(a) && a.hp < a.maxHp && (!hurt || a.maxHp - a.hp > hurt.maxHp - hurt.hp)) hurt = a;
      }
      if (hurt) {
        hurt.hp = Math.min(hurt.maxHp, hurt.hp + 2);
        this.events.push({ type: 'heal', to: { ally: isAlly, index: side.indexOf(hurt) }, amount: 2 });
      }
    }
  }

  hit(f, t, dmg, line, targetIsAlly, from, opts = {}) {
    const dealt = Math.max(1, dmg - (opts.pierce ? 0 : t.armor));
    t.hp = Math.max(0, t.hp - dealt);
    const to = { ally: targetIsAlly, index: line.indexOf(t) };
    this.events.push({ type: 'damage', from, to, amount: dealt, boss: f.isBoss, crit: !!opts.crit });
    if (t.isBoss && t.phase === 1 && t.hp > 0 && t.hp <= t.maxHp * PHASE2.at) {
      t.phase = 2;
      t.cd *= PHASE2.cdMult;
      t.attacks = 0; // the first special comes after a short wind-up
      this.events.push({ type: 'phase', to });
    }
    if (!alive(t)) {
      if (targetIsAlly && this.allyRevive) {
        this.allyRevive = false;
        t.hp = Math.max(1, Math.round(t.maxHp * 0.5));
        this.events.push({ type: 'revive', to });
      } else {
        this.events.push({ type: 'death', to, boss: t.isBoss });
      }
    }
    return dealt;
  }
}
