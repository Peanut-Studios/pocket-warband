extends Node2D
## Sample game: one-button runner. Jump over blocks; each block passed is a point.
## Replace this file (and game.tscn) with the new game's core loop.

signal finished(score: int)

const GROUND_Y := 150.0
const GRAVITY := 700.0
const JUMP_VELOCITY := -230.0
const SCROLL_SPEED := 90.0
const PLAYER_SIZE := Vector2(10, 10)
const PLAYER_X := 48.0
const SPAWN_MIN := 1.1
const SPAWN_MAX := 1.9

## Tests set this to false so the game does not change scenes.
@export var auto_transition: bool = true
## 0 means random each run. Tests use a fixed seed.
@export var rng_seed: int = 0

var player_pos := Vector2(PLAYER_X, GROUND_Y - PLAYER_SIZE.y)
var velocity_y := 0.0
var obstacles: Array[Rect2] = []
var score: int = 0
var is_over: bool = false

var _rng := RandomNumberGenerator.new()
var _spawn_in := 1.0


func _ready() -> void:
	if rng_seed != 0:
		_rng.seed = rng_seed
	else:
		_rng.randomize()


func _physics_process(delta: float) -> void:
	if is_over:
		return
	if Input.is_action_just_pressed("action"):
		jump()
	_move_player(delta)
	_move_obstacles(delta)
	_spawn(delta)
	if _hit_obstacle():
		_end()
	queue_redraw()


func jump() -> void:
	if on_ground():
		velocity_y = JUMP_VELOCITY


func on_ground() -> bool:
	return player_pos.y >= GROUND_Y - PLAYER_SIZE.y


## Distance from the player's front edge to the next block, or INF.
func next_obstacle_distance() -> float:
	for o in obstacles:
		if o.end.x >= PLAYER_X:
			return o.position.x - (PLAYER_X + PLAYER_SIZE.x)
	return INF


func _move_player(delta: float) -> void:
	velocity_y += GRAVITY * delta
	player_pos.y += velocity_y * delta
	if on_ground():
		player_pos.y = GROUND_Y - PLAYER_SIZE.y
		velocity_y = 0.0


func _move_obstacles(delta: float) -> void:
	for i in obstacles.size():
		var o := obstacles[i]
		var was_ahead := o.end.x >= PLAYER_X
		o.position.x -= SCROLL_SPEED * delta
		obstacles[i] = o
		if was_ahead and o.end.x < PLAYER_X:
			score += 1
	obstacles = obstacles.filter(func(o: Rect2) -> bool: return o.end.x > -8.0)


func _spawn(delta: float) -> void:
	_spawn_in -= delta
	if _spawn_in > 0.0:
		return
	_spawn_in = _rng.randf_range(SPAWN_MIN, SPAWN_MAX)
	var h := float(_rng.randi_range(8, 16))
	obstacles.append(Rect2(330.0, GROUND_Y - h, 8.0, h))


func _hit_obstacle() -> bool:
	var player := Rect2(player_pos, PLAYER_SIZE)
	for o in obstacles:
		if player.intersects(o):
			return true
	return false


func _end() -> void:
	is_over = true
	GameState.record_score(score)
	finished.emit(score)
	if auto_transition:
		get_tree().change_scene_to_file("res://scenes/game_over.tscn")


func _draw() -> void:
	draw_rect(Rect2(0, 0, 320, 180), Palette.BG)
	draw_rect(Rect2(0, GROUND_Y, 320, 180 - GROUND_Y), Palette.TEAL)
	draw_rect(Rect2(0, GROUND_Y, 320, 2), Palette.GREEN)
	for o in obstacles:
		draw_rect(o, Palette.RED)
	draw_rect(Rect2(player_pos, PLAYER_SIZE), Palette.YELLOW)
	draw_rect(Rect2(player_pos + Vector2(6, 2), Vector2(2, 2)), Palette.BG)
	draw_string(ThemeDB.fallback_font, Vector2(8, 16), str(score), HORIZONTAL_ALIGNMENT_LEFT, -1, 8, Palette.WHITE)
