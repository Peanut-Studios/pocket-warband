extends SceneTree
## Balance check: the playtest bot plays many seeded runs at high speed.
## Run: godot --headless --path . -s tools/balance.gd -- [runs]

const Bot := preload("res://tests/bot.gd")


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var n := int(args[0]) if args.size() > 0 else 100
	var hist := {}
	var victories := 0
	var stage_reached := {}
	for s in n:
		var game: Node = (load("res://scenes/game.tscn") as PackedScene).instantiate()
		game.auto_transition = false
		game.rng_seed = 1000 + s
		game.battle_speed = 30
		root.add_child(game)
		var bot := Bot.new()
		bot.shopping = OS.get_environment("IDLE") == ""
		var frames := 0
		while game.phase != game.Phase.OVER and frames < 20000:
			bot.act(game)
			await physics_frame
			frames += 1
		var run: Run = game.run
		if OS.get_environment("VERBOSE") != "":
			print("seed %d frames %d phase %d wins %d stage %d gold %d team %s" % [s, frames, game.phase, run.wins, run.stage, run.gold, run.team])
		hist[run.wins] = hist.get(run.wins, 0) + 1
		stage_reached[run.stage] = stage_reached.get(run.stage, 0) + 1
		if run.victory:
			victories += 1
		game.queue_free()
	var keys := hist.keys()
	keys.sort()
	for k in keys:
		print("wins %d: %d" % [k, hist[k]])
	print("stage reached: ", stage_reached)
	print("victory rate: %d/%d" % [victories, n])
	quit(0)
