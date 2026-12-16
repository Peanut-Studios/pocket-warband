extends Node2D
## The itch.io cover art, drawn at 315x250 (saved at 2x). Edit freely per game.

const FONT_PATH := "res://assets/fonts/game_font.ttf"
const TITLE := "POCKET WARBAND"
const SUBTITLE := "AUTO BATTLER ROGUELITE"
const FLOOR_Y := 194.0
const TEAM: Array[String] = ["witch", "archer", "wolf", "squire"]
const BOSS := "boss_king"
const ICONS: Array[String] = ["item_sword", "item_bow", "item_staff", "relic_crown", "relic_feather", "item_shield"]


var _cache := {}
var _font: Font = ThemeDB.fallback_font


func _ready() -> void:
	if ResourceLoader.exists(FONT_PATH):
		var ff: FontFile = load(FONT_PATH)
		ff.antialiasing = TextServer.FONT_ANTIALIASING_NONE
		ff.hinting = TextServer.HINTING_NONE
		_font = ff
	for id: String in TEAM + ICONS + [BOSS, "tree", "tree_alt", "floor", "floor_alt"]:
		_cache[id] = load("res://assets/sprites/%s.png" % id)


func _tex(id: String) -> Texture2D:
	return _cache[id]


func _draw() -> void:
	var font := _font
	# Night sky in bands, a moon, and a dim tree line.
	for band in 12:
		draw_rect(Rect2(0, band * 14, 315, 14), Palette.BG.lerp(Palette.DARK, band / 11.0))
	draw_circle(Vector2(268, 66), 16, Palette.LIGHT)
	draw_circle(Vector2(262, 62), 16, Palette.BG.lerp(Palette.DARK, 0.4))
	for i in 12:
		var t := _tex("tree" if i % 3 != 1 else "tree_alt")
		draw_texture_rect(t, Rect2(-14 + i * 30, FLOOR_Y - 74 + (i % 2) * 8, 64, 64), false, Color(0.35, 0.4, 0.5))
	# Stone floor.
	for col in 21:
		for row in 4:
			var t := _tex("floor" if (col + row) % 3 != 0 else "floor_alt")
			var shade := 0.75 - 0.15 * row
			draw_texture_rect(t, Rect2(col * 16 - 6, FLOOR_Y + row * 16, 16, 16), false, Color(shade, shade, shade + 0.05))
	# The warband (4x) faces the boss (6x).
	for i in TEAM.size():
		var x := 2.0 + i * 47.0
		draw_rect(Rect2(x + 10, FLOOR_Y - 3, 44, 5), Color(0, 0, 0, 0.4))
		draw_texture_rect(_tex(TEAM[i]), Rect2(x, FLOOR_Y - 64, 64, 64), false)
	draw_rect(Rect2(226, FLOOR_Y - 4, 76, 6), Color(0, 0, 0, 0.45))
	draw_texture_rect(_tex(BOSS), Rect2(216, FLOOR_Y - 96, 96, 96), false)
	# Title with a hard drop shadow and outline.
	var w := 315.0
	for o: Vector2 in [Vector2(-1, 0), Vector2(1, 0), Vector2(0, -1), Vector2(0, 1), Vector2(2, 2)]:
		draw_string(font, Vector2(0, 40) + o, TITLE, HORIZONTAL_ALIGNMENT_CENTER, w, 24, Palette.BG)
	draw_string(font, Vector2(0, 40), TITLE, HORIZONTAL_ALIGNMENT_CENTER, w, 24, Palette.YELLOW)
	draw_string(font, Vector2(1, 57), SUBTITLE, HORIZONTAL_ALIGNMENT_CENTER, w, 8, Palette.BG)
	draw_string(font, Vector2(0, 56), SUBTITLE, HORIZONTAL_ALIGNMENT_CENTER, w, 8, Palette.WHITE)
	# Loot strip along the bottom.
	draw_rect(Rect2(0, 226, 315, 24), Color(Palette.BG, 0.85))
	draw_rect(Rect2(0, 226, 315, 1), Palette.MID)
	for i in ICONS.size():
		draw_texture(_tex(ICONS[i]), Vector2(48 + i * 38, 230))
