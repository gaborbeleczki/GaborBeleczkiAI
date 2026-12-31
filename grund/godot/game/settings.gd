## What the player has chosen, kept between sessions in user://grund.cfg.
class_name Settings
extends RefCounted

var lang: String = "hu"
var vol: float = 0.7
var auto: bool = true ## the game picks graphics and resolution itself
var level_: int = 2 ## place in AUTO
var cap: int = 6 ## best place in AUTO that ran smoothly enough
var quality: int = 2
var scale: int = 0 ## resolution chosen by hand: 0 full, 1 = 77 %, 2 = 59 %
var full: bool = not OS.has_feature("editor")
var cam: String = "tele"
var radar: bool = true
var text: bool = true
var hints: bool = true
var home: Array = ["UNG1", 1]
var away: Array = ["UNG1", 6]
var side: int = 0
var level: int = 1
var half: int = 2
var tod: int = 3
var weather: int = 0
var ko: int = 0
## Apple chips smooth edges almost for free. Measured on an M3: 1440 lines with 4x MSAA look better
## and take less time than 1080 lines with MetalFX, which costs 8 ms for a screen that sharp
static var plain: bool = OS.get_name() == "macOS"
var warm: String = "" ## version whose graphics this computer has already prepared, and for what: s start, m match, w world tour, k street match
## Shaders were prepared since the start of the program. That heats up a laptop so much that it slows down
## for some minutes, so what the automatic graphics learn in that time is not kept
var fresh: bool = false
var _first: Array = [0, 0] ## level_ and cap at the start
const FILE: String = "user://grund.cfg"
const KEYS: Array = ["lang", "vol", "auto", "level_", "cap", "quality", "scale", "full", "cam", "radar", "text", "hints", "home", "away", "side", "level", "half", "tod", "weather", "ko", "warm"]
## quality and height of the 3D picture in pixels, from light to heavy. What is missing up to the
## size of the screen is added by upscaling: a sharp laptop screen has more pixels than anyone can see move
## Third number: milliseconds for one picture on an Apple M3, to foresee what the next step costs
const AUTO: Array = [[0, 640, 3.6], [0, 830, 4.6], [1, 830, 6.0], [1, 1080, 8.2], [1, 1260, 10.0], [2, 1260, 15.5], [3, 1440, 28.5]]

static func _version() -> String:
	return Engine.get_version_info().hash + ProjectSettings.get_setting("application/config/version") + "|"

## will this take longer, because it is the first time on this computer?
func cold(kind: String) -> bool:
	return not warm.begins_with(_version()) or not kind in warm.get_slice("|", 1)

func warmed(kind: String) -> void:
	if not cold(kind):
		return
	warm = (warm if warm.begins_with(_version()) else _version()) + kind
	fresh = true
	save()

static func open() -> Settings:
	var s := Settings.new()
	s.lang = "hu" if OS.get_locale_language() == "hu" else "en"
	# processors with built-in graphics start with lighter settings
	s.level_ = 5 if RenderingServer.get_video_adapter_type() == RenderingDevice.DEVICE_TYPE_DISCRETE_GPU else (3 if plain else 2)
	var c := ConfigFile.new()
	if c.load(FILE) == OK:
		for k in KEYS:
			s.set(k, c.get_value("game", k, s.get(k)))
		s.cap = mini(s.cap + 1, AUTO.size() - 1) # one more try with every start; only used when there is room
	s.pick()
	s._first = [s.level_, s.cap]
	return s

## automatic graphics: takes over the values of the present place
func pick() -> void:
	level_ = clampi(level_, 0, mini(cap, AUTO.size() - 1))
	if auto:
		quality = AUTO[level_][0]

func save() -> void:
	var c := ConfigFile.new()
	for k in KEYS:
		c.set_value("game", k, _first[0] if fresh and auto and k == "level_" else (_first[1] if fresh and auto and k == "cap" else get(k)))
	c.save(FILE)

func apply(n: Node) -> void:
	Txt.hu = lang == "hu"
	Sound.volume(vol)
	picture(n)
	if DisplayServer.get_name() == "headless":
		return
	var w: Window = n.get_tree().root
	if (w.mode == Window.MODE_FULLSCREEN) != full:
		w.mode = Window.MODE_FULLSCREEN if full else Window.MODE_WINDOWED
	if not full: # never larger than the screen it is on
		var room: Rect2i = DisplayServer.screen_get_usable_rect(w.current_screen)
		if room.size.x > 0 and (w.size.x > room.size.x or w.size.y > room.size.y - 40):
			var k: float = minf(room.size.x * 0.92 / 16.0, (room.size.y - 40) * 0.92 / 9.0)
			w.size = Vector2i(roundi(k * 16.0), roundi(k * 9.0))
			w.position = room.position + (room.size - w.size) / 2 + Vector2i(0, 14)

## how much of the screen height is really drawn, 1 = all of it
func share(height: int) -> float:
	if not auto:
		return [1.0, 0.77, 0.59][scale]
	var k: float = float(AUTO[level_][1]) / maxf(height, 1.0)
	return 1.0 if k > 0.92 else maxf(k, 0.4)

func upscale(w: Window, k: float) -> void:
	w.scaling_3d_scale = k
	if plain:
		w.msaa_3d = [Viewport.MSAA_2X, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][quality]
		w.screen_space_aa = Viewport.SCREEN_SPACE_AA_DISABLED
	if k >= 1.0 or plain:
		w.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR
		return
	w.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR2 if quality > 0 else Viewport.SCALING_3D_MODE_FSR
	w.msaa_3d = Viewport.MSAA_DISABLED

## the part of the graphics settings that can change while a match is running
func picture(n: Node) -> void:
	var w: Window = n.get_tree().root
	w.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][quality]
	w.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if quality == 0 else Viewport.SCREEN_SPACE_AA_DISABLED
	upscale(w, share(w.size.y))
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 4096, 8192][quality], true)
	RenderingServer.directional_soft_shadow_filter_set_quality([0, 2, 3, 4][quality])
