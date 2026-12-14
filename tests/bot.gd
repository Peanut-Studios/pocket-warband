extends RefCounted
## Playtest bot. Plays the game scene through the same methods a click uses.
## Strategy: stay in the starter's tag, level up owned units, put items on units
## of the item's favoured tag, tank in front.

const MAX_REROLLS := 3

var rerolls: int = 0
var bought: int = 0
var equipped: int = 0
var relics_picked: int = 0
## Off: never buy anything (the idle player).
var shopping: bool = true


## One decision for the current phase. Call once per frame.
func act(game: Node) -> void:
	var run: Run = game.run
	match game.phase:
		game.Phase.STARTER:
			game.pick_starter(0)
			rerolls = 0
		game.Phase.RELIC:
			game.pick_relic(0)
			relics_picked += 1
			rerolls = 0
		game.Phase.SHOP:
			if not shopping:
				game.start_fight()
				return
			if run.bag != "":
				var target := _item_target(run)
				if target >= 0:
					game.click_unit(target)
					equipped += 1
					return
			var pick := _best_offer(run)
			if pick >= 0 and game.buy(pick):
				bought += 1
				return
			if rerolls < MAX_REROLLS and run.gold >= Data.REROLL_COST + Data.UNIT_COST:
				rerolls += 1
				game.reroll()
				return
			_order_team(game)
			rerolls = 0
			game.start_fight()


func _focus_tag(run: Run) -> String:
	return Data.UNITS[run.team[0].id].tag if not run.team.is_empty() else ""


func _best_offer(run: Run) -> int:
	var best := -1
	var best_score := 0
	var focus := _focus_tag(run)
	for i in run.shop.size():
		if not run.can_buy(i):
			continue
		var o := run.shop[i]
		var score := 0
		if o.kind == "unit":
			if run.find_unit(o.id) >= 0:
				score = 4
			elif Data.UNITS[o.id].tag == focus:
				score = 5
			else:
				score = 2
		elif _item_target(run, o.id) >= 0:
			score = 3
		if score > best_score:
			best_score = score
			best = i
	return best


## Best unit for an item: favoured tag without an item, else any unit without one.
func _item_target(run: Run, item: String = "") -> int:
	if item == "":
		item = run.bag
	var fallback := -1
	for i in run.team.size():
		if run.team[i].item != "":
			continue
		if Data.UNITS[run.team[i].id].tag == Data.ITEMS[item].tag:
			return i
		if fallback < 0:
			fallback = i
	return fallback


## Highest max HP in front, using the swap clicks.
func _order_team(game: Node) -> void:
	var run: Run = game.run
	var fighters := run.build_team()
	for a in run.team.size():
		var best := a
		for b in range(a + 1, run.team.size()):
			if fighters[b].max_hp > fighters[best].max_hp:
				best = b
		if best != a:
			game.click_unit(a)
			game.click_unit(best)
			var t := fighters[a]
			fighters[a] = fighters[best]
			fighters[best] = t
