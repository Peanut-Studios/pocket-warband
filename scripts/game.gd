extends Node2D
## Pocket Warband: the one game screen. Starter pick, shop, auto battle, relic pick.
## Rules live in Run (run.gd) and Battle (battle.gd); this file draws and handles clicks.
## The playtest bot calls the same public methods a click does.

signal finished(score: int)

enum Phase { STARTER, SHOP, BATTLE, RESULT, RELIC, OVER }

const FONT_SIZE := 8
const ALLY_X := 136.0
const ENEMY_X := 168.0
const SLOT_STEP := 24.0
const UNIT_Y := 60.0
const RESULT_TIME := 1.4
const BATTLE_END_PAUSE := 0.6
const CARD_W := 40.0
const CARD_H := 54.0
const CARD_Y := 118.0
const BAG_RECT := Rect2(182, CARD_Y, 40, CARD_H)
const REROLL_RECT := Rect2(230, CARD_Y, 84, 22)
const FIGHT_RECT := Rect2(230, 146, 84, 26)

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


func _ready() -> void:
	run = Run.new(rng_seed)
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
				if _unit_rect(true, i).grow(3).has_point(p):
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
				if _unit_rect(true, i).grow(3).has_point(p):
					var u := run.team[i]
					var t := "%s L%d" % [Data.UNITS[u.id].name, u.level]
					return t + (" with " + Data.item_text(u.item) if u.item != "" else ". Click two units to swap")
			if BAG_RECT.has_point(p) and run.bag != "":
				return Data.item_text(run.bag) + ". Click a unit"
	for i in run.relics.size():
		if Rect2(318 - 17 * (i + 1), 1, 16, 16).has_point(p):
			return "%s: %s" % [Data.RELICS[run.relics[i]].name, Data.RELICS[run.relics[i]].text]
	return ""


func _unit_text(id: String) -> String:
	var u: Dictionary = Data.UNITS[id]
	var extra: String = {"splash": ". Splash", "heal": ". Heals ally"}.get(u.ability, "")
	return "%s (%s) %d hp %d atk%s. 2+ %s: %s" % [u.name, u.tag, u.hp, u.atk, extra, u.tag, Data.TAG_BONUS[u.tag]]


# ---------------------------------------------------------------- layout

func _unit_pos(is_ally: bool, i: int) -> Vector2:
	if is_ally:
		return Vector2(ALLY_X - SLOT_STEP * i, UNIT_Y)
	return Vector2(ENEMY_X + SLOT_STEP * i, UNIT_Y)


func _unit_rect(is_ally: bool, i: int) -> Rect2:
	return Rect2(_unit_pos(is_ally, i), Vector2(16, 16))


func _card_rect(i: int) -> Rect2:
	return Rect2(6 + 44 * i, CARD_Y, CARD_W, CARD_H)


func _choice_rect(i: int, n: int) -> Rect2:
	var w := 92.0
	var x0 := 160.0 - (w * n + 6.0 * (n - 1)) / 2.0
	return Rect2(x0 + (w + 6.0) * i, 40, w, 96)


# ---------------------------------------------------------------- drawing

func _draw() -> void:
	draw_rect(Rect2(0, 0, 320, 180), Palette.BG)
	if phase != Phase.STARTER and phase != Phase.RELIC:
		draw_rect(Rect2(0, UNIT_Y + 18, 320, 4), Palette.DARK)
	_draw_top_bar()
	match phase:
		Phase.STARTER:
			_text(Vector2(0, 30), "PICK A STARTER", Palette.YELLOW, 320)
			for i in run.starter_offer.size():
				_draw_choice(i, run.starter_offer.size(), run.starter_offer[i], Data.UNITS[run.starter_offer[i]].name, Data.UNITS[run.starter_offer[i]].tag)
		Phase.RELIC:
			_text(Vector2(0, 30), "BOSS DOWN! PICK A RELIC", Palette.YELLOW, 320)
			for i in run.relic_offer.size():
				var r: Dictionary = Data.RELICS[run.relic_offer[i]]
				_draw_choice(i, run.relic_offer.size(), run.relic_offer[i], r.name, r.text)
		Phase.SHOP:
			_draw_line(run.build_team(), true, false)
			_draw_synergies()
			_draw_shop()
		Phase.BATTLE, Phase.RESULT, Phase.OVER:
			_draw_line(battle.ally, true, true)
			_draw_line(battle.enemy, false, true)
			for p in battle.popups:
				var age: float = p.age
				var txt: String = p.text
				var pos := _unit_pos(p.ally, p.index) + Vector2(0, -4 - 16.0 * age)
				_text(pos, txt, Palette.GREEN if txt.begins_with("+") else Palette.WHITE, 16)
			if phase != Phase.BATTLE:
				var msg := "VICTORY +%d GOLD" % run.win_gold() if last_won else "DEFEAT  -1 HEART"
				if run.victory:
					msg = "YOU CONQUERED ALL 3 STAGES!"
				elif run.over:
					msg = "YOUR WARBAND FELL"
				draw_rect(Rect2(0, 100, 320, 16), Palette.DARK)
				_text(Vector2(0, 112), msg, Palette.YELLOW if last_won else Palette.RED, 320)
	var hint := info
	if hint == "" and phase == Phase.SHOP:
		hint = "Hover anything for info. Click two units to swap places."
	if hint != "" and phase != Phase.BATTLE:
		var y := 152.0 if phase == Phase.STARTER or phase == Phase.RELIC else 110.0
		_text(Vector2(4, y), hint, Palette.LIGHT if info != "" else Palette.MID, 312, HORIZONTAL_ALIGNMENT_LEFT)


func _draw_top_bar() -> void:
	draw_rect(Rect2(0, 0, 320, 18), Palette.DARK)
	var label := "STAGE %d  FIGHT %d/%d" % [run.stage, run.round_i, Data.ROUNDS_PER_STAGE]
	if run.is_boss_round() and phase != Phase.STARTER:
		label = "STAGE %d  BOSS: %s" % [run.stage, Data.BOSSES[run.stage - 1].name]
	_text(Vector2(4, 12), label, Palette.WHITE, 140, HORIZONTAL_ALIGNMENT_LEFT)
	draw_texture(_tex.coin, Vector2(150, 5))
	_text(Vector2(160, 12), str(run.gold), Palette.YELLOW, 20, HORIZONTAL_ALIGNMENT_LEFT)
	for i in run.hearts:
		draw_texture(_tex.heart, Vector2(182 + 9 * i, 5))
	for i in run.relics.size():
		draw_texture(_tex[run.relics[i]], Vector2(318 - 17 * (i + 1), 1))


func _draw_line(line: Array[Fighter], is_ally: bool, in_battle: bool) -> void:
	for i in line.size():
		var f := line[i]
		var pos := _unit_pos(is_ally, i)
		var tex: Texture2D = _tex[f.id]
		var size := Vector2(16, 16)
		if f.is_boss:
			size = Vector2(32, 32)
			pos += Vector2(0, -16)
		if f.lunge > 0.0:
			pos.x += 3.0 if is_ally else -3.0
		var mod := Color.WHITE
		if not f.alive():
			mod = Color(1, 1, 1, 0.2)
		elif f.flash > 0.0:
			mod = Color(1, 0.45, 0.45)
		draw_texture_rect(tex, Rect2(pos, size), false, mod)
		if is_ally and not in_battle and i == selected:
			draw_rect(Rect2(pos - Vector2(2, 2), size + Vector2(4, 4)), Palette.YELLOW, false)
		var bar_y := UNIT_Y + 18.0
		if f.alive():
			draw_rect(Rect2(pos.x, bar_y, size.x, 2), Palette.RED)
			draw_rect(Rect2(pos.x, bar_y, size.x * f.hp / float(f.max_hp), 2), Palette.GREEN)
		if is_ally:
			for l in f.level:
				draw_rect(Rect2(pos.x + 3 * l, UNIT_Y - 4, 2, 2), Palette.YELLOW)
			if f.item != "" and not in_battle:
				draw_texture(_tex[f.item], Vector2(pos.x, UNIT_Y + 22))


func _draw_synergies() -> void:
	var counts := run.tag_counts()
	var y := 30.0
	if run.is_boss_round():
		_text(Vector2(ENEMY_X, y), "NEXT: " + Data.BOSSES[run.stage - 1].name, Palette.RED, 150, HORIZONTAL_ALIGNMENT_LEFT)
	y += 12.0
	for t in Data.TAGS:
		var tier := run.tag_tier(t)
		var col := Palette.MID if tier == 0 else (Palette.GREEN if tier == 1 else Palette.YELLOW)
		var n: int = counts[t]
		var label := "%s %d/2" % [t, n] if n < 2 else ("%s %d/3" % [t, n] if n < 3 else "%s %d (x2)" % [t, n])
		_text(Vector2(ENEMY_X, y), "%s: %s" % [label, Data.TAG_BONUS[t]], col, 150, HORIZONTAL_ALIGNMENT_LEFT)
		y += 10.0


func _draw_shop() -> void:
	for i in run.shop.size():
		var o := run.shop[i]
		var r := _card_rect(i)
		draw_rect(r, Palette.DARK)
		if o.sold:
			_text(r.position + Vector2(0, 30), "SOLD", Palette.MID, CARD_W)
			continue
		var can := run.can_buy(i)
		draw_rect(r, Palette.LIGHT if can else Palette.MID, false)
		draw_texture(_tex[o.id], r.position + Vector2(12, 6))
		var nm: String = Data.UNITS[o.id].name if o.kind == "unit" else Data.ITEMS[o.id].name
		_text(r.position + Vector2(0, 32), nm.split(" ")[-1], Palette.WHITE, CARD_W)
		var tag: String = Data.UNITS[o.id].tag if o.kind == "unit" else "item"
		_text(r.position + Vector2(0, 41), tag, Palette.LIGHT, CARD_W)
		draw_texture(_tex.coin, r.position + Vector2(13, 44))
		var cost := Data.UNIT_COST if o.kind == "unit" else Data.ITEM_COST
		_text(r.position + Vector2(22, 51), str(cost), Palette.YELLOW, 12, HORIZONTAL_ALIGNMENT_LEFT)
	draw_rect(BAG_RECT, Palette.DARK)
	_text(BAG_RECT.position + Vector2(0, 10), "BAG", Palette.MID, BAG_RECT.size.x)
	if run.bag != "":
		draw_texture(_tex[run.bag], BAG_RECT.position + Vector2(12, 16))
		_text(BAG_RECT.position + Vector2(0, 46), "click unit", Palette.LIGHT, BAG_RECT.size.x)
	_button(REROLL_RECT, "REROLL 1g", run.gold >= Data.REROLL_COST)
	_button(FIGHT_RECT, "FIGHT!", not run.team.is_empty())


func _draw_choice(i: int, n: int, sprite: String, title: String, sub: String) -> void:
	var r := _choice_rect(i, n)
	draw_rect(r, Palette.DARK)
	draw_rect(r, Palette.LIGHT, false)
	draw_texture_rect(_tex[sprite], Rect2(r.position + Vector2(r.size.x / 2 - 16, 10), Vector2(32, 32)), false)
	_text(r.position + Vector2(0, 58), title, Palette.WHITE, r.size.x)
	draw_multiline_string(ThemeDB.fallback_font, r.position + Vector2(4, 72), sub, HORIZONTAL_ALIGNMENT_CENTER, r.size.x - 8, FONT_SIZE, -1, Palette.LIGHT)


func _button(r: Rect2, label: String, enabled: bool) -> void:
	draw_rect(r, Palette.TEAL if enabled else Palette.DARK)
	draw_rect(r, Palette.LIGHT if enabled else Palette.MID, false)
	_text(r.position + Vector2(0, r.size.y / 2 + 3), label, Palette.WHITE if enabled else Palette.MID, r.size.x)


func _text(pos: Vector2, s: String, col: Color, width: float, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_CENTER) -> void:
	draw_string(ThemeDB.fallback_font, pos, s, align, width, FONT_SIZE, col)
