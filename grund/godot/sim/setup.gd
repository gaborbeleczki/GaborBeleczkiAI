# made by godot/tools/ts2gd.mjs from src/sim/setup.ts -- change it there, then run the tool again
class_name SimSetup
extends RefCounted


## give everyone a unique shirt number
static func numbers(ps: Array) -> Array:
	var used = {}
	var _f1 = func(p):
		var n: float = (p.num if p.num else 0)
		if (not n) or used.has(n):
			n = (1 if p.pos == "GK" else 2)
			while used.has(n):
				n += 1
		JS.add(used, n)
		return (p if n == p.num else JS.join(JS.join(p), { "num": n }))
	return ps.map(_f1)

static func teamOf(db, c, tac = null, map = (func(_p): return {})):
	var t = (tac if tac != null else SimP.defaultTactics(bestFormation(db, c)))
	var _t2 = SimFormation.pickXI(c.sq.map((func(i: float): return GameDb.toDef(db.players[int(i)], map.call(db.players[int(i)])))), t.formation)
	var xi: Array = _t2.xi
	var bench: Array = _t2.bench
	var n: Array = numbers((xi + bench))
	return { "id": str(c.id), "name": c.name, "code": c.code, "xi": n.slice(0, 11), "bench": n.slice(11), "tac": JS.join(t) }

static func bestFormation(db, c) -> String:
	var b: String = "4-3-3"
	var bs: float = 0
	for f in ["4-3-3", "4-2-3-1", "4-4-2", "3-5-2", "3-4-3", "4-3-1-2"]:
		var _t3 = SimFormation.pickXI(c.sq.map((func(i: float): return db.players[int(i)])), f)
		var xi: Array = _t3.xi
		var _f5 = func(q: float, p):
			var _t4 = (p.ovr if p != null else null)
			return q + ((_t4 if _t4 != null else 0))
		var s: float = xi.reduce(_f5, 0) + ((1.5 if f == ("4-2-3-1") or f == ("4-3-3") else 0))
		if s > bs:
			bs = s
			b = f
	return b

static func baseCfg(home, away, seed_: float, halfSec: float = 300):
	return { "seed": seed_, "teams": [home, away], "pitch": SimP.FULL_PITCH, "surface": "grass", "wind": JS.v3(), "halfSec": halfSec, "offside": true, "fouls": true, "keepers": true, "difficulty": 1, "human": -1, "subs": 5 }
