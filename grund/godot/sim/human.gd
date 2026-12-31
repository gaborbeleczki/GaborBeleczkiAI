# made by godot/tools/ts2gd.mjs from src/sim/human.ts -- change it there, then run the tool again
class_name SimHuman
extends RefCounted

var prev = SimP.emptyInput()
var btn
var charge: float = 0
var queue
var gap: float = 0
var swT: float = 0
var target: SimP
var ref
var lim: float = 0
var callT: float = 0
var idle: float = 0
var tut: float = 0
var dirx: float = 0
var dirz: float = 0

func reset() -> void:
	btn = null
	charge = 0
	queue = null

# ---- module
static var BTN: Array = ["pass", "shoot", "lob", "through"]
static var FULL = { "pass": 0.75, "shoot": 0.85, "lob": 0.95, "through": 0.8 }

## the team-mate the player is pointing at
static func pick(m: SimMatch, p: SimP, dx: float, dz: float, power: float, far: bool = false) -> SimP:
	var best: SimP = null
	var bs: float = 1.2
	var a: float = atan2(dx, dz)
	var want: float = 8 + (power * 38)
	for q: SimP in m.teams[p.team]:
		if (q == p or q.off) or (q.act.k if q.act != null else null) == "fall":
			continue
		var D: float = JS.dist2(p.x, p.z, q.x, q.z)
		if D < 2 or D > 65:
			continue
		var qx: float = q.x + (q.vx * 0.4)
		var qz: float = q.z + (q.vz * 0.4)
		var da: float = absf(JS.angDiff(a, atan2(qx - p.x, qz - p.z)))
		if da > 0.95:
			continue
		var s: float = ((((da * ((0.95 if D < 9 else 1.25))) + ((absf(D - want) * 0.013 if power > 0.22 or far else D * 0.007))) + ((0.4 if q.gk else 0))) + ((0 if m.cfg.get("free") else 0.2 * (1 - SimAi.passProb(m, p, q, qx, qz, far))))) + ((0.55 if SimAi.offside(m, q) else 0))
		if s < bs:
			bs = s
			best = q
	return best

static func shotTarget(m: SimMatch, p: SimP, mx: float, mz: float, power: float, finesse: bool, first: bool):
	var g = m.cfg.pitch
	var d: int = m.dir[p.team]
	var gx: float = d * m.L2
	var b = m.ball.vec_p()
	var D: float = maxf(1, (gx - b.x) * d)
	var z: float
	if JS.hyp(mx, mz) > 0.3:
		var ray: float = (b.z + ((mz / (mx * d)) * D) if (mx * d) > 0.12 else signf(mz) * 9)
		z = ((0 if absf(b.z) < 5 else (-signf(b.z)) * 1.4) if absf(mz) < 0.22 and (mx * d) > 0.5 else lerpf(clampf(ray, (-g.goalHalfW) - 0.6, g.goalHalfW + 0.6), signf(mz) * (g.goalHalfW - ((0.3 if g.walls else 0.55))), 0.72))
	else:
		var k: SimP = m.gk(1 - p.team)
		z = ((-signf(k.z) if k and absf(k.z) > 0.2 else -(signf((b.z if b.z else 1))))) * (g.goalHalfW - ((0.4 if g.walls else 0.8)))
	var y: float = 0.22 + (pow(power, 1.7) * 2.35)
	return { "kind": "shot", "x": gx, "z": z, "y": y, "power": (0.46 + (power * 0.25) if finesse else 0.5 + (power * 0.5)), "side": (signf(z - b.z) * d if finesse else clampf(((z - b.z) * d) * 0.05, -0.35, 0.35)), "first": first }

## open world: strike along the stick, helped a little towards anything worth hitting
static func freeKick(m: SimMatch, _p: SimP, btn_: String, power: float, dx: float, dz: float, fin: bool, first: bool):
	var b = m.ball.vec_p()
	if btn_ != "shoot":
		var D: float = (5 + (power * 32) if btn_ == "lob" else 5 + (power * 22))
		return { "kind": ("lob" if btn_ == "lob" else "pass"), "x": b.x + (dx * D), "z": b.z + (dz * D), "y": 0.3, "power": power, "side": 0, "first": first }
	var D2: float = 14
	var y: float = 0.2 + (pow(power, 1.6) * 4.6)
	var bx: float = dx
	var bz: float = dz
	var s: float = 0.3
	for t in m.targets:
		var tx: float = t.x - b.x
		var tz: float = t.z - b.z
		var d: float = JS.hyp(tx, tz)
		if d < 1 or d > 40:
			continue
		var a: float = absf(JS.angDiff(atan2(dx, dz), atan2(tx, tz)))
		if a < s:
			s = a
			var k: float = 0.8
			D2 = d
			bx = lerpf(dx, tx / d, k)
			bz = lerpf(dz, tz / d, k)
			var _t1 = t.get("pull")
			y = lerpf(0.15 + (pow(power, 1.35) * maxf(3.4, t.y * 1.7)), t.y, (_t1 if _t1 != null else 0.35))
	var _t2 = JS.hyp(bx, bz)
	var l: float = (_t2 if _t2 else 1)
	return { "kind": "shot", "x": b.x + ((bx / l) * D2), "z": b.z + ((bz / l) * D2), "y": y, "power": (0.4 + (power * 0.25) if fin else 0.42 + (power * 0.58)), "side": (0.9 if fin else 0), "first": first, "over": ({ "d": maxf(1.5, absf(m.barrier.x - b.x) / (maxf(0.3, absf(bx) / l))), "h": (m.barrier.h - 0.45) + (power * 1.5) } if m.barrier != null and s < 0.3 else null) }

static func specFor(m: SimMatch, p: SimP, btn_: String, power: float, mx: float, mz: float, fin: bool, first: bool):
	var h: bool = JS.hyp(mx, mz) > 0.3
	var dx: float = (mx if h else sin(p.h))
	var dz: float = (mz if h else cos(p.h))
	var _t3 = JS.hyp(dx, dz)
	var l: float = (_t3 if _t3 else 1)
	var b = m.ball.vec_p()
	var t: int = p.team
	var d: int = m.dir[t]
	var near: float = m.L2 - m.adv(t, b.x)
	if m.cfg.get("free"):
		return freeKick(m, p, btn_, power, dx / l, dz / l, fin, first)
	if btn_ == "shoot":
		return shotTarget(m, p, mx, mz, power, fin, first)
	if ((btn_ == "lob" and near < (30 * m.cfg.pitch.box)) and absf(b.z) > (11 * m.cfg.pitch.box)) and (not m.cfg.pitch.walls):
		var box: Array = JS.sort((m.teams[t].filter((func(q: SimP): return (((not q.off) and q != p) and (not q.gk)) and m.inBox(q.x, q.z, 1 - t)))), (func(a: SimP, c: SimP): return ((SimAi.xgAt(m, t, c.x, c.z) + (c.press * 0.03)) - SimAi.xgAt(m, t, a.x, a.z)) - (a.press * 0.03)))
		var q2: SimP = box[0]
		var far: float = (-1 if power > 0.6 else (0.7 if power < 0.25 else 0))
		return { "kind": "cross", "to": q2, "x": d * (m.L2 - ((clampf((m.L2 - m.adv(t, q2.x)) - 0.8, 3, 13) if q2 else 7.5))), "z": (q2.z * 0.9 if q2 and far == 0 else (signf(b.z) * far) * 4.5), "y": 1.75, "power": power, "side": (signf(b.z) * d) * 0.6, "first": first }
	var q3: SimP = pick(m, p, dx, dz, power, btn_ == "lob")
	if not q3:
		var D: float = 7 + (power * ((38 if btn_ == "lob" else 26)))
		return { "kind": ("lob" if btn_ == "lob" else ("through" if btn_ == "through" else "pass")), "x": b.x + ((dx / l) * D), "z": b.z + ((dz / l) * D), "y": 0.3, "power": power, "side": 0, "first": first }
	if btn_ == "through":
		q3.run = { "t": 2.2, "x": clampf(q3.x + (d * 14), (-m.L2) + 2, m.L2 - 2), "z": q3.z + clampf(q3.vz, -3, 3) }
	return { "kind": ("lob" if btn_ == "lob" else ("through" if btn_ == "through" else "pass")), "to": q3, "x": q3.x, "z": q3.z, "y": (0.6 if btn_ == "lob" else 0.2), "power": (maxf(0.3, power) if btn_ == "pass" else power), "side": 0, "first": first }

## the furthest spot along the stick where this man still meets the ball first, so a pass can be run on to
static func onto(m: SimMatch, c: SimP, dx: float, dz: float) -> Array:
	var a: PackedFloat32Array = m.pred
	var bx: float = c.ix
	var bz: float = c.iz
	var bs: float = ((c.ix - c.x) * dx) + ((c.iz - c.z) * dz)
	for i in range(1, 34):
		var x: float = a[int(i * 3)]
		var y: float = a[int((i * 3) + 1)]
		var z: float = a[int((i * 3) + 2)]
		var T: float = float(i) / 15
		if absf(x) > (m.L2 - 0.6) or absf(z) > (m.W2 - 0.5):
			break
		if ((y > 0.9 or T < c.it) or T > (m.hs.lim - m.time)) or m.eta(c, x, z) > (T - 0.02):
			continue
		var s: float = (((x - c.x) * dx) + ((z - c.z) * dz)) - ((T - c.it) * 1.2)
		if s <= (bs + 0.4):
			continue
		var free_: float = 9
		for o: SimP in m.teams[int(1 - c.team)]:
			if not o.off:
				free_ = minf(free_, m.eta(o, x, z) - T)
		if free_ < 0.45:
			break
		bs = s
		bx = x
		bz = z
	return [bx, bz]
## is the stick asking for the ball, or for something else?

static func meets(m: SimMatch, c: SimP, mx: float, mz: float) -> bool:
	var ax: float = c.ix - c.x
	var az: float = c.iz - c.z
	var al: float = JS.hyp(ax, az)
	return al < 1.2 or (((mx * ax) + (mz * az)) / (JS.oor(JS.hyp(mx, mz) * al, 1))) > (-0.25)

static func humanControl(m: SimMatch, dt: float) -> void:
	var s: SimHuman = m.hs
	var i = m.input_
	var was = s.prev
	var t: int = m.cfg.human
	s.swT -= dt
	s.callT -= dt
	var lock: bool = m.cfg.get("lockId") != null
	var edge = func(k: String): return (not (not (JS.truthy(i[k])))) and (not (JS.truthy(was[k])))
	var done = func(): s.prev = JS.join(i)
	var c = [m.ctrl]
	if c[0] and c[0].off:
		m.ctrl = null
		c[0] = null
	if (not lock) and m.phase == "play":
		autoSwitch(m, t, edge.call("sw"))
	c[0] = m.ctrl
	if not (c[0]):
		done.call()
		return
	var mag: float = minf(1, JS.hyp(i.mx, i.mz))
	var has: bool = m.owner == c[0] or m.held == c[0]
	if mag > 0.25:
		s.dirx = i.mx
		s.dirz = i.mz
		s.idle = 0
	else:
		s.idle += dt
	if (m.phase == "restart" and m.restart != null) and m.restart.team == t:
		var r = m.restart
		var me: bool = r.taker == c[0]
		if not me:
			done.call()
			return
		if (r.type == "kickoff" and r.t > 0.3) and (m.teams[t].size()) == 1:
			if (mag > 0.3 or edge.call("pass")) or edge.call("shoot"):
				m.soloStart(c[0])
			done.call()
			return
		var base: float = (atan2((m.dir[t] * m.L2) - r.x, -r.z) if r.type == "penalty" or r.type == "freekick" else r.aim)
		if (mag > 0.3 and r.type != "penalty") and (not (r.type == "freekick" and r.direct)):
			var a: float = atan2(i.mx, i.mz)
			r.aim += clampf(JS.angDiff(r.aim, a), (-3) * dt, 3 * dt)
			var wide: float = (0.76 if r.type == "corner" else (1.4 if r.type == "throw" else (1.35 if r.type == "goalkick" else 0)))
			if wide:
				var inn: float = (atan2(-signf(r.x), -signf(r.z)) if r.type == "corner" else (atan2(0, -signf(r.z)) if r.type == "throw" else atan2(-signf(r.x), 0)))
				r.aim = inn + (clampf(JS.angDiff(inn, r.aim), -wide, wide))
		elif mag > 0.2:
			var side: float = i.mz * m.dir[t]
			r.aim = base + (clampf(JS.angDiff(base, r.aim) - ((side * 0.42) * dt), -0.42, 0.42))
		c[0].face = r.aim
		c[0].manual = false
		c[0].tx = c[0].x
		c[0].tz = c[0].z
		for b in BTN:
			if (edge.call(b) and (not s.btn)) and r.t > 0.25:
				s.btn = b
				s.charge = 0
		if s.btn:
			s.charge = minf(1, s.charge + (dt / FULL[s.btn]))
			if (not (i[s.btn])) or s.charge >= 1:
				var b2: String = s.btn
				var pw: float = s.charge
				s.btn = null
				var sp = null
				var ax: float = sin(r.aim)
				var az: float = cos(r.aim)
				if (((b2 == "shoot" and r.type != "throw") and r.type != "goalkick") and r.type != "kickoff") or r.type == "penalty":
					var gx: float = m.dir[t] * m.L2
					var D: float = maxf(1, absf(gx - r.x))
					var z: float = r.z + ((az / (maxf(0.12, absf(ax)))) * D)
					sp = { "kind": "shot", "x": gx, "z": z, "y": (0.25 + (pw * 1.95) if r.type == "penalty" else 0.6 + (pw * 2.1)), "power": (0.6 + (pw * 0.3) if r.type == "penalty" else 0.5 + (pw * 0.4)), "side": (0 if r.type == "penalty" else (0 if i.close else (clampf((-(signf((r.z if r.z else 1)))) * m.dir[t], -1, 1)) * (-0.85))) }
				elif r.type == "corner":
					var L: float = 14 + (pw * 32)
					var tx: float = clampf(r.x + (ax * L), (-m.L2) + 1, m.L2 - 1)
					var tz: float = clampf(r.z + (az * L), (-m.W2) + 2, m.W2 - 2)
					var q2: SimP = JS.at((JS.sort((m.teams[t].filter((func(q: SimP): return ((not q.off) and q != c[0]) and (not q.gk)))), (func(a2: SimP, d: SimP): return JS.dist2(a2.x, a2.z, tx, tz) - JS.dist2(d.x, d.z, tx, tz)))), 0)
					sp = ({ "kind": "pass", "to": q2, "x": q2.x, "z": q2.z, "y": 0.2, "power": pw, "side": 0 } if b2 == "pass" else { "kind": "cross", "to": q2, "x": lerpf(tx, q2.x, 0.55), "z": lerpf(tz, q2.z, 0.55), "y": 1.85, "power": pw, "side": (0.7 * signf(r.z)) * m.dir[t] })
				else:
					sp = specFor(m, c[0], ("lob" if b2 == "shoot" else b2), pw, ax, az, false, false)
					if r.type == "throw":
						if not (sp.get("to")):
							sp.to = JS.at((JS.sort((m.teams[t].filter((func(q3: SimP): return q3 != c[0] and (not q3.off)))), (func(a3: SimP, d2: SimP): return JS.dist2(a3.x, a3.z, c[0].x, c[0].z) - JS.dist2(d2.x, d2.z, c[0].x, c[0].z)))), 0)
						sp.kind = "throw"
				if r.type == "throw":
					m.kick(c[0], sp)
				else:
					s.queue = null
					c[0].pend = sp
		var pd = c[0].pend
		if pd != null and (not (c[0].act != null)):
			SimAi.approach(m, c[0], pd)
			c[0].manual = false
		if (c[0].act.get("spec") if c[0].act != null else null) != null:
			c[0].pend = null
		done.call()
		return
	c[0].pend = null
	if m.phase != "play":
		if m.phase == "dead" and mag > 0.2:
			c[0].tx = c[0].x + (i.mx * 20)
			c[0].tz = c[0].z + (i.mz * 20)
			c[0].tv = 0.7 * mag
		done.call()
		return
	c[0].manual = true
	var solo: bool = ((not (not (m.cfg.get("free")))) and (not has)) and JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz) < 5
	var press: bool = ((i["pass"] or i.shoot) or i.lob) or i.through
	var coming: bool = (((not has) and (not m.owner)) and (not m.held)) and ((solo and ((press or (not (not s.btn))) or (not (not (s.queue != null))))) or ((((not (m.cfg.get("free"))) or c[0].it < 0.8) and (m.recv == c[0] or m.best[t] == c[0])) and c[0].it < 2.4))
	var mx: float = i.mx
	var mz: float = i.mz
	c[0].stick = null
	var armed: bool = (not (not s.btn)) or (not (not (s.queue != null)))
	if mag > 0.3 and (not has):
		c[0].stick = { "x": i.mx / mag, "z": i.mz / mag, "v": ((1 if i.sprint else (0.5 if i.close else 0.72))) * mag }
	if coming:
		if not is_same(s.ref, m.last):
			s.ref = m.last
			s.lim = (m.time + c[0].it) + 0.85
		var ours: bool = m.recv == c[0] and (m.last.team if m.last != null else null) == t
		if (not (m.cfg.get("free"))) and (((ours or armed) or mag < 0.2) or meets(m, c[0], mx, mz)):
			var close: bool = JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz) < 2.6 and c[0].it < 0.7
			var g: Array = (SimAi.meet(m, c[0]) if close else (onto(m, c[0], mx / mag, mz / mag) if mag > 0.3 and (not armed) else [c[0].ix, c[0].iz]))
			var gl: float = JS.dist2(c[0].x, c[0].z, g[0], g[1])
			c[0].manual = false
			c[0].tx = g[0]
			c[0].tz = g[1]
			c[0].tv = (1 if gl > 0.8 or c[0].it < 1 else 0.6)
			c[0].face = atan2(m.ball.px - c[0].x, m.ball.pz - c[0].z)
			c[0].sprint = false
		elif mag < 0.2:
			var al: float = JS.dist2(c[0].x, c[0].z, c[0].ix, c[0].iz)
			c[0].manual = false
			c[0].tx = c[0].ix
			c[0].tz = c[0].iz
			c[0].tv = (1 if al > 1 else 0.6)
			c[0].face = atan2(m.ball.px - c[0].x, m.ball.pz - c[0].z)
		elif m.cfg.get("free"):
			var ax2: float = c[0].ix - c[0].x
			var az2: float = c[0].iz - c[0].z
			var al2: float = JS.hyp(ax2, az2)
			var dot: float = (((mx * ax2) + (mz * az2)) / (mag * al2) if al2 > 0.6 else 1)
			var w: float = (0.25 if al2 < 0.6 else (0.8 if dot > (-0.3) else 0.25))
			mx = lerpf(mx, ((ax2 / maxf(al2, 1)) * 1 if al2 > 0.05 else 0), w)
			mz = lerpf(mz, ((az2 / maxf(al2, 1)) * 1 if al2 > 0.05 else 0), w)
	var bd: float = JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz)
	var away: bool = (has and mag > 0.2) and ((((m.ball.px - c[0].x) * mx) + ((m.ball.pz - c[0].z) * mz)) / (JS.oor(mag * bd, 1))) < 0.8
	var chase: bool = ((has and (not (m.cfg.get("free")))) and m.held != c[0]) and (((armed and bd > 0.85) or (away and bd > 1)) or bd > 1.7)
	if chase:
		c[0].manual = false
		var v = m.ball.vec_v()
		var T: float = bd * 0.2
		var sx: float = (mx * 0.3 if away else 0)
		var sz: float = (mz * 0.3 if away else 0)
		var gx2: float = (m.ball.px + (v.x * T)) + sx
		var gz: float = (m.ball.pz + (v.z * T)) + sz
		var _t4 = JS.hyp(gx2 - c[0].x, gz - c[0].z)
		var l: float = (_t4 if _t4 else 1)
		c[0].tx = gx2 + (((gx2 - c[0].x) / l) * 1.2)
		c[0].tz = gz + (((gz - c[0].z) / l) * 1.2)
		c[0].tv = 1
		c[0].sprint = true
		c[0].face = null
	if (not chase) and c[0].manual:
		var l2: float = JS.hyp(mx, mz)
		if l2 < 0.12:
			c[0].tx = c[0].x
			c[0].tz = c[0].z
			c[0].tv = 0.3
			c[0].face = (null if has else atan2(m.ball.px - c[0].x, m.ball.pz - c[0].z))
		else:
			var v2: float = (1 if i.sprint and c[0].st > 0.06 else (0.5 if i.close else 0.72))
			c[0].tx = c[0].x + ((mx / l2) * 20)
			c[0].tz = c[0].z + ((mz / l2) * 20)
			c[0].tv = v2 * (minf(1, (1 if coming else 0.35 + (0.65 * mag))))
			c[0].face = (atan2(m.ball.px - c[0].x, m.ball.pz - c[0].z) if i.close and (not has) else null)
	if (not chase) and (not (coming and (not (c[0].manual)))):
		c[0].sprint = i.sprint and c[0].st > 0.06
	if c[0].gk and m.held != c[0]:
		c[0].manual = false
	if (edge.call("skill") and m.owner == c[0]) and (not (c[0].act != null)):
		var an: float = atan2((i.mx if mag > 0.2 else sin(c[0].h)), (i.mz if mag > 0.2 else cos(c[0].h)))
		c[0].act = m.mk(c[0], "skill", 0.06, 0.36, sin(an), cos(an))
		var v3: float = maxf(3.4, c[0].speed)
		c[0].vx = sin(an) * v3
		c[0].vz = cos(an) * v3
		m.ball.vx = c[0].vx * 1.12
		m.ball.vz = c[0].vz * 1.12
		for o: SimP in m.teams[int(1 - t)]:
			if JS.dist2(o.x, o.z, c[0].x, c[0].z) < 2.6 and m.rng.chance((0.2 + (0.75 * (c[0].a("dri")))) - (0.35 * o.a("tac"))):
				o.stun = 0.42
				c[0].s.dribbles += 1
	if (((not has) or m.cfg.get("free")) or mag < 0.3) or s.btn == "shoot":
		s.target = null
	elif fmod(m.tick, 5) == 0:
		s.target = pick(m, c[0], i.mx, i.mz, (s.charge if s.btn else 0), s.btn == "lob")
	if (c[0].act.k if c[0].act != null else null) == "fall":
		s.reset()
	var mates: bool = (not has) and (((m.owner.team if m.owner != null else null) == t or (m.held.team if m.held != null else null) == t) or ((m.last.team if m.last != null else null) == t and (not m.owner)))
	if (((lock and (not has)) and mates) and edge.call("pass")) and (not coming):
		s.callT = 1.6
		if m.ctrl:
			m.ctrl.think = 0
	s.gap = (0 if has or coming else s.gap + dt)
	var near: bool = (has or coming) or ((((not (not (s.btn or s.queue != null))) and s.gap < 0.35) and (m.owner.team if m.owner != null else null) != (1 - t)) and (m.held.team if m.held != null else null) != (1 - t))
	if near:
		if has or coming:
			for b3 in BTN:
				if edge.call(b3) and (not s.btn):
					s.btn = b3
					s.charge = 0
		if s.btn:
			s.charge = minf(1, s.charge + (dt / FULL[s.btn]))
			if (not (i[s.btn])) or s.charge >= 1:
				var b4: String = s.btn
				var pw2: float = s.charge
				s.btn = null
				if has and (m.held == c[0] or JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz) < 1.25):
					var sp2 = specFor(m, c[0], b4, pw2, i.mx, i.mz, i.close, false)
					if m.held == c[0] and sp2.kind == "shot":
						sp2.kind = "clear"
					m.kick(c[0], sp2)
				else:
					s.queue = { "btn": b4, "power": pw2, "t": 1.1 }
	elif not mates:
		s.btn = null
		var ang: float = atan2(m.ball.px - c[0].x, m.ball.pz - c[0].z)
		var D2: float = JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz)
		if ((edge.call("shoot") or edge.call("tackle")) and (not (c[0].act != null))) and c[0].stun <= 0:
			var a4: float = (ang if D2 < 2.4 else c[0].h)
			c[0].act = m.mk(c[0], "poke", 0.12, 0.4, sin(a4), cos(a4))
			if D2 < 2.4:
				c[0].vx += sin(a4) * 1.4
				c[0].vz += cos(a4) * 1.4
		if (((edge.call("lob") or edge.call("slide")) and (not (c[0].act != null))) and c[0].stun <= 0) and c[0].speed > 2:
			var a5: float = (atan2((m.ball.px + (m.ball.vx * 0.22)) - c[0].x, (m.ball.pz + (m.ball.vz * 0.22)) - c[0].z) if D2 < 4 else c[0].h)
			c[0].act = m.mk(c[0], "slide", 0.3, 1.25, sin(a5), cos(a5), { "v": maxf(6, c[0].speed) })
		if i["pass"] or i.press:
			var q5: SimP = JS.at((JS.sort((m.teams[t].filter((func(q4: SimP): return ((not q4.off) and (not q4.gk)) and q4 != c[0]))), (func(a6: SimP, b5: SimP): return a6.it - b5.it))), 0)
			if q5:
				m.presser[t] = q5
	else:
		s.btn = null
	if s.queue != null:
		var q6 = s.queue
		q6.t -= dt
		if q6.t <= 0:
			s.queue = null
		elif (has and (not (c[0].act != null))) and JS.dist2(c[0].x, c[0].z, m.ball.px, m.ball.pz) < 1.25:
			s.queue = null
			m.kick(c[0], specFor(m, c[0], q6.btn, q6.power, i.mx, i.mz, i.close, false))
		elif (coming and c[0].it < 0.19) and (not (c[0].act != null)):
			s.queue = null
			var sp3 = specFor(m, c[0], q6.btn, q6.power, i.mx, i.mz, i.close, true)
			m.kick(c[0], sp3)
	done.call()

static func autoSwitch(m: SimMatch, t: int, want: bool) -> void:
	var s: SimHuman = m.hs
	var c: SimP = m.ctrl
	var b = m.ball.vec_p()
	if m.owner and m.owner.team == t:
		if (not m.owner.gk) and c != m.owner:
			m.ctrl = m.owner
		return
	if m.held and m.held.team == t:
		m.ctrl = m.held
		return
	var score = func(p: SimP):
		var goalSide: float = (0 if m.adv(t, p.x) < (m.adv(t, b.x) + 1) else 0.6)
		return (p.it + goalSide) + ((2 if (p.act.k if p.act != null else null) == "fall" else 0))
	var cand: Array = JS.sort((m.teams[t].filter((func(p2: SimP): return (not p2.off) and (not p2.gk)))), (func(p3: SimP, q: SimP): return score.call(p3) - score.call(q)))
	if want:
		var _t5 = JS.find(cand, (func(p4: SimP): return p4 != c))
		var n: SimP = (_t5 if _t5 != null else null)
		m.ctrl = (n if c == cand[0] else cand[0])
		s.swT = 1.5
		s.btn = null
		return
	if (((m.recv and m.recv.team == t) and (not m.recv.gk)) and (not m.owner)) and (m.last.team if m.last != null else null) == t:
		if c != m.recv:
			m.ctrl = m.recv
			s.btn = null
		return
	if (not c) or c.gk:
		m.ctrl = cand[0]
		return
	if (s.swT <= 0 and cand[0] != c) and (score.call(cand[0]) + ((1.1 if m.owner else 0.55))) < score.call(c):
		m.ctrl = cand[0]
		s.swT = 0.9
		s.btn = null
