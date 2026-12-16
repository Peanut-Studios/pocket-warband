extends Node2D
## Pocket Warband: the one game screen. Starter pick, shop, auto battle, relic pick.
## Rules live in Run (run.gd) and Battle (battle.gd); this file draws and handles clicks.
## The playtest bot calls the same public methods a click does.

signal finished(score: int)

enum Phase { STARTER, SHOP, BATTLE, RESULT, RELIC, OVER }

const FONT_PATH := "res://assets/fonts/game_font.ttf"
const FONT_SIZE := 8
const TOP_H := 20.0
## Units are 16x16 sprites drawn at 2x, bosses at 3x. Feet stand on FLOOR_Y.
const UNIT_SCALE := 2
const BOSS_SCALE := 3
const FLOOR_Y := 82.0
const ALLY_X := 124.0
const ENEMY_X := 164.0
const SLOT_STEP := 29.0
const RESULT_TIME := 1.4
const BATTLE_END_PAUSE := 0.6
const CARD_W := 42.0
const CARD_H := 56.0
const CARD_Y := 122.0
const BAG_RECT := Rect2(181, CARD_Y, 42, CARD_H)
const REROLL_RECT := Rect2(228, CARD_Y, 88, 24)
const FIGHT_RECT := Rect2(228, 150, 88, 28)
const TAG_COLORS := {"Knight": Palette.SKY, "Ranger": Palette.GREEN, "Beast": Palette.ORANGE, "Mage": Palette.RED}

## Tests set this to false so the game does not change scenes.
@export var auto_transition: bool = true
## 0 means random each run. Tests use a fixed seed.
@export var rng_seed: int = 0
## Battle steps per physics frame. Tools raise it to fast-forward.
@export var battle_speed: int = 1

var run: Run
var battle: Battle
var phase: Phase = Phase.STARTER
var last_won: bool = false
var selected: int = -1
var info: String = ""

var _timer: float = 0.0
var _after_result_phase: Phase = Phase.SHOP
var _tex := {}
var _font: Font = ThemeDB.fallback_font


func _ready() -> void:
	run = Run.new(rng_seed)
	if ResourceLoader.exists(FONT_PATH):
		var ff: FontFile = load(FONT_PATH)
		ff.antialiasing = TextServer.FONT_ANTIALIASING_NONE
		ff.hinting = TextServer.HINTING_NONE
		ff.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
		_font = ff
	for f in DirAccess.get_files_at("res://assets/sprites"):
		var file := f.trim_suffix(".import")
		if file.ends_with(".png") and not _tex.has(file.get_basename()):
			_tex[file.get_basename()] = load("res://assets/sprites/" + file)


# ---------------------------------------------------------------- actions

func pick_starter(i: int) -> void:
	if phase != Phase.STARTER or i < 0 or i >= run.starter_offer.size():
		return
	run.pick_starter(i)
	phase = Phase.SHOP


func buy(i: int) -> bool:
	return phase == Phase.SHOP and run.buy(i)


func reroll() -> bool:
	return phase == Phase.SHOP and run.reroll()


func click_unit(i: int) -> void:
	if phase != Phase.SHOP or i >= run.team.size():
		return
	if run.bag != "":
		run.equip(i)
		selected = -1
	elif selected == -1:
		selected = i
	else:
		run.swap(selected, i)
		selected = -1


func start_fight() -> void:
	if phase != Phase.SHOP or run.team.is_empty():
		return
	selected = -1
	battle = Battle.new(run.build_team(), run.build_enemies(), run.relics.has("relic_feather"))
	phase = Phase.BATTLE
	_timer = 0.0


func pick_relic(i: int) -> void:
	if phase != Phase.RELIC or i < 0 or i >= run.relic_offer.size():
		return
	run.pick_relic(i)
	phase = Phase.SHOP


# ---------------------------------------------------------------- loop

func _physics_process(delta: float) -> void:
	match phase:
		Phase.BATTLE:
			for s in battle_speed:
				battle.step(delta)
			if battle.result != 0:
				_timer += delta * battle_speed
				if _timer >= BATTLE_END_PAUSE:
					_end_battle()
		Phase.RESULT:
			_timer += delta * battle_speed
			if _timer >= RESULT_TIME:
				_after_result()
	queue_redraw()


func _end_battle() -> void:
	last_won = battle.result == 1
	var needs_relic := run.finish_fight(last_won)
	phase = Phase.RESULT
	_timer = 0.0
	if needs_relic:
		_after_result_phase = Phase.RELIC
	elif run.over:
		_after_result_phase = Phase.OVER
	else:
		_after_result_phase = Phase.SHOP


func _after_result() -> void:
	phase = _after_result_phase
	if phase == Phase.OVER:
		_end()


func _end() -> void:
	GameState.record_score(run.wins, run.victory)
	finished.emit(run.wins)
	if auto_transition:
		get_tree().change_scene_to_file("res://scenes/game_over.tscn")


# ---------------------------------------------------------------- input

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		info = _hover_text((event as InputEventMouseMotion).position)
		return
	if not (event is InputEventMouseButton and event.pressed and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT):
		if phase == Phase.RESULT and event.is_action_pressed("action"):
			_timer = RESULT_TIME
		return
	var p := (event as InputEventMouseButton).position
	match phase:
		Phase.STARTER:
			for i in run.starter_offer.size():
				if _choice_rect(i, run.starter_offer.size()).has_point(p):
					pick_starter(i)
		Phase.RELIC:
			for i in run.relic_offer.size():
				if _choice_rect(i, run.relic_offer.size()).has_point(p):
					pick_relic(i)
		Phase.RESULT:
			_timer = RESULT_TIME
		Phase.SHOP:
			for i in run.shop.size():
				if _card_rect(i).has_point(p):
					buy(i)
			for i in run.team.size():
				if _unit_rect(true, i).has_point(p):
					click_unit(i)
			if REROLL_RECT.has_point(p):
				reroll()
			elif FIGHT_RECT.has_point(p):
				start_fight()
	info = _hover_text(p)


func _hover_text(p: Vector2) -> String:
	match phase:
		Phase.STARTER:
			for i in run.starter_offer.size():
				if _choice_rect(i, 3).has_point(p):
					return _unit_text(run.starter_offer[i])
		Phase.RELIC:
			for i in run.relic_offer.size():
				if _choice_rect(i, 2).has_point(p):
					return Data.RELICS[run.relic_offer[i]].text
		Phase.SHOP:
			for i in run.shop.size():
				if _card_rect(i).has_point(p):
					var o := run.shop[i]
					return _unit_text(o.id) if o.kind == "unit" else Data.item_text(o.id)
			for i in run.team.size():
				if _unit_rect(true, i).has_point(p):
					var u := run.team[i]
					var t := "%s L%d" % [Data.UNITS[u.id].name, u.level]
					return t + (" with " + Data.item_text(u.item) if u.item != "" else ". Click two units to swap")
			if BAG_RECT.has_point(p) and run.bag != "":
				return Data.item_text(run.bag) + ". Click a unit"
	for i in run.relics.size():
		if _relic_rect(i).has_point(p):
			return "%s: %s" % [Data.RELICS[run.relics[i]].name, Data.RELICS[run.relics[i]].text]
	return ""


func _unit_text(id: String) -> String:
	var u: Dictionary = Data.UNITS[id]
	var extra: String = {"splash": ". Splash", "heal": ". Heals ally"}.get(u.ability, "")
	return "%s (%s) %d hp %d atk%s. 2+ %s: %s" % [u.name, u.tag, u.hp, u.atk, extra, u.tag, Data.TAG_BONUS[u.tag]]


# ---------------------------------------------------------------- layout

func _unit_size(f: Fighter) -> Vector2:
	var s := BOSS_SCALE if f != null and f.is_boss else UNIT_SCALE
	return Vector2(16, 16) * s


func _unit_pos(is_ally: bool, i: int) -> Vector2:
	var x := ALLY_X - SLOT_STEP * i if is_ally else ENEMY_X + SLOT_STEP * i
	return Vector2(x, FLOOR_Y - 16 * UNIT_SCALE)


func _unit_rect(is_ally: bool, i: int) -> Rect2:
	return Rect2(_unit_pos(is_ally, i), Vector2(16, 16) * UNIT_SCALE)


func _card_rect(i: int) -> Rect2:
	return Rect2(3 + 44 * i, CARD_Y, CARD_W, CARD_H)


func _relic_rect(i: int) -> Rect2:
	return Rect2(300 - 18 * i, 2, 16, 16)


func _choice_rect(i: int, n: int) -> Rect2:
	var w := 92.0
	var x0 := 160.0 - (w * n + 8.0 * (n - 1)) / 2.0
	return Rect2(x0 + (w + 8.0) * i, 40, w, 108)


# ---------------------------------------------------------------- drawing

func _draw() -> void:
	_draw_backdrop()
	_draw_top_bar()
	match phase:
		Phase.STARTER:
			_shadow_text(Vector2(0, 34), "CHOOSE YOUR FIRST WARRIOR", Palette.YELLOW, 320)
			for i in run.starter_offer.size():
				var u: Dictionary = Data.UNITS[run.starter_offer[i]]
				_draw_choice(i, run.starter_offer.size(), run.starter_offer[i], u.name, u.tag, TAG_COLORS[u.tag])
		Phase.RELIC:
			_shadow_text(Vector2(0, 34), "BOSS DEFEATED! CLAIM A RELIC", Palette.YELLOW, 320)
			for i in run.relic_offer.size():
				var r: Dictionary = Data.RELICS[run.relic_offer[i]]
				_draw_choice(i, run.relic_offer.size(), run.relic_offer[i], r.name, r.text, Palette.LIGHT)
		Phase.SHOP:
			_draw_line(run.build_team(), true, false)
			_draw_synergies()
			_draw_shop()
		Phase.BATTLE, Phase.RESULT, Phase.OVER:
			_draw_line(battle.ally, true, true)
			_draw_line(battle.enemy, false, true)
			var stacked := {}
			for p in battle.popups:
				var age: float = p.age
				var txt: String = p.text
				var key := "%s%d" % [p.ally, p.index]
				var n: int = stacked.get(key, 0)
				stacked[key] = n + 1
				var pos := _unit_pos(p.ally, p.index) + Vector2([0, -9, 9, -4, 4][n % 5], -6 - 14.0 * age)
				_shadow_text(pos, txt, Palette.GREEN if txt.begins_with("+") or txt == "REVIVE" else Palette.WHITE, 16 * UNIT_SCALE)
			if phase != Phase.BATTLE:
				_draw_result_banner()
	if phase == Phase.BATTLE:
		return
	if info != "":
		# Tooltip: up to two lines on a dark strip above the shop.
		var y := 154.0 if phase == Phase.STARTER or phase == Phase.RELIC else 101.0
		_panel(Rect2(2, y, 316, 20), Color(Palette.BG, 0.92), Palette.MID)
		draw_multiline_string(_font, Vector2(5, y + 8), info, HORIZONTAL_ALIGNMENT_LEFT, 310, FONT_SIZE, 2, Palette.WHITE)
	elif phase == Phase.SHOP:
		_text(Vector2(4, 119), "Hover for info. Click 2 units to swap.", Palette.MID, 312, HORIZONTAL_ALIGNMENT_LEFT)


## Night sky, a tree line and a stone floor the warbands stand on.
func _draw_backdrop() -> void:
	draw_rect(Rect2(0, 0, 320, 180), Palette.BG)
	for band in 4:
		draw_rect(Rect2(0, TOP_H + band * 8, 320, 8), Palette.BG.lerp(Palette.DARK, 0.25 * band))
	var dim := Color(0.45, 0.5, 0.6)
	for i in 11:
		var t: Texture2D = _tex.tree if i % 3 != 1 else _tex.tree_alt
		var x := -8.0 + i * 31.0 + (6.0 if i % 2 == 0 else 0.0)
		draw_texture_rect(t, Rect2(x, FLOOR_Y - 40 + (i % 2) * 4, 32, 32), false, dim)
	for col in 21:
		for row in 2:
			var t: Texture2D = _tex.floor if (col + row) % 3 != 0 else _tex.floor_alt
			draw_texture_rect(t, Rect2(col * 16 - 4, FLOOR_Y + row * 16, 16, 16), false, Color(0.7, 0.7, 0.75) if row == 0 else Color(0.45, 0.45, 0.5))
	for i in 9:
		draw_texture(_tex.grass, Vector2(6 + i * 37, FLOOR_Y - 10), Color(0.6, 0.7, 0.6))
	draw_rect(Rect2(0, FLOOR_Y + 30, 320, 180 - FLOOR_Y - 30), Palette.BG)


func _draw_top_bar() -> void:
	_panel(Rect2(0, 0, 320, TOP_H), Palette.DARK)
	var label := "STAGE %d   FIGHT %d/%d" % [run.stage, run.round_i, Data.ROUNDS_PER_STAGE]
	if run.is_boss_round() and phase != Phase.STARTER:
		label = "STAGE %d   BOSS: %s" % [run.stage, Data.BOSSES[run.stage - 1].name]
	_shadow_text(Vector2(5, 13), label, Palette.WHITE, 150, HORIZONTAL_ALIGNMENT_LEFT)
	draw_texture(_tex.coin, Vector2(156, 2))
	_shadow_text(Vector2(174, 13), str(run.gold), Palette.YELLOW, 24, HORIZONTAL_ALIGNMENT_LEFT)
	for i in run.hearts:
		draw_texture(_tex.heart, Vector2(196 + 15 * i, 2))
	for i in run.relics.size():
		draw_texture(_tex[run.relics[i]], _relic_rect(i).position)


func _draw_line(line: Array[Fighter], is_ally: bool, in_battle: bool) -> void:
	for i in line.size():
		var f := line[i]
		var size := _unit_size(f)
		var pos := _unit_pos(is_ally, i)
		pos.y = FLOOR_Y - size.y
		if f.lunge > 0.0:
			pos.x += 4.0 if is_ally else -4.0
		# Shadow under the feet.
		draw_rect(Rect2(pos.x + 4, FLOOR_Y - 2, size.x - 8, 3), Color(0, 0, 0, 0.35))
		var mod := Color.WHITE
		if not f.alive():
			mod = Color(1, 1, 1, 0.15)
		elif f.flash > 0.0:
			mod = Color(1.0, 0.4, 0.4)
		if is_ally and not in_battle and i == selected:
			_panel(Rect2(pos - Vector2(2, 2), size + Vector2(4, 4)), Color(Palette.YELLOW, 0.25), Palette.YELLOW)
		draw_texture_rect(_tex[f.id], Rect2(pos, size), false, mod)
		if f.alive():
			var bar := Rect2(pos.x + 4, FLOOR_Y + 3, size.x - 8, 3)
			draw_rect(bar.grow(1), Palette.BG)
			draw_rect(bar, Palette.RED)
			draw_rect(Rect2(bar.position, Vector2(bar.size.x * f.hp / float(f.max_hp), bar.size.y)), Palette.GREEN)
		if is_ally:
			for l in f.level:
				draw_rect(Rect2(pos.x + 2 + 4 * l, pos.y - 3, 3, 3), Palette.YELLOW)
			if f.item != "" and not in_battle:
				draw_texture(_tex[f.item], Vector2(pos.x + 8, FLOOR_Y + 9))


func _draw_synergies() -> void:
	var r := Rect2(ENEMY_X + 6, TOP_H + 4, 148, 52)
	_panel(r, Color(Palette.BG, 0.8))
	var y := r.position.y + 10
	if run.is_boss_round():
		_shadow_text(Vector2(r.position.x + 4, y), "NEXT: " + Data.BOSSES[run.stage - 1].name, Palette.RED, 140, HORIZONTAL_ALIGNMENT_LEFT)
	else:
		_shadow_text(Vector2(r.position.x + 4, y), "SYNERGIES", Palette.YELLOW, 140, HORIZONTAL_ALIGNMENT_LEFT)
	y += 10.0
	var counts := run.tag_counts()
	for t in Data.TAGS:
		var tier := run.tag_tier(t)
		var n: int = counts[t]
		var col: Color = TAG_COLORS[t] if tier > 0 else Palette.MID
		var label := "%s %d/2" % [t, n] if n < 2 else ("%s %d/3" % [t, n] if n < 3 else "%s %d x2" % [t, n])
		_text(Vector2(r.position.x + 4, y), "%s  %s" % [label, Data.TAG_BONUS[t]], col, 140, HORIZONTAL_ALIGNMENT_LEFT)
		y += 9.0


func _draw_shop() -> void:
	for i in run.shop.size():
		var o := run.shop[i]
		var r := _card_rect(i)
		if o.sold:
			_panel(r, Palette.BG, Palette.DARK)
			_text(r.position + Vector2(0, 32), "SOLD", Palette.DARK, CARD_W)
			continue
		var can := run.can_buy(i)
		_panel(r, Palette.DARK if can else Palette.BG, Palette.LIGHT if can else Palette.MID)
		draw_texture_rect(_tex[o.id], Rect2(r.position + Vector2(4, 3), Vector2(32, 32)), false, Color.WHITE if can else Color(1, 1, 1, 0.5))
		var nm: String = Data.UNITS[o.id].name if o.kind == "unit" else Data.ITEMS[o.id].name
		_text(r.position + Vector2(0, 43), nm.split(" ")[-1], Palette.WHITE, CARD_W)
		var tag: String = Data.UNITS[o.id].tag if o.kind == "unit" else Data.ITEMS[o.id].tag
		var cost := Data.UNIT_COST if o.kind == "unit" else Data.ITEM_COST
		_text(r.position + Vector2(0, 52), tag if o.kind == "unit" else "for " + tag, TAG_COLORS[tag], CARD_W)
		draw_rect(Rect2(r.end.x - 9, r.position.y + 2, 7, 9), Palette.BG)
		_text(Vector2(r.end.x - 9, r.position.y + 9), str(cost), Palette.YELLOW, 7)
	_panel(BAG_RECT, Palette.BG, Palette.MID)
	_text(BAG_RECT.position + Vector2(0, 10), "BAG", Palette.MID, BAG_RECT.size.x)
	if run.bag != "":
		draw_texture_rect(_tex[run.bag], Rect2(BAG_RECT.position + Vector2(4, 13), Vector2(32, 32)), false)
		_text(BAG_RECT.position + Vector2(0, 53), "equip ->", Palette.YELLOW, BAG_RECT.size.x)
	_button(REROLL_RECT, "REROLL  1", run.gold >= Data.REROLL_COST, Palette.TEAL)
	_button(FIGHT_RECT, "FIGHT!", not run.team.is_empty(), Palette.RED)


func _draw_choice(i: int, n: int, sprite: String, title: String, sub: String, sub_col: Color) -> void:
	var r := _choice_rect(i, n)
	_panel(r, Color(Palette.DARK, 0.92), Palette.LIGHT)
	draw_rect(Rect2(r.position.x + 22, r.position.y + 60, 48, 3), Color(0, 0, 0, 0.35))
	draw_texture_rect(_tex[sprite], Rect2(r.position + Vector2(r.size.x / 2 - 24, 12), Vector2(48, 48)), false)
	_shadow_text(r.position + Vector2(0, 76), title, Palette.WHITE, r.size.x)
	_font_multiline(r.position + Vector2(4, 88), sub, sub_col, r.size.x - 8)


func _draw_result_banner() -> void:
	var msg := "VICTORY!  +%d GOLD" % run.win_gold() if last_won else "DEFEAT  -1 HEART"
	var col := Palette.YELLOW if last_won else Palette.RED
	if run.victory:
		msg = "ALL THREE STAGES CONQUERED!"
	elif run.over:
		msg = "YOUR WARBAND HAS FALLEN"
	_panel(Rect2(40, 118, 240, 22), Palette.DARK, col)
	_shadow_text(Vector2(40, 133), msg, col, 240)


## A bevelled box: fill, a 1px border and a light top edge.
func _panel(r: Rect2, fill: Color, border: Color = Palette.MID) -> void:
	draw_rect(r, fill)
	draw_rect(Rect2(r.position + Vector2(1, 1), Vector2(r.size.x - 2, 1)), Color(1, 1, 1, 0.12))
	draw_rect(Rect2(r.position.x, r.end.y - 2, r.size.x, 1), Color(0, 0, 0, 0.25))
	draw_rect(r, border, false)


func _button(r: Rect2, label: String, enabled: bool, col: Color) -> void:
	_panel(r, col if enabled else Palette.BG, Palette.WHITE if enabled else Palette.DARK)
	if enabled:
		draw_rect(Rect2(r.position.x + 1, r.end.y - 4, r.size.x - 2, 3), Color(0, 0, 0, 0.3))
	_shadow_text(r.position + Vector2(0, r.size.y / 2 + 3), label, Palette.WHITE if enabled else Palette.MID, r.size.x)


func _text(pos: Vector2, s: String, col: Color, width: float, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_CENTER) -> void:
	draw_string(_font, pos, s, align, width, FONT_SIZE, col)


func _shadow_text(pos: Vector2, s: String, col: Color, width: float, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_CENTER) -> void:
	draw_string(_font, pos + Vector2(1, 1), s, align, width, FONT_SIZE, Palette.BG)
	draw_string(_font, pos, s, align, width, FONT_SIZE, col)


func _font_multiline(pos: Vector2, s: String, col: Color, width: float) -> void:
	draw_multiline_string(_font, pos, s, HORIZONTAL_ALIGNMENT_CENTER, width, FONT_SIZE, -1, col)
