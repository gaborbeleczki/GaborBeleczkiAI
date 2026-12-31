## The player's own footballer on the world tour: skills, belongings, progress and the saved game.
class_name Hero
extends RefCounted

static var FILE: String = "user://tour.json" ## the self-test uses another one
const ATTRS: Array = ["pac", "acc", "sta", "str", "fin", "pow", "pas", "lng", "cur", "dri", "ctl", "tac", "mrk", "hea", "agg", "ref", "han", "pos"]
const BASE: Dictionary = { "ST": { "fin": 58, "pow": 58, "pac": 60, "acc": 60, "hea": 54 }, "AM": { "dri": 60, "ctl": 60, "pas": 57, "cur": 56, "acc": 58 }, "CM": { "pas": 60, "lng": 57, "sta": 62, "ctl": 57, "tac": 53 }, "CB": { "tac": 60, "mrk": 59, "str": 62, "hea": 58, "agg": 58 } }
const W: Dictionary = { "ST": { "fin": 4, "pow": 2, "pac": 2, "acc": 2, "dri": 2, "ctl": 2, "hea": 1.5, "str": 1 }, "AM": { "dri": 3, "ctl": 3, "pas": 3, "fin": 2, "acc": 2, "cur": 1.5, "lng": 1, "pac": 1.5 }, "CM": { "pas": 4, "ctl": 3, "lng": 2, "sta": 2, "tac": 2, "dri": 1.5, "mrk": 1 }, "CB": { "tac": 4, "mrk": 4, "str": 2.5, "hea": 2, "pac": 1.5, "agg": 1, "pas": 1 } }

## o: name, look {skin, hair, hairColor, beard, female}, height, foot, pos, num
static func fresh(o: Dictionary) -> Dictionary:
	var a: Dictionary = {}
	for k: String in ATTRS:
		a[k] = 20 if k in ["ref", "han", "pos"] else 50 + (k.unicode_at(0) + k.unicode_at(1)) % 5 - 2
	a.merge(BASE[o.pos], true)
	var t: Dictionary = { "v": 1, "a": a, "xp": 0, "lvl": 1, "pts": 2, "money": 30, "fame": 0, "city": "bud", "done": {}, "stickers": {}, "boots": "old", "own": ["old"], "shirt": "grund", "shirts": ["grund"], "best": {}, "st": { "goals": 0, "games": 0, "wins": 0, "km": 0.0, "jug": 0 }, "pro": null, "champion": false, "seen": {} }
	t.merge(o, true)
	return t

static func load_() -> Dictionary:
	if not FileAccess.file_exists(FILE):
		return {}
	var t = JSON.parse_string(FileAccess.get_file_as_string(FILE))
	return t if t is Dictionary and t.get("v") == 1 and t.get("a") is Dictionary else {}

## written to a second file first, so a power cut never leaves half a save behind
static func save(t: Dictionary) -> void:
	var f := FileAccess.open(FILE + ".new", FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify(t))
	f.close()
	DirAccess.rename_absolute(FILE + ".new", FILE)

static func need(lvl: float) -> float:
	return 80.0 + lvl * 45.0

static func ovr(a: Dictionary, pos: String) -> int:
	var s: float = 0.0
	var w: float = 0.0
	for k in W[pos]:
		s += a[k] * W[pos][k]
		w += W[pos][k]
	return roundi(s / w)

static func boots(id: String) -> Dictionary:
	for b in City.shared().boots:
		if b.id == id:
			return b
	return City.shared().boots[0]

## the footballer as the simulation knows them, boots included
static func def(t: Dictionary) -> Dictionary:
	var a: Dictionary = t.a.duplicate()
	var plus: Dictionary = boots(t.boots).plus
	for k in plus:
		a[k] = clampf(a[k] + plus[k], 1, 99)
	return { "id": 1, "name": t.name, "short": short(t), "num": t.num, "pos": t.pos, "foot": t.foot, "height": t.height, "ovr": ovr(a, t.pos), "a": a, "look": { "skin": t.look.skin, "hair": t.look.hair, "hairColor": t.look.hairColor, "beard": t.look.beard }, "fit": 1, "morale": 0.6 }

static func short(t: Dictionary) -> String:
	var p: PackedStringArray = t.name.strip_edges().split(" ", false)
	return p[-1] if p.size() else "?"

static func body(t: Dictionary) -> Dictionary:
	var fem: bool = t.look.female
	return { "seed": JS.hash_(t.name) % 9999, "height": t.height, "skin": t.look.skin, "hair": t.look.hair, "hairColor": t.look.hairColor, "beard": t.look.beard, "female": 1 if fem else 0, "bulk": 0.0 if fem else clampf((t.a.str - 50.0) / 60.0, 0.0, 0.6), "slim": 0.2, "heavy": 0.0 }

static func kit(t: Dictionary, db: GameDb) -> Dictionary:
	if t.shirt == "club" and t.pro:
		for c in db.clubs:
			if int(c.id) == int(t.pro.club):
				return Kit.spec(c.kit)
	var S: Dictionary = City.shared().shirts
	return (S[t.shirt] if S.has(t.shirt) else S.grund).kit

## returns how many levels were gained
static func gain(t: Dictionary, o: Dictionary) -> int:
	t.money = maxf(0.0, t.money + o.get("money", 0))
	t.fame += o.get("fame", 0)
	t.xp += o.get("xp", 0)
	var n: int = 0
	while t.xp >= need(t.lvl) and t.lvl < 60:
		t.xp -= need(t.lvl)
		t.lvl += 1
		t.pts += 4
		n += 1
	return n

static func open(t: Dictionary, q: Dictionary) -> bool:
	if q.get("need"):
		for n in q.need:
			if not t.done.get(n):
				return false
	return not t.done.get(q.id) or (true if q.get("again") else false)

static func bits(n: int) -> int:
	var c: int = 0
	while n:
		c += n & 1
		n >>= 1
	return c

static func cash(e: float) -> String:
	return "%d €" % roundi(e) if Txt.hu else "€%d" % roundi(e)
