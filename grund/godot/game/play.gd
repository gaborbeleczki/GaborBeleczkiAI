## One match from the walk-out to the final whistle.
class_name Play
extends Node3D

var quiet: bool = false ## played by the automatic tester
signal done(result: Dictionary)

var m: SimMatch
var v: MatchView
var hud: Hud
var ctl := Controls.new()
var snd: Sound
var lib: HumanLib
var o: Dictionary
var speed: float = 1.0
var paused: bool = false
var _acc: float = 0.0
var _goal: Dictionary = {}
var _end_t: float = -1.0
var _half: float = 0.0
var _next: Array = [58.0, 60.0]
var _look_t: float = 0.0
var _ui: CanvasLayer
var _ov: Control
var _intro: bool = true
var _over: bool = false
var _card: Control
var _started: Dictionary = {}
var _lines: Array = []
var _ready_: bool = false
var set_: Settings
var tuner: Tuner

## o: cfg, clubs, kits, sponsors, stadium, tod, weather, quality, cam, radar, text
func _init(lib_: HumanLib, snd_: Sound, o_: Dictionary, s: Settings) -> void:
	set_ = s
	lib = lib_
	snd = snd_
	o = o_
	m = SimMatch.new(o.cfg)
	v = MatchView.new(m, lib, o)
	v.mode = "tele" if o.cam == "pro" and m.cfg.human < 0 else o.cam

func start(tell: Callable) -> void:
	add_child(v)
	await v.build(tell)
	v.cam.make_current()
	_ui = CanvasLayer.new()
	add_child(_ui)
	hud = Hud.new(m, v, o.clubs)
	hud.radar_on = o.radar and not v.city
	hud.live = m.cfg.human >= 0
	hud.hints = set_.hints and m.cfg.human >= 0
	hud.ctl = ctl
	tuner = Tuner.new(set_, self)
	tuner.rest()
	_ui.add_child(hud)
	for p in m.ps:
		_started[int(p.def.id)] = 0.0
	v.replay_over.connect(func() -> void:
		hud.replay(false)
		if _goal:
			_goal.stage = 9)
	if v.city: # no ceremony in the street
		v.intro_len = 2.6
		m.stopT = 0.0
		for i in 120: # everybody to their places
			m.step()
			if m.phase == "restart":
				break
		m.events = []
		if m.cfg.get("pensOnly") and m.cfg.human >= 0:
			v.mode = "pro"
		v.capture()
		v.capture()
	else:
		_lineups()
	v.intro = v.intro_len
	v.cut()
	if set_.cold("k" if v.city else "m"): # the first one ever: behind the loading screen until it runs smoothly
		v.render(1.0, 0.0)
		await Jobs.calm(get_tree())
		v.cut()
	tuner.probe()
	snd.crowd_on(o.stadium.capacity * o.stadium.fill)
	_ready_ = true

func _lineups() -> void:
	var side := func(i: int) -> Control:
		var l: Array = [Ui.row([Ui.Crest.new(o.clubs[i], 64), Ui.label(m.cfg.teams[i].name, 40, "saira-800")], 16), Ui.label(m.cfg.teams[i].tac.formation, 22, "archivo-500", Ui.DIM), Ui.gap(4)]
		for p in m.teams[i]:
			l.append(Ui.row([Ui.wide(Ui.label(str(int(p.def.num)), 25, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_RIGHT), 40), Ui.wide(Ui.label(p.def.short, 25, "archivo-700"), 250), Ui.label(Txt.t(m.slots[i][int(p.slot)].pos), 20, "archivo-500", Ui.DIM)], 14))
			l[-1].get_child(0).size_flags_horizontal = Control.SIZE_FILL
		return Ui.panel(Ui.wide(Ui.col(l, 3), 380), 28, Color(Ui.DARK, 0.84))
	_card = Ui.row([side.call(0), Ui.wide(Ui.gap(1)), side.call(1)], 24)
	_card.theme = Ui.theme()
	_card.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	_card.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_card.offset_left = 40
	_card.offset_right = -40
	_card.offset_bottom = -40
	_ui.add_child(_card)

func _process(dt: float) -> void:
	if not _ready_ or _over:
		return
	tick(minf(dt, 0.1))
	if paused or _over:
		tuner.rest()
	elif tuner.tick():
		v.lighten(set_.quality)
		if tuner.changed == 1:
			hud.toast(Txt.L("Egyszerűbb grafika", "Lighter graphics"), Txt.L("hogy a játék folyamatos maradjon", "to keep the game running smoothly"))

func tick(dt: float) -> void:
	ctl.poll()
	if paused:
		v.render(1.0, 0.0)
		return
	if _intro:
		if ctl.edge("pass"):
			v.intro = 0.0
		if v.intro <= 0.0:
			_intro = false
			if _card:
				_card.queue_free()
			v.cut()
			snd.hit("whistle")
			_say(Txt.say("kickoff", { "t": m.cfg.teams[0].name, "u": m.cfg.teams[1].name }), 2)
		v.render(1.0, dt)
		snd.crowd(dt, 0.45)
		return
	if v.rep:
		if ctl.edge("pass") or ctl.edge("shoot"):
			v.stop_replay()
	else:
		ctl.to_match(v.yaw, m.input_)
		if _goal:
			if ctl.edge("pass") and _goal.t > 1.0:
				_goal.stage = 9
			for b in ["pass", "shoot", "lob", "through"]:
				m.input_[b] = false
		_acc += dt * speed
		var n: int = 0
		while _acc >= 1.0 / 60.0 and n < 8:
			_acc -= 1.0 / 60.0
			n += 1
			m.step()
			v.capture()
			if m.events.size():
				_events()
		if n == 8:
			_acc = 0.0
	_flow(dt)
	if _over:
		return
	m.hold = v.rep != null or not _goal.is_empty()
	v.render(clampf(_acc * 60.0, 0.0, 1.0), dt)
	snd.crowd(dt, 0.9 if m.phase == "goal" else 0.12 + m.intensity * 0.8)

func _say(s: String, pri: int) -> void:
	if o.text:
		hud.say(s, pri)

func _flow(dt: float) -> void:
	if _goal and v.rep == null:
		_goal.t += dt
		if _goal.stage == 0 and _goal.t > 0.9:
			_goal.stage = 1
			if _goal.p and not _goal.own:
				v.close_up(_goal.p.i, 2.9)
		elif _goal.stage == 1 and _goal.t > 3.8:
			_goal.stage = 2
			if v.start_replay(_goal.t + 3.6, _goal.t - 1.1, _goal.t, m.L2 if m.ball.px > 0.0 else -m.L2):
				hud.goal_off()
				hud.replay(true)
			else:
				_goal.stage = 9
		if _goal.stage == 9:
			_goal = {}
			m.stopT = minf(m.stopT, 0.2)
			hud.goal_off()
			v.close_t = 0.0
			v.cut()
	if m.phase == "break" and _half != m.half and _goal.is_empty():
		_half = m.half
		m.hold = true
		_half_time()
	if m.phase == "full" and _end_t < 0.0:
		_end_t = 3.0
	if _end_t > 0.0:
		_end_t -= dt
		if _end_t <= 0.0:
			_end_t = 0.0
			_full_time()
	for t in 2:
		if t != int(m.cfg.human) and m.clock > _next[t] and m.phase == "play":
			_next[t] = m.clock + 9.0 + randf() * 7.0
			_auto_subs(t)
	_look_t -= dt
	if _look_t < 0.0: # the other bench reacts to the score
		_look_t = 4.0
		for t in 2:
			if t != int(m.cfg.human) and m.clock > 62.0:
				var d: float = m.score[t] - m.score[1 - t]
				var tac = m.cfg.teams[t].tac
				tac.mentality = clampi((2 if m.clock > 80.0 else 1) if d < 0 else (-1 if d == 1 and m.clock > 78.0 else (0 if d > 2 else int(tac.mentality))), -2, 2)

func _auto_subs(team: int) -> void:
	var T = m.cfg.teams[team]
	if m.cfg.subs - m.subsUsed[team] <= 0 or T.bench.is_empty() or m.subQ.any(func(q) -> bool: return q.team == team):
		return
	var c: Array = m.teams[team].filter(func(p) -> bool: return not p.off and not p.gk)
	var tired := func(p) -> float: return p.st + (m.rating(p) - 6.5) * 0.08 - (0.12 if p.yellow else 0.0)
	c.sort_custom(func(a, b) -> bool: return tired.call(a) < tired.call(b))
	for p in c.slice(0, 2 if m.clock > 74.0 else 1):
		var pos: String = m.slots[team][int(p.slot)].pos
		var best = null
		var bv: float = 0.0
		for q in T.bench:
			if q.pos == "GK" or m.subQ.any(func(x) -> bool: return x.inn.id == q.id):
				continue
			var s: float = q.ovr * SimFormation.familiarity(q.pos, pos)
			if s > bv:
				bv = s
				best = q
		if best:
			m.subQ.append({ "team": team, "out": p, "inn": best })

func _events() -> void:
	var evs: Array = m.events
	m.events = []
	var T: Array = m.cfg.teams
	var H: int = int(m.cfg.human)
	for e: Dictionary in evs:
		var c: Array = Txt.comment(e, m)
		if c.size():
			_say(c[0], c[1])
		var x: float = e.v if e.get("v") != null else -1.0
		var p = e.get("p")
		match e.t:
			"goal":
				snd.hit("net")
				if x == 99.0:
					snd.roar(0.8)
					continue
				snd.hit("whistle_long")
				snd.roar(1.0 if e.team == 0 or H == e.team else 0.55)
				ctl.rumble(0.9, 0.5)
				v.bump(1.0)
				_goal = { "t": 0.0, "p": p, "own": true if e.get("own") else false, "stage": 0 }
				if v.arena:
					v.arena.set_led([Txt.t("goal") + "!", T[e.team].name, Txt.t("goal") + "!", p.def.short if p else "", Txt.t("goal") + "!", "%d–%d" % [m.score[0], m.score[1]]])
					get_tree().create_timer(9.0).timeout.connect(func() -> void:
						if is_instance_valid(v):
							v.arena.set_led(Arena.ADS.slice(0, 9)))
				hud.goal(e.team, "%d  %s" % [int(p.def.num), p.def.short] if p else "", "%d′ %s· %s %d–%d %s" % [int(e.min), "· " + Txt.t("own_goal") + " " if e.get("own") else "", T[0].code, m.score[0], m.score[1], T[1].code])
				v.gesture(3 if e.team == 0 else 4, "armsup", 3.0)
			"shot":
				snd.kick(x if x >= 0.0 else 20.0)
				if p == m.ctrl:
					ctl.rumble(0.35, 0.09)
			"kick": snd.kick((x if x >= 0.0 else 8.0) * 0.8)
			"touch": snd.hit("touch")
			"bounce": snd.hit("bounce", clampf(x / 12.0, 0.05, 1.0))
			"header", "tackle":
				snd.hit("tackle")
				if p == m.ctrl or e.get("p2") == m.ctrl:
					ctl.rumble(0.5, 0.12)
			"catch": snd.hit("bounce", 0.6)
			"net": snd.hit("net", 0.9)
			"wall", "block": snd.hit("body", clampf(x / 16.0, 0.1, 1.0))
			"post":
				snd.hit("post")
				snd.ooh()
				ctl.rumble(0.7, 0.2)
				v.bump(0.5)
				for g in v.goals:
					if signf(g.s) == signf(e.get("x", 1.0)):
						g.rattle(x if x >= 0.0 else 10.0)
			"save":
				snd.hit("body", 0.6)
				snd.ooh()
			"miss":
				if x >= 0.0 and x < 2.0:
					snd.ooh()
			"whistle": snd.hit("whistle2" if x == 2.0 else "whistle")
			"yellow", "red":
				hud.toast(Txt.t(e.t), "%d %s · %s" % [int(p.def.num), p.def.short, T[e.team].code], Ui.GOLD if e.t == "yellow" else Color("ff6a4d"), 3.4)
				v.gesture(0, "card", 1.7, false, p)
				v.close_up(p.i, 1.5)
			"corner":
				if not v.city:
					hud.toast(Txt.t("corner"), T[e.team].code)
			"offside":
				hud.toast(Txt.t("offside"), T[1 - e.team].code + (" · " + p.def.short if p else ""))
				v.gesture(1 if e.team == 0 else 2, "wave", 1.6)
			"penalty":
				hud.toast(Txt.t("penalty"), T[e.team].name, Ui.GOLD, 3.0)
				snd.roar(0.6)
				v.gesture(0, "point", 1.6)
			"freekick":
				if absf(e.get("x", 0.0)) > 20.0:
					hud.toast(Txt.t("freekick"), T[e.team].code)
			"extra": hud.toast(Txt.t("et"), "", Ui.INK, 3.0)
			"shootout":
				hud.toast(Txt.t("pens"), "", Ui.INK, 3.0)
				if H >= 0:
					v.mode = "pro"
			"sub":
				for h in (p.hist if p.hist else []):
					if h.def.id == e.x:
						_lines.append(_line(h.def, h.s, p.team, m.clock, false, 0.0, false))
				_started[int(p.def.id)] = m.clock
				hud.toast(Txt.t("sub") + " · " + T[e.team].code, "▲ %s   ▼ %s" % [p.def.short, e.get("outName", "")], Ui.INK, 3.6)
			"full":
				snd.hit("whistle_end")
				snd.roar(0.9 if m.score[0] > m.score[1] else 0.3)
			"cut": v.cut()

# ---------------------------------------------------------------- numbers
func _line(d, s, team: int, end: float, yellow: bool, mark: float, red: bool) -> Dictionary:
	return { "id": int(d.id), "short": d.short, "num": int(d.num), "team": team, "mark": mark, "goals": int(s.goals), "assists": int(s.assists), "yellow": yellow, "red": red }

func result() -> Dictionary:
	var ps: Array = _lines.duplicate()
	for p in m.ps:
		ps.append(_line(p.def, p.s, p.team, m.clock, p.yellow > 0, m.rating(p), p.off))
	var best = null
	for p in ps:
		if best == null or p.mark + (0.2 if m.winner == p.team else 0.0) > best.mark + (0.2 if m.winner == best.team else 0.0):
			best = p
	return { "score": m.score, "winner": m.winner, "players": ps, "motm": best }

func _stats() -> Control:
	var s: Array = m.stat
	var tot: float = maxf(1.0, s[0].poss + s[1].poss)
	var R: Array = []
	var add := func(k: String, a: float, b: float, u: String = "", d: int = 0) -> void:
		var tx := func(x: float) -> String: return Txt.dec(x, d) if d else str(roundi(x)) + u
		R.append([k if k == "xG" else Txt.t(k), a, b, tx.call(a), tx.call(b)])
	var ps: float = roundf(s[0].poss / tot * 100.0)
	add.call("s_poss", ps, 100.0 - ps, "%")
	add.call("s_shots", s[0].shots, s[1].shots)
	add.call("s_on", s[0].onT, s[1].onT)
	add.call("xG", s[0].xg, s[1].xg, "", 2)
	add.call("s_pass", s[0]["pass"], s[1]["pass"])
	add.call("s_acc", 100.0 * s[0].passOk / maxf(1.0, s[0]["pass"]), 100.0 * s[1].passOk / maxf(1.0, s[1]["pass"]), "%")
	for k in [["s_tack", "tackles"], ["s_corn", "corners"], ["s_foul", "fouls"], ["s_off", "offs"], ["s_save", "saves"]]:
		add.call(k[0], s[0][k[1]], s[1][k[1]])
	if v.city: # only what happened
		R = R.filter(func(r: Array) -> bool: return r[1] > 0.0 or r[2] > 0.0)
	return Ui.Versus.new(R, Ui.bars(v.kits))

func _head(sub: String) -> Control:
	var side := func(i: int) -> Control:
		var l: Array = [Ui.Crest.new(o.clubs[i], 92), Ui.label(m.cfg.teams[i].name, 32, "saira-800", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER)]
		for g in m.scorers:
			if g.team == i:
				l.append(Ui.label("%s %d′%s" % [g.p.def.short, int(g.min), " (" + Txt.t("own_goal") + ")" if g.own else (" (" + Txt.t("pen_s") + ")" if g.pen else "")], 21, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER))
		return Ui.wide(Ui.col(l, 4), 300)
	var only: bool = m.cfg.get("pensOnly", false)
	var sc: Array = [m.pens[0].count(true), m.pens[1].count(true)] if only else m.score
	var mid: Array = [Ui.label(Txt.t("pens") if only else sub, 24, "archivo-700", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER), Ui.label("%d–%d" % [sc[0], sc[1]], 96, "saira-800", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER)]
	if m.pens[0].size() and not only:
		mid.append(Ui.label("%s: %d–%d" % [Txt.t("pens"), m.pens[0].count(true), m.pens[1].count(true)], 22, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER))
	return Ui.row([side.call(0), Ui.col(mid, 0), side.call(1)], 20)

func _ratings() -> Control:
	var side := func(i: int) -> Control:
		var l: Array = []
		for p in result().players:
			if p.team != i:
				continue
			var s: String = p.short
			if p.goals:
				s += "  ● %d" % p.goals
			if p.assists:
				s += "  %d %s" % [p.assists, Txt.L("gp.", "ast")]
			var c: Color = Color("7fd069") if p.mark >= 7.5 else (Color("e2553a") if p.mark < 6.0 else Ui.INK)
			l.append(Ui.row([Ui.wide(Ui.label(str(p.num), 21, "saira-800", Ui.DIM, HORIZONTAL_ALIGNMENT_RIGHT), 34), Ui.wide(Ui.label(s, 21, "archivo-500", Ui.GOLD if p.yellow else (Color("ff6a4d") if p.red else Ui.INK)), 250), Ui.label(Txt.dec(p.mark) if p.mark > 0.0 else "–", 22, "archivo-700", c)], 12))
			l[-1].get_child(0).size_flags_horizontal = Control.SIZE_FILL
		return Ui.wide(Ui.col(l, 3))
	return Ui.row([side.call(0), side.call(1)], 44)

# ---------------------------------------------------------------- panels
func _panel(kids: Array, first: Control = null) -> void:
	if _ov:
		_ov.queue_free()
	_ov = Control.new()
	_ov.theme = Ui.theme()
	_ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.55)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ov.add_child(dim)
	var c := CenterContainer.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ov.add_child(c)
	c.add_child(Ui.panel(Ui.wide(Ui.col(kids, 20), 900), 40))
	_ui.add_child(_ov)
	paused = true
	if first:
		first.grab_focus.call_deferred()

func _unpanel() -> void:
	if _ov:
		_ov.queue_free()
		_ov = null
	paused = false
	_acc = 0.0
	ctl.poll()
	ctl.poll()

func _foot(kids: Array) -> Control:
	return Ui.row(kids, 16, BoxContainer.ALIGNMENT_END)

func _half_time() -> void:
	var go: Button = Ui.button(Txt.t("second_half") if m.half == 1 else Txt.t("next"), func() -> void:
		_unpanel()
		m.stopT = 0.0
		m.hold = false
		v.cut(), true)
	var tac: Button = Ui.button(Txt.t("tactics"), func() -> void: _tactics(_half_time)) if m.cfg.human >= 0 and not o.get("tour") else null
	_panel([_head(Txt.t("ht") if m.half == 1 else Txt.t("et")), _stats(), _foot([tac, go])], go)

func _full_time() -> void:
	var r: Dictionary = result()
	snd.crowd_off()
	var body := MarginContainer.new()
	body.add_child(_stats())
	var tabs := Ui.Pick.new("", [Txt.t("stats"), Txt.t("ratings")], 0, 400)
	tabs.changed.connect(func(i: int) -> void:
		Ui.clear(body)
		body.add_child(_ratings() if i else _stats()))
	var again: Button = Ui.button(Txt.L("Visszavágó", "Rematch"), func() -> void: _finish({ "again": true })) if not o.get("tour") else null
	var go: Button = Ui.button(Txt.t("next"), func() -> void: _finish(r), true)
	if m.cfg.get("pensOnly"):
		_panel([_head(""), _foot([go])], go)
		return
	_panel([_head(Txt.t("ft")), Ui.label("%s: %s (%s)" % [Txt.t("motm"), r.motm.short, Txt.dec(r.motm.mark)], 25, "archivo-700", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER), tabs, body, _foot([again, go])], go)

func pause() -> void:
	if paused or _intro or _over or not _ready_:
		return
	snd.hit("click")
	var go: Button = Ui.button(Txt.t("resume"), _unpanel, true)
	var side: Array = [go]
	if m.cfg.human >= 0 and not o.get("tour"):
		side.append(Ui.button(Txt.t("tactics"), func() -> void: _tactics(func() -> void:
			paused = false
			pause())))
	var cams: Array = ["tele", "high", "end", "pro"] if m.cfg.human >= 0 else ["tele", "high"]
	var cam := Ui.Pick.new(Txt.t("camera"), cams.map(func(c: String) -> String: return Txt.t("cam_" + c)), maxi(0, cams.find(v.mode)), 380)
	cam.changed.connect(func(i: int) -> void:
		v.mode = cams[i]
		v.cut()
		v.render(1.0, 0.0001))
	side.append(cam)
	if m.cfg.human < 0:
		var sp := Ui.Pick.new(Txt.t("speed"), ["1×", "2×", "4×"], [1.0, 2.0, 4.0].find(speed), 380)
		sp.changed.connect(func(i: int) -> void: speed = [1.0, 2.0, 4.0][i])
		side.append(sp)
	side.append(Ui.button(Txt.t("controls"), func() -> void:
		var b: Button = Ui.button(Txt.t("back"), func() -> void:
			paused = false
			pause(), true)
		_panel([Ui.label(Txt.t("controls"), 44, "saira-800"), help(), _foot([b])], b)))
	side.append(Ui.button(Txt.t("quit"), func() -> void: _finish({})))
	_panel([Ui.label(Txt.t("paused"), 44, "saira-800"), Ui.row([Ui.wide(Ui.col(side, 14), 380), _stats()], 48)], go)

static func help(more: Array = [], w: Array = [460, 280, 90]) -> Control:
	var l: Array = [Ui.row([Ui.wide(Ui.gap(1), w[0]), Ui.wide(Ui.label(Txt.L("Billentyűzet", "Keyboard"), 21, "archivo-500", Ui.DIM), w[1]), Ui.wide(Ui.label("Gamepad", 21, "archivo-500", Ui.DIM), w[2])], 12)]
	for h in more + Controls.HELP.map(func(x: Array) -> Array: return [Txt.t(x[0]), x[1], x[2]]):
		l.append(Ui.row([Ui.wide(Ui.label(h[0], 24), w[0]), Ui.wide(Ui.label(h[1], 24, "archivo-700", Ui.GOLD), w[1]), Ui.wide(Ui.label(h[2], 24, "archivo-700", Ui.GOLD), w[2])], 12))
	return Ui.col(l, 7)

func _tactics(back: Callable) -> void:
	var T: int = int(m.cfg.human)
	var tac = m.cfg.teams[T].tac
	var fl: Array = SimFormation.FORMATION_LIST
	var f := Ui.Pick.new(Txt.t("formation"), fl, maxi(0, fl.find(tac.formation)), 420)
	f.changed.connect(func(i: int) -> void: m.setFormation(T, fl[i]))
	var me := Ui.Pick.new(Txt.t("mentality"), ["m_2", "m_1", "m0", "m1", "m2"].map(Txt.t), int(tac.mentality) + 2, 420)
	me.changed.connect(func(i: int) -> void: tac.mentality = i - 2)
	var left: Array = [f, me]
	for k in [["press", "pressing"], ["line", "line"], ["width", "width"], ["tempo", "tempo"]]:
		var p := Ui.Pick.new(Txt.t(k[1]), ["0%", "25%", "50%", "75%", "100%"], roundi(tac[k[0]] * 4.0), 420)
		p.changed.connect(func(i: int) -> void: tac[k[0]] = i / 4.0)
		left.append(p)
	# substitutions: who leaves, who comes
	var xi: Array = m.teams[T].filter(func(p) -> bool: return not p.off)
	xi.sort_custom(func(a, b) -> bool: return a.slot < b.slot)
	var bench: Array = m.cfg.teams[T].bench.filter(func(b) -> bool: return not m.subQ.any(func(x) -> bool: return x.inn.id == b.id))
	# the list opens at the most tired man and at a fresh outfield player
	var weary: int = 0
	for i in xi.size():
		if not xi[i].gk and (xi[weary].gk or xi[i].st < xi[weary].st):
			weary = i
	var fresh: int = maxi(0, bench.find_custom(func(b) -> bool: return b.pos != "GK"))
	var used: int = int(m.subsUsed[T]) + m.subQ.filter(func(x) -> bool: return x.team == T).size()
	var right: Array = [Ui.label("%s: %d/%d" % [Txt.t("subs"), used, int(m.cfg.subs)], 26, "archivo-700", Ui.GOLD)]
	for x in m.subQ:
		if x.team == T:
			right.append(Ui.label("▲ %s   ▼ %s" % [x.inn.short, x.out.def.short], 23))
	if used < m.cfg.subs and bench.size():
		var out := Ui.Pick.new(Txt.L("Lejön", "Coming off"), xi.map(func(p) -> String: return "%s %s · %d%%" % [Txt.t(m.slots[T][int(p.slot)].pos), p.def.short, roundi(p.st * 100.0)]), weary, 440)
		var inn := Ui.Pick.new(Txt.L("Pályára lép", "Coming on"), bench.map(func(b) -> String: return "%s %s · %d" % [Txt.t(b.pos), b.short, int(b.ovr)]), fresh, 440)
		right.append_array([out, inn, Ui.button(Txt.t("sub"), func() -> void:
			var p = xi[out.i]
			var b = bench[inn.i]
			if p.gk != (b.pos == "GK") or m.subQ.any(func(x) -> bool: return x.out == p):
				snd.hit("tackle")
				return
			m.subQ.append({ "team": T, "out": p, "inn": b })
			_tactics(back))])
	right.append(Ui.label(Txt.L("A csere a következő megálláskor lép életbe.", "Substitutions happen at the next stoppage."), 20, "archivo-500", Ui.DIM))
	var ok: Button = Ui.button(Txt.t("ok"), back, true)
	_panel([Ui.label(Txt.t("tactics"), 44, "saira-800"), Ui.row([Ui.wide(Ui.col(left, 12), 420), Ui.wide(Ui.col(right, 14), 440)], 48), _foot([ok])], f)

func _finish(r: Dictionary) -> void:
	if _over:
		return
	_over = true
	tuner.finish()
	snd.crowd_off()
	done.emit(r)

## nobody loses a goal because another window came to the front
func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and m and m.cfg.human >= 0 and _ready_ and not quiet:
		pause()

func _unhandled_input(e: InputEvent) -> void:
	var esc: bool = e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_ESCAPE
	if esc or (e is InputEventJoypadButton and e.pressed and e.button_index == JOY_BUTTON_START):
		if not paused:
			pause()
		elif _end_t < 0.0 and m.phase != "break":
			_unpanel()
		get_viewport().set_input_as_handled()
	elif e is InputEventKey and e.pressed and not e.echo and e.physical_keycode in [KEY_ENTER, KEY_KP_ENTER]:
		if v.rep:
			v.stop_replay()
		elif _intro and _ready_:
			v.intro = 0.0
