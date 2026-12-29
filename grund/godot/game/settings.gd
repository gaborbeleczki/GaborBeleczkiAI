## What the player has chosen, kept between sessions in user://grund.cfg.
class_name Settings
extends RefCounted

var lang: String = "hu"
var vol: float = 0.7
var quality: int = 2
var scale: int = 0 ## render resolution: 0 full, 1 = 77 %, 2 = 59 % (sharpened by FSR 2)
var full: bool = false
var cam: String = "tele"
var radar: bool = true
var text: bool = true
var home: Array = ["UNG1", 0]
var away: Array = ["GB1", 0]
var side: int = 0
var level: int = 1
var half: int = 2
var tod: int = 3
var weather: int = 0
var ko: int = 0
var seen: bool = false
const FILE: String = "user://grund.cfg"
const KEYS: Array = ["lang", "vol", "quality", "scale", "full", "cam", "radar", "text", "home", "away", "side", "level", "half", "tod", "weather", "ko", "seen"]

static func open() -> Settings:
	var s := Settings.new()
	s.lang = "hu" if OS.get_locale_language() == "hu" else "en"
	# processors with built-in graphics start with lighter settings
	s.quality = 2 if RenderingServer.get_video_adapter_type() == RenderingDevice.DEVICE_TYPE_DISCRETE_GPU else 1
	var c := ConfigFile.new()
	if c.load(FILE) == OK:
		for k in KEYS:
			s.set(k, c.get_value("game", k, s.get(k)))
	return s

func save() -> void:
	var c := ConfigFile.new()
	for k in KEYS:
		c.set_value("game", k, get(k))
	c.save(FILE)

func apply(n: Node) -> void:
	Txt.hu = lang == "hu"
	Sound.volume(vol)
	var w: Window = n.get_tree().root
	w.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][quality]
	w.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if quality == 0 else Viewport.SCREEN_SPACE_AA_DISABLED
	w.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR if scale == 0 else Viewport.SCALING_3D_MODE_FSR2
	w.scaling_3d_scale = [1.0, 0.77, 0.59][scale]
	if scale > 0:
		w.msaa_3d = Viewport.MSAA_DISABLED
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 4096, 8192][quality], true)
	RenderingServer.directional_soft_shadow_filter_set_quality([0, 2, 3, 4][quality])
	if DisplayServer.get_name() != "headless":
		var now: bool = w.mode == Window.MODE_FULLSCREEN
		if now != full:
			w.mode = Window.MODE_FULLSCREEN if full else Window.MODE_WINDOWED
