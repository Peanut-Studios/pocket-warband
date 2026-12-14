extends SceneTree
## Automated playtest. Run: godot --headless --path . -s tests/playtest.gd
## A simple bot plays the game scene. Exit code 0 = pass, 1 = fail.
## Every game must keep a playtest like this passing. Update the bot when the
## mechanic changes; never delete checks to make it pass.

const MAX_FRAMES := 60 * 60  # one minute of play at 60 fps
const MIN_SCORE := 3

var _failures: PackedStringArray = []


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	_check_scene_loads("res://scenes/main_menu.tscn")
	_check_scene_loads("res://scenes/game_over.tscn")
	await _play_game()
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


func _play_game() -> void:
	var game: Node = (load("res://scenes/game.tscn") as PackedScene).instantiate()
	game.auto_transition = false
	game.rng_seed = 12345
	root.add_child(game)

	var start_y: float = game.player_pos.y
	var jumped := false
	var frames := 0
	while frames < MAX_FRAMES and not game.is_over:
		# Bot: jump when the next block is close.
		var d: float = game.next_obstacle_distance()
		if d < 18.0 and d > 0.0 and game.on_ground():
			Input.action_press("action")
		else:
			Input.action_release("action")
		await physics_frame
		frames += 1
		if game.player_pos.y < start_y - 4.0:
			jumped = true

	_check(jumped, "player can jump")
	_check(game.score >= MIN_SCORE, "bot scores at least %d (got %d)" % [MIN_SCORE, game.score])
	print("frames=%d score=%d over=%s" % [frames, game.score, game.is_over])
	game.queue_free()


## If the player does nothing, the game must end (collisions work).
func _idle_player_loses() -> void:
	var game: Node = (load("res://scenes/game.tscn") as PackedScene).instantiate()
	game.auto_transition = false
	game.rng_seed = 12345
	root.add_child(game)
	Input.action_release("action")
	var frames := 0
	while frames < MAX_FRAMES and not game.is_over:
		await physics_frame
		frames += 1
	_check(game.is_over, "idle player loses (after %d frames)" % frames)
	game.queue_free()


func _check(ok: bool, what: String) -> void:
	if ok:
		print("ok   ", what)
	else:
		_failures.append(what)
