class_name Data
## All game content: units, enemies, bosses, items, relics. Pure data, no logic.

const TAGS: Array[String] = ["Knight", "Ranger", "Beast", "Mage"]

## Tag bonus text, shown in the shop. Applied in Run.build_team().
const TAG_BONUS := {
	"Knight": "+1 armor",
	"Ranger": "attack 20% faster",
	"Beast": "+4 HP",
	"Mage": "+1 attack",
}

## hp, atk, cd (seconds between attacks), armor (damage taken -armor, min 1).
## ability: "" | "splash" (also hits the 2nd enemy for half) | "heal" (heals the
## most hurt ally 2 on each attack) | "quake" (every 3rd attack hits every enemy).
const UNITS := {
	"squire": {"name": "Squire", "tag": "Knight", "hp": 14, "atk": 3, "cd": 1.0, "armor": 0, "ability": ""},
	"bulwark": {"name": "Bulwark", "tag": "Knight", "hp": 22, "atk": 2, "cd": 1.3, "armor": 1, "ability": ""},
	"archer": {"name": "Archer", "tag": "Ranger", "hp": 8, "atk": 3, "cd": 0.8, "armor": 0, "ability": ""},
	"scout": {"name": "Scout", "tag": "Ranger", "hp": 9, "atk": 2, "cd": 0.6, "armor": 0, "ability": ""},
	"wolf": {"name": "Wolf", "tag": "Beast", "hp": 12, "atk": 3, "cd": 0.9, "armor": 0, "ability": ""},
	"boar": {"name": "Boar", "tag": "Beast", "hp": 18, "atk": 4, "cd": 1.4, "armor": 0, "ability": ""},
	"imp": {"name": "Imp", "tag": "Mage", "hp": 7, "atk": 4, "cd": 1.2, "armor": 0, "ability": "splash"},
	"witch": {"name": "Witch", "tag": "Mage", "hp": 8, "atk": 2, "cd": 1.0, "armor": 0, "ability": "heal"},
}

const ENEMIES := {
	"slime": {"name": "Slime", "hp": 10, "atk": 2, "cd": 1.0, "armor": 0, "ability": ""},
	"bat": {"name": "Bat", "hp": 6, "atk": 2, "cd": 0.6, "armor": 0, "ability": ""},
	"goblin": {"name": "Goblin", "hp": 9, "atk": 3, "cd": 0.9, "armor": 0, "ability": ""},
	"skeleton": {"name": "Skeleton", "hp": 12, "atk": 3, "cd": 1.1, "armor": 1, "ability": ""},
}

## One boss per stage, with minions that stand in front of it.
const BOSSES: Array[Dictionary] = [
	{"id": "boss_toad", "name": "Mossback Toad", "hp": 90, "atk": 5, "cd": 1.2, "armor": 0, "ability": "quake", "minions": ["slime"]},
	{"id": "boss_warden", "name": "Bone Warden", "hp": 150, "atk": 7, "cd": 1.1, "armor": 2, "ability": "", "minions": ["skeleton", "skeleton"]},
	{"id": "boss_king", "name": "Hollow King", "hp": 200, "atk": 9, "cd": 1.0, "armor": 1, "ability": "splash", "minions": ["goblin", "bat", "skeleton"]},
]

## Each item has a base effect and a stronger effect on units of its favoured tag.
## Effects are stat deltas: hp, atk, armor, cd_mult, lifesteal, splash_full, gold.
const ITEMS := {
	"item_sword": {"name": "Iron Sword", "tag": "Knight", "base": {"atk": 2}, "fav": {"atk": 3, "armor": 1}},
	"item_bow": {"name": "Longbow", "tag": "Ranger", "base": {"atk": 1}, "fav": {"atk": 1, "cd_mult": 0.7}},
	"item_collar": {"name": "Fang Collar", "tag": "Beast", "base": {"hp": 4}, "fav": {"hp": 4, "lifesteal": 2}},
	"item_staff": {"name": "Ember Staff", "tag": "Mage", "base": {"atk": 1}, "fav": {"atk": 2, "splash_full": 1}},
	"item_shield": {"name": "Oak Shield", "tag": "Knight", "base": {"armor": 1}, "fav": {"armor": 2, "hp": 6}},
	"item_coin": {"name": "Lucky Coin", "tag": "Ranger", "base": {"gold": 1}, "fav": {"gold": 2, "cd_mult": 0.9}},
}

const RELICS := {
	"relic_drum": {"name": "War Drum", "text": "Team attacks 15% faster"},
	"relic_banner": {"name": "Iron Banner", "text": "Team +6 HP"},
	"relic_moon": {"name": "Blood Moon", "text": "Team heals 1 per hit"},
	"relic_crown": {"name": "Twin Crown", "text": "Tag bonuses count +1 unit"},
	"relic_idol": {"name": "Gold Idol", "text": "+3 gold per win"},
	"relic_feather": {"name": "Phoenix Feather", "text": "First ally to fall revives"},
}

const UNIT_COST := 3
const ITEM_COST := 3
const REROLL_COST := 1
const START_GOLD := 10
const START_HEARTS := 3
const WIN_GOLD := 5
const LOSS_GOLD := 3
const TEAM_MAX := 5
const SHOP_SIZE := 4
const MAX_LEVEL := 3
const STAGES := 3
const ROUNDS_PER_STAGE := 3  # the last round of a stage is the boss


static func item_text(item_id: String) -> String:
	var it: Dictionary = ITEMS[item_id]
	return "%s: %s. On %s: %s" % [it.name, effect_text(it.base), it.tag, effect_text(it.fav)]


static func effect_text(fx: Dictionary) -> String:
	var parts: PackedStringArray = []
	if fx.has("atk"): parts.append("+%d atk" % fx.atk)
	if fx.has("hp"): parts.append("+%d hp" % fx.hp)
	if fx.has("armor"): parts.append("+%d armor" % fx.armor)
	if fx.has("cd_mult"): parts.append("%d%% faster" % roundi((1.0 - float(fx.cd_mult)) * 100.0))
	if fx.has("lifesteal"): parts.append("heal %d on hit" % fx.lifesteal)
	if fx.has("splash_full"): parts.append("full splash")
	if fx.has("gold"): parts.append("+%d gold/win" % fx.gold)
	return ", ".join(parts)
