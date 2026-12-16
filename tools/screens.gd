extends SceneTree
## Saves a screenshot of each game phase to build/screens/ for review.
## Needs a display: xvfb-run godot --path . --rendering-driver opengl3 -s tools/screens.gd

const Bot := preload("res://tests/bot.gd")
const OUT := "res://build/screens/"


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var game: Node = (load("res://scenes/game.tscn") as PackedScene).instantiate()
	game.auto_transition = false
	game.rng_seed = 777
	root.add_child(game)
	await _shot("1_starter")
	var bot := Bot.new()
	game.pick_starter(0)
	await _shot("2_shop")
	# Let the bot shop until it would fight, then show a mid-battle frame.
	while game.phase == game.Phase.SHOP:
		bot.act(game)
	for i in 150:
		await physics_frame
	await _shot("3_battle")
	# Jump to a stage 3 boss fight with a strong team and two relics.
	var run: Run = game.run
	game.phase = game.Phase.SHOP
	run.stage = 3
	run.round_i = 3
	run.relics = ["relic_drum", "relic_crown"]
	run.team = [
		{"id": "bulwark", "level": 3, "item": "item_shield"},
		{"id": "squire", "level": 2, "item": "item_sword"},
		{"id": "archer", "level": 2, "item": "item_bow"},
		{"id": "imp", "level": 1, "item": "item_staff"},
		{"id": "witch", "level": 1, "item": ""},
	]
	run.bag = "item_collar"
	await _shot("4_shop_late")
	game.info = Data.item_text("item_coin")
	await _shot("7_tooltip")
	game.info = ""
	run.bag = ""
	game.start_fight()
	for i in 200:
		await physics_frame
	await _shot("5_boss")
	game.phase = game.Phase.RELIC
	run.relic_offer = ["relic_feather", "relic_moon"]
	await _shot("6_relic")
	quit(0)


func _shot(name: String) -> void:
	for i in 10:
		await physics_frame
	await RenderingServer.frame_post_draw
	var img := root.get_texture().get_image()
	img.save_png(OUT + name + ".png")
	print("saved ", name)
