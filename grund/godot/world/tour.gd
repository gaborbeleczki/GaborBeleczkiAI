## The world tour: who you are, what you own, where you travel and which club signs you.
class_name WorldTour
extends Node

signal back()

const GROUPS: Array = [[["Támadás", "Attack"], ["fin", "pow", "cur", "hea"]], [["Technika", "Technique"], ["ctl", "dri", "pas", "lng"]], [["Fizikum", "Physical"], ["pac", "acc", "str", "sta"]], [["Védekezés", "Defence"], ["tac", "mrk", "agg"]]]
const HAIR: Array = [["short", ["Rövid", "Short"]], ["side", ["Oldalra fésült", "Side parting"]], ["slick", ["Hátrafésült", "Slicked back"]], ["buzz", ["Nullás", "Buzz cut"]], ["bald", ["Kopasz", "Bald"]], ["curly", ["Göndör", "Curly"]], ["afro", ["Afro", "Afro"]], ["braids", ["Fonott", "Braids"]], ["bun", ["Konty", "Bun"]], ["long", ["Hosszú", "Long"]]]
const COLOURS: Array = [["black", ["Fekete", "Black"]], ["darkbrown", ["Sötétbarna", "Dark brown"]], ["brown", ["Barna", "Brown"]], ["blond", ["Szőke", "Blond"]], ["ginger", ["Vörös", "Ginger"]], ["grey", ["Ősz", "Grey"]], ["bleached", ["Szőkített", "Bleached"]]]
const POSITIONS: Array = [["ST", ["Csatár", "Striker"]], ["AM", ["Irányító", "Playmaker"]], ["CM", ["Középpályás", "Midfielder"]], ["CB", ["Védő", "Defender"]]]
const NEAR: Dictionary = { "ST": ["ST", "LW", "RW", "AM"], "AM": ["AM", "CM", "LW", "RW"], "CM": ["CM", "DM", "AM"], "CB": ["CB", "RB", "LB", "DM"] }
const SKIN: Array = ["f3d3bd", "e3b592", "c68d63", "8f5b3b", "5e3a27", "3a2419"]
const TICKET: Dictionary = { "bud": 0, "lon": 60, "bcn": 80, "nap": 90, "mar": 110, "rio": 160, "bue": 170, "tyo": 200 }
const TABS: Array = [["hero", ["Játékos", "Player"]], ["kit", ["Öltöző", "Wardrobe"]], ["club", ["Klub", "Club"]], ["album", ["Album", "Album"]], ["set", ["Beállítások", "Settings"]]]

var T: Dictionary
var lib: HumanLib
var db: GameDb
var snd: Sound
var set_: Settings
var screen: Callable ## shows the loading screen (a dictionary), moves its bar (a number), hides it (null)
var quiet: bool = false
var roam: Roam
var play: Play
var _resume: Button
var globe: Globe
var _ui := CanvasLayer.new()
var _sheet: Control = null
var _kind: String = "" ## which sheet is open
var _tab: String = "hero"
var _body: VBoxContainer
var _soon: float = 0.0
var _wipe: bool = false
var _news: String = ""
var _go: bool = false

func _init(lib_: HumanLib, db_: GameDb, snd_: Sound, s: Settings) -> void:
	lib = lib_
	db = db_
	snd = snd_
	set_ = s

func _ready() -> void:
	_ui.layer = 3
	add_child(_ui)

## continues the saved tour or starts with a new footballer
func start() -> void:
	T = Hero.load_()
	var new: bool = T.is_empty() or not T.seen.get("bud")
	if new:
		T = Hero.fresh({ "name": "Bence", "look": { "skin": 0.12, "hair": "short", "hairColor": "brown", "beard": 0, "female": false }, "height": 1.8, "foot": "R", "pos": "ST", "num": 10 })
	await enter(T.city, new)

func enter(id: String, new: bool = false, tab: String = "") -> void:
	screen.call({ "city": id })
	for i in 3:
		await get_tree().process_frame
	if globe:
		globe.queue_free()
		globe = null
	await _drop()
	get_tree().root.disable_3d = false
	roam = Roam.new(T, lib, db, snd, set_)
	roam.screen = screen
	roam.quiet = quiet
	roam.menu_wanted.connect(func(t: String) -> void:
		if _sheet == null and globe == null:
			menu(t))
	roam.boss.connect(_unlocked)
	add_child(roam)
	await roam.enter(id, func(k: float) -> void: screen.call(k))
	if set_.cold("w") and DisplayServer.get_name() != "headless":
		await _prepare()
	_go = false
	if new:
		create()
	elif tab != "":
		menu(tab)
	elif not T.seen.get(id):
		T.seen[id] = 1
		roam.arrive()
	else:
		roam.hud.toast(City.ls(City.info(id).name), City.ls(City.info(id).country), 2.6, Ui.GOLD)
	screen.call(null)

## The very first time: the graphics chip gets to know the city and the globe while the loading screen is
## still up, so that neither freezes later.
func _prepare() -> void:
	await _calm()
	var g := Globe.new(City.shared().cities, City.info(T.city), _is_open)
	g.theme = Ui.theme()
	_ui.add_child(g)
	await _calm()
	g.queue_free()
	await get_tree().process_frame

## until the pictures come evenly, but not for ever
func _calm() -> void:
	var even: int = 0
	var end: int = Time.get_ticks_msec() + 60000
	while even < 15 and Time.get_ticks_msec() < end:
		var t: int = Time.get_ticks_usec()
		await get_tree().process_frame
		even = even + 1 if Time.get_ticks_usec() - t < 45000 else 0

func _drop() -> void:
	if roam:
		roam.leave()
		roam.queue_free()
		roam = null
		await get_tree().process_frame
		await get_tree().process_frame

func quit(keep: bool) -> void:
	if _go:
		return
	_go = true
	_close()
	screen.call({})
	await get_tree().process_frame
	await _drop()
	if keep:
		Hero.save(T)
	elif not T.seen.get("bud") and FileAccess.file_exists(Hero.FILE):
		DirAccess.remove_absolute(Hero.FILE)
	back.emit()

# ---------------------------------------------------------------- the sheet beside the hero
func _close() -> void:
	if _sheet:
		_sheet.queue_free()
		_sheet = null
	_kind = ""

func _shut() -> void:
	_close()
	roam.stage(false)

func _open(kind: String, head: Control, tabs: Control, foot: Array) -> void:
	_close()
	_kind = kind
	_body = Ui.wide(Ui.col([], 16))
	var sc := ScrollContainer.new()
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sc.follow_focus = true
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var m := MarginContainer.new()
	m.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for s in ["margin_left", "margin_right", "margin_top", "margin_bottom"]:
		m.add_theme_constant_override(s, 8 if s != "margin_right" else 18)
	m.add_child(_body)
	sc.add_child(m)
	_sheet = Control.new()
	_sheet.theme = Ui.theme()
	_sheet.set_anchors_preset(Control.PRESET_FULL_RECT)
	_sheet.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var p: PanelContainer = Ui.panel(Ui.col([head, tabs, sc, Ui.row(foot, 14, BoxContainer.ALIGNMENT_END)], 18), 30, Color(Ui.PANEL, 0.95))
	p.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE)
	p.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	p.offset_left = -900
	p.offset_right = -40
	p.offset_top = 40
	p.offset_bottom = -40
	_sheet.add_child(p)
	_ui.add_child(_sheet)
	if not roam.paused:
		roam.stage(true)

static func _order(n: Node, out: Array = []) -> Array:
	for c in n.get_children():
		if c is Control and c.visible:
			if c.focus_mode == Control.FOCUS_ALL and not (c is BaseButton and c.disabled) and not c is ScrollContainer:
				out.append(c)
			_order(c, out)
	return out

## new content; whoever steers with keys stays at the same place
func _fill(kids: Array, keep: bool = true) -> void:
	var was: int = _order(_body).find(get_viewport().gui_get_focus_owner()) if keep else -1
	Ui.clear(_body)
	for k in kids:
		if k:
			_body.add_child(k)
	var L: Array = _order(_body)
	if was >= 0 and L.size():
		L[mini(was, L.size() - 1)].grab_focus()

func _text(s: String, size: int = 24, c: Color = Ui.INK, font: String = "archivo-500") -> Label:
	var l: Label = Ui.label(s, size, font, c)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	l.custom_minimum_size.x = 200
	return l

func _pick(title: String, L: Array, now: String, f: Callable) -> Ui.Pick:
	var ids: Array = L.map(func(x: Array) -> String: return x[0])
	var p := Ui.Pick.new(title, L.map(func(x: Array) -> String: return City.ls(x[1]) if x[1] is Array else x[1]), maxi(0, ids.find(now)))
	p.changed.connect(func(i: int) -> void:
		snd.hit("move")
		f.call(ids[i]))
	return p

## the figure changes a moment after the last click
func _later() -> void:
	_soon = 0.2

func _process(dt: float) -> void:
	if _soon > 0.0:
		_soon -= dt
		if _soon <= 0.0 and roam:
			roam.redress()

func _unhandled_input(e: InputEvent) -> void:
	if _sheet == null:
		return
	var esc: bool = e is InputEventKey and e.pressed and not e.echo and e.physical_keycode == KEY_ESCAPE
	if esc or (e is InputEventJoypadButton and e.pressed and e.button_index in [JOY_BUTTON_START, JOY_BUTTON_B]):
		get_viewport().set_input_as_handled()
		if _kind != "create":
			snd.hit("click")
			_shut()
	elif _kind == "menu" and e is InputEventJoypadButton and e.pressed and e.button_index in [JOY_BUTTON_LEFT_SHOULDER, JOY_BUTTON_RIGHT_SHOULDER]:
		get_viewport().set_input_as_handled()
		var i: int = TABS.find_custom(func(x: Array) -> bool: return x[0] == _tab)
		menu(TABS[posmod(i + (1 if e.button_index == JOY_BUTTON_RIGHT_SHOULDER else -1), TABS.size())][0])

# ---------------------------------------------------------------- who are you?
func create() -> void:
	var go: Button = Ui.button(Txt.L("Irány a grund", "To the lot"), func() -> void:
		snd.hit("whistle", 0.7)
		T.seen.bud = 1
		Hero.save(T)
		_shut()
		roam.redress()
		roam.refresh()
		roam.hello(), true)
	_open("create", Ui.col([Ui.label(Txt.L("Ki vagy te?", "Who are you?"), 52, "saira-800"), _text(Txt.L("A grundon mindenki névtelenül kezdi. A legendák nevét később skandálják.", "Everybody starts nameless on the lot. The crowd learns the names of legends later."), 23, Ui.DIM)], 0), null, [Ui.button(Txt.t("back"), func() -> void: quit(false)), go])
	_form()
	go.grab_focus.call_deferred()

func _form() -> void:
	var fem: bool = T.look.female
	var name_ := LineEdit.new()
	name_.text = T.name
	name_.max_length = 12
	name_.custom_minimum_size.y = 58
	name_.text_changed.connect(func(s: String) -> void:
		T.name = s.strip_edges() if s.strip_edges() != "" else "Grund"
		_later())
	name_.text_submitted.connect(func(_s: String) -> void: name_.find_next_valid_focus().grab_focus())
	var nums: Array = range(1, 100).map(func(n: int) -> Array: return [str(n), str(n)])
	var nat: Array = db.nations.map(func(n: Dictionary) -> Array: return [n.code, Menu.title(n)])
	nat.sort_custom(func(a: Array, b: Array) -> bool: return _plain(a[1]) < _plain(b[1]))
	var styles: Array = HAIR.filter(func(h: Array) -> bool: return not h[0] in ["bald", "buzz"] if fem else h[0] != "long")
	var rows: Array = [
		[Ui.wide(Ui.col([Ui.label(Txt.L("Név a mezen", "Name on the shirt"), 20, "archivo-500", Ui.DIM), name_], 0)), _pick(Txt.L("Mezszám", "Number"), nums, str(int(T.num)), func(s: String) -> void:
			T.num = int(s)
			_later())],
		[_pick(Txt.L("Játékos", "Player"), [["m", ["Férfi", "Man"]], ["f", ["Nő", "Woman"]]], "f" if fem else "m", func(s: String) -> void:
			T.look.female = s == "f"
			T.look.hair = "bun" if s == "f" else "short"
			T.look.beard = 0
			T.height = 1.7 if s == "f" else 1.8
			_later()
			_form()), _pick(Txt.L("Poszt", "Position"), POSITIONS, T.pos, func(s: String) -> void:
			T.pos = s
			T.a = Hero.fresh(T.merged({ "a": null }, true)).a)],
		[_pick(Txt.L("Nemzet", "Nation"), nat, T.seen.get("nat", "HUN"), func(s: String) -> void: T.seen.nat = s), _pick(Txt.L("Ügyesebb láb", "Stronger foot"), [["R", ["Jobb", "Right"]], ["L", ["Bal", "Left"]]], T.foot, func(s: String) -> void: T.foot = s)],
		[_pick(Txt.L("Haj", "Hair"), styles, T.look.hair, func(s: String) -> void:
			T.look.hair = s
			_later()), _pick(Txt.L("Hajszín", "Hair colour"), COLOURS, T.look.hairColor, func(s: String) -> void:
			T.look.hairColor = s
			_later())]]
	var skin := Ui.Slide.new(func(_v: float) -> String: return Txt.L("Bőrszín", "Skin tone"), T.look.skin, 0.0, 1.0, 0.04, SKIN)
	skin.changed.connect(func(v: float) -> void:
		T.look.skin = v
		_later())
	var tall := Ui.Slide.new(func(v: float) -> String: return "%s %d cm" % [Txt.L("Magasság", "Height"), roundi(v * 100.0)], T.height, 1.58, 1.98, 0.01)
	tall.changed.connect(func(v: float) -> void:
		T.height = v
		_later())
	rows.append([skin, tall])
	if not fem:
		rows.append([_pick(Txt.L("Szakáll", "Beard"), [["0", ["Nincs", "None"]], ["1", ["Borosta", "Stubble"]], ["2", ["Szakáll", "Full"]]], str(int(T.look.beard)), func(s: String) -> void:
			T.look.beard = int(s)
			_later()), Ui.wide(Ui.gap(1))])
	_fill(rows.map(func(r: Array) -> Control:
		for c in r:
			c.custom_minimum_size.x = 380
		return Ui.row(r, 18)))
	Menu.chain(_order(_body))

static func _plain(s: String) -> String:
	s = s.to_lower()
	for p in [["á", "a"], ["é", "e"], ["í", "i"], ["ó", "o"], ["ö", "o"], ["ő", "o"], ["ú", "u"], ["ü", "u"], ["ű", "u"]]:
		s = s.replace(p[0], p[1])
	return s

# ---------------------------------------------------------------- the menu
func menu(tab: String = "hero") -> void:
	if tab == "shop":
		_shop()
		return
	_tab = tab
	_wipe = false
	var d: Dictionary = Hero.def(T)
	var who: String = City.ls(POSITIONS.filter(func(p: Array) -> bool: return p[0] == T.pos)[0][1])
	var head: Control = Ui.row([Ui.wide(Ui.col([Ui.label(T.name, 52, "saira-800"), Ui.label(Txt.L("%s, összesített %d, %d. szint", "%s, overall %d, level %d") % [who, d.ovr, int(T.lvl)], 23, "archivo-500", Ui.DIM)], -4)), Ui.label(Hero.cash(T.money), 40, "saira-800", Ui.GOLD)], 12)
	var tabs: Array = TABS.map(func(x: Array) -> Button:
		var b: Button = Ui.button(City.ls(x[1]), func() -> void:
			snd.hit("click")
			menu(x[0]), x[0] == tab)
		for k in ["normal", "hover", "pressed"]:
			var s: StyleBoxFlat = b.get_theme_stylebox(k).duplicate() if x[0] == tab else Ui.theme().get_stylebox(k, "Button").duplicate()
			s.content_margin_left = 18
			s.content_margin_right = 18
			b.add_theme_stylebox_override(k, s)
		return b)
	var go: Button = Ui.button(Txt.t("resume"), func() -> void:
		snd.hit("click")
		_shut(), true)
	_resume = go
	_open("menu", head, Ui.row(tabs, 8), [Ui.button(Txt.L("Főmenü", "Main menu"), func() -> void: quit(true)), Ui.button(Txt.L("Utazás", "Travel"), travel), Ui.wide(Ui.gap(1)), go])
	_page(false)
	var first: Array = _order(_body)
	(first[0] if tab == "club" and first.size() else tabs[TABS.find_custom(func(x: Array) -> bool: return x[0] == tab)]).grab_focus.call_deferred()

func _page(keep: bool = true) -> void:
	_fill({ "hero": _hero, "kit": _wardrobe.bind(false), "club": _club_page, "album": _album, "set": _options }[_tab].call(), keep)
	if _tab == "set":
		var L: Array = _order(_body)
		Menu.chain(L)
		Menu.chain([L[-1], _resume])
		var row: Array = _resume.get_parent().get_children().filter(func(c: Node) -> bool: return c is Button)
		for i in row.size() - 1:
			row[i].focus_neighbor_right = row[i].get_path_to(row[i + 1])
			row[i + 1].focus_neighbor_left = row[i + 1].get_path_to(row[i])

func _hero() -> Array:
	var d: Dictionary = Hero.def(T)
	var L: Array = [Ui.row([Ui.label(str(int(T.pts)), 58, "saira-800", Ui.GOLD if T.pts > 0 else Ui.DIM), _text(Txt.L("elkölthető fejlesztési pont", "skill points to spend") if T.pts > 0 else Txt.L("pont. A következő szintig %d XP.", "points. %d XP to the next level.") % int(Hero.need(T.lvl) - T.xp))], 18)]
	for g in GROUPS:
		var rows: Array = [Ui.label(City.ls(g[0]), 27, "saira-800", Ui.GOLD)]
		for k: String in g[1]:
			var plus: Button = Ui.button("+", func() -> void:
				var v: float = T.a[k]
				var c: int = 2 if v >= 80.0 else 1
				if T.pts < c or v >= 95.0:
					snd.hit("bad")
					return
				T.pts -= c
				T.a[k] = minf(95.0, v + (2.0 if v < 68.0 else 1.0))
				snd.hit("pick")
				Hero.save(T)
				roam.redress()
				_page())
			plus.custom_minimum_size = Vector2(54, 42)
			plus.disabled = T.pts < 1 or T.a[k] >= 95.0
			for s in ["normal", "hover", "pressed", "disabled"]:
				var b: StyleBoxFlat = Ui.theme().get_stylebox(s, "Button").duplicate()
				b.set_content_margin_all(4)
				plus.add_theme_stylebox_override(s, b)
			rows.append(Ui.row([Ui.wide(Ui.label(Txt.t(k), 24), 250), Ui.Meter.new(d.a[k] / 100.0), Ui.wide(Ui.label(str(int(d.a[k])), 26, "saira-800", Ui.INK, HORIZONTAL_ALIGNMENT_RIGHT), 50), plus], 16))
			rows[-1].get_child(0).size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
			rows[-1].get_child(2).size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		L.append(Ui.col(rows, 5))
	var st: Dictionary = T.st
	var s: Array = [[Txt.L("Utcai meccs", "Street games"), str(int(st.games))], [Txt.L("Győzelem", "Wins"), str(int(st.wins))], [Txt.L("Gól", "Goals"), str(int(st.goals))], [Txt.L("Dekarekord", "Keepy-ups"), str(int(st.jug))], [Txt.L("Megtett út", "Distance"), Txt.dec(st.km, 1) + " km"]]
	L.append(Ui.row(s.map(func(x: Array) -> Control: return Ui.wide(Ui.col([Ui.label(x[1], 34, "saira-800", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER), Ui.label(x[0], 19, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER)], -4))), 6))
	return L

func _wear(what: String, id: String) -> void:
	T[what] = id
	Hero.save(T)
	snd.hit("click")
	roam.redress()
	_again()

func _again() -> void:
	if _kind == "shop":
		_shop_page()
	else:
		_page()

func _wardrobe(shop: bool) -> Array:
	var L: Array = [Ui.label(Txt.L("Cipők", "Boots"), 30, "saira-800", Ui.GOLD)]
	for b in City.shared().boots:
		var own: bool = b.id in T.own
		var on: bool = T.boots == b.id
		var plus: Array = b.plus.keys().map(func(k: String) -> String: return "%s +%d" % [Txt.t(k), int(b.plus[k])])
		var chip := ColorRect.new()
		chip.color = Color(b.color)
		chip.custom_minimum_size = Vector2(14, 58)
		var end: Control
		if own:
			end = Ui.button(Txt.L("Rajtad", "Wearing") if on else Txt.L("Felveszem", "Wear"), func() -> void: _wear("boots", b.id))
			end.disabled = on
		elif shop:
			end = Ui.button(("%d %s" % [int(b.fame), Txt.L("hírnév kell", "fame needed")]) if T.fame < b.fame else Hero.cash(b.price), func() -> void:
				T.money -= b.price
				T.own.append(b.id)
				snd.hit("coin")
				_wear("boots", b.id)
				roam.refresh(), T.money >= b.price and T.fame >= b.fame)
			end.disabled = T.money < b.price or T.fame < b.fame
		else:
			end = Ui.label(Hero.cash(b.price), 24, "archivo-700", Ui.DIM)
		end.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		L.append(Ui.row([chip, Ui.wide(Ui.col([Ui.label(Txt.L("Tornacsuka", "Old plimsolls") if b.id == "old" else b.name, 27, "archivo-700", Ui.GOLD if on else Ui.INK), _text(", ".join(plus) if plus.size() else Txt.L("Semmi extra, csak emlékek", "Nothing extra, just memories"), 21, Ui.DIM)], 0)), end], 16))
	if not shop:
		L.append(_text(Txt.L("Új cipőt a városok boltosainál vehetsz.", "Boot sellers in the cities stock new pairs."), 21, Ui.DIM))
	L.append(Ui.label(Txt.L("Mezek", "Shirts"), 30, "saira-800", Ui.GOLD))
	var S: Array = T.shirts.map(func(s: String) -> Array:
		var x: Dictionary = City.shared().shirts[s]
		return [s, City.ls(x.name), [x.kit.pattern, x.kit.c1, x.kit.c2]])
	if T.pro:
		var c: Dictionary = _club(T.pro.club)
		S.append(["club", c.name, c.kit])
	var g := GridContainer.new()
	g.columns = 4
	g.add_theme_constant_override("h_separation", 12)
	g.add_theme_constant_override("v_separation", 12)
	for s in S:
		var b: Button = Ui.button("", func() -> void: _wear("shirt", s[0]), T.shirt == s[0])
		b.custom_minimum_size = Vector2(178, 136)
		var name_: Label = Ui.label(s[1], 20, "archivo-700", Color("191c1e") if T.shirt == s[0] else Ui.INK, HORIZONTAL_ALIGNMENT_CENTER)
		name_.clip_text = true
		name_.custom_minimum_size.x = 164
		var in_: Control = Ui.col([Ui.Crest.new({ "code": s[1].substr(0, 3).to_upper(), "kit": s[2], "name": s[1] }, 72), name_], 6, BoxContainer.ALIGNMENT_CENTER)
		in_.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		in_.mouse_filter = Control.MOUSE_FILTER_IGNORE
		b.add_child(in_)
		g.add_child(b)
	L.append(g)
	L.append(_text(Txt.L("Győzd le egy város legjobbjait, és tiéd a mezük.", "Beat a city’s best side and their shirt is yours."), 21, Ui.DIM))
	return L

func _shop() -> void:
	var go: Button = Ui.button(Txt.L("Kész", "Done"), _shut, true)
	_open("shop", Ui.row([Ui.wide(Ui.label(Txt.L("Cipőbolt", "Boot shop"), 52, "saira-800")), Ui.label("", 40, "saira-800", Ui.GOLD)], 12), null, [go])
	_shop_page()
	go.grab_focus.call_deferred()

func _shop_page() -> void:
	(_sheet.get_child(0).get_child(0).get_child(0).get_child(1) as Label).text = Hero.cash(T.money)
	_fill(_wardrobe(true))

func _album() -> Array:
	var L: Array = [_text(Txt.L("Minden városban öt matrica rejtőzik. Mindegyik egy igaz történet.", "Five stickers hide in every city. Each one tells a true story."), 23, Ui.DIM)]
	for c in City.shared().cities:
		var m: int = int(T.stickers.get(c.id, 0))
		# the stories are only read for cities with stickers
		var facts: Array = City.file(c.id).story.facts if m else []
		var rows: Array = [Ui.row([Ui.label(City.ls(c.name), 28, "saira-800", Ui.GOLD if m else Ui.INK), Ui.label("%d/5" % Hero.bits(m), 24, "archivo-700", Ui.DIM)], 12)]
		for i in 5:
			if m & (1 << i):
				rows.append(Ui.row([Ui.label(str(i + 1), 24, "saira-800", Ui.GOLD), _text(City.ls(facts[i]), 23)], 14))
		if m == 0:
			rows[0].modulate.a = 0.6
		L.append(Ui.col(rows, 5))
	# something to step through with keys and gamepad
	for r in L.slice(1):
		r.focus_mode = Control.FOCUS_ALL
	return L

func _options() -> Array:
	var after := func() -> void:
		set_.apply(self)
		set_.save()
		roam.city.lighten(set_.quality)
	var o: Array = Menu.options(set_, snd, after, 0.0)
	var lang := Ui.Pick.new(Txt.L("Nyelv", "Language"), ["Magyar", "English"], 0 if Txt.hu else 1)
	lang.changed.connect(func(i: int) -> void:
		snd.hit("click")
		set_.lang = "en" if i else "hu"
		after.call()
		roam.rename()
		menu("set"))
	var hard := Ui.Pick.new(Txt.t("difficulty"), ["d0", "d1", "d2", "d3"].map(Txt.t), set_.level)
	hard.changed.connect(func(i: int) -> void:
		snd.hit("move")
		set_.level = i
		set_.save())
	o[0].add_child(lang)
	o[1].add_child(hard)
	for c in o:
		Ui.wide(c)
	var say: Label = _text("", 22, Ui.GOLD)
	var copy: Button = Ui.button(Txt.L("Kód másolása", "Copy code"), func() -> void:
		DisplayServer.clipboard_set(code(T))
		snd.hit("pick")
		say.text = Txt.L("A kód a vágólapon van.", "The code is on the clipboard."))
	var paste: Button = Ui.button(Txt.L("Kód beillesztése", "Paste code"), func() -> void:
		var t: Dictionary = decode(DisplayServer.clipboard_get())
		if t.is_empty():
			snd.hit("bad")
			say.text = Txt.L("A vágólapon nincs érvényes kód.", "There is no valid code on the clipboard.")
			return
		_close()
		await _drop()
		T = t
		Hero.save(T)
		enter(T.city))
	var wipe: Button = Ui.button(Txt.L("Törlöm, és elölről kezdem", "Delete and start over") if not _wipe else Txt.L("Biztos? Minden elvész.", "Sure? Everything will be lost."), func() -> void:
		if not _wipe:
			_wipe = true
			_page()
			return
		_close()
		await _drop()
		DirAccess.remove_absolute(Hero.FILE)
		start())
	wipe.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var more: Array = [[Txt.L("Körülnézés", "Look around"), Txt.L("Egér", "Mouse"), "R"], [Txt.L("Beszéd, tovább", "Talk, next"), "E / Enter", "A"], [Txt.L("Labda vissza a lábadhoz", "Ball back to your feet"), "Q", "LB"], [Txt.L("Menü", "Menu"), "Esc", "Start"]]
	return [Ui.row(o, 18), Ui.label(Txt.t("controls"), 30, "saira-800", Ui.GOLD), Play.help(more, [425, 235, 70]), Ui.label(Txt.L("Mentés átvitele", "Move your save"), 30, "saira-800", Ui.GOLD), _text(Txt.L("A kód a teljes világjárásod. Másold ki, és egy másik gépen vagy a böngészős játékban illeszd be. A böngészős játék kódja itt is működik.", "The code is your whole tour. Copy it and paste it on another computer or in the browser game. Codes from the browser game work here too."), 22, Ui.DIM), Ui.row([copy, paste], 14), say, Ui.label(Txt.L("Új világjárás", "New tour"), 30, "saira-800", Ui.GOLD), wipe]

## the same code as in the browser game
static func code(t: Dictionary) -> String:
	return Marshalls.utf8_to_base64(JSON.stringify(t))

static func decode(s: String) -> Dictionary:
	s = s.strip_edges()
	if s.length() < 100 or s.length() > 200000 or RegEx.create_from_string("^[A-Za-z0-9+/=]+$").search(s) == null:
		return {}
	var j := JSON.new()
	if j.parse(Marshalls.base64_to_utf8(s)) != OK or not j.data is Dictionary:
		return {}
	var t: Dictionary = j.data
	if t.get("v") != 1.0 or not t.get("a") is Dictionary or not t.get("look") is Dictionary or City.info(str(t.get("city"))).is_empty():
		return {}
	var base: Dictionary = Hero.fresh({ "name": "Bence", "look": { "skin": 0.12, "hair": "short", "hairColor": "brown", "beard": 0, "female": false }, "height": 1.8, "foot": "R", "pos": "ST", "num": 10 })
	base.look.merge(t.look, true)
	base.a.merge(t.a, true)
	t = base.merged(t.merged({ "look": base.look, "a": base.a }, true), true)
	return t if Hero.W.has(t.pos) else {}

# ---------------------------------------------------------------- travel
func _is_open(c: Dictionary) -> bool:
	return T.fame >= c.fame or (true if T.seen.get(c.id) else false)

func _unlocked() -> void:
	var n: Array = City.shared().cities.filter(func(c: Dictionary) -> bool: return not T.seen.get(c.id) and _is_open(c))
	if n.size() and roam:
		roam.hud.toast(Txt.L("Új város nyílt meg", "New city unlocked"), ", ".join(n.map(func(c: Dictionary) -> String: return City.ls(c.name))), 7.0)

func travel() -> void:
	snd.hit("click")
	_close()
	roam.visible = false
	roam.hud.visible = false
	roam.process_mode = Node.PROCESS_MODE_DISABLED
	get_tree().root.disable_3d = true
	var all: Array = City.shared().cities
	var from: Dictionary = City.info(T.city)
	var sel: Dictionary = from
	for c in all:
		if _is_open(c) and not T.seen.get(c.id):
			sel = c
			break
	globe = Globe.new(all, from, _is_open)
	globe.theme = Ui.theme()
	_ui.add_child(globe)
	var top: Control = Ui.row([Ui.wide(Ui.label(Txt.L("Merre tovább?", "Where next?"), 64, "saira-800")), Ui.label(Hero.cash(T.money), 44, "saira-800", Ui.GOLD)], 20)
	top.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 60
	top.offset_right = -60
	top.offset_top = 30
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	globe.add_child(top)
	var list: Array = all.duplicate()
	list.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.lon < b.lon)
	var body: VBoxContainer = Ui.col([], 14)
	body.custom_minimum_size.x = 600
	var which := Ui.Pick.new("", list.map(func(c: Dictionary) -> String: return City.ls(c.name)), list.find(sel), 600)
	var foot: HBoxContainer = Ui.row([], 14)
	var card: PanelContainer = Ui.panel(Ui.col([which, body, foot], 18), 34, Color(Ui.PANEL, 0.95))
	card.set_anchors_and_offsets_preset(Control.PRESET_CENTER_LEFT)
	card.grow_vertical = Control.GROW_DIRECTION_BOTH
	card.offset_left = 60
	globe.add_child(card)
	var go: Button = Ui.button("", func() -> void:
		var c: Dictionary = list[which.i]
		var first: bool = not T.seen.get(c.id)
		T.money -= TICKET[c.id] if first else 0
		card.visible = false
		top.visible = false
		snd.kick(26.0)
		await globe.flight()
		enter(c.id), true)
	var show := func(c: Dictionary) -> void:
		var ok: bool = _is_open(c)
		var price: int = TICKET[c.id] if not T.seen.get(c.id) else 0
		Ui.clear(body)
		body.add_child(Ui.col([Ui.label(City.ls(c.country), 22, "archivo-500", Ui.DIM), Ui.label(City.ls(c.name), 60, "saira-800", Ui.GOLD)], -8))
		body.add_child(_text(City.ls(c.intro), 25))
		body.add_child(Ui.row([Ui.label("%d/%d %s" % [c.quests.filter(func(q: String) -> bool: return true if T.done.get(q) else false).size(), c.quests.size(), Txt.L("küldetés", "quests")], 24, "archivo-700"), Ui.label("%d/5 %s" % [Hero.bits(int(T.stickers.get(c.id, 0))), Txt.L("matrica", "stickers")], 24, "archivo-700")], 30))
		if not ok:
			body.add_child(_text(Txt.L("Ide %d hírnév kell. Most %d van.", "You need %d fame. You have %d.") % [int(c.fame), int(T.fame)], 24, Color("ff8a6d"), "archivo-700"))
		elif price > T.money:
			body.add_child(_text(Txt.L("Nincs elég pénzed a jegyre. Csinálj meg pár feladatot újra!", "You cannot afford the ticket yet. Replay a few quests!"), 24, Color("ff8a6d"), "archivo-700"))
		var here: bool = c.id == from.id
		go.text = Txt.L("Itt vagy", "You are here") if here else (Txt.L("Jegyet veszek", "Buy a ticket") + ", " + Hero.cash(price) if price else Txt.L("Indulás", "Go"))
		go.disabled = here or not ok or price > T.money
		go.focus_mode = Control.FOCUS_NONE if go.disabled else Control.FOCUS_ALL
		if go.is_inside_tree():
			which.focus_neighbor_bottom = which.get_path_to(foot.get_child(0) if go.disabled else go)
		globe.select(c)
		card.reset_size.call_deferred()
	which.changed.connect(func(i: int) -> void:
		snd.hit("move")
		show.call(list[i]))
	globe.picked.connect(func(c: Dictionary) -> void:
		snd.hit("move")
		which.i = list.find(c)
		which.queue_redraw()
		show.call(c))
	var home: Button = Ui.button(Txt.t("back"), _home)
	foot.add_child(home)
	foot.add_child(Ui.wide(Ui.gap(1)))
	foot.add_child(go)
	Menu.chain([which, home])
	go.focus_neighbor_top = go.get_path_to(which)
	go.focus_neighbor_left = go.get_path_to(home)
	home.focus_neighbor_right = home.get_path_to(go)
	show.call(sel)
	(which if go.disabled else go).grab_focus.call_deferred()

## back from the globe without a ticket
func _home() -> void:
	snd.hit("click")
	globe.queue_free()
	globe = null
	get_tree().root.disable_3d = false
	roam.process_mode = Node.PROCESS_MODE_INHERIT
	roam.visible = true
	menu()

# ---------------------------------------------------------------- professional football
func _club(id: float) -> Dictionary:
	for c in db.clubs:
		if int(c.id) == int(id):
			return c
	return db.clubs[0]

func _nation() -> Dictionary:
	for n in db.nations:
		if n.code == T.seen.get("nat", "HUN"):
			return n
	return db.nations[0]

func _strength(c: Dictionary) -> float:
	var a: Array = c.sq.map(func(i: float) -> float: return db.players[int(i)].ovr)
	a.sort()
	a = a.slice(-14)
	var s: float = 0.0
	for x in a:
		s += x
	return s / maxf(1.0, a.size())

func _wage(c: Dictionary) -> int:
	return roundi(clampf(pow(maxf(0.0, _strength(c) - 48.0), 1.7) * 1.6, 40.0, 2500.0) / 10.0) * 10

func _league(c: Dictionary) -> String:
	for l in db.leagues:
		if l.id == c.lg:
			return l.name
	return ""

func _offers() -> Array:
	var s: int = int(T.pro.season) if T.pro else 0
	var r := JSRng.new(JS.hash_(T.name) + s * 77 + 5)
	var power: Dictionary = {}
	for c in db.clubs:
		power[int(c.id)] = _strength(c)
	if s == 0:
		return JS.sort(r.shuffle(db.clubs_of("UNG1").duplicate()), func(a, b) -> float: return power[int(a.id)] - power[int(b.id)]).slice(2, 5)
	var want: float = Hero.def(T).ovr + clampf((T.fame - 120.0) / 40.0, 0.0, 6.0) + 2.0 * T.pro.titles
	var L: Array = JS.sort(r.shuffle(db.clubs.filter(func(q) -> bool: return int(q.id) != int(T.pro.club))), func(a, b) -> float: return absf(power[int(a.id)] - want) - absf(power[int(b.id)] - want)).slice(0, 16)
	var out: Array = []
	for q in L:
		if out.size() < 3 and not out.any(func(w) -> bool: return w.lg == q.lg):
			out.append(q)
	return JS.sort(out, func(a, b) -> float: return power[int(b.id)] - power[int(a.id)])

func _sign(c: Dictionary) -> void:
	var s: int = int(T.pro.season) if T.pro else 0
	var r := JSRng.new(JS.hash_(c.name) + s)
	var opp: Array = r.shuffle(db.clubs_of(c.lg).filter(func(q) -> bool: return int(q.id) != int(c.id))).slice(0, 6).map(func(q) -> int: return int(q.id))
	var p: float = _strength(c)
	T.pro = { "club": int(c.id), "season": s + 1, "i": 0, "opp": opp, "res": [], "wage": _wage(c), "need": 6.9 if p > 74.0 else (6.7 if p > 66.0 else 6.5), "titles": T.pro.titles if T.pro else 0 }
	T.shirt = "club"
	Hero.gain(T, { "fame": 5 })
	Hero.save(T)
	snd.hit("good")
	roam.redress()
	roam.refresh()
	menu("club")

func _offer(c: Dictionary, end: Control, lines: Array) -> Control:
	end.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return Ui.panel(Ui.row([Ui.Crest.new(c, 84), Ui.wide(Ui.col([Ui.label(c.name, 30, "saira-800")] + lines.map(func(s: String) -> Label: return _text(s, 21, Ui.DIM)), -1)), end], 18), 16, Color(Ui.DARK, 0.8))

func _club_page() -> Array:
	if not T.done.get("bud7"):
		return [Ui.label(Txt.L("Még nem ismernek", "Nobody knows you yet"), 34, "saira-800", Ui.GOLD), _text(Txt.L("Győzd le a Vörösingeseket Budapesten. A lelátó hátsó sorában mindig ül egy megfigyelő.", "Beat the Redshirts in Budapest. There is always a scout in the back row."), 25)]
	var L: Array = []
	if _news != "":
		L.append(_text(_news, 25, Color("7fd069"), "archivo-700"))
	var offers := func() -> void:
		for c in _offers():
			L.append(_offer(c, Ui.button(Txt.L("Aláírom", "Sign"), func() -> void: _sign(c), true), ["%s, %s" % [_league(c), c.st], "%s: %s" % [Txt.L("Meccspénz", "Match fee"), Hero.cash(_wage(c))]]))
	var p = T.pro
	if not p:
		L.append(_text(Txt.L("Három klub hívott próbajátékra. Hat meccsed van, hogy megmutasd, ki vagy.", "Three clubs want you on trial. You have six matches to show who you are."), 25))
		offers.call()
		return L + _nation_part()
	var c: Dictionary = _club(p.club)
	var avg: float = _average(p)
	L.append(_offer(c, Ui.label("", 10), ["%s, %s" % [_league(c), c.st], "%s: %s (%s %s)" % [Txt.L("Átlagod", "Your average"), Txt.dec(avg, 2) if avg > 0.0 else "–", Txt.L("elvárás", "target"), Txt.dec(p.need, 1)]]))
	var rows: Array = []
	for i in p.opp.size():
		var o: Dictionary = _club(p.opp[i])
		var r = p.res[i] if i < p.res.size() else null
		var now: bool = i == p.res.size()
		var name_: Label = Ui.label(o.name, 25, "archivo-700", Ui.GOLD if now else Ui.INK)
		name_.clip_text = true
		var won: Color = Ui.INK if r == null or r.gf == r.ga else (Color("7fd069") if r.gf > r.ga else Color("ff6a4d"))
		var num := func(s: String, w: float, k: Color) -> Label:
			var l: Label = Ui.label(s, 25, "saira-800", k, HORIZONTAL_ALIGNMENT_RIGHT)
			l.custom_minimum_size.x = w
			return l
		rows.append(Ui.row([Ui.Crest.new(o, 34), Ui.wide(name_), Ui.label(Txt.L("otthon", "home") if i % 2 == 0 else Txt.L("idegenben", "away"), 21, "archivo-500", Ui.DIM), num.call("%d–%d" % [int(r.gf), int(r.ga)] if r else "", 70, won), num.call(Txt.dec(r.mark, 1) if r else "", 60, Ui.INK)], 14))
	L.append(Ui.col(rows, 7))
	if p.res.size() >= 6:
		L.append(_text(Txt.L("A klub elégedett. Nagyobb csapatok is kérdeztek utánad.", "The club is delighted. Bigger teams have been asking about you.") if avg >= p.need else Txt.L("Kemény időszak volt. Van, aki azért még hisz benned.", "It was a hard spell. Some people still believe in you."), 25))
		offers.call()
	else:
		L.append(Ui.button("%s: %s" % [Txt.L("Irány a stadion", "To the stadium"), _club(p.opp[p.res.size()]).name], _pro_match, true))
	return L + _nation_part()

func _average(p: Dictionary) -> float:
	var s: float = 0.0
	for r in p.res:
		s += r.mark
	return s / p.res.size() if p.res.size() else 0.0

func _nation_part() -> Array:
	var n: Dictionary = _nation()
	var o: int = Hero.def(T).ovr
	var se: int = int(T.pro.season) if T.pro else 0
	var i: int = clampi(int(T.seen.get("cup", 0)), 0, 2)
	var L: Array = [Ui.gap(4), Ui.row([Ui.Crest.new(n, 50), Ui.label(Menu.title(n), 30, "saira-800", Ui.GOLD)], 14)]
	if T.champion:
		L.append(_text(Txt.L("Világbajnok vagy. A neved mostantól a tűzfalon is ott áll.", "You are a world champion. Your name is on the wall now.")))
	elif o >= 68 and T.fame >= 200 and se >= 2:
		L.append(_text([Txt.L("Behívtak a válogatottba! Negyeddöntő, elődöntő, döntő. Három meccs a világbajnoki címig.", "You got the call! Quarter-final, semi-final, final. Three matches from the world title."), Txt.L("Elődöntő következik. Két meccs a csúcsig.", "The semi-final is next. Two matches to go."), Txt.L("Döntő. Pali bácsi is felszállt a repülőre.", "The final. Even Uncle Pali has boarded a plane.")][i]))
		L.append(Ui.button([Txt.L("Negyeddöntő", "Quarter-final"), Txt.L("Elődöntő", "Semi-final"), Txt.L("Döntő", "Final")][i], _cup, true))
	else:
		L.append(_text(Txt.L("A válogatott kapitánya akkor hív, ha legalább 68-as vagy, van 200 hírneved, és a második klubodnál játszol. Most: %d, %d, %d. klub.", "The national coach calls when you are rated 68, have 200 fame and play for your second club. Now: %d, %d, club no. %d.") % [o, int(T.fame), se], 22, Ui.DIM))
	return L

## the hero takes the shirt of whoever plays that position worst
func _with_hero(tm: Dictionary) -> Dictionary:
	var me: Dictionary = Hero.def(T)
	var xi: Array = tm.xi.duplicate()
	var bench: Array = tm.bench.duplicate()
	var k: int = -1
	for p in NEAR[T.pos]:
		for i in range(1, xi.size()):
			if xi[i].pos == p and (k < 0 or xi[i].ovr < xi[k].ovr):
				k = i
		if k >= 0:
			break
	if k < 0:
		k = 10
	var out: Dictionary = xi[k]
	var free_: int = int(out.num)
	me.pos = out.pos
	if free_ != int(me.num): # two men never wear the same number
		for l in [xi, bench]:
			for i in l.size():
				if int(l[i].num) == int(me.num):
					l[i] = l[i].merged({ "num": free_ }, true)
	xi[k] = me
	bench.push_front(out.merged({ "num": 98 }, true))
	return tm.merged({ "xi": xi, "bench": bench.slice(0, 12) }, true)

func _stadium(H: Dictionary, A: Dictionary, side: int, seed_: int, ko: bool = false, tod: String = "") -> Dictionary:
	var r := JSRng.new(seed_)
	var w: String = r.pick(["clear", "clear", "cloudy", "rain"])
	var t: String = r.pick(["day", "golden", "dusk", "night", "night"])
	var o: Dictionary = Menu.event(db, set_, H, A, tod if tod != "" else t, w, seed_ % 1000000)
	o.cfg.teams[side] = _with_hero(o.cfg.teams[side])
	o.cfg.merge({ "human": side, "lockId": 1, "subs": 0, "extraTime": ko, "penalties": ko }, true)
	o.merge({ "tour": true, "looks": { 1: Hero.body(T) }, "boots": { 1: Hero.boots(T.boots).color } })
	_close()
	screen.call(o)
	for i in 3:
		await get_tree().process_frame
	await _drop()
	play = Play.new(lib, snd, o, set_)
	play.quiet = quiet
	add_child(play)
	await play.start(func(k: float) -> void: screen.call(k))
	screen.call(null)
	var res: Dictionary = await play.done
	play.queue_free()
	play = null
	return res

func _pay(r: Dictionary, side: int, wage: int, k: float) -> Dictionary:
	var me: Dictionary = { "mark": 6.0, "goals": 0, "assists": 0 }
	for p in r.players:
		if p.id == 1:
			me = p
	var won: bool = r.winner == side
	var mark: float = me.mark if me.mark > 0.0 else 6.0
	var xp: int = roundi((70.0 + maxf(0.0, mark - 6.0) * 45.0 + me.goals * 25.0 + (35.0 if won else 0.0)) * k)
	var fame: int = roundi(((4.0 if won else 1.0) + me.goals * 2.0 + (4.0 if mark >= 8.0 else 0.0)) * k)
	var up: int = Hero.gain(T, { "xp": xp, "money": wage, "fame": fame })
	T.st.goals += me.goals
	_news = "+%d XP   +%s   +%d %s" % [xp, Hero.cash(wage), fame, Txt.L("hírnév", "fame")]
	if up:
		_news += "\n" + Txt.L("%d. szint! %d fejlesztési pont vár.", "Level %d! %d skill points are waiting.") % [int(T.lvl), up * 4]
	return { "mark": mark, "goals": me.goals, "ast": me.assists }

func _pro_match() -> void:
	if _go:
		return
	_go = true
	var p: Dictionary = T.pro
	var i: int = p.res.size()
	var me: Dictionary = _club(p.club)
	var op: Dictionary = _club(p.opp[i])
	var home: bool = i % 2 == 0
	var side: int = 0 if home else 1
	var r: Dictionary = await _stadium(me if home else op, op if home else me, side, JS.hash_(me.name + op.name) + int(p.season) * 9 + i)
	_news = ""
	if r:
		var q: Dictionary = _pay(r, side, int(p.wage), 1.0 + _strength(me) / 200.0)
		p.res.append({ "gf": r.score[side], "ga": r.score[1 - side], "goals": q.goals, "ast": q.ast, "mark": q.mark, "home": home, "opp": int(op.id) })
		if p.res.size() == 6 and _average(p) >= p.need:
			p.titles += 1
		Hero.save(T)
	enter(T.city, false, "club")

func _cup() -> void:
	if _go:
		return
	_go = true
	var n: Dictionary = _nation()
	var i: int = clampi(int(T.seen.get("cup", 0)), 0, 2)
	var pool: Array = JS.sort(db.nations.filter(func(q) -> bool: return q.id != n.id), func(a, b) -> float: return _strength(b) - _strength(a))
	var h: int = JS.hash_(T.name)
	var op: Dictionary = [pool[9 + h % 5], pool[3 + h % 4], pool[h % 3]][i]
	var r: Dictionary = await _stadium(n, op, 0, JS.hash_(T.name + str(i)) + int(T.seen.get("cuptry", 0)), true, "night" if i == 2 else "")
	_news = ""
	if r:
		_pay(r, 0, 400, 2.0)
		if r.winner == 0:
			if i == 2:
				T.champion = true
				T.fame += 100
			else:
				T.seen.cup = i + 1
		else:
			T.seen.cup = 0
		T.seen.cuptry = int(T.seen.get("cuptry", 0)) + 1
		Hero.save(T)
		if T.champion:
			await enter("bud")
			_ending()
			return
	enter(T.city, false, "club")

func _ending() -> void:
	roam.busy = true
	await get_tree().create_timer(1.2).timeout
	var a: Walkers.Walker = roam.npcs.pali
	await roam.dialog(a, a.name, [Txt.L("Hazajöttél.", "You came home."), Txt.L("Láttam a döntőt. Az egész utca itt ült, a palánk előtt, egyetlen tévé körül.", "I watched the final. The whole street sat here by the fence around one television."), Txt.L("Tudod, mi a legszebb? Hogy ma délután új gyerek jött a grundra. Azt kérdezte, itt játszottál-e.", "You know the best part? A new kid came to the lot this afternoon. They asked if this is where you used to play."), Txt.L("Na, gyere. Három gólig?", "Come on, then. First to three?")])
	roam.busy = false
	roam.stage(true)
	_kind = "end"
	_sheet = ColorRect.new()
	_sheet.color = Color(0.08, 0.09, 0.1, 0.72)
	_sheet.theme = Ui.theme()
	_sheet.set_anchors_preset(Control.PRESET_FULL_RECT)
	var n: int = City.shared().cities.filter(func(c: Dictionary) -> bool: return true if T.seen.get(c.id) else false).size()
	var go: Button = Ui.button(Txt.L("Még egy meccs", "One more game"), _shut, true)
	go.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var c := CenterContainer.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	c.add_child(Ui.col([Ui.label("GRUND", 170, "saira-800", Ui.GOLD, HORIZONTAL_ALIGNMENT_CENTER), Ui.label(Txt.L("A grundtól a világig. És haza.", "From the backstreets to the world. And home again."), 40, "archivo-700", Ui.INK, HORIZONTAL_ALIGNMENT_CENTER), Ui.label("%s, %d %s, %d %s, %d %s" % [T.name, int(T.st.goals), Txt.L("gól", "goals"), int(T.st.games), Txt.L("utcai meccs", "street games"), n, Txt.L("város", "city" if n == 1 else "cities")], 28, "archivo-500", Ui.DIM, HORIZONTAL_ALIGNMENT_CENTER), Ui.gap(10), go], 18))
	_sheet.add_child(c)
	_ui.add_child(_sheet)
	go.grab_focus.call_deferred()
	snd.hit("good")
