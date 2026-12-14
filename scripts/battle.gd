class_name Battle
extends RefCounted
## Automatic fight between two lines of fighters. Index 0 is the front.
## Call step(delta) until result != 0.

const TIME_LIMIT := 30.0

var ally: Array[Fighter] = []
var enemy: Array[Fighter] = []
## 0 = still fighting, 1 = allies won, -1 = allies lost (or time ran out).
var result: int = 0
var elapsed: float = 0.0
## Phoenix Feather: the first ally that falls comes back at half HP.
var ally_revive: bool = false
## Floating numbers for the view: {ally: bool, index: int, text: String, age: float}.
var popups: Array[Dictionary] = []


func _init(allies: Array[Fighter], enemies: Array[Fighter], revive: bool = false) -> void:
	ally = allies
	enemy = enemies
	ally_revive = revive
	# Stagger first attacks a little so the line does not swing in unison.
	for i in ally.size():
		ally[i].timer = ally[i].cd * (0.5 + 0.1 * i)
	for i in enemy.size():
		enemy[i].timer = enemy[i].cd * (0.6 + 0.1 * i)


func step(delta: float) -> void:
	if result != 0:
		return
	elapsed += delta
	for p in popups:
		p.age += delta
	popups = popups.filter(func(p: Dictionary) -> bool: return p.age < 0.7)
	for f in ally + enemy:
		f.lunge = maxf(0.0, f.lunge - delta)
		f.flash = maxf(0.0, f.flash - delta)
	_tick_side(ally, enemy, true, delta)
	_tick_side(enemy, ally, false, delta)
	if _living(enemy).is_empty():
		result = 1
	elif _living(ally).is_empty() or elapsed >= TIME_LIMIT:
		result = -1


func _tick_side(side: Array[Fighter], foes: Array[Fighter], is_ally: bool, delta: float) -> void:
	for f in side:
		if not f.alive():
			continue
		f.timer -= delta
		if f.timer > 0.0:
			continue
		f.timer += f.cd
		_attack(f, side, foes, is_ally)


func _attack(f: Fighter, side: Array[Fighter], foes: Array[Fighter], is_ally: bool) -> void:
	var targets := _living(foes)
	if targets.is_empty():
		return
	f.attacks += 1
	f.lunge = 0.12
	var dealt := 0
	if f.ability == "quake" and f.attacks % 3 == 0:
		for t in targets:
			dealt += _hit(t, f.atk, foes, not is_ally)
	else:
		dealt += _hit(targets[0], f.atk, foes, not is_ally)
		if f.ability == "splash" and targets.size() > 1:
			var splash := f.atk if f.splash_full else maxi(1, roundi(f.atk * 0.5))
			dealt += _hit(targets[1], splash, foes, not is_ally)
	if f.lifesteal > 0 and dealt > 0:
		f.heal(f.lifesteal)
	if f.ability == "heal":
		var hurt := _most_hurt(side)
		if hurt:
			hurt.heal(2)
			_popup(is_ally, side.find(hurt), "+2")


func _hit(t: Fighter, dmg: int, line: Array[Fighter], target_is_ally: bool) -> int:
	var dealt := t.take_hit(dmg)
	_popup(target_is_ally, line.find(t), str(dealt))
	if not t.alive() and target_is_ally and ally_revive:
		ally_revive = false
		t.hp = maxi(1, roundi(t.max_hp * 0.5))
		_popup(true, line.find(t), "REVIVE")
	return dealt


func _popup(is_ally: bool, index: int, text: String) -> void:
	popups.append({"ally": is_ally, "index": index, "text": text, "age": 0.0})


func _most_hurt(side: Array[Fighter]) -> Fighter:
	var best: Fighter = null
	for f in side:
		if f.alive() and f.hp < f.max_hp and (best == null or f.max_hp - f.hp > best.max_hp - best.hp):
			best = f
	return best


static func _living(line: Array[Fighter]) -> Array[Fighter]:
	var out: Array[Fighter] = []
	for f in line:
		if f.alive():
			out.append(f)
	return out
