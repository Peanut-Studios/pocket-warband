extends SceneTree
## Automated playtest. Run: godot --headless --path . -s tests/playtest.gd
## Rule checks on Run, then the bot plays whole runs through the game scene.
## Exit code 0 = pass, 1 = fail. Update the bot when the mechanic changes;
## never delete checks to make it pass.

const Bot := preload("res://tests/bot.gd")
const MAX_FRAMES := 60 * 60 * 10  # ten minutes of play at 60 fps
const MIN_WINS := 4
const SEED := 12345

var _failures: PackedStringArray = []


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	_check_scene_loads("res://scenes/main_menu.tscn")
	_check_scene_loads("res://scenes/game_over.tscn")
	_check_scene_loads("res://scenes/game.tscn")
	_check_rules()
	await _bot_plays_a_run()
	await _idle_player_loses()
	if _failures.is_empty():
		print("PLAYTEST PASS")
		quit(0)
	else:
		for f in _failures:
			printerr("PLAYTEST FAIL: ", f)
		quit(1)


func _check_scene_loads(path: String) -> void:
	var packed := load(path) as PackedScene
	_check(packed != null, "%s loads" % path)
	if packed:
		var node := packed.instantiate()
		_check(node != null, "%s instantiates" % path)
		node.free()


## Shop, synergy, item, relic and reward rules, on Run directly.
func _check_rules() -> void:
	var a := Run.new(SEED)
	var b := Run.new(SEED + 1)
	_check(a.starter_offer.size() == 3, "3 starters offered")
	var differs := a.starter_offer != b.starter_offer
	a.pick_starter(0)
	b.pick_starter(0)
	differs = differs or str(a.shop) != str(b.shop)
	_check(differs, "two seeds give different runs")
	_check(a.team.size() == 1 and a.shop.size() == Data.SHOP_SIZE, "starter joins the team and the shop opens")

	# Buying a unit costs gold; buying a duplicate levels it up.
	var r := Run.new(SEED)
	r.pick_starter(0)
	var starter: String = r.team[0].id
	r.shop[0] = {"kind": "unit", "id": starter, "sold": false}
	r.shop[1] = {"kind": "item", "id": "item_sword", "sold": false}
	var gold := r.gold
	_check(r.buy(0) and r.gold == gold - Data.UNIT_COST, "buying a unit costs %d gold" % Data.UNIT_COST)
	_check(r.team.size() == 1 and int(r.team[0].level) == 2, "buying a duplicate levels it up")
	_check(not r.buy(0), "a sold offer cannot be bought again")
	_check(r.buy(1) and r.bag == "item_sword", "bought item goes to the bag")
	_check(r.equip(0) and r.team[0].item == "item_sword" and r.bag == "", "item equips from the bag")
	r.gold = 0
	_check(not r.reroll(), "reroll needs gold")

	# Tag synergy: two Knights get +1 armor, three get +2.
	var k := Run.new(SEED)
	k.team = [{"id": "squire", "level": 1, "item": ""}]
	var armor1 := k.build_team()[0].armor
	k.team.append({"id": "bulwark", "level": 1, "item": ""})
	var armor2 := k.build_team()[0].armor
	k.team.append({"id": "squire", "level": 1, "item": ""})
	var armor3 := k.build_team()[0].armor
	_check(armor2 == armor1 + 1 and armor3 == armor1 + 2, "Knight synergy armor %d/%d/%d" % [armor1, armor2, armor3])
	var m := Run.new(SEED)
	m.team = [{"id": "imp", "level": 1, "item": ""}, {"id": "witch", "level": 1, "item": ""}]
	_check(m.build_team()[0].atk == Data.UNITS.imp.atk + 1, "Mage synergy +1 attack")

	# Item/character synergy: an item is stronger on its favoured tag.
	var on_fav := Run.new(SEED)
	on_fav.team = [{"id": "archer", "level": 1, "item": "item_bow"}]
	var off_fav := Run.new(SEED)
	off_fav.team = [{"id": "boar", "level": 1, "item": "item_bow"}]
	_check(on_fav.build_team()[0].cd < Data.UNITS.archer.cd * 0.75, "Longbow speeds up a Ranger")
	_check(is_equal_approx(off_fav.build_team()[0].cd, Data.UNITS.boar.cd), "Longbow does not speed up a Beast")
	var collar := Run.new(SEED)
	collar.team = [{"id": "wolf", "level": 1, "item": "item_collar"}]
	_check(collar.build_team()[0].lifesteal == 2, "Fang Collar gives a Beast lifesteal")

	# Relics boost the whole team; Twin Crown turns on tag bonuses early.
	var rel := Run.new(SEED)
	rel.team = [{"id": "wolf", "level": 1, "item": ""}, {"id": "squire", "level": 1, "item": ""}]
	var hp_before := rel.build_team()[1].max_hp
	rel.relics = ["relic_banner"]
	_check(rel.build_team()[1].max_hp == hp_before + 6, "Iron Banner adds 6 HP")
	rel.relics = ["relic_crown"]
	_check(rel.tag_tier("Knight") == 1, "Twin Crown counts one extra unit")

	# Rewards: a win pays gold, a loss costs a heart, a boss win offers relics.
	var w := Run.new(SEED)
	w.pick_starter(0)
	var g0 := w.gold
	w.finish_fight(true)
	_check(w.gold == g0 + Data.WIN_GOLD and w.round_i == 2, "a win pays %d gold and advances" % Data.WIN_GOLD)
	w.finish_fight(false)
	_check(w.hearts == Data.START_HEARTS - 1, "a loss costs a heart")
	_check(w.is_boss_round(), "third fight of a stage is the boss")
	var boss_line := w.build_enemies()
	_check(boss_line[-1].is_boss, "boss round puts a boss in the enemy line")
	_check(not w.finish_fight(false) and w.is_boss_round(), "losing to a boss means fighting it again")
	_check(w.finish_fight(true) and w.relic_offer.size() == 2, "beating a boss offers 2 relics")
	w.pick_relic(0)
	_check(w.relics.size() == 1 and w.stage == 2 and w.round_i == 1, "picking a relic starts the next stage")


func _new_game(seed_value: int) -> Node:
	var game: Node = (load("res://scenes/game.tscn") as PackedScene).instantiate()
	game.auto_transition = false
	game.rng_seed = seed_value
	root.add_child(game)
	return game


## The bot plays a whole run at normal speed, like a player would.
func _bot_plays_a_run() -> void:
	var game := _new_game(SEED)
	var bot := Bot.new()
	var frames := 0
	var battle_frames := 0
	var battles := 0
	var max_team := 0
	var was_battle := false
	while frames < MAX_FRAMES and game.phase != game.Phase.OVER:
		bot.act(game)
		await physics_frame
		frames += 1
		var in_battle: bool = game.phase == game.Phase.BATTLE
		if in_battle:
			battle_frames += 1
		if in_battle and not was_battle:
			battles += 1
		was_battle = in_battle
		max_team = maxi(max_team, game.run.team.size())
	var run: Run = game.run
	print("bot: frames=%d battles=%d wins=%d stage=%d victory=%s gold=%d relics=%s bought=%d equipped=%d team=%s" % [
		frames, battles, run.wins, run.stage, run.victory, run.gold, run.relics, bot.bought, bot.equipped, run.team])
	_check(game.phase == game.Phase.OVER, "the run ends")
	_check(run.wins >= MIN_WINS, "bot wins at least %d fights (got %d)" % [MIN_WINS, run.wins])
	_check(bot.bought >= 3 and max_team >= 3, "bot builds a team of 3+ in the shop")
	_check(bot.equipped >= 1, "bot equips an item")
	_check(bot.relics_picked >= 1 and run.relics.size() == bot.relics_picked, "boss wins give relics")
	var avg := battle_frames / 60.0 / maxf(1.0, battles)
	_check(avg > 3.0 and avg < Battle.TIME_LIMIT, "fights last 3-30 s on average (%.1f s)" % avg)
	game.queue_free()


## A player who never buys anything must lose the run.
func _idle_player_loses() -> void:
	var game := _new_game(SEED)
	var bot := Bot.new()
	bot.shopping = false
	var frames := 0
	while frames < MAX_FRAMES and game.phase != game.Phase.OVER:
		bot.act(game)
		await physics_frame
		frames += 1
	var run: Run = game.run
	_check(game.phase == game.Phase.OVER and not run.victory and run.hearts <= 0, "idle player loses the run (after %d frames, %d wins)" % [frames, run.wins])
	game.queue_free()


func _check(ok: bool, what: String) -> void:
	if ok:
		print("ok   ", what)
	else:
		_failures.append(what)
