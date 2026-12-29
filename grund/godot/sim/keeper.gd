# made by godot/tools/ts2gd.mjs from src/sim/keeper.ts -- change it there, then run the tool again
class_name SimKeeper
extends RefCounted


## goalkeeper: positioning, coming off the line, diving, holding and starting attacks
static func keeperAct(m: SimMatch, p: SimP, dt: float) -> void:
	var g = m.cfg.pitch
	var t: int = p.team
	var d: int = m.dir[t]
	var gx: float = (-d) * m.L2
	var b: SimBall = m.ball
	var k: float = g.box
	var st = p
	var face: float = atan2(b.px - p.x, b.pz - p.z)
	var go = func(x: float, z: float, v: float):
		p.tx = x
		p.tz = z
		p.tv = v
		p.face = face
	if m.held == p and m.phase == "play":
		m.heldT += dt
		if m.ctrl == p and m.heldT < 6:
			return
		var f: float = minf(m.L2 - (13 * k), -m.adv(t, p.x))
		go.call((-d) * f, p.z * 0.8, 0.35)
		p.face = atan2(d, 0)
		if m.heldT > (1.3 + ((fmod(p.i, 5)) * 0.25)) and (not (p.act != null)):
			var o = SimAi.options(m, p)
			if (o.get("spec") != null and (o.get("spec").kind) != "shot") and o.u > 0.012:
				o.get("spec").first = false
				if (o.get("spec").kind) == "through":
					o.get("spec").kind = "pass"
				m.kick(p, o.get("spec"))
			else:
				var f2: SimP = (JS.sort((m.teams[t].filter((func(q: SimP): return (not q.off) and (not q.gk)))), (func(a: SimP, c: SimP): return m.adv(t, c.x) - m.adv(t, a.x))))[int(m.rng.int_(3))]
				if f2:
					m.kick(p, { "kind": "lob", "to": f2, "x": f2.x, "z": f2.z, "y": 1.6, "power": 0.8, "side": 0 })
		return
	if m.owner == p and m.phase == "play":
		if p.act != null or m.ctrl == p:
			return
		p.think -= dt
		if p.hold > 0.35 or p.press < 3:
			var o2 = SimAi.options(m, p)
			if o2.get("spec") != null:
				m.kick(p, o2.get("spec"))
			else:
				m.kick(p, { "kind": "clear", "x": p.x + (d * 45), "z": p.z + (m.rng.gauss() * 10), "y": 1, "power": 0.8, "side": 0 })
		return
	if m.phase == "restart" or m.phase == "shootout":
		var r = m.restart
		if (r.taker if r != null else null) == p:
			return
		if (r.type if r != null else null) == "penalty" and r.team != t:
			var sway: float = sin(m.time * 3.1) * 0.35
			go.call(gx + (d * 0.15), sway, 0.4)
			if m.ctrl == p:
				st.guess = (signf(m.input_.mz) if absf(m.input_.mz) > 0.3 else 0)
			elif st.get("guessT") != r:
				st.guessT = r
				st.guess = (0 if m.rng.chance(0.16) else (1 if m.rng.chance(0.5) else -1))
			return
		var _t1 = m.anchor(p, (r.team if r != null else null) == t)
		var x2: float = _t1[0]
		var z2: float = _t1[1]
		go.call(lerpf(gx, x2, 0.3), z2, 0.4)
		return
	if (m.phase != "play" and m.phase != "dead") and (not (m.shoot != null and m.shoot.state == "fly")):
		return
	if p.act != null:
		if p.act.k == "dive":
			diveHands(m, p)
		return
	if (((((m.last != null and m.last.team == t) and (not m.last.counted)) and m.last.kind != "touch") and (not m.owner)) and (m.lastTouch.team if m.lastTouch != null else null) == t) and (m.recv == p or m.best[t] == p):
		go.call(p.ix, p.iz, 1)
		return
	var a2: PackedFloat32Array = m.pred
	var toward: bool = (b.vx * d) < (-4)
	if toward and (not m.owner):
		var px: float = p.x
		for i in range(0, ceili(SimMatch.NP - 1)):
			var x0: float = a2[int(i * 3)]
			var x1: float = a2[int((i * 3) + 3)]
			if ((x0 - px) * d) >= 0 and ((x1 - px) * d) < 0:
				var f3: float = clampf((x0 - px) / (x0 - x1), 0, 1)
				var T: float = (i + f3) * SimMatch.PDT
				var y: float = lerpf(a2[int((i * 3) + 1)], a2[int((i * 3) + 4)], f3)
				var z3: float = lerpf(a2[int((i * 3) + 2)], a2[int((i * 3) + 5)], f3)
				var gy: float = y
				var gz: float = z3
				for j in range(i, ceili(SimMatch.NP - 1)):
					if (((a2[int((j * 3) + 3)]) - gx) * d) < 0:
						gz = a2[int((j * 3) + 5)]
						gy = a2[int((j * 3) + 4)]
						break
				if absf(gz) > (g.goalHalfW + 0.9) or gy > (g.goalH + 0.7):
					break
				var _t2 = (m.last.t if m.last != null else null)
				var since: float = m.time - ((_t2 if _t2 != null else 0))
				var react: float = (((0.3 - (0.15 * p.a("ref"))) / m.skill[t]) + ((0.05 if p.press < 1.2 else 0))) + ((SimAi.tune.cage if g.walls else 0))
				if since < react:
					go.call(p.x, p.z + clampf(z3 - p.z, -0.3, 0.3), 0.5)
					return
				var pen = ((m.last.xg == 0.77) if m.last != null else false)
				var dz: float = z3 - p.z
				if (pen and st.get("guess") != null) and since < 0.6:
					var right: bool = (st.get("guess") != 0 and signf(dz) == st.get("guess")) and absf(dz) > 0.6
					if (not right) and absf(dz) > 0.6:
						if st.get("guess") != 0:
							dive(m, p, 0, st.get("guess"), 0.8, 2.4, 0.5)
						return
				if absf(dz) < 0.55 and y < 2.35:
					go.call(p.x, z3, 0.8)
					if T < 0.32:
						p.act = m.mk(p, "gkcatch", 0.14, 0.7, 0, 0, { "y": y })
					return
				var reach: float = absf(dz)
				if T < 0.62 or reach > (1.1 + ((T - 0.35) * 4.2)):
					dive(m, p, 0, signf(dz), y, reach, T)
				else:
					go.call(p.x, z3, 1)
				return
	var foe: SimP = m.best[int(1 - t)]
	var inBox: bool = m.inBox(p.ix, p.iz, t)
	if (((not m.owner) and inBox) and p.it < 3) and (p.iy < 0.8 or (JS.hyp(p.ix - gx, p.iz) < (9 * k) and p.iy > 1)):
		var lead: float = ((foe.it if foe else 9)) - p.it
		if lead > ((0.05 if p.iy > 1.2 else 0.2)):
			go.call(p.ix, p.iz, 1)
			if p.iy > 1.6 and p.it < 0.3:
				p.act = m.mk(p, "gkcatch", 0.16, 0.8, 0, 0, { "y": p.iy })
			return
	var o3: SimP = (m.owner if m.owner and m.owner.team != t else null)
	var bx: float = b.px
	var bz: float = b.pz
	var D: float = JS.hyp(bx - gx, bz)
	var out: float = (clampf(0.8 + ((D - 8) * 0.085), 0.6, 5.5)) * minf(1, k + 0.2)
	if o3 and D < (24 * k):
		var cover: bool = m.teams[t].any((func(q2: SimP): return (((not q2.off) and (not q2.gk)) and ((q2.x - bx) * d) < (-0.6)) and (absf(q2.z - (bz * (clampf(JS.hyp(q2.x - gx, 0) / D, 0, 1))))) < 2.4))
		if not cover:
			out = clampf(D - 4.6, 1.2, 10 * k)
			if (JS.dist2(p.x, p.z, bx, bz) < 2 and JS.dist2(o3.x, o3.z, bx, bz) > 0.75) and m.rng.chance(0.1):
				var _t3 = signf(bz - p.z)
				dive(m, p, 0, (_t3 if _t3 else 1), 0.2, absf(bz - p.z), 0.3)
				return
	var l: float = (D if D else 1)
	var sh: float = clampf(bz, -m.W2, m.W2)
	var x3: float = gx + (((bx - gx) / l) * out)
	var z4: float = (sh / l) * out
	if D < (14 * k) and absf(bz) > g.goalHalfW:
		z4 = clampf(z4 * 1.25, (-g.goalHalfW) + 0.3, g.goalHalfW - 0.3)
	if D > 60:
		x3 = gx + (d * (minf(14, 5 + ((D - 60) * 0.3))))
	var far: float = JS.dist2(p.x, p.z, x3, z4)
	go.call(x3, z4, (1 if far > 4 else (0.62 if far > 1 else 0.4)))

static func dive(m: SimMatch, p: SimP, dx: float, dz: float, y: float, reach: float, T: float) -> void:
	var v: float = clampf((reach - 0.95) / maxf(0.14, T - 0.05), 0.6, (3.4 + (1.9 * p.a("ref"))) * SimAi.tune.dive)
	p.face = atan2(m.dir[p.team], 0)
	p.act = m.mk(p, "dive", 0.02, (1.25 if y > 0.9 else 1.1), dx, dz, { "v": v, "y": clampf(y, 0.12, 2.5) })
	m.ev("kick", p.team, { "v": 2 })

## hands sweep out during the dive; anything they meet is a save
static func hands(p: SimP):
	var a = p.act
	var e: float = JS.smooth(0, 0.34, a.t)
	return { "x": p.x + (a.dx * (0.2 + (0.98 * e))), "z": p.z + (a.dz * (0.2 + (0.98 * e))), "y": lerpf(1.05, a.y, JS.smooth(0, 0.3, a.t)) }

static func diveHands(m: SimMatch, p: SimP) -> void:
	var b: SimBall = m.ball
	var a = p.act
	if (m.held or p.cool > 0) or a.t > 0.95:
		return
	var h = hands(p)
	var bd: float = 9
	var bf: float = 0
	for i in range(0, floori(5) + 1):
		var f: float = float(i) / 5
		var x: float = lerpf(p.x, h.x, f)
		var y: float = lerpf(0.85, h.y, f)
		var z: float = lerpf(p.z, h.z, f)
		var e: float = JS.hyp3(b.px - x, b.py - y, b.pz - z)
		if e < bd:
			bd = e
			bf = f
	if bd < (0.36 + (b.speed * 0.003)):
		save(m, p, bf)

static func save(m: SimMatch, p: SimP, stretch: float) -> void:
	var b: SimBall = m.ball
	var v: float = b.speed
	var d: int = m.dir[p.team]
	var hot: bool = v > 9 and (m.last.team if m.last != null else null) != p.team
	var shot: bool = (m.last.kind if m.last != null else null) == "shot" and m.last.team != p.team
	var c: float = clampf(((SimAi.tune.gk + (p.a("han") * 1.25)) - ((v - 12) * 0.036)) - (stretch * 0.38), 0.03, 0.97)
	if hot or shot:
		p.s.saves += 1
		m.stat[p.team].saves += 1
		if (m.last != null and (not (m.last.get("shotOn")))) and shot:
			m.last.shotOn = true
			m.last.p.s.onT += 1
			m.stat[m.last.team].onT += 1
		m.ev("save", p.team, { "p": p, "p2": (m.last.p if m.last != null else null), "v": v })
	if m.last != null:
		m.last.counted = true
		m.last.off.clear()
	m.lastTouch = p
	if m.rng.chance(c):
		hold(m, p)
		return
	var _t4 = (b.pz - p.z)
	var side: float = signf((_t4 if _t4 else (m.rng.next() - 0.5)))
	var k: float = 0.22 + (m.rng.next() * 0.2)
	b.vx = ((d * absf(b.vx)) * k) * ((-0.4 if stretch > 0.55 else 0.7))
	b.vz = side * ((2.5 + (v * 0.22)) + (m.rng.next() * 3))
	b.vy = ((absf(b.vy) * 0.3) + (m.rng.next() * 3.2)) + ((3 if b.py > 1.6 else 0))
	b.wz = 0
	b.wy = 0
	b.wx = 0
	p.cool = 0.5
	m.owner = null
	m.predict()
	m.assess()

static func hold(m: SimMatch, p: SimP) -> void:
	if m.shoot != null:
		m.held = p
		return
	m.owner = null
	m.held = p
	m.heldT = 0
	m.lastTouch = p
	m.recv = null
	m.ev("catch", p.team, { "p": p })
	if m.cfg.human == p.team and m.cfg.get("lockId") == null:
		m.ctrl = p
	for q: SimP in m.ps:
		q.run = null

## body and hands when standing; returns true if handled
static func keeperContact(m: SimMatch, p: SimP, d: float) -> bool:
	var b: SimBall = m.ball
	if not (m.inBox(b.px, b.pz, p.team)):
		return false
	if (p.act.k if p.act != null else null) == "dive":
		return false
	var back = (((m.last.team == p.team) if m.last != null else false) and m.last.kind == "pass") and m.last.p != p
	if ((m.owner and m.owner != p) and m.owner.team != p.team) and JS.dist2(m.owner.x, m.owner.z, b.px, b.pz) < 0.7:
		return false
	if m.owner and m.owner.team == p.team:
		return false
	var r: float = ((0.85 if (p.act.k if p.act != null else null) == "gkcatch" else 0.6)) * ((0.82 if m.cfg.pitch.walls else 1))
	if d > r or b.py > ((2.75 if (p.act.k if p.act != null else null) == "gkcatch" else 2.1)):
		return false
	if back and b.py < 0.6:
		m.take(p)
		return true
	if b.speed > 8 and (m.last.team if m.last != null else null) != p.team:
		save(m, p, (clampf((d / r) - 0.35, 0, 1)) * 0.7)
		return true
	if p.act == null:
		p.act = m.mk(p, "gkcatch", 0.02, 0.5, 0, 0, { "y": b.py })
	if m.last != null and (not m.last.counted):
		m.last.counted = true
	hold(m, p)
	return true
