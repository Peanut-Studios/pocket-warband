// The rules of one run: gold, hearts, team, shop, stages, relics. No drawing.
// A team member is {id, level, item}. A shop offer is {kind: 'unit'|'item', id, sold}.
import { TAGS, TIERS, UNITS, ENEMIES, BOSSES, ITEMS, RELICS, RULES } from './data.js';
import { makeRng } from './rng.js';
import { makeFighter } from './battle.js';

export class Run {
  constructor(seed = 0) {
    this.rng = makeRng(seed);
    this.gold = RULES.startGold;
    this.hearts = RULES.startHearts;
    this.stage = 1;
    this.round = 1;
    this.wins = 0;
    this.team = [];
    this.bag = '';
    this.shop = [];
    this.relics = [];
    this.starterOffer = this.rng.pickDistinct(Object.keys(UNITS), 3);
    this.relicOffer = [];
    this.nextEnemies = []; // ids of the coming fight, shown as a scouting preview
    this.over = false;
    this.victory = false;
  }

  pickStarter(i) {
    this.team = [{ id: this.starterOffer[i], level: 1, item: '' }];
    this.starterOffer = [];
    this.openShop();
  }

  openShop() {
    this.rollShop();
    this.nextEnemies = this.scoutEnemies();
  }

  rollShop() {
    this.shop = [];
    for (let i = 0; i < RULES.shopSize; i++) {
      if (this.rng.next() < 0.65) this.shop.push({ kind: 'unit', id: this.rng.pick(Object.keys(UNITS)), sold: false });
      else this.shop.push({ kind: 'item', id: this.rng.pick(Object.keys(ITEMS)), sold: false });
    }
  }

  reroll() {
    if (this.gold < RULES.rerollCost) return false;
    this.gold -= RULES.rerollCost;
    this.rollShop();
    return true;
  }

  canBuy(i) {
    const o = this.shop[i];
    if (!o || o.sold) return false;
    if (o.kind === 'unit') {
      const owned = this.findUnit(o.id);
      if (owned >= 0) return this.gold >= RULES.unitCost && this.team[owned].level < RULES.maxLevel;
      return this.gold >= RULES.unitCost && this.team.length < RULES.teamMax;
    }
    return this.gold >= RULES.itemCost && this.bag === '';
  }

  // Why an offer can't be bought, for the shop button.
  buyBlock(i) {
    const o = this.shop[i];
    if (!o || o.sold) return 'Sold';
    const cost = o.kind === 'unit' ? RULES.unitCost : RULES.itemCost;
    if (o.kind === 'unit') {
      const owned = this.findUnit(o.id);
      if (owned >= 0 && this.team[owned].level >= RULES.maxLevel) return 'Max level';
      if (owned < 0 && this.team.length >= RULES.teamMax) return 'Team full';
    } else if (this.bag !== '') return 'Bag full';
    if (this.gold < cost) return 'Need gold';
    return '';
  }

  buy(i) {
    if (!this.canBuy(i)) return false;
    const o = this.shop[i];
    o.sold = true;
    if (o.kind === 'unit') {
      this.gold -= RULES.unitCost;
      const owned = this.findUnit(o.id);
      if (owned >= 0) this.team[owned].level += 1;
      else this.team.push({ id: o.id, level: 1, item: '' });
    } else {
      this.gold -= RULES.itemCost;
      this.bag = o.id;
    }
    return true;
  }

  // Moves the bag item onto a unit. The unit's old item goes back to the bag.
  equip(unitIndex) {
    if (this.bag === '' || unitIndex < 0 || unitIndex >= this.team.length) return false;
    const old = this.team[unitIndex].item;
    this.team[unitIndex].item = this.bag;
    this.bag = old;
    return true;
  }

  swap(a, b) {
    if (a >= 0 && b >= 0 && a < this.team.length && b < this.team.length) {
      [this.team[a], this.team[b]] = [this.team[b], this.team[a]];
    }
  }

  findUnit(id) { return this.team.findIndex((u) => u.id === id); }

  isBossRound() { return this.round === RULES.roundsPerStage; }

  // Units per tag, counting Twin Crown.
  tagCounts() {
    const counts = Object.fromEntries(TAGS.map((t) => [t, 0]));
    for (const u of this.team) counts[UNITS[u.id].tag] += 1;
    if (this.relics.includes('relic_crown')) for (const t of TAGS) if (counts[t] > 0) counts[t] += 1;
    return counts;
  }

  // 0 = no bonus, 1 = bonus (2+ units), 2 = big bonus (4+ units).
  tagTier(tag) {
    const n = this.tagCounts()[tag];
    return n >= TIERS[1] ? 2 : n >= TIERS[0] ? 1 : 0;
  }

  itemFx(u) {
    const it = ITEMS[u.item];
    return UNITS[u.id].tag === it.tag ? it.fav : it.base;
  }

  winGold() {
    let g = RULES.winGold;
    for (const u of this.team) if (u.item) g += this.itemFx(u).gold || 0;
    if (this.relics.includes('relic_idol')) g += 3;
    return g;
  }

  buildTeam() {
    return this.team.map((u) => {
      const def = UNITS[u.id];
      const f = makeFighter(def, u.id);
      f.level = u.level;
      f.maxHp = Math.round(f.maxHp * (1 + 0.5 * (u.level - 1)));
      f.atk += u.level - 1;
      const tier = this.tagTier(def.tag);
      if (def.tag === 'Knight') { f.armor += [0, 1, 3][tier]; f.maxHp += tier === 2 ? 8 : 0; }
      if (def.tag === 'Ranger') { f.cd *= [1, 0.8, 0.55][tier]; f.volley = tier === 2; }
      if (def.tag === 'Beast') { f.maxHp += [0, 4, 10][tier]; f.lifesteal += tier === 2 ? 2 : 0; }
      if (def.tag === 'Mage') {
        f.atk += [0, 1, 3][tier];
        f.arcana = tier === 2;
      }
      if (u.item) {
        f.item = u.item;
        const fx = this.itemFx(u);
        f.atk += fx.atk || 0;
        f.maxHp += fx.hp || 0;
        f.armor += fx.armor || 0;
        f.cd *= fx.cdMult || 1;
        f.lifesteal += fx.lifesteal || 0;
        f.splashFull = !!fx.splashFull;
      }
      if (this.relics.includes('relic_drum')) f.cd *= 0.85;
      if (this.relics.includes('relic_banner')) f.maxHp += 6;
      if (this.relics.includes('relic_moon')) f.lifesteal += 1;
      f.hp = f.maxHp;
      return f;
    });
  }

  scoutEnemies() {
    if (this.isBossRound()) {
      const boss = BOSSES[this.stage - 1];
      return [...boss.minions, boss.id];
    }
    const count = Math.min(RULES.teamMax, this.stage + this.round);
    const ids = [];
    for (let i = 0; i < count; i++) ids.push(this.rng.pick(Object.keys(ENEMIES)));
    return ids;
  }

  buildEnemies() {
    const hpMult = 1 + 0.7 * (this.stage - 1) + 0.25 * (this.round - 1);
    const atkBonus = 2 * (this.stage - 1) + (this.round - 1);
    return this.nextEnemies.map((id) => {
      const boss = BOSSES.find((b) => b.id === id);
      if (boss) {
        const b = makeFighter(boss, boss.id);
        b.isBoss = true;
        return b;
      }
      const f = makeFighter(ENEMIES[id], id);
      f.maxHp = Math.round(f.maxHp * hpMult);
      f.hp = f.maxHp;
      f.atk += atkBonus;
      return f;
    });
  }

  // Applies a finished fight. Returns true when a relic must be picked.
  finishFight(won) {
    if (won) {
      this.wins += 1;
      this.gold += this.winGold();
      if (this.isBossRound()) {
        if (this.stage === RULES.stages) {
          this.victory = true;
          this.over = true;
          return false;
        }
        this.relicOffer = this.rng.pickDistinct(Object.keys(RELICS).filter((r) => !this.relics.includes(r)), 2);
        return true;
      }
      this.round += 1;
    } else {
      this.hearts -= 1;
      this.gold += RULES.lossGold;
      if (this.hearts <= 0) {
        this.over = true;
        return false;
      }
      if (!this.isBossRound()) this.round += 1;
    }
    this.openShop();
    return false;
  }

  pickRelic(i) {
    this.relics.push(this.relicOffer[i]);
    this.relicOffer = [];
    this.stage += 1;
    this.round = 1;
    this.openShop();
  }
}
