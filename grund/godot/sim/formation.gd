# made by godot/tools/ts2gd.mjs from src/sim/formation.ts -- change it there, then run the tool again
class_name SimFormation
extends RefCounted

static var g = { "pos": "GK", "d": -0.6, "s": 0 }

static func S(pos: String, d: float, s: float):
	return { "pos": pos, "d": d, "s": s }
static var back4: Array = [S("RB", 0.08, 0.78), S("CB", 0, 0.26), S("CB", 0, -0.26), S("LB", 0.08, -0.78)]
static var back3: Array = [S("CB", 0, 0.46), S("CB", -0.03, 0), S("CB", 0, -0.46)]
static var back5: Array = ([S("RB", 0.12, 0.86)] + back3 + [S("LB", 0.12, -0.86)])
static var FORMATIONS = { "4-3-3": ([g] + back4 + [S("DM", 0.32, 0), S("CM", 0.48, 0.34), S("CM", 0.48, -0.34), S("RW", 0.86, 0.76), S("LW", 0.86, -0.76), S("ST", 1, 0)]), "4-2-3-1": ([g] + back4 + [S("DM", 0.34, 0.22), S("DM", 0.34, -0.22), S("RW", 0.76, 0.76), S("AM", 0.7, 0), S("LW", 0.76, -0.76), S("ST", 1, 0)]), "4-4-2": ([g] + back4 + [S("RM", 0.52, 0.8), S("CM", 0.42, 0.24), S("CM", 0.42, -0.24), S("LM", 0.52, -0.8), S("ST", 0.96, 0.2), S("ST", 0.96, -0.2)]), "4-1-4-1": ([g] + back4 + [S("DM", 0.3, 0), S("RM", 0.62, 0.78), S("CM", 0.54, 0.26), S("CM", 0.54, -0.26), S("LM", 0.62, -0.78), S("ST", 1, 0)]), "3-5-2": ([g] + back3 + [S("RM", 0.42, 0.88), S("CM", 0.44, 0.3), S("DM", 0.32, 0), S("CM", 0.44, -0.3), S("LM", 0.42, -0.88), S("ST", 0.96, 0.2), S("ST", 0.96, -0.2)]), "3-4-3": ([g] + back3 + [S("RM", 0.44, 0.86), S("CM", 0.4, 0.22), S("CM", 0.4, -0.22), S("LM", 0.44, -0.86), S("RW", 0.88, 0.6), S("LW", 0.88, -0.6), S("ST", 1, 0)]), "5-3-2": ([g] + back5 + [S("CM", 0.42, 0.34), S("DM", 0.32, 0), S("CM", 0.42, -0.34), S("ST", 0.96, 0.2), S("ST", 0.96, -0.2)]), "4-3-1-2": ([g] + back4 + [S("CM", 0.42, 0.4), S("DM", 0.3, 0), S("CM", 0.42, -0.4), S("AM", 0.72, 0), S("ST", 0.98, 0.24), S("ST", 0.98, -0.24)]), "5": [g, S("CB", 0.1, 0), S("RM", 0.5, 0.65), S("LM", 0.5, -0.65), S("ST", 0.95, 0)], "4": [g, S("CB", 0.1, 0.1), S("CM", 0.55, 0.55), S("ST", 0.9, -0.3)], "1k": [g, S("ST", 0.6, 0)], "3": [S("CB", 0.05, 0), S("RM", 0.6, 0.6), S("LM", 0.75, -0.55)], "2": [S("CB", 0.15, 0.3), S("ST", 0.8, -0.3)], "1": [S("ST", 0.5, 0)] }
static var FORMATION_LIST: Array = ["4-3-3", "4-2-3-1", "4-4-2", "4-1-4-1", "4-3-1-2", "3-5-2", "3-4-3", "5-3-2"]
## how well a player trained in `have` plays in `slot` (1 = natural)
static var FAM = { "GK": {}, "CB": { "DM": 0.88, "RB": 0.86, "LB": 0.86 }, "LB": { "LM": 0.92, "CB": 0.86, "RB": 0.88, "LW": 0.84, "DM": 0.82 }, "RB": { "RM": 0.92, "CB": 0.86, "LB": 0.88, "RW": 0.84, "DM": 0.82 }, "DM": { "CM": 0.95, "CB": 0.88, "AM": 0.84 }, "CM": { "DM": 0.95, "AM": 0.94, "RM": 0.86, "LM": 0.86 }, "AM": { "CM": 0.93, "LW": 0.93, "RW": 0.93, "ST": 0.9, "LM": 0.9, "RM": 0.9 }, "LM": { "LW": 0.97, "LB": 0.88, "RM": 0.93, "CM": 0.88, "AM": 0.9 }, "RM": { "RW": 0.97, "RB": 0.88, "LM": 0.93, "CM": 0.88, "AM": 0.9 }, "LW": { "LM": 0.96, "RW": 0.95, "AM": 0.93, "ST": 0.92, "RM": 0.9 }, "RW": { "RM": 0.96, "LW": 0.95, "AM": 0.93, "ST": 0.92, "LM": 0.9 }, "ST": { "LW": 0.9, "RW": 0.9, "AM": 0.89 } }

static func familiarity(have: String, slot: String) -> float:
	var _t3 = null
	if have == slot:
		_t3 = 1
	else:
		var _t2 = null
		if have == "GK" or slot == "GK":
			_t2 = 0.25
		else:
			var _t1 = FAM[have].get(slot)
			_t2 = (_t1 if _t1 != null else 0.76)
		_t3 = _t2
	return _t3

## best line-up for a formation from anything with a position, a rating and a fitness
static func pickXI(squad: Array, formation: String, score = (func(p): return p.ovr)):
	var slots: Array = FORMATIONS[formation]
	var left: Array = squad.duplicate()
	var xi: Array = JS.filled(int(slots.size()))
	var pairs: Array = []
	var _t4 = slots
	for i in range(_t4.size()):
		var s = _t4[i]
		for p2 in left:
			pairs.append([(score.call(p2) * familiarity(p2.pos, s.pos)) + ((1.5 if s.pos == p2.pos else 0)), i, p2])
	JS.sort(pairs, (func(a: Array, b: Array): return b[0] - a[0]))
	var used = {}
	for _t5 in pairs:
		var i2: float = _t5[1]
		var p3 = _t5[2]
		if (not ((xi[int(i2)]) != null)) and (not (used.has(p3))):
			xi[int(i2)] = p3
			JS.add(used, p3)
	var v = func(p4, i3: float): return score.call(p4) * (familiarity(p4.pos, (slots[int(i3)]).pos))
	for k in range(0, 3):
		for i4 in range(1, slots.size()):
			for j in range(int(i4 + 1), slots.size()):
				var a2 = xi[i4]
				var b2 = xi[j]
				if (a2 != null and b2 != null) and (v.call(b2, i4) + v.call(a2, j)) > ((v.call(a2, i4) + v.call(b2, j)) + 0.01):
					xi[i4] = b2
					xi[j] = a2
	var rest: Array = JS.sort((left.filter((func(p5): return not (used.has(p5))))), (func(a3, b3): return score.call(b3) - score.call(a3)))
	var bench: Array = []
	var gk = JS.find(rest, (func(p6): return p6.pos == "GK"))
	if gk != null:
		bench.append(gk)
	for p7 in rest:
		if (bench.size() < 9 and (not is_same(p7, gk))) and p7.pos != "GK":
			bench.append(p7)
	return { "xi": xi, "bench": bench }
