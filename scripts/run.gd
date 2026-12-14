class_name Run
extends RefCounted
## The rules of one run: gold, hearts, team, shop, stages, relics. No drawing.
## A team member is {id: String, level: int, item: String}.
## A shop offer is {kind: "unit" | "item", id: String, sold: bool}.

var rng := RandomNumberGenerator.new()
var gold: int = Data.START_GOLD
var hearts: int = Data.START_HEARTS
var stage: int = 1
var round_i: int = 1
var wins: int = 0
var team: Array[Dictionary] = []
var bag: String = ""
var shop: Array[Dictionary] = []
var relics: Array[String] = []
var starter_offer: Array[String] = []
var relic_offer: Array[String] = []
var over: bool = false
var victory: bool = false


func _init(seed_value: int = 0) -> void:
	if seed_value != 0:
		rng.seed = seed_value
	else:
		rng.randomize()
	starter_offer = _pick_distinct(Data.UNITS.keys(), 3)


func pick_starter(i: int) -> void:
	team = [{"id": starter_offer[i], "level": 1, "item": ""}]
	starter_offer = []
	roll_shop()


func roll_shop() -> void:
	shop.clear()
	for i in Data.SHOP_SIZE:
		if rng.randf() < 0.65:
			shop.append({"kind": "unit", "id": _pick(Data.UNITS.keys()), "sold": false})
		else:
			shop.append({"kind": "item", "id": _pick(Data.ITEMS.keys()), "sold": false})


func reroll() -> bool:
	if gold < Data.REROLL_COST:
		return false
	gold -= Data.REROLL_COST
	roll_shop()
	return true


func can_buy(i: int) -> bool:
	if i < 0 or i >= shop.size() or shop[i].sold:
		return false
	var offer := shop[i]
	if offer.kind == "unit":
		var owned := find_unit(offer.id)
		if owned >= 0:
			return gold >= Data.UNIT_COST and int(team[owned].level) < Data.MAX_LEVEL
		return gold >= Data.UNIT_COST and team.size() < Data.TEAM_MAX
	return gold >= Data.ITEM_COST and bag == ""


func buy(i: int) -> bool:
	if not can_buy(i):
		return false
	var offer := shop[i]
	offer.sold = true
	if offer.kind == "unit":
		gold -= Data.UNIT_COST
		var owned := find_unit(offer.id)
		if owned >= 0:
			team[owned].level = int(team[owned].level) + 1
		else:
			team.append({"id": offer.id, "level": 1, "item": ""})
	else:
		gold -= Data.ITEM_COST
		bag = offer.id
	return true


## Moves the bag item onto a unit. A unit's old item goes back to the bag.
func equip(unit_index: int) -> bool:
	if bag == "" or unit_index < 0 or unit_index >= team.size():
		return false
	var old: String = team[unit_index].item
	team[unit_index].item = bag
	bag = old
	return true


func swap(a: int, b: int) -> void:
	if a >= 0 and b >= 0 and a < team.size() and b < team.size():
		var t := team[a]
		team[a] = team[b]
		team[b] = t


func find_unit(id: String) -> int:
	for i in team.size():
		if team[i].id == id:
			return i
	return -1


func is_boss_round() -> bool:
	return round_i == Data.ROUNDS_PER_STAGE


## Units per tag, counting Twin Crown.
func tag_counts() -> Dictionary:
	var counts := {}
	for t in Data.TAGS:
		counts[t] = 0
	for u in team:
		counts[Data.UNITS[u.id].tag] += 1
	if relics.has("relic_crown"):
		for t in Data.TAGS:
			if counts[t] > 0:
				counts[t] += 1
	return counts


## 0 = no bonus, 1 = bonus (2+ units), 2 = double bonus (3+ units).
func tag_tier(tag: String) -> int:
	var n: int = tag_counts()[tag]
	return 2 if n >= 3 else (1 if n >= 2 else 0)


func win_gold() -> int:
	var g := Data.WIN_GOLD
	for u in team:
		if u.item != "":
			g += int(_item_fx(u).get("gold", 0))
	if relics.has("relic_idol"):
		g += 3
	return g


func build_team() -> Array[Fighter]:
	var out: Array[Fighter] = []
	for u in team:
		var def: Dictionary = Data.UNITS[u.id]
		var f := Fighter.make(def, u.id)
		var lvl := int(u.level)
		f.level = lvl
		f.max_hp = roundi(f.max_hp * (1.0 + 0.5 * (lvl - 1)))
		f.atk += lvl - 1
		var tier := tag_tier(def.tag)
		match def.tag:
			"Knight": f.armor += tier
			"Ranger": f.cd *= pow(0.8, tier)
			"Beast": f.max_hp += 4 * tier
			"Mage": f.atk += tier
		if u.item != "":
			f.item = u.item
			var fx := _item_fx(u)
			f.atk += int(fx.get("atk", 0))
			f.max_hp += int(fx.get("hp", 0))
			f.armor += int(fx.get("armor", 0))
			f.cd *= float(fx.get("cd_mult", 1.0))
			f.lifesteal += int(fx.get("lifesteal", 0))
			f.splash_full = fx.has("splash_full")
		if relics.has("relic_drum"): f.cd *= 0.85
		if relics.has("relic_banner"): f.max_hp += 6
		if relics.has("relic_moon"): f.lifesteal += 1
		f.hp = f.max_hp
		out.append(f)
	return out


func build_enemies() -> Array[Fighter]:
	var out: Array[Fighter] = []
	var hp_mult := 1.0 + 0.7 * (stage - 1) + 0.25 * (round_i - 1)
	var atk_bonus := 2 * (stage - 1) + (round_i - 1)
	if is_boss_round():
		var boss: Dictionary = Data.BOSSES[stage - 1]
		for m: String in boss.minions:
			out.append(_enemy(m, hp_mult, atk_bonus))
		var b := Fighter.make(boss, boss.id)
		b.is_boss = true
		out.append(b)
		return out
	var count := mini(Data.TEAM_MAX, stage + round_i)
	for i in count:
		out.append(_enemy(_pick(Data.ENEMIES.keys()), hp_mult, atk_bonus))
	return out


## Applies a finished fight. Returns true when a relic must be picked.
func finish_fight(won: bool) -> bool:
	if won:
		wins += 1
		gold += win_gold()
		if is_boss_round():
			if stage == Data.STAGES:
				victory = true
				over = true
				return false
			relic_offer = _pick_distinct(Data.RELICS.keys().filter(func(r: String) -> bool: return not relics.has(r)), 2)
			return true
		round_i += 1
	else:
		hearts -= 1
		gold += Data.LOSS_GOLD
		if hearts <= 0:
			over = true
			return false
		if not is_boss_round():
			round_i += 1
	roll_shop()
	return false


func pick_relic(i: int) -> void:
	relics.append(relic_offer[i])
	relic_offer = []
	stage += 1
	round_i = 1
	roll_shop()


func _item_fx(u: Dictionary) -> Dictionary:
	var it: Dictionary = Data.ITEMS[u.item]
	return it.fav if Data.UNITS[u.id].tag == it.tag else it.base


func _enemy(id: String, hp_mult: float, atk_bonus: int) -> Fighter:
	var f := Fighter.make(Data.ENEMIES[id], id)
	f.max_hp = roundi(f.max_hp * hp_mult)
	f.hp = f.max_hp
	f.atk += atk_bonus
	return f


func _pick(list: Array) -> String:
	return list[rng.randi_range(0, list.size() - 1)]


func _pick_distinct(list: Array, n: int) -> Array[String]:
	var pool := list.duplicate()
	var out: Array[String] = []
	while out.size() < n and not pool.is_empty():
		out.append(pool.pop_at(rng.randi_range(0, pool.size() - 1)))
	return out
