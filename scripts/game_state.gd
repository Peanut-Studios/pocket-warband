extends Node
## Autoload: input setup, scores and saving. Shared by every scene.

const SAVE_PATH := "user://save.cfg"

var last_score: int = 0
var last_victory: bool = false
var high_score: int = 0


func _ready() -> void:
	_register_inputs()
	_load()


## One "action" button: Space, Enter, left click or a tap.
func _register_inputs() -> void:
	if InputMap.has_action("action"):
		return
	InputMap.add_action("action")
	for key: Key in [KEY_SPACE, KEY_ENTER, KEY_UP, KEY_W]:
		var ev := InputEventKey.new()
		ev.physical_keycode = key
		InputMap.action_add_event("action", ev)
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	InputMap.action_add_event("action", click)
	var touch := InputEventScreenTouch.new()
	InputMap.action_add_event("action", touch)


func record_score(score: int, victory: bool = false) -> void:
	last_score = score
	last_victory = victory
	if score > high_score:
		high_score = score
		_save()


func _load() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) == OK:
		high_score = int(cfg.get_value("scores", "high", 0))


func _save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("scores", "high", high_score)
	cfg.save(SAVE_PATH)
