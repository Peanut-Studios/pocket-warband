extends Control
## Shows the score. Press the action button to play again.

const INPUT_DELAY := 0.4
var _ready_for_input := false


func _ready() -> void:
	$Score.text = "SCORE %d" % GameState.last_score
	$Best.text = "BEST %d" % GameState.high_score
	await get_tree().create_timer(INPUT_DELAY).timeout
	_ready_for_input = true


func _unhandled_input(event: InputEvent) -> void:
	if _ready_for_input and event.is_action_pressed("action"):
		get_tree().change_scene_to_file("res://scenes/game.tscn")
