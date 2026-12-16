// Playtest bot. Decides one action at a time, the way a player would click.
// Used by tests/playtest.mjs (rules in Node) and tests/smoke.mjs (real clicks in a browser).
// Strategy: stay in the starter's tag, level up owned units, put items on units
// of the item's favoured tag, tank in front.
import { UNITS, ITEMS, RULES } from './data.js';

const MAX_REROLLS = 3;

export class Bot {
  constructor({ shopping = true } = {}) {
    this.shopping = shopping; // false = the idle player, who never buys
    this.rerolls = 0;
    this.bought = 0;
    this.equipped = 0;
    this.relicsPicked = 0;
  }

  // phase: 'starter' | 'shop' | 'relic'. Returns {type, index?, a?, b?}.
  decide(run, phase) {
    if (phase === 'starter') { this.rerolls = 0; return { type: 'starter', index: 0 }; }
    if (phase === 'relic') { this.rerolls = 0; this.relicsPicked += 1; return { type: 'relic', index: 0 }; }
    if (!this.shopping) return { type: 'fight' };
    if (run.bag) {
      const t = itemTarget(run, run.bag);
      if (t >= 0) { this.equipped += 1; return { type: 'equip', index: t }; }
    }
    const pick = bestOffer(run);
    if (pick >= 0) { this.bought += 1; return { type: 'buy', index: pick }; }
    if (this.rerolls < MAX_REROLLS && run.gold >= RULES.rerollCost + RULES.unitCost) {
      this.rerolls += 1;
      return { type: 'reroll' };
    }
    const swap = orderTeam(run);
    if (swap) return { type: 'swap', a: swap[0], b: swap[1] };
    this.rerolls = 0;
    return { type: 'fight' };
  }
}

function focusTag(run) { return run.team.length ? UNITS[run.team[0].id].tag : ''; }

function bestOffer(run) {
  let best = -1;
  let bestScore = 0;
  const focus = focusTag(run);
  run.shop.forEach((o, i) => {
    if (!run.canBuy(i)) return;
    let score = 0;
    if (o.kind === 'unit') score = run.findUnit(o.id) >= 0 ? 4 : UNITS[o.id].tag === focus ? 5 : 2;
    else if (itemTarget(run, o.id) >= 0) score = 3;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

// Best unit for an item: favoured tag without an item, else any unit without one.
function itemTarget(run, item) {
  let fallback = -1;
  for (let i = 0; i < run.team.length; i++) {
    if (run.team[i].item) continue;
    if (UNITS[run.team[i].id].tag === ITEMS[item].tag) return i;
    if (fallback < 0) fallback = i;
  }
  return fallback;
}

// The first swap that moves a higher max HP unit forward, or null when sorted.
function orderTeam(run) {
  const f = run.buildTeam();
  for (let a = 0; a < f.length; a++) {
    let best = a;
    for (let b = a + 1; b < f.length; b++) if (f[b].maxHp > f[best].maxHp) best = b;
    if (best !== a) return [a, best];
  }
  return null;
}
