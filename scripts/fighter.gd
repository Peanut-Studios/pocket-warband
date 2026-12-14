class_name Fighter
extends RefCounted
## One combatant in a battle, with final stats already worked out.

var id: String = ""
var name: String = ""
var max_hp: int = 1
var hp: int = 1
var atk: int = 1
var cd: float = 1.0
var armor: int = 0
var ability: String = ""
var lifesteal: int = 0
var splash_full: bool = false
var is_boss: bool = false
var level: int = 1
var item: String = ""

var timer: float = 0.0
var attacks: int = 0
## Visual only: seconds left of the lunge and hit flash.
var lunge: float = 0.0
var flash: float = 0.0


static func make(src: Dictionary, sprite_id: String) -> Fighter:
	var f := Fighter.new()
	f.id = sprite_id
	f.name = src.name
	f.max_hp = int(src.hp)
	f.hp = f.max_hp
	f.atk = int(src.atk)
	f.cd = float(src.cd)
	f.armor = int(src.armor)
	f.ability = src.ability
	return f


func alive() -> bool:
	return hp > 0


## Returns the damage actually dealt.
func take_hit(dmg: int) -> int:
	var dealt := maxi(1, dmg - armor)
	hp = maxi(0, hp - dealt)
	flash = 0.15
	return dealt


func heal(amount: int) -> void:
	if alive():
		hp = mini(max_hp, hp + amount)
