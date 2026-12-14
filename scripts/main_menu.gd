extends Control
## Title screen. Press the action button to start.

@export var title: String = "POCKET WARBAND"


func _ready() -> void:
	$Title.text = title
	$Best.text = "BEST %d" % GameState.high_score


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("action"):
		get_tree().change_scene_to_file("res://scenes/game.tscn")
