## Everybody in a district who is not playing: passers-by, people with something to say, the crowd at the touchline.
class_name Walkers
extends Node3D

const TOPS: Array = ["e9e4d8", "e9e4d8", "22262b", "22262b", "7d8a93", "a63a2e", "2f5d8a", "5b7a4a", "d9a43a", "c9b79a", "6b3f56", "d98f7c", "31545a", "8d8f7a"]
const CIV: Array = ["c_tee", "c_white", "c_shirt", "c_jacket", "c_suit"]
const FEM: Array = ["c_fem1", "c_fem2"]
const TINT: Dictionary = { "c_tee": 9.0, "c_white": 9.0, "c_fem1": 0.73, "c_fem2": 0.73 }
const UPPER: Array = ["wave", "talk", "clap", "point"]

class Walker:
	extends RefCounted
	var hum: Human
	var x: float = 0.0
	var z: float = 0.0
	var h: float = 0.0
	var vx: float = 0.0
	var vz: float = 0.0
	var ax: float = 0.0
	var az: float = 0.0
	var ux: float = 0.0
	var uz: float = 0.0
	var rem: float = 0.0
	var want: float = 0.0
	var mode: String = "stand"
	var tx: float = 0.0
	var tz: float = 0.0
	var vmax: float = 1.25
	var clip: String = ""
	var ct: float = 0.0
	var loop: bool = false
	var face = null ## anything with x and z to look at
	var home = null ## [x, z, heading] of people with a fixed place
	var body: SolidSet.Solid
	var name: String = ""
	var id: String = ""
	var prev := Vector2i(-9, -9)
	var pause: float = 0.0
	var r: JSRng
	var near: bool = true
	var show: bool = true
	var step: float = 0.0
	var eye := Vector3.ZERO
	var d: float = 0.0

	func put(x_: float, z_: float, h_: float = 0.0) -> void:
		x = x_
		z = z_
		h = h_
		want = h_
		vx = 0.0
		vz = 0.0
		body.x = x
		body.z = z

	func play(c: String, l: bool = false) -> void:
		if clip == c and l:
			return
		clip = c
		ct = 0.0
		loop = l

	func goto(x_: float, z_: float, v: float = 1.6) -> void:
		mode = "goto"
		tx = x_
		tz = z_
		vmax = v

	func walk(city: City) -> void:
		mode = "walk"
		next(city)

	## wander from paving stone to paving stone
	func next(city: City, back: bool = false) -> void:
		var c: Vector2i = city.cell(x, z)
		var o: Array[Vector2i] = []
		for k: Vector2i in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var n: Vector2i = c + k
			var q: String = city.at(n.x, n.y)
			if not q in ".,tcbms=":
				continue
			if q == "=" and not r.chance(0.6 if city.at(c.x, c.y) == "=" else 0.12):
				continue
			if not back and n == prev and not r.chance(0.1):
				continue
			o.append(n)
		if o.is_empty():
			prev = Vector2i(-9, -9)
			pause = 0.5
			return
		var n: Vector2i = r.pick(o)
		prev = c
		var w: float = 1.2 if city.at(n.x, n.y) == "=" else 2.7
		tx = city.cx(n.x) + (r.next() - 0.5) * 2.0 * w
		tz = city.cz(n.y) + (r.next() - 0.5) * 2.0 * w
		if r.chance(0.05):
			pause = 2.0 + r.next() * 5.0

	func move(dt: float, city: City, clips: Dictionary) -> void:
		var wx: float = 0.0
		var wz: float = 0.0
		rem = 0.0
		if mode != "stand":
			var dx: float = tx - x
			var dz: float = tz - z
			var l: float = sqrt(dx * dx + dz * dz)
			if pause > 0.0:
				pause -= dt
			elif l > 0.35:
				var v: float = minf(vmax, l * 1.6)
				wx = dx / l * v
				wz = dz / l * v
				rem = l
			elif mode == "goto":
				mode = "stand"
			else:
				next(city)
		ux = wx
		uz = wz
		var k: float = 1.0 - exp(-5.0 * dt)
		ax = (wx - vx) * k / dt
		az = (wz - vz) * k / dt
		vx += ax * dt
		vz += az * dt
		x += vx * dt
		z += vz * dt
		var sp: float = sqrt(vx * vx + vz * vz)
		if mode != "stand" or sp > 0.1:
			var on: bool = body.off
			body.off = true
			var p: Dictionary = { "x": x, "z": z, "vx": vx, "vz": vz }
			if city.solids.push(p, 0.26):
				x = p.x
				z = p.z
				if mode == "walk" and r.chance(dt * 1.5):
					next(city, true)
			body.off = on
		if sp > 0.25:
			want = atan2(vx, vz)
		elif face:
			want = atan2(face.x - x, face.z - z)
		elif home and mode == "stand":
			want = home[2]
		else:
			want = h
		h = wrapf(h + clampf(wrapf(want - h, -PI, PI), -4.5 * dt, 4.5 * dt), -PI, PI)
		body.x = x
		body.z = z
		ct += dt
		if clip != "" and clips.has(clip):
			var c: Clips.Clip = clips[clip]
			if not c.loop and ct > c.dur - 0.02:
				if loop:
					ct = 0.0
				else:
					clip = ""

	## safe in a thread
	func pose(clips: Dictionary) -> void:
		var an: Animator = hum.an
		var dt: float = step
		step = 0.0
		var up: bool = clip in UPPER
		var hh: float = an.turn_to(h, dt, clip != "" and not up)
		var fx: float = sin(hh)
		var fz: float = cos(hh)
		an.at_x = x
		an.at_z = z
		an.at_h = hh
		an.speed = sqrt(vx * vx + vz * vz)
		an.acc_f = ax * fx + az * fz
		an.acc_s = ax * fz - az * fx
		an.plan_vx = vx
		an.plan_vz = vz
		an.plan_ux = ux
		an.plan_uz = uz
		an.plan_rem = rem
		an.plan_want = want
		if clip != "" and clips.has(clip):
			var c: Clips.Clip = clips[clip]
			an.act = c
			an.act_upper = up
			an.act_t = ct if c.loop else minf(ct, c.dur - 0.01)
		else:
			an.act = null
			an.act_upper = false
		an.look = Vector3(0, 1.6, 9)
		if d < 9.0 and mode != "walk":
			var dx: float = eye.x - x
			var dz: float = eye.z - z
			an.look = Vector3(dx * fz - dz * fx, eye.y / an.scale, dx * fx + dz * fz)
		an.update(dt)

var list: Array[Walker] = []
var crowd: Array[Walker] = []
var city: City
var clips: Dictionary
var lib: HumanLib
var r: JSRng
var lod: float = 16.0

func _init(lib_: HumanLib, city_: City) -> void:
	lib = lib_
	city = city_
	clips = lib.clips.all
	r = JSRng.new(int(city.J.seed) + 11)

static func random_look(q: JSRng, f: Dictionary, female: bool) -> Dictionary:
	var mix: bool = q.chance(0.12)
	var skin: float
	if f.get("asian") and q.chance(f.asian):
		skin = -1.0
	elif mix:
		skin = q.next() * 0.9
	else:
		skin = f.skin[0] + (f.skin[1] - f.skin[0]) * q.next()
	return { "seed": q.int_(99999), "height": 1.6 + q.next() * 0.14 if female else 1.7 + q.next() * 0.18, "skin": skin, "hair": q.pick(["long", "long", "bun", "slick"]) if female else q.pick(["buzz", "afro", "short", "braids", "bald"] if skin > 0.55 else ["short", "side", "slick", "curly", "buzz", "bald"]), "hairColor": q.pick(f.hair), "beard": 0 if female else q.int_(3), "female": 1 if female else 0, "heavy": q.next() * 0.7 if q.chance(0.3) else 0.0, "slim": q.next() * 0.5, "bulk": 0.0 if female else q.next() * 0.4 }

## clothes that everybody here may wear; from the main thread
static func wardrobe(lib_: HumanLib) -> void:
	for t in CIV + FEM + ["c_shoes"]:
		lib_.cloth_tex(t)
	lib_.plain()

## jobs: [look, outfit, seed, top or ""]; people are put together on all processor cores
func hire(jobs: Array, tell: Callable = Callable()) -> Array[Walker]:
	var out: Array[Walker] = []
	var opt: Array = []
	for j in jobs:
		var w := Walker.new()
		w.r = JSRng.new(int(j[2]))
		var top: String = j[3] if j[3] != "" else w.r.pick(TOPS)
		var leg: float = w.r.pick([1.0, 1.0, 0.55, 0.3, 1.25])
		var o: Dictionary = { "outfit": j[1], "map": lib.tex[j[1]] }
		if TINT.has(j[1]):
			o.merge({ "top": Color(top), "split": TINT[j[1]], "leg": leg })
		opt.append(o)
		w.body = SolidSet.cyl(0, 0, 0.24, 1.75, "person", 0.35)
		w.vmax = 1.05 + w.r.next() * 0.45
		out.append(w)
	var L: HumanLib = lib
	await Jobs.each(func(i: int) -> void: out[i].hum = Human.prepare(L, jobs[i][0], opt[i]), jobs.size(), tell)
	for w in out:
		add_child(w.hum)
		if city.day.wet > 0.0:
			w.hum.skin.set_shader_parameter("wet", 1.0)
			w.hum.cloth.set_shader_parameter("wet", 1.0)
		list.append(w)
		city.solids.dyn.append(w.body)
	return out

func update(dt: float, eye: Vector3, yaw: float, cam: Vector3) -> void:
	if dt <= 0.0:
		return
	var go: Array[Walker] = []
	for a in list:
		var dx: float = a.x - eye.x
		var dz: float = a.z - eye.z
		a.d = sqrt(dx * dx + dz * dz)
		if a.mode == "walk" and a.d > 78.0 and r.chance(dt * 0.6): # move somebody nobody sees to where the hero is
			for k in 14:
				var s: Vector2 = city.spot(r)
				var l: float = Vector2(s.x - eye.x, s.y - eye.z).length()
				if l > 24.0 and l < 62.0 and cos(wrapf(atan2(s.x - eye.x, s.y - eye.z) - yaw, -PI, PI)) <= 0.45:
					a.put(s.x, s.y)
					a.next(city)
					break
		a.move(dt, city, clips)
		var vis: bool = a.show and a.d < 95.0
		a.hum.visible = vis
		a.step += dt
		if not vis:
			a.step = minf(a.step, 0.1)
			continue
		if a.step < (0.1 if a.d > 45.0 else (0.05 if a.d > 26.0 else 0.0)):
			continue
		a.eye = eye
		go.append(a)
	if go.is_empty():
		return
	var g: int = WorkerThreadPool.add_group_task(func(i: int) -> void: go[i].pose(clips), go.size(), -1, true)
	WorkerThreadPool.wait_for_group_task_completion(g)
	for a in go:
		a.hum.position = Vector3(a.x, 0, a.z)
		a.hum.rotation.y = a.hum.an.at_h
		a.hum.set_lod(1 if Vector2(a.x - cam.x, a.z - cam.z).length() > lod else 0)
		a.hum.show_pose()

## bring some of them to the touchline, or send them on their way again
func gather(on: bool) -> void:
	if not on:
		for a in crowd:
			a.face = null
			a.home = null
			a.play("")
			a.walk(city)
		crowd = []
		return
	var L: Array[Walker] = []
	for a in list:
		if a.mode == "walk" and L.size() < 11:
			L.append(a)
	for i in L.size():
		var s: int = 1 if i % 3 == 0 else -1
		var x: float = -city.cfg.L / 2.0 + 2.5 + i / maxf(1.0, L.size() - 1.0) * (city.cfg.L - 8.0)
		var z: float = s * (city.cfg.W / 2.0 + 1.35 + (i % 2) * 0.5)
		var h: float = PI if s > 0 else 0.0
		L[i].put(x, z, h)
		L[i].mode = "stand"
		L[i].home = [x, z, h]
		L[i].face = Vector3.ZERO
	crowd = L

func cheer(k: float = 1.0) -> void:
	for a in crowd:
		if r.chance(0.8 * k):
			a.play(r.pick(["armsup", "clap", "jump"]))
