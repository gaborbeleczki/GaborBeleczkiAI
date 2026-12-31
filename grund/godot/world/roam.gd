## Walking around a city with a ball at your feet: people, errands, stickers and games on the street pitch.
class_name Roam
extends Node3D

signal menu_wanted(tab: String)
signal picked(i: int)
signal boss()

const PEOPLE: Array = [5, 9, 15, 22] ## passers-by for each quality
const HOME: Dictionary = { "bud": ["Grund", "Grund"], "lon": ["Joy csapata", "Joy’s side"], "bcn": ["Núria csapata", "Núria’s side"], "nap": ["A Professzor csapata", "The Professor’s side"], "mar": ["Salma csapata", "Salma’s side"], "rio": ["Seu Nilton csapata", "Seu Nilton’s side"], "bue": ["Tito csapata", "Tito’s side"], "tyo": ["Az utazók", "The Travellers"] }
const MATES: Dictionary = { "bud": ["Zsófi*", "Csabi", "Boka", "Nemecsek"], "lon": ["Amara*", "Danny", "Femi", "Zsófi*"], "bcn": ["Leila*", "Marc", "Iu", "Zsófi*"], "nap": ["Peppe", "Zsófi*", "Nando", "Mimmo"], "mar": ["Salma*", "Brahim", "Reda", "Zsófi*"], "rio": ["Márcia*", "Dudu", "Léo", "Zsófi*"], "bue": ["Zsófi*", "Lucho", "Pipo", "Nico"], "tyo": ["Zsófi*", "Kenji", "Yui*", "Shun"] }

var T: Dictionary
var lib: HumanLib
var db: GameDb
var snd: Sound
var set_: Settings
var ctl := Controls.new()
var tuner: Tuner
var city: City
var story: Dictionary
var m: SimMatch
var hero: SimP
var hum: Human
var drv: Driver
var ball: BallView
var cam := Camera3D.new()
var folk: Walkers
var npcs: Dictionary = {}
var marks: Dictionary = {}
var hud: RoamHud
var play: Play
var yaw: float = PI
var pitch: float = 0.2
var task: Tasks.Task = null
var quest: Dictionary = {}
var juggling: bool = false
var busy: bool = false
var paused: bool = false
var live: bool = false
var quiet: bool = false ## the automatic tester never takes the mouse away
var near: Walkers.Walker = null
var talking: Dictionary = {}
var screen: Callable ## shows and hides the loading screen for street games
var time: float = 0.0
var _ui := CanvasLayer.new()
var _acc: float = 0.0
var _look_t: float = 0.0
var _lost: float = 0.0
var _cam_d: float = 5.0
var _zoom: float = 1.0
var _glass: float = 0.0
var _km: float = 0.0
var _save: float = 20.0
var _nav: float = 0.0
var _cards: Array = []
var _stage: bool = false
var _stage_a: float = 0.0
var _cp := Vector3.ZERO
var _ct := Vector3.ZERO
var _cf: float = 54.0
var _snap: bool = true
var _ba := PackedFloat32Array()
var _bb := PackedFloat32Array()
var _dirty: bool = false
var _dressing: bool = false
var _r := JSRng.new(int(Time.get_ticks_msec()))

func _init(t: Dictionary, lib_: HumanLib, db_: GameDb, snd_: Sound, s: Settings) -> void:
	T = t
	lib = lib_
	db = db_
	snd = snd_
	set_ = s

# ---------------------------------------------------------------- arriving
func enter(id: String, tell: Callable) -> void:
	T.city = id
	add_child(cam)
	cam.far = 1500.0
	cam.near = 0.12
	city = City.new()
	add_child(city)
	await city.build(id, set_.quality, func(k: float) -> void: tell.call(k * 0.6))
	story = city.J.story
	var c: Dictionary = city.cfg
	var tac := func() -> Variant: return SimP.defaultTactics("1")
	m = SimMatch.new({ "seed": 5, "teams": [{ "id": "h", "name": T.name, "code": "H", "xi": [Hero.def(T)], "bench": [], "tac": tac.call() }, { "id": "n", "name": "", "code": "", "xi": [], "bench": [], "tac": tac.call() }], "pitch": c, "surface": "concrete", "wind": JS.v3(), "halfSec": 1e9, "offside": false, "fouls": false, "keepers": false, "difficulty": 1, "human": 0, "lockId": 1, "subs": 0, "free": true, "solids": city.solids })
	hero = m.ctrl
	hero.x = city.J.gateX
	hero.z = c.W / 2.0 + 4.6
	hero.h = PI
	m.ball.place(hero.x - 0.2, hero.z - 0.8)
	m.solidHit = _hit
	ball = BallView.new(3 if city.J.pitch.snow else 0)
	add_child(ball)
	await _dress()
	tell.call(0.7)
	await _people(func(k: float) -> void: tell.call(0.7 + 0.25 * k))
	_place_cards()
	capture()
	capture()
	hud = RoamHud.new(self)
	hud.plan()
	add_child(_ui)
	_ui.add_child(hud)
	refresh()
	tuner = Tuner.new(set_, self)
	tuner.rest()
	folk.update(0.016, Vector3(hero.x, 1.5, hero.z), yaw, Vector3(hero.x, 1.5, hero.z))
	cam.make_current()
	_view(0.0)
	for i in 4: # looks round once behind the loading screen, so that all shaders are ready
		yaw += PI / 2.0
		_snap = true
		_view(0.0)
		for n in 2:
			await get_tree().process_frame
	await Jobs.calm(get_tree(), 120.0 if set_.cold("w") else 20.0)
	snd.air_on(city.J.air)
	Hero.save(T)
	live = true
	mouse(true)
	tuner.probe()
	tell.call(1.0)

func _people(tell: Callable) -> void:
	Walkers.wardrobe(lib)
	folk = Walkers.new(lib, city)
	folk.lod = [7.0, 11.0, 16.0, 26.0][city.q]
	add_child(folk)
	var jobs: Array = []
	for n in story.npcs:
		var look: Dictionary = { "seed": JS.hash_(n.id) % 9999, "height": 1.78, "skin": 0.1, "hair": "short", "hairColor": "brown", "beard": 0 }
		look.merge(n.look, true)
		jobs.append([look, n.outfit, JS.hash_(n.id), n.get("top", "") if n.get("top") else ""])
	var pr := JSRng.new(int(city.J.seed) + 3)
	var many: int = roundi((minf(1.0, city.J.people / 20.0) if city.J.get("people") != null else 1.0) * PEOPLE[city.q])
	var f: Dictionary = City.shared().folk[city.J.folk]
	for i in many:
		var fem: bool = pr.chance(0.45)
		jobs.append([Walkers.random_look(pr, f, fem), pr.pick(Walkers.FEM if fem else Walkers.CIV), 500 + i * 13, ""])
	var L: Array[Walkers.Walker] = await folk.hire(jobs, tell)
	for i in L.size():
		var a: Walkers.Walker = L[i]
		if i < story.npcs.size():
			var n: Dictionary = story.npcs[i]
			a.put(n.at[0], n.at[1], n.at[2])
			a.home = n.at
			a.id = n.id
			a.name = City.ls(n.name)
			npcs[n.id] = a
			var s := Label3D.new()
			s.text = "!"
			s.font = Kit.font("saira-800")
			s.font_size = 160
			s.outline_size = 26
			s.outline_modulate = Color("14181b")
			s.pixel_size = 0.0042
			s.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			s.visible = false
			add_child(s)
			marks[n.id] = s
		else:
			var p: Vector2 = city.spot(pr)
			a.put(p.x, p.y, pr.next() * 6.0)
			a.walk(city)

## the names change with the language
func rename() -> void:
	for n in story.npcs:
		npcs[n.id].name = City.ls(n.name)
	refresh()

func _place_cards() -> void:
	var r := JSRng.new(int(city.J.seed) * 3 + 1)
	var P: Array[Vector2] = []
	var g: int = 0
	while P.size() < 5 and g < 900:
		g += 1
		var s: Vector2 = city.spot(r)
		if absf(s.x) < city.cfg.L / 2.0 + 8.0 and absf(s.y) < city.cfg.W / 2.0 + 6.0:
			continue
		if P.all(func(q: Vector2) -> bool: return q.distance_to(s) > 34.0):
			P.append(s)
	var have: int = int(T.stickers.get(T.city, 0))
	for i in P.size():
		if have & (1 << i):
			continue
		var n: Node3D = _card()
		n.position = Vector3(P[i].x, 0, P[i].y)
		add_child(n)
		_cards.append({ "i": i, "n": n, "p": P[i] })

func _card() -> Node3D:
	var n := Node3D.new()
	var flat := func(c: Color, light: float) -> StandardMaterial3D:
		var x: StandardMaterial3D = Tasks.paint(c, 0.35)
		x.emission_enabled = true
		x.emission = c
		x.emission_energy_multiplier = light
		return x
	var b := BoxMesh.new()
	b.size = Vector3(0.42, 0.58, 0.010)
	n.add_child(Tasks.thing(b, flat.call(Color("f1f0ea"), 0.2), Vector3(0, 1.05, 0)))
	var g := BoxMesh.new()
	g.size = Vector3(0.37, 0.53, 0.014)
	n.add_child(Tasks.thing(g, flat.call(Color("ffc400"), 0.45), Vector3(0, 1.05, 0)))
	for s in [1.0, -1.0]:
		var k := MeshKit.new()
		var z: float = 0.0082 * s
		var q: Array = [Vector3(-0.185 * s, 0.785, z), Vector3(0.185 * s, 0.785, z), Vector3(0.185 * s, 1.12, z), Vector3(-0.185 * s, 0.96, z)]
		k.quad(q[0], q[1], q[2], q[3])
		n.add_child(k.node(Tasks.paint(Color("23282c"), 0.5), false))
		var l := Label3D.new()
		l.text = "G"
		l.font = Kit.font("saira-800")
		l.font_size = 120
		l.outline_size = 20
		l.outline_modulate = Color("23282c")
		l.modulate = Color("f1f0ea")
		l.pixel_size = 0.0024
		l.double_sided = false
		l.position = Vector3(0, 1.05, 0.012 * s)
		l.rotation.y = 0.0 if s > 0.0 else PI
		n.add_child(l)
	return n

# ---------------------------------------------------------------- the hero
func _dress() -> void:
	var kit: Dictionary = Hero.kit(T, db)
	var tex: Array = await Kit.bake([Kit.sheet(self, lib.seams, kit, "GRD", "", 2048 if set_.quality > 0 else 1024), Kit.player_print(self, kit, int(T.num), Hero.short(T), false, 512)])
	var look: Dictionary = Hero.body(T)
	var opt: Dictionary = { "outfit": "kit", "map": tex[0], "print": tex[1], "boots": Hero.boots(T.boots).color }
	var out: Array = [null]
	var L: HumanLib = lib # the city may be gone before this is finished
	await Jobs.done(Jobs.one(func() -> void: out[0] = Human.prepare(L, look, opt)))
	var h: Human = out[0]
	if hum:
		h.position = hum.position
		h.rotation = hum.rotation
		hum.queue_free()
		drv.an = h.an
	else:
		drv = Driver.new(h.an, lib.clips)
	hum = h
	add_child(h)
	if city.day.wet > 0.0:
		h.skin.set_shader_parameter("wet", 1.0)
		h.cloth.set_shader_parameter("wet", 1.0)

## the hero changed clothes or got better
func redress() -> void:
	hero.def = Hero.def(T)
	hero.tune()
	_dirty = true
	if _dressing:
		return
	_dressing = true
	while _dirty:
		_dirty = false
		await _dress()
	_dressing = false

func capture() -> void:
	drv.capture(hero, m, null)
	var b: SimBall = m.ball
	_ba = _bb
	_bb = PackedFloat32Array([b.px, b.py, b.pz, b.vx, b.vy, b.vz, b.wx, b.wy, b.wz])
	if _ba.is_empty():
		_ba = _bb

func cut() -> void:
	_snap = true

## ball back to the feet
func recall() -> void:
	var fx: float = sin(hero.h)
	var fz: float = cos(hero.h)
	var d: float = 0.7
	if not city.solids.free_(hero.x + fx * d, hero.z + fz * d, 0.14):
		d = 0.32
	m.ball.place(hero.x + fx * d, hero.z + fz * d)
	m.owner = null
	_lost = 0.0

func mouse(on: bool) -> void:
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if on and not quiet and not _stage else Input.MOUSE_MODE_VISIBLE

## where there is room to look at the hero from the front: angles to turn by, best first
func open_view(turns: Array) -> float:
	var best: float = -9.0
	var to: float = hero.h
	for a in turns:
		var h: float = hero.h + a
		var d: float = 4.6
		for y in [0.5, 1.2]: # benches count as well
			d = minf(d, city.solids.ray(Vector3(hero.x, y, hero.z), Vector3(sin(h), 0, cos(h)), 4.6, 0.3))
		var sun: float = sin(h) * city.J.light.sun[0] + cos(h) * city.J.light.sun[2]
		var sc: float = minf(d, 4.2) + sun * 0.9 - absf(a) * 0.1
		for w in folk.list:
			var q := Vector2(w.x - hero.x, w.z - hero.z)
			var at: float = atan2(q.x, q.y) - h
			if q.length() < 7.0 and absf(wrapf(at - PI, -PI, PI)) < 0.5: # nobody looking over the shoulder
				sc -= 1.2
			if q.length() < 4.0 and absf(wrapf(at, -PI, PI)) < 0.45: # or standing in the way
				sc -= 2.5
		if sc > best:
			best = sc
			to = h
	return to

## the menu shows the hero from the front, right where they stand
func stage(on: bool) -> void:
	_stage = on
	paused = on
	hud.visible = not on
	mouse(not on)
	if on:
		hero.vx = 0.0
		hero.vz = 0.0
		hero.ux = 0.0
		hero.uz = 0.0
		hero.act = null
		_stage_a = open_view([0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.0, -2.0, 2.7])
		hero.h = _stage_a - 0.3
		capture()
		capture()
	else:
		ctl.poll()
		ctl.poll()
	cut()

# ---------------------------------------------------------------- talking
func dialog(who: Walkers.Walker, name_: String, lines: Array, ch: Array = []) -> int:
	talking = { "name": name_, "lines": lines, "i": 0, "ch": ch, "sel": 0, "who": who }
	hud.talk(talking)
	mouse(false)
	if who:
		who.face = hero
		who.play("talk", true)
	cut()
	return await picked

## a click or the button on the present line
func choose(i: int) -> void:
	if talking.is_empty():
		return
	snd.hit("click")
	if talking.i < talking.lines.size() - 1:
		talking.i += 1
		hud.talk(talking)
		return
	var who: Walkers.Walker = talking.who
	talking = {}
	hud.talk({})
	if who:
		who.face = null
		who.play("")
	mouse(true)
	cut()
	picked.emit(i)

func hello() -> void:
	busy = true
	await get_tree().create_timer(0.9).timeout
	var a: Walkers.Walker = npcs.pali
	var how: String = Txt.L("A bal karral mozogsz, a jobbal nézel körül, az RT a futás. Az A a passz, a B a lövés: tartsd nyomva, ha erősebbet akarsz.", "Move with the left stick, look with the right, RT to sprint. A passes, B shoots: hold it for more power.") if ctl.pad else Txt.L("A WASD-del mozogsz, az egérrel nézel körül, Shift a futás. Szóköz a passz, K a lövés: tartsd nyomva, ha erősebbet akarsz.", "Move with WASD, look with the mouse, Shift to sprint. Space passes, K shoots: hold it for more power.")
	await dialog(a, a.name, [Txt.L("Szervusz, %s! Isten hozott a grundon.", "Hello, %s! Welcome to the lot.") % Hero.short(T), how, Txt.L("A sárga felkiáltójel mutatja, kinek van dolga veled. Gyere, szólíts meg!", "A yellow exclamation mark shows who has something for you. Come and talk to me!")])
	busy = false

func arrive() -> void:
	hud.toast(City.ls(City.info(T.city).name), City.ls(story.intro[-1]), 7.0, Ui.GOLD)

func next_quest() -> Dictionary:
	for q in story.quests:
		if not T.done.get(q.id) and Hero.open(T, q):
			return q
	return {}

func talk(a: Walkers.Walker) -> void:
	if busy:
		return
	busy = true
	var n: Dictionary = story.npcs.filter(func(x) -> bool: return x.id == a.id)[0]
	if task is Tasks.Talk and task.to == a.id:
		await dialog(a, a.name, task.lines.map(City.ls))
		task.ok()
		busy = false
		return
	if task:
		await dialog(a, a.name, [Txt.L("Előbb fejezd be, amit elkezdtél.", "Finish what you started first.")])
		busy = false
		return
	var Q: Array = story.quests.filter(func(q) -> bool: return q.by == a.id and Hero.open(T, q))
	var fresh_: Array = Q.filter(func(q) -> bool: return not T.done.get(q.id))
	if fresh_.size():
		var q: Dictionary = fresh_[0]
		var r: int = await dialog(a, a.name, q.say.map(City.ls), [Txt.L("Vágjunk bele", "Let’s go"), Txt.L("Most nem", "Not now")])
		if r == 0:
			await begin(q)
		busy = false
		return
	var ch: Array = []
	var todo: Array = []
	for q in Q.slice(0, 3):
		ch.append(City.ls(q.name))
		todo.append(q)
	if n.get("shop"):
		ch.append(Txt.L("Megnézem a kínálatot", "Show me what you have"))
		todo.append("shop")
	if ch.size():
		ch.append(Txt.L("Szia!", "See you!"))
		todo.append(null)
	var i: int = await dialog(a, a.name, [City.ls(n.chat[randi() % n.chat.size()])], ch)
	if i < todo.size():
		if todo[i] is Dictionary:
			await begin(todo[i])
		elif todo[i] is String:
			menu_wanted.emit("shop")
	busy = false

# ---------------------------------------------------------------- errands
func begin(q: Dictionary) -> void:
	quest = q
	if q.task.k in ["match", "pens"]:
		var r: Dictionary = await street(q.task)
		quest = {}
		if r:
			await finish(q, r.winner == 0)
		else:
			refresh()
		return
	task = Tasks.make(self, q.task)
	if q.task.k == "run":
		recall()
	refresh()

func abandon() -> void:
	if task:
		task.end()
	task = null
	quest = {}
	juggling = false
	refresh()

func finish(q: Dictionary, ok: bool) -> void:
	busy = true
	var a: Walkers.Walker = npcs[q.by]
	var by := func(d: float) -> Walkers.Walker: return a if Tasks.dist(a.x, a.z, hero.x, hero.z) < d else null
	var why: String = task.why if task else ""
	if task:
		task.end()
	task = null
	quest = {}
	juggling = false
	if not ok:
		snd.hit("bad")
		refresh()
		await dialog(by.call(12.0), a.name, [(why + " " if why != "" else "") + (City.ls(q.lose) if q.get("lose") else Txt.L("Sebaj. Próbáld újra!", "Never mind. Try again!"))])
		busy = false
		return
	var first: bool = not T.done.get(q.id)
	T.done[q.id] = T.done.get(q.id, 0) + 1
	var k: float = 1.0 if first else 0.4
	var xp: int = roundi(q.xp * k)
	var mo: int = roundi(q.money * k)
	var fa: int = int(q.fame) if first else 1
	var up: int = Hero.gain(T, { "xp": xp, "money": mo, "fame": fa })
	var extra: String = ""
	if first and q.get("shirt") and not q.shirt in T.shirts:
		T.shirts.append(q.shirt)
		extra = Txt.L("Új mez: ", "New shirt: ") + City.ls(City.shared().shirts[q.shirt].name)
	Hero.save(T)
	snd.hit("good")
	folk.cheer()
	refresh()
	hud.reward(City.ls(q.name), xp, mo, fa, up, extra)
	await dialog(by.call(14.0), a.name, [City.ls(q.win)])
	busy = false
	if first:
		boss.emit()

func street_player(id: int, name_: String, ovr: float, pos: String, r: JSRng, f: String, fem: bool) -> Dictionary:
	var a: Dictionary = {}
	var gk: bool = pos == "GK"
	for k: String in SimP.ATTRS:
		var goalie: bool = k in ["ref", "han", "pos"]
		a[k] = roundf(clampf(((15.0 if goalie else ovr - 12.0) if goalie != gk else ovr) + r.gauss() * 6.0, 12, 95))
	if pos == "ST":
		a.fin += 5
		a.tac -= 8
	if pos == "CB":
		a.tac += 6
		a.fin -= 9
	var l: Dictionary = Walkers.random_look(r, City.shared().folk[f], fem)
	return { "id": id, "name": name_, "short": name_, "num": 2 + id % 20, "pos": pos, "foot": "L" if r.chance(0.25) else "R", "height": l.height, "ovr": ovr, "a": a, "look": { "skin": l.skin, "hair": l.hair, "hairColor": l.hairColor, "beard": l.beard } }

## a proper game on the pitch, in the same place; empty when it was abandoned
func street(d: Dictionary) -> Dictionary:
	var S: Dictionary = City.shared().sides[d.side]
	var pens: bool = d.k == "pens"
	var r := JSRng.new(JS.hash_(d.side) + int(T.done.get(quest.get("id", ""), 0)))
	var n: int = 2 if pens else int(d.n)
	var form: String = "1k" if pens else str(n)
	var gk: bool = n >= 4 or pens
	var me: Dictionary = Hero.def(T)
	var rel: float = roundf((d.ovr + me.ovr) / 2.0) - 2.0
	var ps: Array = ["GK", "CB", "CM", "ST", "RM"] if gk else ["CB", "RM", "LM"]
	var mates: Array = MATES[city.id]
	var mine: Array = []
	var other: Array = []
	var looks: Dictionary = { 1: Hero.body(T) }
	var mi: int = 0
	for i in n:
		if i == n - 1:
			mine.append(me)
		else:
			var x: String = mates[mi % mates.size()]
			mi += 1
			mine.append(street_player(10 + i, x.trim_suffix("*"), rel, ps[i], r, city.J.folk, x.ends_with("*")))
			if x.ends_with("*"):
				looks[10 + i] = { "female": 1, "hair": "bun", "bulk": 0.0 }
		var y: String = S.men[i]
		other.append(street_player(30 + i, y.trim_suffix("*"), d.ovr, ps[i], r, "uk" if d.side == "world" else city.J.folk, y.ends_with("*")))
		if y.ends_with("*"):
			looks[30 + i] = { "female": 1, "hair": "slick" if i % 2 else "bun", "bulk": 0.0 }
	var tm := func(id: String, name_: String, code: String, xi: Array) -> Dictionary:
		var t = SimP.defaultTactics(form)
		t.tempo = 0.6
		t.press = 0.6
		return { "id": id, "name": name_, "code": code, "xi": xi, "bench": [], "tac": t }
	var kA: Dictionary = Hero.kit(T, db)
	var kB: Dictionary = S.kit
	if Kit.dist(Kit.main_color(kA), Kit.main_color(kB)) < 190.0:
		kA = City.shared().shirts["red" if T.shirt == "grund" else "grund"].kit
	if Kit.dist(Kit.main_color(kA), Kit.main_color(kB)) < 190.0:
		kA = { "pattern": "p", "c1": "f1f0ea", "c2": "23282c", "shorts": "23282c", "socks": "f1f0ea" }
	var cfg: Dictionary = { "seed": randi() % 99991 + 7, "teams": [tm.call("a", City.ls(HOME[city.id]), "GRD", mine), tm.call("b", City.ls(S.name), S.code, other)], "pitch": city.cfg, "surface": city.J.pitch.surface, "wind": JS.v3(), "halfSec": 300.0 if pens else 210.0, "offside": false, "fouls": false, "keepers": gk, "difficulty": set_.level, "human": 0, "subs": 0, "penalties": true, "pensOnly": pens }
	if not pens:
		cfg.firstTo = int(d.to)
	var crest := func(k: Dictionary, code: String, name_: String) -> Dictionary: return { "code": code, "kit": ["p", k.c1, k.c2], "name": name_ }
	var o: Dictionary = { "cfg": cfg, "clubs": [crest.call(kA, "GRD", "GRUND"), crest.call(kB, S.code, City.ls(S.name))], "kits": [kA, kB], "sponsors": ["", ""], "stadium": { "name": City.ls(City.info(city.id).name) + (" · " + (Txt.L("%d gólig", "first to %d") % int(d.to)) if not pens else ""), "capacity": 0.0, "fill": 0.0, "seed": JS.hash_(d.side) % 90 }, "tod": city.J.tod, "weather": city.J.weather, "quality": set_.quality, "cam": set_.cam, "radar": false, "text": set_.text, "city": city, "folk": folk, "looks": looks, "boots": { 1: Hero.boots(T.boots).color }, "tour": true }
	suspend(true)
	screen.call(o)
	await get_tree().process_frame
	await get_tree().process_frame
	city.gate(false)
	folk.gather(true)
	play = Play.new(lib, snd, o, set_)
	play.quiet = quiet
	add_child(play)
	await play.start(func(k: float) -> void: screen.call(k))
	screen.call(null)
	var res: Dictionary = await play.done
	play.queue_free()
	play = null
	city.gate(true)
	city.open_side(false)
	folk.gather(false)
	suspend(false)
	if res:
		T.st.games += 1
		if res.winner == 0:
			T.st.wins += 1
		for p in res.players:
			if p.id == 1:
				T.st.goals += p.goals
	return res

func suspend(on: bool) -> void:
	live = not on
	hum.visible = not on
	ball.visible = not on
	hud.visible = not on
	for k in marks:
		marks[k].visible = false
	for c in _cards:
		c.n.visible = not on
	mouse(not on)
	if on:
		return
	hero.x = city.J.gateX
	hero.z = city.cfg.W / 2.0 + 3.2
	hero.h = 0.0
	hero.vx = 0.0
	hero.vz = 0.0
	recall()
	capture()
	capture()
	yaw = PI
	cam.make_current()
	tuner.rest()
	city.lighten(set_.quality)
	ctl.poll()
	ctl.poll()
	cut()

# ---------------------------------------------------------------- what the ball hits
func _hit(s: SolidSet.Solid, v: float) -> void:
	if task:
		task.hit(s, v)
	if s.tag == "person" and v > 5.0:
		for a in folk.list:
			if a.body == s:
				a.play("wave")
				a.face = hero
				get_tree().create_timer(1.8).timeout.connect(func() -> void: a.face = null)
				if v > 9.0:
					hud.toast(a.name if a.name != "" else Txt.L("Járókelő", "Passer-by"), Txt.L("Hé! Vigyázz a labdával!", "Hey! Watch that ball!"), 2.0)
	if s.tag == "house" and v > 15.0 and m.ball.py > 0.9 and _glass <= 0.0 and randf() < 0.22:
		_glass = 90.0
		snd.hit("glass")
		T.money = maxf(0.0, T.money - 5.0)
		hud.toast(Txt.L("Betört egy ablak!", "You broke a window!"), Txt.L("5 € levonva. Ki volt az?!", "That cost you €5. Who was that?!"), 3.4)

func _events() -> void:
	for e: Dictionary in m.events:
		if task:
			task.event(e)
		var v: float = e.v if e.get("v") != null else -1.0
		match e.t:
			"shot": snd.kick(v if v >= 0.0 else 20.0)
			"kick": snd.kick((v if v >= 0.0 else 8.0) * 0.8)
			"touch": snd.hit("touch")
			"bounce": snd.hit("bounce", clampf(v / 12.0, 0.05, 1.0))
			"wall": snd.hit("wall", clampf(v / 16.0, 0.08, 1.0))
			"net": snd.hit("net")
			"post":
				snd.hit("post")
				for g in city.goals:
					if signf(g.s) == signf(e.get("x", 1.0)):
						g.rattle(v if v >= 0.0 else 10.0)
	m.events = []

# ---------------------------------------------------------------- every picture
func _process(dt: float) -> void:
	dt = minf(dt, 0.1)
	if city == null or hud == null:
		return
	snd.air(dt)
	if not live:
		return
	time += dt
	ctl.poll()
	if paused:
		tuner.rest()
	else:
		_think(dt)
		if tuner.tick():
			city.lighten(set_.quality)
	_draw_all(dt)

func _think(dt: float) -> void:
	if absf(ctl.lx) + absf(ctl.ly) > 0.02:
		look(ctl.lx * dt * 2.9, ctl.ly * dt * 1.9)
	_look_t -= dt
	_glass -= dt
	hero.face = null
	if talking:
		m.input_ = SimP.emptyInput()
		var who: Walkers.Walker = talking.who
		if who:
			var w: float = atan2(who.x - hero.x, who.z - hero.z)
			hero.h = wrapf(hero.h + clampf(wrapf(w - hero.h, -PI, PI), -5.0 * dt, 5.0 * dt), -PI, PI)
			hero.face = w
		_nav -= dt
		var last: bool = talking.i == talking.lines.size() - 1 and talking.ch.size() > 0
		if last and absf(ctl.ix) > 0.5 and _nav <= 0.0:
			_nav = 0.25
			talking.sel = posmod(talking.sel + (1 if ctl.ix > 0.0 else -1), talking.ch.size())
			snd.hit("move")
			hud.talk(talking)
		if ctl.edge("act") or ctl.edge("pass"):
			choose(talking.sel if last else 0)
	elif juggling:
		if ctl.edge("pass") or ctl.edge("act") or ctl.edge("shoot"):
			(task as Tasks.Juggle).press()
	else:
		ctl.to_match(yaw, m.input_)
		if busy:
			m.input_ = SimP.emptyInput()
		else:
			if ctl.edge("sw"):
				recall()
				snd.hit("whistle", 0.6)
			if ctl.edge("act") and near:
				talk(near)
		var sp: float = hero.speed
		if _look_t <= 0.0 and sp > 1.0: # the camera drifts behind the runner
			var a: float = wrapf(atan2(hero.vx, hero.vz) - yaw, -PI, PI)
			if absf(a) < 2.5:
				yaw += a * (1.0 - exp(-dt * 1.5 * minf(1.0, sp / 5.0) * (1.0 - absf(a) / 3.4)))
			pitch = MatchView._damp(pitch, 0.2, 0.9, dt)
	_acc += dt
	var n: int = 0
	while _acc >= 1.0 / 60.0 and n < 6:
		_acc -= 1.0 / 60.0
		n += 1
		var ox: float = hero.x
		var oz: float = hero.z
		hero.st = maxf(hero.st, 0.7)
		if juggling and task:
			task.update(1.0 / 60.0)
			capture()
		else:
			m.ball.surface = SimBall.SURFACES.get(city.surface(m.ball.px, m.ball.pz), SimBall.SURFACES.concrete)
			m.step()
			capture()
			if task and task.state == "run":
				task.update(1.0 / 60.0)
		_km += Tasks.dist(ox, oz, hero.x, hero.z)
		if m.events.size():
			_events()
	if n == 6:
		_acc = 0.0
	if task and task.state != "run" and quest and not busy:
		busy = true
		var q: Dictionary = quest
		var good: bool = task.state == "ok"
		get_tree().create_timer(0.5 if good else 0.25).timeout.connect(func() -> void: finish(q, good))
	_things(dt)
	_ball_care(dt)
	_save -= dt
	if _save < 0.0:
		_save = 25.0
		keep()

func keep() -> void:
	T.st.km += _km / 1000.0
	_km = 0.0
	Hero.save(T)

func _ball_care(dt: float) -> void:
	if juggling or talking:
		return
	var b: SimBall = m.ball
	var far: float = Tasks.dist(b.px, b.pz, hero.x, hero.z)
	var c: Vector2i = city.cell(b.px, b.pz)
	var wet: bool = city.at(c.x, c.y) == "w" or b.py < -0.6
	if wet or far > 60.0 or (far > 34.0 and b.speed < 0.5):
		_lost += dt
		if _lost > (0.7 if wet else 1.6):
			recall()
			if wet:
				hud.toast(Txt.L("Megúszta a labda", "That was a close one"), Txt.L("Valaki visszadobta a vízből.", "Somebody threw it back out of the water."), 2.4)
	else:
		_lost = 0.0

func _things(dt: float) -> void:
	for c in _cards:
		c.n.rotation.y += dt * 1.6
		c.n.position.y = sin(time * 2.0 + c.i) * 0.07
		if c.p.distance_to(Vector2(hero.x, hero.z)) > 1.2:
			continue
		c.n.queue_free()
		_cards.erase(c)
		T.stickers[T.city] = int(T.stickers.get(T.city, 0)) | (1 << c.i)
		var have: int = Hero.bits(T.stickers[T.city])
		var up: int = Hero.gain(T, { "xp": 145 if have == 5 else 25, "fame": 10 if have == 5 else 2 })
		Hero.save(T)
		snd.hit("coin")
		refresh()
		hud.toast(Txt.L("Matrica: ", "Sticker: ") + "%d/5" % have, City.ls(story.facts[c.i]), 8.0, Ui.GOLD)
		if have == 5:
			hud.toast(Txt.L("Teljes a város albuma!", "City album complete!"), "+120 XP", 5.0)
		if up:
			hud.toast(Txt.L("%d. szint!", "Level %d!") % int(T.lvl), Txt.L("Új fejlesztési pontok a menüben", "New skill points in the menu"), 4.0)
		break
	near = null
	var bd: float = 2.7
	for id in npcs:
		var a: Walkers.Walker = npcs[id]
		var s: Label3D = marks[id]
		var d: float = Tasks.dist(a.x, a.z, hero.x, hero.z)
		s.visible = s.get_meta("on", 0) > 0 and talking.is_empty()
		if s.visible:
			var k: float = clampf(d / 22.0, 1.0, 2.6)
			s.scale = Vector3.ONE * k
			s.position = Vector3(a.x, 2.2 + 0.3 * k + sin(time * 3.0) * 0.06, a.z)
		if d < bd and not juggling:
			bd = d
			near = a
	for n in story.npcs:
		var a: Walkers.Walker = npcs[n.id]
		if a.clip == "" and talking.is_empty():
			if n.get("clip") and randf() < dt * 0.25:
				a.play(n.clip)
			elif a == near and randf() < dt * 0.4:
				a.play("wave")

func refresh() -> void:
	for id in marks:
		var Q: Array = story.quests.filter(func(q) -> bool: return q.by == id and Hero.open(T, q))
		var fresh_: bool = Q.any(func(q) -> bool: return not T.done.get(q.id))
		marks[id].set_meta("on", 0 if task or Q.is_empty() else (2 if fresh_ else 1))
		marks[id].modulate = Color("ffc400") if fresh_ else Color(0.95, 0.94, 0.92, 0.75)
	hud.track()

## where the signpost points
func target():
	var me := Vector2(hero.x, hero.z)
	if task:
		var best = null
		for q: Vector2 in task.marks:
			if best == null or q.distance_to(me) < best.distance_to(me):
				best = q
		return best
	var q: Dictionary = next_quest()
	return Vector2(npcs[q.by].x, npcs[q.by].z) if q else null

func _draw_all(dt: float) -> void:
	var k: float = 1.0 if paused else clampf(_acc * 60.0, 0.0, 1.0)
	if absf(_ba[0] - _bb[0]) + absf(_ba[2] - _bb[2]) > 4.0:
		k = 1.0
	var b := Vector3(lerpf(_ba[0], _bb[0], k), lerpf(_ba[1], _bb[1], k), lerpf(_ba[2], _bb[2], k))
	var bv := Vector3(_bb[3], _bb[4], _bb[5])
	ball.position = b
	if not paused:
		ball.spin(Vector3(_bb[6], _bb[7], _bb[8]), dt)
	var see: Vector3 = b
	if _stage:
		see = Vector3(cam.position.x, 1.55, cam.position.z)
	elif talking and talking.who:
		see = Vector3(talking.who.x, 1.6, talking.who.z)
	drv.pose(k, see, dt)
	hum.position = drv.pos
	hum.rotation.y = drv.h
	hum.set_lod(0)
	hum.show_pose()
	hero.limbs = drv.limbs
	_view(dt)
	folk.update(dt, Vector3(hero.x, 1.62 * hum.an.scale, hero.z), yaw, cam.position)
	city.update(dt, hum.position, b, bv)

# ---------------------------------------------------------------- camera
func look(dx: float, dy: float) -> void:
	if talking or _stage:
		return
	yaw = wrapf(yaw - dx, -PI, PI)
	pitch = clampf(pitch + dy, -0.32, 1.05)
	_look_t = 1.6

func _view(dt: float) -> void:
	var sz: Vector2 = get_viewport().get_visible_rect().size
	var asp: float = sz.x / sz.y
	var p: Vector3 = hum.position
	if _stage:
		var f := Vector3(sin(_stage_a), 0, cos(_stage_a))
		var side := Vector3(f.z, 0, -f.x) * (0.78 * minf(1.25, asp / 1.6))
		_cam(Vector3(p.x, 1.35, p.z) + f * 3.5 + side * 0.6, Vector3(p.x, 1.02, p.z) + side, 36.0, 7.0, 7.0, dt)
		return
	if talking and talking.who:
		var a: Walkers.Walker = talking.who
		var d := Vector2(p.x - a.x, p.z - a.z)
		var l: float = maxf(0.6, d.length())
		var h: Vector2 = d / l
		var D: float = minf(2.7, l + 0.9)
		var o := Vector3(h.x * D + h.y * 0.95, 0, h.y * D - h.x * 0.95)
		var w: float = city.solids.ray(Vector3(a.x, 1.6, a.z), o.normalized(), o.length(), 0.2)
		if w < o.length():
			o = o.normalized() * w
		_cam(Vector3(a.x, 1.66, a.z) + o, Vector3(a.x + h.y * 0.25, 1.42, a.z - h.x * 0.25), 40.0, 7.0, 8.0, dt)
		return
	var b: Vector3 = ball.position
	var cp: float = cos(pitch)
	var D: float = (3.6 if juggling else 5.1 + clampf(hero.speed - 5.0, 0.0, 4.0) * 0.25) * _zoom
	var bd: float = Vector2(b.x - p.x, b.z - p.z).length()
	var k: float = 0.0 if juggling else clampf(1.0 - bd / 14.0, 0.0, 0.35)
	var yw: float = hero.h + PI + 0.5 if juggling else yaw
	var f := Vector3(sin(yw), 0, cos(yw))
	var t := Vector3(p.x + (b.x - p.x) * k * 0.5, 1.15 if juggling else 1.32, p.z + (b.z - p.z) * k * 0.5)
	var d := Vector3(-f.x * cp, sin(pitch), -f.z * cp)
	var w: float = city.solids.ray(t, d, D, 0.22)
	_cam_d = w if w < _cam_d else MatchView._damp(_cam_d, w, 3.0, dt)
	D = minf(D, _cam_d)
	var at: Vector3 = t + d * D
	at.y = maxf(0.35, at.y)
	_cam(at, t + f * 1.2 + Vector3.UP * (0.12 + maxf(0.0, -pitch) * 1.4), 54.0 + clampf(hero.speed - 6.0, 0.0, 3.0) * 1.5, 13.0, 16.0, dt)

func _cam(p: Vector3, t: Vector3, fov: float, sm: float, st: float, dt: float) -> void:
	if _snap:
		_cp = p
		_ct = t
		_cf = fov
		_snap = false
	else:
		_cp = _cp.lerp(p, 1.0 - exp(-sm * dt))
		_ct = _ct.lerp(t, 1.0 - exp(-st * dt))
		_cf = MatchView._damp(_cf, fov, 2.4, dt)
	cam.look_at_from_position(_cp, _ct)
	cam.fov = _cf

# ---------------------------------------------------------------- keys and mouse
func _input(e: InputEvent) -> void:
	if not live or paused:
		return
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		look(e.screen_relative.x * 0.0026, e.screen_relative.y * 0.0021)
	elif e is InputEventMouseButton and e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
		_zoom = clampf(_zoom * (1.06 if e.button_index == MOUSE_BUTTON_WHEEL_DOWN else 0.94), 0.6, 1.8)

func _unhandled_input(e: InputEvent) -> void:
	if not live or paused or talking or busy:
		return
	if (e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_ESCAPE) or (e is InputEventJoypadButton and e.pressed and e.button_index == JOY_BUTTON_START):
		get_viewport().set_input_as_handled()
		menu_wanted.emit("hero")

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and live and not paused and not busy and talking.is_empty() and not quiet:
		menu_wanted.emit("hero")

func leave() -> void:
	live = false
	if task:
		task.end()
	task = null
	keep()
	snd.air_off()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
