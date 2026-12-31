## All words of the game in Hungarian and English (data/text.json comes from the browser game).
class_name Txt
extends RefCounted

static var hu: bool = true
static var _d: Dictionary = {}
static var _last: String = ""

static func _load() -> void:
	if _d.is_empty():
		_d = JSON.parse_string(FileAccess.get_file_as_string("res://data/text.json"))

static func t(k: String) -> String:
	_load()
	var e = _d.ui.get(k)
	return e[0 if hu else 1] if e else k

static func L(h: String, e: String) -> String:
	return h if hu else e

static func tip() -> String:
	_load()
	return _d.tips[randi() % _d.tips.size()][0 if hu else 1]

## decimal comma in Hungarian
static func dec(v: float, n: int = 1) -> String:
	var s: String = String.num(v, n).pad_decimals(n)
	return s.replace(".", ",") if hu else s

static func say(k: String, v: Dictionary) -> String:
	_load()
	var a: Array = _d.say[k]
	var i: int = randi() % a.size()
	if a.size() > 1 and a[i][0] == _last:
		i = (i + 1) % a.size()
	_last = a[i][0]
	var s: String = a[i][0 if hu else 1]
	for q in v:
		s = s.replace("{" + q + "}", v[q])
	if hu: # a or az, depending on the next letter
		for p in ["a(z) ", "A(z) "]:
			while p in s:
				var at: int = s.find(p)
				var c: String = s.substr(at + p.length(), 1).to_lower()
				s = s.substr(0, at) + p[0] + ("z " if c in "aáeéiíoóöőuúüű" else " ") + s.substr(at + p.length())
	return s

## one line of commentary with its importance, or [] when there is nothing to say
static func comment(e: Dictionary, m: SimMatch) -> Array:
	var T: Array = m.cfg.teams
	var p = e.get("p")
	var p2 = e.get("p2")
	var v: Dictionary = { "p": p.def.short if p else "", "q": p2.def.short if p2 else "", "t": T[e.team].name, "u": T[1 - e.team].name, "s": "%d–%d" % [m.score[0], m.score[1]] }
	var n = e.get("v")
	match e.t:
		"goal":
			if n != null and n == 99:
				return []
			if e.get("own"):
				return [say("own", v), 3]
			var c: int = m.scorers.filter(func(x) -> bool: return x.p == p and not x.own).size()
			var r: String = say("goal", v)
			if c == 3:
				r += " " + say("hat", v)
			elif m.clock > 86.0 and absf(m.score[0] - m.score[1]) <= 1.0:
				r += " " + say("late", v)
			elif p2:
				r += " " + say("assist", v)
			return [r, 3]
		"save": return [] if n != null and n == 99 else [say("save", v), 2]
		"miss": return [say("near", v), 2] if n != null and n < 1.4 else [say("wide", v), 1]
		"post", "yellow": return [say(e.t, v), 2]
		"full" when m.cfg.get("pensOnly"): return []
		"red", "penalty", "full", "extra", "shootout": return [say(e.t, v), 3]
		"block", "offside", "corner": return [say(e.t, v), 1]
		"half": return [say("half", v), 2]
		"freekick":
			var x: float = e.get("x", 0.0)
			return [say("freekick", v), 1] if absf(x) > m.L2 - 32.0 and m.adv(e.team, x) > 0.0 else []
		"sub":
			v.q = e.get("outName", "")
			return [say("sub", v), 1]
		"tackle": return [say("tackle", v), 0] if randf() < 0.3 else []
	return []
