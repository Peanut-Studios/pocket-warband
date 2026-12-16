extends SceneTree
## Renders the itch.io cover (630x500) to itch/cover.png from tools/cover_art.gd.
## Needs a display: xvfb-run -a godot --path . --rendering-driver opengl3 -s tools/cover.gd
## itch.io has no API for covers: upload itch/cover.png on the game's edit page by hand.

const SIZE := Vector2i(315, 250)  # drawn at half size, scaled 2x with nearest filtering
const OUT := "res://itch/cover.png"


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	root.content_scale_size = SIZE
	root.size = SIZE * 2
	var art := Node2D.new()
	art.set_script(load("res://tools/cover_art.gd"))
	root.add_child(art)
	# Textures and glyphs load on the first draw; draw again once they are ready.
	for i in 5:
		await process_frame
	art.queue_redraw()
	for i in 5:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := root.get_texture().get_image()
	if img.get_size() != SIZE:
		img.resize(SIZE.x, SIZE.y, Image.INTERPOLATE_NEAREST)
	img.resize(SIZE.x * 2, SIZE.y * 2, Image.INTERPOLATE_NEAREST)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://itch"))
	img.save_png(OUT)
	print("saved ", OUT, " ", img.get_size())
	quit(0)
