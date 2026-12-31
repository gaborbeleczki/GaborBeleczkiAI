# made by godot/tools/ts2gd.mjs from src/sim/ai.ts -- change it there, then run the tool again
class_name SimAi
extends RefCounted

## match balance, tuned against real per-match averages with tests/calib.ts
static var tune = { "cage": 0.2, "shotc": -0.07, "shot": 0.032, "err": 1.2, "def": 1, "zone": 0, "tack": 4, "poke": 0.5, "mark": 0.88, "block": 2.5, "fat": 3.2, "foul": 1.8, "slide": 1.6, "fwd": 1, "pass": 1, "runs": 2, "gk": -0.24, "cut": 0.4, "near": 0.6, "lost": 0.75, "nick": 0.6, "shield": 0.9, "carry": 1.12, "gap": -0.8, "thr": 0.85, "cr": 1.4, "v2": 0.35, "dive": 0.62, "aim": 1.65, "line": 0, "deep": 0, "pv": 0, "react": 0.7, "wf": 1, "ws": 1, "wt": 1, "fp": 0.9, "al": -34, "as": 0.42, "aw": 0.8, "so": 0.75, "s2": 0.4, "sr": 10, "de": 0.7, "pe": 0.4, "sv": 0.15, "dl": 0, "lunge": 1.7, "wide": 0.12, "brave": 0.35, "ke": 0.4, "pb": 0.002, "rc": 0.25, "hu": 0, "tw": 0.82, "ft": 3.6, "lag": 0.8, "sh": 0.006 }

static func scale(m: SimMatch) -> float:
	return float(m.cfg.pitch.L) / 105

## chance of scoring if the team simply has the ball here (expected possession value)
static func value(m: SimMatch, team: float, x: float, z: float) -> float:
	var k: float = scale(m)
	var dx: float = (maxf(0.5, m.L2 - m.adv(team, x))) / k
	var az: float = absf(z) / k
	var d: float = JS.hyp(dx, az)
	var c: float = dx / d
	return (0.008 + ((tune.v2 * (exp((-d) / 9.5))) * (0.3 + (0.7 * c)))) + (0.032 * (exp((-d) / 30)))
## a ball behind the last defender is worth far more than its position alone

static func clearRun(m: SimMatch, t: float, x: float) -> float:
	return (2.1 if m.adv(t, x) > ((m.offLine[int(1 - t)]) + 0.8) and (m.L2 - m.adv(t, x)) < (48 * scale(m)) else 1)

## chance of scoring with a shot from here, with bodies in the way
## chance of a goal from here; soft below 1: how it looks to a player who does not mind legs in the way
static func xgAt(m: SimMatch, team: float, x: float, z: float, p = null, soft: float = 1) -> float:
	var k: float = scale(m)
	var dx: float = (maxf(0.3, m.L2 - m.adv(team, x))) / k
	var d: float = JS.hyp(dx, z / k)
	var c: float = dx / d
	var g: float = (((0.95 * (exp((-d) / 7.2))) + 0.015) * pow(c, 1.1)) * ((1.5 if k < 0.7 else 1))
	var gx: float = (m.dir[int(team)]) * m.L2
	var keeper: bool = false
	var block: float = 1
	for o: SimP in m.teams[int(1 - team)]:
		if o.off:
			continue
		var ax: float = gx - x
		var az: float = -z
		var _t1 = JS.hyp(ax, az)
		var l: float = (_t1 if _t1 else 1)
		var t: float = (((o.x - x) * ax) + ((o.z - z) * az)) / (l * l)
		if t <= 0.02 or t > 1.02:
			continue
		var off: float = absf(((o.x - x) * (az / l)) - ((o.z - z) * (ax / l)))
		var half: float = (m.cfg.pitch.goalHalfW * t) + 0.45
		if off < half:
			if o.gk:
				keeper = true
			else:
				block *= 0.45 + (0.4 * (off / half))
	g *= (block if soft == 1 else pow(block, soft))
	if not keeper:
		g = minf(0.92, (g * 2.4) + (0.12 * (exp((-d) / 14))))
	if block == 1 and d < 20:
		g *= 1.25
	if p:
		g *= clampf(1.12 - (0.35 * (clampf(1 - ((p.press - 0.6) / 1.6), 0, 1))), 0.7, 1.12)
	return clampf(g, 0.004, 0.95)

static func passProb(m: SimMatch, p: SimP, to: SimP, x: float, z: float, air: bool, quick: bool = false, firm: float = 1) -> float:
	var b = m.ball.vec_p()
	var D: float = JS.dist2(b.x, b.z, x, z)
	if D < 2:
		return 0
	var pas: float = p.a(("lng" if air else "pas"))
	var avg: float = (15 if air else (clampf((8.5 + tune.pv) + (D * 0.2), 9, 17)) * firm)
	var tb: float = (D / avg) + ((0.55 if air else 0.1))
	var pr: float = 1
	for o: SimP in m.teams[int(1 - p.team)]:
		if o.off or o.stun > 0.4:
			continue
		var ox: float = o.x - b.x
		var oz: float = o.z - b.z
		var along: float = ((ox * (x - b.x)) + (oz * (z - b.z))) / D
		if along < (-2) or along > (D + 14):
			continue
		var od: float = JS.hyp(ox, oz)
		if ((not air) and od < 2) and along > (0.84 * od):
			pr *= tune.near
		var worst: float = 0
		var i: float = (6 if air else 1)
		while i <= 6:
			var f: float = i / 6
			var px: float = b.x + ((x - b.x) * f)
			var pz: float = b.z + ((z - b.z) * f)
			var e: float = m.eta(o, px, pz) + 0.12
			var mg: float = e - (tb * ((1 if air else f * (0.85 + (0.15 * f)))))
			worst = maxf(worst, clampf(0.45 - (mg * 1.7), 0, 0.95))
			if worst > 0.9:
				break
			i += 1
		pr *= 1 - (worst * ((1 if o.gk and air else 0.92)))
		if pr < 0.03:
			return pr
	var tr: float = m.eta(to, x, z)
	if tr > (tb + 0.25):
		pr *= clampf(1 - (((tr - tb) - 0.25) * 0.8), 0.05, 1)
	return (pr * (1 - (minf(0.75, pow(D / 90, 1.5) * (1.7 - pas))))) * ((0.93 if quick else 1))

static func spec(kind: String, x: float, z: float, o = {}):
	return JS.join({}, {"kind": kind, "x": x, "z": z, "y": 0.2, "power": 0.5, "side": 0}, o)

static func offside(m: SimMatch, r: SimP) -> bool:
	return (m.cfg.offside and m.adv(r.team, r.x) > ((maxf(m.offLine[int(1 - r.team)], m.adv(r.team, m.ball.px))) + 0.15)) and m.adv(r.team, r.x) > 0

static func shotSpec(m: SimMatch, p: SimP, first: bool = false):
	var g = m.cfg.pitch
	var gx: float = m.dir[p.team] * m.L2
	var k: SimP = m.gk(1 - p.team)
	var b = m.ball.vec_p()
	var D: float = JS.dist2(b.x, b.z, gx, 0)
	var kz: float = (k.z if k else 0)
	var far: float = (-signf(kz) if absf(kz) > 0.25 else (-(signf((b.z if b.z else 1))) if m.rng.chance(0.6) else signf((b.z if b.z else 1))))
	var s: float = (far if m.rng.chance(0.82) else -far)
	var z: float = s * (g.goalHalfW - ((lerpf(0.45, 0.24, p.a("fin")) if g.walls else lerpf(0.75, 0.42, p.a("fin")))))
	var place: bool = D < 13 and p.press > 1.4
	var pw: float = (0.5 + (m.rng.next() * 0.2) if place else clampf((0.55 + (D * 0.014)) + (m.rng.next() * 0.12), 0.55, 0.98))
	var y: float = (0.4 + (m.rng.next() * 1.2) if first and b.y > 1.4 else (0.25 + (m.rng.next() * 0.6) if place else (0.35 + (m.rng.next() * 0.5) if m.rng.chance(0.55) else 1.2 + (m.rng.next() * 0.75))))
	return spec("shot", gx, z, { "y": minf(y, g.goalH - 0.35), "power": pw, "side": clampf((signf(z - b.z) * m.dir[p.team]) * ((0.55 if place or D > 18 else 0.2)), -1, 1), "first": first })

## where exactly to play it: to the safe foot, a step short or into the space, and how hard. Good passers see more of it
static func weigh(m: SimMatch, p: SimP, to: SimP, x: float, z: float, thr: bool):
	var t: int = p.team
	var d: int = m.dir[t]
	var b = m.ball.vec_p()
	var k: float = scale(m)
	var eye: float = clampf(((0.5 + (0.5 * p.a("pas"))) * (0.7 + (0.3 * p.a("pos")))) * m.skill[t], 0.3, 1)
	var _t2 = JS.dist2(b.x, b.z, x, z)
	var D: float = (_t2 if _t2 else 1)
	var ux: float = (x - b.x) / D
	var uz: float = (z - b.z) / D
	var foe: SimP = null
	var fd: float = 7
	for o: SimP in m.teams[int(1 - t)]:
		var e: float = JS.dist2(o.x, o.z, x, z)
		if (not o.off) and e < fd:
			fd = e
			foe = o
	var ax: float = ((x - foe.x) / ((fd if fd else 1)) if foe else 0)
	var az: float = ((z - foe.z) / ((fd if fd else 1)) if foe else 0)
	var spots: Array = ([[0, 0], [(d * 3) * k, 0], [(d * 6) * k, 0], [(d * 9.5) * k, 0], [(d * 5) * k, 3.5 * k], [(d * 5) * k, (-3.5) * k], [(d * 9) * k, 5 * k], [(d * 9) * k, (-5) * k]] if thr else [[0, 0], [ax * 1.3, az * 1.3], [ax * 2.6, az * 2.6], [(-ux) * 2.5, (-uz) * 2.5], [((-ux) * 1.3) + (ax * 1.5), ((-uz) * 1.3) + (az * 1.5)], [d * 2.2, 0]])
	var best = { "x": x, "z": z, "firm": 1 }
	var bu: float = -9
	for _t3 in spots:
		var ox: float = _t3[0]
		var oz: float = _t3[1]
		for firm in [1, 1.28]:
			if firm > 1 and (not tune.wf):
				continue
			if JS.truthy((thr and (not tune.wt)) and ox + oz):
				continue
			var e2: float = ((1 if thr else eye)) * tune.ws
			var px: float = clampf(x + (ox * e2), (-m.L2) + 1, m.L2 - 1)
			var pz: float = clampf(z + (oz * e2), (-m.W2) + 0.8, m.W2 - 0.8)
			var pr: float = passProb(m, p, to, px, pz, false, false, firm)
			var v: float = ((value(m, t, px, pz) * clearRun(m, t, px)) + 0.012 if thr else value(m, t, px, pz) + 0.03)
			var u: float = (((pr * v) * ((tune.fp + (0.07 * to.a("ctl")) if firm > 1 else 1))) * ((0.985 if ox or oz else 1))) + ((m.rng.gauss() * 0.0015) * (1 - eye))
			if u > bu:
				bu = u
				best = { "x": px, "z": pz, "firm": firm }
	return best

## the brain of whoever has the ball
static func options(m: SimMatch, p: SimP, first: bool = false):
	var t: int = p.team
	var b = m.ball.vec_p()
	var k: float = scale(m)
	var tac = m.cfg.teams[t].tac
	var opts: Array = []
	var sharp: float = (clampf((p.a("pos") * 0.6) + (p.a("pas") * 0.4), 0.2, 1)) * m.skill[t]
	var noise: float = 0.008 * (1.25 - sharp)
	var adv: float = m.adv(t, b.x)
	var v0: float = value(m, t, b.x, b.z)
	var held: bool = m.held == p
	var n = func(): return m.rng.gauss() * noise
	var near: float = m.L2 - adv
	var lost = func(x: float, z: float): return (value(m, 1 - t, x, z) * tune.lost) + 0.004
	var urge: float = (minf(0.02, maxf(0, p.hold - 1.2) * 0.008)) - ((0 if (first or p.press < 1.7) or held else (maxf(0, (0.75 - (tac.tempo * 0.35)) - p.hold)) * 0.05))
	if ((not held) and near < (34 * k)) and (not p.gk):
		var g: float = ((xgAt(m, t, b.x, b.z, p, (1 if m.cfg.pitch.walls else tune.brave))) * (0.62 + (0.55 * p.a("fin")))) * ((0.85 if first else 1))
		var u: float = (((g * 1.15) - 0.004) + ((tune.shotc if m.cfg.pitch.walls and m.cfg.keepers else (tune.shot if near < (28 * k) else 0)))) + (n.call() * 0.6)
		if near < (26 * k) and near > (15 * k):
			u += (0.02 * p.a("pow")) * p.a("fin")
		if near < (27 * k) and absf(b.z) < (16 * k):
			u += 0.012 + ((0.012 if p.press > 2 else 0))
		if g > 0.02:
			opts.append({ "u": u, "spec": shotSpec(m, p, first) })
	for r: SimP in m.teams[t]:
		if (r == p or r.off) or (r.act != null and r.act.k == "fall"):
			continue
		if r.gk and (near < (60 * k) or held):
			continue
		if offside(m, r) and m.rng.chance((0.55 if r.run != null else 0.93)):
			continue
		var D0: float = JS.dist2(b.x, b.z, r.x, r.z)
		if D0 < (3 * k) or D0 > 58:
			continue
		var tm: float = SimBall.groundSpeed(D0, 6, m.ball.surface).t
		var lx: float = clampf(r.x + (clampf((r.vx * tm) * 0.85, -8, 8)), (-m.L2) + 1, m.L2 - 1)
		var lz: float = clampf(r.z + (clampf((r.vz * tm) * 0.85, -7, 7)), (-m.W2) + 1, m.W2 - 1)
		var open: float = clampf(float(r.press - 1) / 5, 0, 1)
		var callB: float = (0.06 if r == m.ctrl and m.hs.callT > 0 else 0)
		if D0 < 38:
			var pr: float = pow(passProb(m, p, r, lx, lz, false, first), tune.pe)
			if pr > 0.45:
				var gain: float = value(m, t, lx, lz) * ((1.5 if clearRun(m, t, lx) > 1 else 1))
				var fwd: float = (m.adv(t, lx) - adv) / 40
				opts.append({ "u": (((((((pr * (((gain * (0.86 + (0.24 * open))) + tune.pb) + (((fwd * 0.012) * tune.fwd) * ((0.6 + tac.tempo) + (tac.mentality * 0.25))))) - ((1 - pr) * (lost.call(lerpf(b.x, lx, 0.7), lerpf(b.z, lz, 0.7))))) + urge) + callB) + n.call()) - ((0.014 + ((0.02 if D0 < 12 else 0)) if r.gk else 0))) + (clampf((2.4 - p.press) * 0.004, 0, 0.01))) - ((tune.sh * (maxf(0, 1 - (D0 / 15))) if p.press > 1.8 and k > 0.7 else 0)), "spec": spec("pass", lx, lz, { "to": r, "power": (0.7 if D0 > 22 else 0.4), "first": first, "pr": pr }) })
		if (r.run != null and (not held)) and m.adv(t, r.x) > (adv - 12):
			var rx: float = clampf((r.x + ((m.dir[t] * 9) * k)) + (r.vx * 0.5), (-m.L2) + 2, m.L2 - 3)
			var rz: float = clampf(lerpf(r.z, r.run.z, 0.6), (-m.W2) + 2, m.W2 - 2)
			var air: float = passProb(m, p, r, rx, rz, true) * 0.92
			var gr: float = passProb(m, p, r, rx, rz, false)
			var pq: float = maxf(air, gr)
			var pr2: float = 0.22 + (0.45 * pq)
			if pq > 0.14:
				opts.append({ "u": ((((((pr2 * value(m, t, rx, rz)) * clearRun(m, t, rx)) * tune.thr) - (((1 - pr2) * lost.call(rx, rz)) * 0.6)) + 0.004) + urge) + n.call(), "spec": (spec("lob", rx, rz, { "to": r, "y": 0.3, "first": first, "pr": pr2 }) if air > gr else spec("through", rx, rz, { "to": r, "power": 0.6, "first": first, "pr": pr2 })) })
		if D0 > 17 and open > 0.3:
			var pr3: float = passProb(m, p, r, lx, lz, true, first)
			if pr3 > 0.4:
				opts.append({ "u": ((((pr3 * value(m, t, lx, lz)) * (1 + (0.35 * open))) - (((1 - pr3) * lost.call(lx, lz)) * 0.7)) + urge) + n.call(), "spec": spec("lob", lx, lz, { "to": r, "y": 0.5, "first": first, "pr": pr3 }) })
		if ((((not held) and near < (24 * k)) and absf(b.z) > (13 * k)) and m.inBox(r.x, r.z, 1 - t)) and absf(r.z) < (11 * k):
			var o: float = clampf((r.press - 0.4) / 2.2, 0.1, 1)
			opts.append({ "u": (((((((0.3 + (0.45 * o)) * xgAt(m, t, r.x, r.z)) * 0.95) * tune.cr) * (0.6 + (0.5 * r.a("hea")))) + (0.012 * p.a("lng"))) + urge) + n.call(), "spec": spec("cross", clampf(r.x + (m.dir[t] * 0.8), (-m.L2) + 1, m.L2 - 1), r.z * 0.85, { "to": r, "y": 1.7, "side": (signf(b.z) * m.dir[t]) * 0.6, "first": first }) })
	if (not first) and (not held):
		var dri: float = p.a("dri") * m.skill[t]
		var hx: float = atan2(p.vx, p.vz)
		for i in range(0, 9):
			var a: float = atan2(m.dir[t], 0) + ((i - 4) * 0.62)
			var dx: float = sin(a)
			var dz: float = cos(a)
			var len_: float = 6 * k
			var ex: float = b.x + (dx * len_)
			var ez: float = b.z + (dz * len_)
			if absf(ex) > (m.L2 - 0.8) or absf(ez) > (m.W2 - 0.8):
				continue
			var turn: float = (absf(JS.angDiff(hx, a)) if p.speed > 2 else 0)
			var keep: float = 1
			var gap: float = 12
			for o2: SimP in m.teams[int(1 - t)]:
				if o2.off or o2.stun > 0.3:
					continue
				var e1: float = ((m.eta(o2, b.x + ((dx * len_) * 0.45), b.z + ((dz * len_) * 0.45))) - 0.42) - (turn * 0.1)
				var e2: float = (m.eta(o2, ex, ez) - 0.95) - (turn * 0.1)
				var w: float = maxf(clampf(0.45 - (e1 * 0.9), 0, 0.9), clampf(0.4 - (e2 * 0.7), 0, 0.85))
				keep *= 1 - (w * (tune.carry - (dri * 0.72)))
				var al: float = ((o2.x - b.x) * dx) + ((o2.z - b.z) * dz)
				var q: float = JS.hyp(o2.x - b.x, o2.z - b.z)
				var sd: float = absf(((o2.x - b.x) * dz) - ((o2.z - b.z) * dx))
				if al > 0:
					gap = minf(gap, q)
					if al < 3.2 and sd < 0.95:
						keep *= 0.42 + (0.25 * dri)
			var g2: float = value(m, t, ex, ez) * ((1.7 if clearRun(m, t, ex) > 1 else 1))
			if m.adv(t, ex) < ((-m.L2) + (5 * k)) and absf(ez) < (7 * k):
				continue
			keep = pow(keep, tune.ke)
			opts.append({ "u": ((((((keep * ((g2 * 1) + ((g2 - v0) * 0.35))) - ((1 - keep) * lost.call(b.x, b.z))) + n.call()) - (turn * 0.0022)) - ((0.05 if p.gk else 0))) - (maxf(0, p.hold - 3.5) * 0.004)) - ((0.05 if (m.L2 - m.adv(t, ex)) < (6 * k) else 0)), "mv": { "x": ex + (dx * 6), "z": ez + (dz * 6), "v": (1 if gap > 7 else (0.82 if gap > 3.5 else 0.62)), "sprint": gap > 8 } })
	if (near > (78 * k) and (p.press < 2.2 or first)) and (not held):
		opts.append({ "u": ((-0.006) + ((0.012 if p.press < 1.2 else 0))) + n.call(), "spec": spec("clear", b.x + ((m.dir[t] * 42) * k), clampf((b.z * 1.6) + (m.rng.gauss() * 8), (-m.W2) + 3, m.W2 - 3), { "first": first }) })
	var best = { "u": -9 }
	for o3 in opts:
		if o3.u > best.u:
			best = o3
	return best

## who presses, who covers, who marks whom: refreshed ten times a second
static func assign(m: SimMatch, t: int) -> void:
	var foe: SimP = (m.owner if m.owner != null else m.held)
	var target: SimP = (foe if foe and foe.team != t else null)
	var b = m.ball.vec_p()
	var gx: float = (-m.dir[t]) * m.L2
	var px: float = b.x
	var pz: float = b.z
	if target:
		px = target.x + (target.vx * 0.35)
		pz = target.z + (target.vz * 0.35)
	var _t4 = JS.hyp(gx - px, -pz)
	var l: float = (_t4 if _t4 else 1)
	px += ((gx - px) / l) * 0.9
	pz += ((-pz) / l) * 0.9
	var b1 = [null]
	var e1: float = 99
	for p: SimP in m.teams[t]:
		if p.off or p.gk:
			continue
		var behind: float = (0.5 if m.adv(t, p.x) > (m.adv(t, b.x) + 1) else 0)
		var e: float = (m.eta(p, px, pz) + behind) - ((0.35 if m.presser[t] == p else 0))
		if e < e1:
			e1 = e
			b1[0] = p
	m.presser[t] = b1[0]
	var foes: Array = JS.sort((((m.teams[int(1 - t)]).filter((func(o: SimP): return ((not o.off) and (not o.gk)) and o != target))).map((func(o2: SimP): return { "o": o2, "d": value(m, 1 - t, o2.x, o2.z) + ((0.05 if o2.run != null else 0)) }))), (func(a, c): return c.d - a.d))
	var free_ = JS.set_of(m.teams[t].filter((func(p2: SimP): return ((not p2.off) and (not p2.gk)) and p2 != b1[0])))
	for p3: SimP in m.teams[t]:
		p3.mark = null
	for _t5 in foes:
		var o3: SimP = _t5.o
		var d: float = _t5.d
		if d < 0.03:
			break
		var bp: SimP = null
		var bd: float = 17
		for p4: SimP in free_:
			var q: float = JS.dist2(p4.x, p4.z, o3.x, o3.z) + ((4 if m.adv(t, p4.x) > (m.adv(t, o3.x) + 1) else 0))
			if q < bd:
				bd = q
				bp = p4
		if bp:
			bp.mark = o3
			free_.erase(bp)

## the last steps to a rolling ball: get into its path instead of running along beside it
static func meet(m: SimMatch, p: SimP) -> Array:
	var b = m.ball.vec_p()
	var v = m.ball.vec_v()
	var D: float = JS.dist2(b.x, b.z, p.x, p.z)
	if (D > 3.2 or b.y > 0.9) or D < 0.05:
		return [p.ix, p.iz]
	var w: float = minf(p.vmax, maxf(p.speed, 2.5) + 1.2)
	var x: float = b.x
	var z: float = b.z
	var T: float = 0
	while T <= 0.72:
		var k: float = T * (1 - (0.06 * T))
		x = b.x + (v.x * k)
		z = b.z + (v.z * k)
		if JS.dist2(x, z, p.x, p.z) <= (0.22 + (w * T)):
			break
		T += 0.06
	var _t6 = JS.dist2(x, z, p.x, p.z)
	var l: float = (_t6 if _t6 else 1)
	var e: float = (0.55 if l > 0.25 else 0)
	return [x + (((x - p.x) / l) * e), z + (((z - p.z) / l) * e)]

static func go(p: SimP, x: float, z: float, v: float, face = null) -> void:
	p.tx = x
	p.tz = z
	p.tv = v
	p.face = face
	p.sprint = v > 0.93

static func faceTo(p: SimP, x: float, z: float) -> float:
	return atan2(x - p.x, z - p.z)

static func think(m: SimMatch, p: SimP) -> void:
	var b = m.ball.vec_p()
	var t: int = p.team
	var k: float = scale(m)
	p.manual = false
	if p.gk and m.phase == "play":
		return
	if m.phase == "goal" or m.phase == "break":
		var s: SimP = m.scorer
		if (((m.phase == "goal" and s) and s.team == t) and (not p.gk)) and s != p:
			var d: float = JS.dist2(p.x, p.z, s.x, s.z)
			go(p, s.x + (sin(p.i * 2.1) * 1.3), s.z + (cos(p.i * 2.1) * 1.3), (0.72 if d > 3 else 0.3), faceTo(p, s.x, s.z))
			if d < 3.2 and (not (p.act != null)):
				p.act = m.mk(p, "celebrate", 9, 2.4, 0, 0, { "clip": "armsup" })
			return
		if (((s and s.team != t) and fmod(p.i, 3) == 0) and (not (p.act != null))) and m.celebT < 0.4:
			p.act = m.mk(p, "despair", 9, 2.1, 0, 0)
			return
		var _t7 = m.anchor(p, false, true)
		var x: float = _t7[0]
		var z: float = _t7[1]
		go(p, x, z, 0.24)
		return
	if m.phase == "dead":
		var pd = m.pending
		if (pd.get("type") if pd != null else null) == "throw" and pd.get("taker") == p:
			go(p, pd.get("x"), pd.get("z"), 0.85)
			return
		var _t8 = m.anchor(p, (pd.get("team") if pd != null else null) == t)
		var x2: float = _t8[0]
		var z2: float = _t8[1]
		go(p, x2, z2, 0.42, faceTo(p, b.x, b.z))
		return
	if m.phase == "restart" or m.phase == "shootout":
		var r = m.restart
		if not (r != null):
			go(p, p.x, p.z, 0.2, faceTo(p, b.x, b.z))
			return
		if r.taker == p:
			if r.t > r.wait:
				take(m, p)
			else:
				go(p, p.x, p.z, 0.2, r.aim)
			return
		if (r.type == "throw" or (r.type == "freekick" and (not r.direct))) or r.type == "goalkick":
			if r.team == t:
				support(m, p)
			else:
				assignIfStale(m)
				defend(m, p)
			p.tv = minf(p.tv, 0.62)
		elif r.type == "corner" and r.t > (r.wait * 0.6):
			go(p, p.tx + (m.rng.gauss() * 0.6), p.tz + (m.rng.gauss() * 0.6), 0.4, faceTo(p, b.x, b.z))
		else:
			go(p, p.x, p.z, 0.2, faceTo(p, b.x, b.z))
		return
	if m.phase == "full":
		go(p, p.x, p.z, 0.2)
		return
	if m.owner == p:
		if p.act != null:
			return
		var bd: float = JS.dist2(p.x, p.z, b.x, b.z)
		var bv = m.ball.vec_v()
		if bd > 1.02 or (bd > 0.62 and (((b.x - p.x) * (bv.x - p.vx)) + ((b.z - p.z) * (bv.z - p.vz))) > (0.35 * bd)):
			var _t9 = JS.hyp(bv.x, bv.z)
			var l: float = (_t9 if _t9 else 1)
			var T: float = bd * 0.22
			go(p, (b.x + (bv.x * T)) + ((bv.x / l) * 1.6), (b.z + (bv.z * T)) + ((bv.z / l) * 1.6), 1)
			return
		if p.hold < (0.1 + (0.16 * (1 - p.a("pos")))) and p.press > 1.1:
			var o: Array = m.want(p)
			if JS.hyp(o[0], o[1]) < 0.4:
				go(p, p.x + (m.dir[t] * 6), p.z, 0.6)
			return
		var o2 = options(m, p)
		if o2.get("spec") != null:
			m.kick(p, o2.get("spec"))
		elif o2.get("mv") != null:
			go(p, o2.get("mv").x, o2.get("mv").z, o2.get("mv").v)
			p.sprint = o2.get("mv").sprint
		return
	if m.held == p:
		return
	var mine: bool = (m.owner.team if m.owner != null else null) == t or (m.held.team if m.held != null else null) == t
	var loose: bool = (not m.owner) and (not m.held)
	if loose:
		var me: bool = m.best[t] == p or m.recv == p
		var foe: SimP = m.best[int(1 - t)]
		if (m.last.off.has(p) if m.last != null else null) and m.last.team == t:
			go(p, p.x, p.z, 0.3)
			return
		if me or ((m.second[t] == p and (m.last.team if m.last != null else null) != t) and p.it < 1.6):
			if (p.it < 0.62 and (not (p.act != null))) and me:
				firstTime(m, p, foe)
			if (p.act.get("spec") if p.act != null else null) != null:
				return
			var late: float = (foe.it - p.it if foe else 1)
			var tight: bool = late < 0.8 or (absf(m.ball.vx) + absf(m.ball.vz)) > 3
			var _t10 = meet(m, p)
			var qx: float = _t10[0]
			var qz: float = _t10[1]
			go(p, qx, qz, (1 if tight else 0.8), faceTo(p, b.x, b.z))
			if JS.dist2(p.x, p.z, p.ix, p.iz) < 0.5:
				p.face = faceTo(p, b.x, b.z)
			return
		if m.last != null and m.last.team == t:
			support(m, p)
		else:
			defend(m, p)
		return
	if mine:
		support(m, p)
	else:
		defend(m, p)

static func assignIfStale(m: SimMatch) -> void:
	if fmod(m.tick, 12) == 0:
		assign(m, 0)
		assign(m, 1)

## meet the ball first time: header, volley, one-touch pass or clearance
static func firstTime(m: SimMatch, p: SimP, foe: SimP) -> void:
	var t: int = p.team
	var y: float = p.iy
	var it: float = p.it
	var near: float = m.L2 - m.adv(t, p.ix)
	var k: float = scale(m)
	var rush: bool = p.press < 2.6 or (foe.it < (p.it + 0.5) if foe else false)
	var high: bool = y > 1.45
	if (it > 0.24 if high else it > 0.2):
		return
	var lastKind = (m.last.kind if m.last != null else null)
	if (not high) and lastKind == "touch":
		return
	var own: bool = (-m.adv(t, p.ix)) > (m.L2 - (26 * k))
	if near < (17 * k) and absf(p.iz) < (13 * k):
		var g: float = xgAt(m, t, p.ix, p.iz, p) * ((0.62 if high else 0.9))
		if g > ((0.045 if rush else 0.09)) or (high and near < (13 * k)):
			m.kick(p, shotSpec(m, p, true))
			return
	if high:
		if (not rush) and (not own):
			return
		var o = options(m, p, true)
		if own:
			m.kick(p, { "kind": "clear", "x": p.ix + (m.dir[t] * 24), "z": (p.iz * 1.5) + (m.rng.gauss() * 6), "y": 1, "power": 0.7, "side": 0, "first": true })
		elif (o.get("spec") != null and (o.get("spec").kind) != "shot") and (JS.dist2(o.get("spec").x, o.get("spec").z, p.x, p.z)) < 26:
			m.kick(p, o.get("spec"))
		elif rush:
			m.kick(p, { "kind": "pass", "x": p.ix + (m.dir[t] * 9), "z": p.iz + (m.rng.gauss() * 6), "y": 0.3, "power": 0.4, "side": 0, "first": true })
		return
	if p.press < 2 and m.rng.chance(0.08 + (0.3 * p.a("pas"))):
		var o2 = options(m, p, true)
		if o2.get("spec") != null and o2.u > (value(m, t, p.x, p.z) * 0.7):
			m.kick(p, o2.get("spec"))

## movement of team-mates when we have the ball
static func support(m: SimMatch, p: SimP) -> void:
	var t: int = p.team
	var d: int = m.dir[t]
	var k: float = scale(m)
	var _t11 = (m.owner if m.owner != null else m.held)
	var _t12 = (_t11 if _t11 != null else m.recv)
	var o: SimP = (_t12 if _t12 != null else (m.last.p if m.last != null else null))
	var slot = m.slots[t][int(p.slot)]
	var _t13 = m.anchor(p, true)
	var x: float = _t13[0]
	var z: float = _t13[1]
	var line: float = maxf(m.offLine[int(1 - t)], m.adv(t, m.ball.px))
	if (not o) or (not (slot != null)):
		go(p, x, z, 0.6)
		return
	if p.run != null:
		var cap: float = ((line - ((0.7 if t == m.cfg.human else 0.35))) + ((0.7 * (sin((p.i * 5) + (m.time * 1.3)))) * (1.15 - p.a("pos"))) if m.cfg.offside else 99)
		var ax: float = m.adv(t, p.x)
		var wantX: float = m.adv(t, p.run.x)
		var late: bool = m.recv == p
		var tx: float = (wantX if late else (cap - 0.6 if ax > (cap - 0.2) else wantX))
		go(p, d * tx, (lerpf(p.z, p.run.z, 0.7) if ax > (cap - 1.2) and (not late) else p.run.z), 1)
		return
	var D: float = JS.dist2(p.x, p.z, o.x, o.z)
	var tac = m.cfg.teams[t].tac
	if ((((m.owner and m.owner.team == t) and m.owner.hold > 0.25) and slot.d > 0.38) and D < (42 * k)) and m.adv(t, m.ball.px) > ((-22) * k):
		var runs: float = (m.teams[t].filter((func(q: SimP): return q.run))).size()
		var rate: float = ((tune.runs * ((0.11 if slot.d > 0.65 else 0.035))) * (0.5 + p.a("pos"))) * ((0.8 + (0.25 * tac.mentality)) + (0.3 * tac.tempo))
		if ((runs < 3 and p.st > 0.2) and m.adv(t, p.x) > (line - (14 * k))) and m.rng.chance(rate):
			var side: float = signf((p.z if p.z else (m.rng.next() - 0.5)))
			p.run = { "t": 1.7 + (m.rng.next() * 1.2), "x": d * (minf(m.L2 - 4, line + (13 * k))), "z": clampf((p.z * 0.55) + (((side * (m.rng.next() - 0.45)) * 9) * k), (-m.W2) + 3, m.W2 - 3) }
			return
	if slot.d > 0.65 and (sin((m.time * 0.45) + (p.i * 2.4))) > 0.25:
		x -= (d * 7) * k
	if (D < (24 * k) and (not p.gk)) and slot.d > (-0.1):
		var closer: float = (m.teams[t].filter((func(q2: SimP): return (((q2 != o and q2 != p) and (not q2.off)) and (not q2.gk)) and JS.dist2(q2.x, q2.z, o.x, o.z) < D))).size()
		if closer < 2:
			var bu: float = -9
			var bx: float = x
			var bz: float = z
			for i in range(0, 7):
				var a: float = ((float(i) / 7) * 6.283) + p.i
				var r: float = (tune.sr + ((fmod(i, 2)) * 4)) * k
				var cx: float = o.x + (sin(a) * r)
				var cz: float = o.z + (cos(a) * r)
				if absf(cx) > (m.L2 - 2) or absf(cz) > (m.W2 - 1.5):
					continue
				var mn: float = 9
				for q3: SimP in m.teams[int(1 - t)]:
					if q3.off:
						continue
					mn = minf(minf(mn, JS.dist2(q3.x, q3.z, cx, cz)), (JS.dist2(q3.x, q3.z, (cx + o.x) / 2, (cz + o.z) / 2)) * 1.6)
				var u: float = (((minf(mn, 6) * 0.5) - (JS.dist2(cx, cz, x, z) * 0.16)) - (JS.dist2(cx, cz, p.x, p.z) * 0.1)) + ((d * (cx - o.x)) * 0.05)
				if u > bu:
					bu = u
					bx = cx
					bz = cz
			var w: float = (tune.s2 if closer else tune.so)
			x = lerpf(x, bx, w)
			z = lerpf(z, bz, w)
	var rx: float = 0
	var rz: float = 0
	for q4: SimP in m.teams[int(1 - t)]:
		var dx: float = p.x - q4.x
		var dz: float = p.z - q4.z
		var e: float = JS.hyp(dx, dz)
		if e < 6 and e > 0.01:
			rx += ((dx / e) * (6 - e)) * 0.42
			rz += ((dz / e) * (6 - e)) * 0.42
	for q5: SimP in m.teams[t]:
		if q5 == p:
			continue
		var dx2: float = p.x - q5.x
		var dz2: float = p.z - q5.z
		var e2: float = JS.hyp(dx2, dz2)
		if e2 < (8 * k) and e2 > 0.01:
			rx += ((dx2 / e2) * ((8 * k) - e2)) * 0.35
			rz += ((dz2 / e2) * ((8 * k) - e2)) * 0.35
	x += clampf(rx, -4, 4)
	z += clampf(rz, -4, 4)
	var wide: bool = absf(m.ball.pz) > (14 * k) and m.adv(t, m.ball.px) > (m.L2 - (26 * k))
	if (wide and slot.d > 0.45) and absf(m.ball.pz - p.z) > (9 * k):
		var n: float = fmod(p.i, 3)
		x = d * (m.L2 - ((([6.5, 10, 13.5])[int(n)]) * k))
		z = (((-signf(m.ball.pz)) * (([1.5, 4.5, -2])[int(n)])) * k) + ((sin((m.time * 0.9) + p.i)) * 1.5)
	if m.cfg.offside and m.adv(t, x) > (line - 0.5):
		x = d * (line - 0.5)
	var far: float = JS.dist2(p.x, p.z, x, z)
	go(p, clampf(x, (-m.L2) + 1, m.L2 - 1), clampf(z, (-m.W2) + 0.8, m.W2 - 0.8), minf(1, ((0.9 if far > 16 else (0.68 if far > 6 else 0.42))) + tune.sv), faceTo(p, m.ball.px, m.ball.pz))

## movement without the ball
static func defend(m: SimMatch, p: SimP) -> void:
	var t: int = p.team
	var d: int = m.dir[t]
	var k: float = scale(m)
	var foe: SimP = (m.owner if m.owner and m.owner.team != t else (m.held if m.held and m.held.team != t else null))
	var b = m.ball.vec_p()
	var tac = m.cfg.teams[t].tac
	var slot = m.slots[t][int(p.slot)]
	var gx: float = (-d) * m.L2
	var _t14 = m.anchor(p, false)
	var ax: float = _t14[0]
	var az: float = _t14[1]
	var fb: float = faceTo(p, b.x, b.z)
	var deep: float = -m.adv(t, b.x)
	if p == m.presser[t] and m.phase == "play":
		if m.held and m.held.team != t:
			go(p, ax, az, 0.5, fb)
			return
		var tgt: SimP = foe
		var px: float = (tgt.x + (tgt.vx * 0.4) if tgt else p.ix)
		var pz: float = (tgt.z + (tgt.vz * 0.4) if tgt else p.iz)
		var _t15 = JS.hyp(gx - px, -pz)
		var l: float = (_t15 if _t15 else 1)
		var D: float = JS.dist2(p.x, p.z, b.x, b.z)
		var danger0: float = clampf((deep + 4) / (30 * k), 0, 1)
		var zone: float = clampf(((deep + ((14 + tune.zone) * k)) + (tac.press * 44)) / (24 * k), 0.12, 1)
		if zone < 0.5 and D > 5:
			go(p, lerpf(ax, px, zone), lerpf(az, pz, zone), 0.55, fb)
			return
		var gap: float = ((1.15 - (tune.hu * 0.35) if tgt.hold > (2.4 + (1.8 * (1 - tac.press))) or danger0 > 0.75 else (lerpf(2.7, 1.7, tac.press) + tune.gap) - (tune.hu * minf(0.8, tgt.hold * 0.3))) if tgt else 0)
		var own: SimP = m.ctrl
		if ((((((((tgt and t == m.cfg.human) and m.cfg.get("lockId") == null) and own) and own != p) and (not own.gk)) and (not (m.input_["pass"]))) and (not m.input_.press)) and danger0 < 0.9) and JS.dist2(own.x, own.z, b.x, b.z) < 7:
			var cx: float = px + (((gx - px) / l) * 5.5)
			var cz: float = pz + (((-pz) / l) * 5.5)
			go(p, cx, cz, (0.9 if JS.dist2(p.x, p.z, cx, cz) > 4 else 0.6), fb)
			return
		go(p, px + (((gx - px) / l) * gap), pz + (((-pz) / l) * gap), (1 if D > 3.2 or (tgt and tgt.speed > 5) else 0.72), fb)
		if ((tgt and (not (p.act != null))) and p.stun <= 0) and b.y < 0.6:
			var reach: float = JS.dist2(p.x + (sin(p.h) * 0.3), p.z + (cos(p.h) * 0.3), b.x, b.z)
			var exposed: float = JS.dist2(tgt.x, tgt.z, b.x, b.z)
			var behind: bool = (cos(JS.angDiff(tgt.h, atan2(tgt.x - p.x, tgt.z - p.z)))) > 0.6
			var box: bool = m.inBox(b.x, b.z, t)
			var vsH: float = (([0.35, 0.5, 0.65, 0.8])[int(m.cfg.difficulty)] if t != m.cfg.human and m.cfg.human >= 0 else 1)
			var ang: float = atan2(b.x - p.x, b.z - p.z)
			if reach < (1.15 + tune.rc):
				var c: float = ((((((((0.02 + (0.05 * p.a("agg"))) + ((0.2 if exposed > 0.8 else 0))) + (0.04 * p.a("tac"))) + minf(0.12, tgt.hold * 0.03)) * (((0.08 if box else 0.3) if behind else 1))) * ((0.45 if box else 1))) * ((0.55 if p.yellow else 1))) * vsH) * tune.tack
				if m.rng.chance(c):
					p.act = m.mk(p, "poke", 0.14, 0.42, sin(ang), cos(ang))
			elif ((((reach < 2.6 and reach > 1.4) and tgt.speed > 5) and (not box)) and (not p.yellow)) and m.rng.chance(((0.007 * tune.slide) * (0.4 + p.a("agg"))) * vsH):
				var la: float = atan2((b.x + (m.ball.vx * 0.25)) - p.x, (b.z + (m.ball.vz * 0.25)) - p.z)
				p.act = m.mk(p, "slide", 0.3, 1.35, sin(la), cos(la), { "v": maxf(5.5, p.speed) })
		return
	var x: float = ax
	var z: float = az
	var v: float = 0.6
	var danger: float = clampf((deep - (6 * k)) / (34 * k), 0, 1)
	if p.mark:
		var o: SimP = p.mark
		var _t16 = JS.hyp(gx - o.x, -o.z)
		var l2: float = (_t16 if _t16 else 1)
		var bd: float = JS.dist2(o.x, o.z, b.x, b.z)
		var gap2: float = lerpf(3.6, 1, danger)
		var pull: float = (clampf((bd - 8) * 0.011, 0, 0.3)) * ((0.3 if m.inBox(o.x, o.z, t) else 1))
		var mx: float = lerpf(o.x + (((gx - o.x) / l2) * gap2), ax, pull)
		var mz: float = lerpf(o.z + (((-o.z) / l2) * gap2), b.z, pull)
		var w: float = lerpf(0.2, 0.85, danger) * tune.mark
		if o.run != null and JS.dist2(o.x, o.z, p.x, p.z) < 9:
			w = maxf(w, 0.8)
		x = lerpf(ax, mx, w)
		z = lerpf(az, mz, w)
	if ((foe and slot != null) and p == m.second[t]) and danger > 0.2:
		var _t17 = JS.hyp(gx - foe.x, -foe.z)
		var l3: float = (_t17 if _t17 else 1)
		x = lerpf(x, foe.x + (((gx - foe.x) / l3) * 5), 0.5)
		z = lerpf(z, foe.z + (((-foe.z) / l3) * 5), 0.5)
	if ((slot != null and slot.d < 0.12) and m.cfg.offside) and m.adv(t, b.x) > ((-m.L2) + 22):
		var lx: float = m.adv(t, ax)
		if not (p.mark and p.mark.run != null):
			x = d * (lerpf(m.adv(t, x), lx, 0.7))
	var far: float = JS.dist2(p.x, p.z, x, z)
	var urgent: bool = m.adv(t, p.x) > (m.adv(t, b.x) + 2)
	v = ((1 if far > 12 or (urgent and far > 4) else (0.8 if far > 5 else (0.55 if far > 2 else 0.4)))) * tune.def
	go(p, clampf(x, (-m.L2) + 0.3, m.L2 - 0.3), clampf(z, (-m.W2) + 0.5, m.W2 - 0.5), v, fb)

## AI takes a dead ball
static func take(m: SimMatch, p: SimP) -> void:
	var r = m.restart
	var t: int = p.team
	var d: int = m.dir[t]
	var b = m.ball.vec_p()
	var k: float = scale(m)
	if r.type == "throw":
		var bu: float = -9
		var to: SimP = null
		for q: SimP in m.teams[t]:
			if (q == p or q.off) or q.gk:
				continue
			var D: float = JS.dist2(q.x, q.z, b.x, b.z)
			if D > 24 or D < 2.5:
				continue
			var u: float = (((minf(q.press, 5) * 0.5) - (D * 0.05)) + ((d * (q.x - b.x)) * 0.03)) + m.rng.next()
			if u > bu:
				bu = u
				to = q
		var q3: SimP = (to if to != null else JS.at((m.teams[t].filter((func(q2: SimP): return q2 != p and (not q2.off)))), 0))
		m.kick(p, spec("throw", q3.x, q3.z, { "to": q3 }))
		return
	if r.type == "penalty":
		var s: int = (1 if m.rng.chance(0.5) else -1)
		var z: float = (0 if m.rng.chance(0.12) else s * (m.cfg.pitch.goalHalfW - 0.62))
		approach(m, p, spec("shot", d * m.L2, z, { "y": (0.35 if m.rng.chance(0.65) else 1.5), "power": 0.62 + (m.rng.next() * 0.2) }))
		return
	if r.type == "corner":
		var box: Array = JS.sort(((m.teams[t].filter((func(q4: SimP): return ((not q4.off) and q4 != p) and m.inBox(q4.x, q4.z, 1 - t)))).map((func(q5: SimP): return { "q": q5, "w": q5.def.a.hea + (m.rng.next() * 40) }))), (func(a, c): return c.w - a.w))
		var _t18 = JS.at(box, 0)
		var q6: SimP = (_t18.q if _t18 != null else null)
		if (not q6) or m.rng.chance(0.1):
			var o = options(m, p)
			if o.get("spec") != null:
				approach(m, p, o.get("spec"))
				return
		approach(m, p, spec("cross", d * (m.L2 - ((5.5 + (m.rng.next() * 5)) * k)), (signf(b.z) * ((m.rng.next() * 7) - 4)) * k, { "to": q6, "y": 1.9, "side": ((1 if m.rng.chance(0.5) else -1)) * 0.8 }))
		return
	if r.type == "freekick" and r.direct:
		var D2: float = JS.hyp(m.L2 - m.adv(t, b.x), b.z)
		if D2 < 29 and m.rng.chance(0.75):
			var s2: float = (signf((b.z if b.z else 1)) if m.rng.chance(0.65) else -(signf((b.z if b.z else 1))))
			approach(m, p, spec("shot", d * m.L2, s2 * (m.cfg.pitch.goalHalfW - 0.55), { "y": 1.95, "power": 0.6 + (D2 * 0.006), "side": (signf(s2) * d) * 0.9 }))
		else:
			approach(m, p, spec("cross", d * (m.L2 - 8), (-signf(b.z)) * 2, { "to": JS.at((JS.sort((m.teams[t].filter((func(q7: SimP): return ((not q7.off) and q7 != p) and (not q7.gk)))), (func(a2: SimP, c2: SimP): return c2.def.a.hea - a2.def.a.hea))), 0), "y": 1.9, "side": 0.6 }))
		return
	if r.type == "kickoff":
		var _t19 = JS.at((JS.sort((m.teams[t].filter((func(q8: SimP): return (q8 != p and (not q8.off)) and (not q8.gk)))), (func(a3: SimP, c3: SimP): return JS.dist2(a3.x, a3.z, 0, 0) - JS.dist2(c3.x, c3.z, 0, 0)))), int(m.rng.int_(2)))
		var q10: SimP = (_t19 if _t19 != null else JS.find(m.teams[t], (func(q9: SimP): return q9 != p)))
		if q10:
			approach(m, p, spec("pass", q10.x, q10.z, { "to": q10 }))
		else:
			m.soloStart(p)
		return
	var o2 = options(m, p)
	if (o2.get("spec") != null and (o2.get("spec").kind) != "shot") and (r.type != "goalkick" or m.rng.chance(0.65)):
		approach(m, p, o2.get("spec"))
	else:
		var f: SimP = JS.at((JS.sort((m.teams[t].filter((func(q11: SimP): return ((not q11.off) and (not q11.gk)) and q11 != p))), (func(a4: SimP, c4: SimP): return m.adv(t, c4.x) - m.adv(t, a4.x)))), int(m.rng.int_(3)))
		if f:
			approach(m, p, spec("lob", f.x, f.z, { "to": f, "y": 1.6 }))

## short run-up, then strike
static func approach(m: SimMatch, p: SimP, s) -> void:
	var b = m.ball.vec_p()
	var a: float = atan2(s.x - b.x, s.z - b.z)
	var D: float = JS.dist2(p.x, p.z, b.x, b.z)
	if D > 0.95:
		go(p, b.x - (sin(a) * 0.35), b.z - (cos(a) * 0.35), (0.62 if D > 1.6 else 0.5))
		p.pend = s
		var r = m.restart
		r.wait = minf(r.wait, r.t)
		if D < 1.7:
			m.kick(p, s)
	else:
		m.kick(p, s)
