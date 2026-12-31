## Keyboard and gamepad merged into one state.
class_name Controls
extends RefCounted

const KEYS: Dictionary = { KEY_J: "pass", KEY_SPACE: "pass", KEY_K: "shoot", KEY_L: "lob", KEY_I: "through", KEY_SHIFT: "sprint", KEY_Q: "sw", KEY_O: "skill", KEY_U: "close", KEY_P: "press", KEY_Z: "pass", KEY_X: "shoot", KEY_C: "lob", KEY_V: "through", KEY_CTRL: "close", KEY_E: "act", KEY_ENTER: "act", KEY_KP_ENTER: "act" }
const PAD: Dictionary = { JOY_BUTTON_A: "pass", JOY_BUTTON_B: "shoot", JOY_BUTTON_X: "lob", JOY_BUTTON_Y: "through", JOY_BUTTON_LEFT_SHOULDER: "sw", JOY_BUTTON_RIGHT_SHOULDER: "skill", JOY_BUTTON_LEFT_STICK: "press" }

var down: Dictionary = {}
var prev: Dictionary = {}
var ix: float = 0.0
var iy: float = 0.0
var lx: float = 0.0 ## right stick: looking around
var ly: float = 0.0
var pad: bool = false ## the gamepad was used last

func poll() -> void:
	prev = down
	down = {}
	lx = 0.0
	ly = 0.0
	var x: float = 0.0
	var y: float = 0.0
	for k in KEYS:
		if Input.is_physical_key_pressed(k):
			down[KEYS[k]] = true
			pad = false
	var on := func(a: Key, b: Key) -> float: return 1.0 if Input.is_physical_key_pressed(a) or Input.is_physical_key_pressed(b) else 0.0
	x = on.call(KEY_D, KEY_RIGHT) - on.call(KEY_A, KEY_LEFT)
	y = on.call(KEY_W, KEY_UP) - on.call(KEY_S, KEY_DOWN)
	if x != 0.0 or y != 0.0:
		pad = false
		var l: float = sqrt(x * x + y * y)
		x /= l
		y /= l
	for d in Input.get_connected_joypads():
		var ax: float = Input.get_joy_axis(d, JOY_AXIS_LEFT_X)
		var ay: float = -Input.get_joy_axis(d, JOY_AXIS_LEFT_Y)
		var m: float = sqrt(ax * ax + ay * ay)
		if m > 0.18:
			var s: float = minf(1.0, (m - 0.18) / 0.74) / m
			x = ax * s
			y = ay * s
			pad = true
		for b in PAD:
			if Input.is_joy_button_pressed(d, b):
				down[PAD[b]] = true
				pad = true
				if b == JOY_BUTTON_A:
					down["act"] = true
		var rx: float = Input.get_joy_axis(d, JOY_AXIS_RIGHT_X)
		var ry: float = Input.get_joy_axis(d, JOY_AXIS_RIGHT_Y)
		var rl: float = sqrt(rx * rx + ry * ry)
		if rl > 0.2:
			var s: float = minf(1.0, (rl - 0.2) / 0.75) / rl
			lx = rx * s
			ly = ry * s
			pad = true
		if Input.get_joy_axis(d, JOY_AXIS_TRIGGER_RIGHT) > 0.35:
			down["sprint"] = true
			pad = true
		if Input.get_joy_axis(d, JOY_AXIS_TRIGGER_LEFT) > 0.35:
			down["close"] = true
			pad = true
		for c in [[JOY_BUTTON_DPAD_UP, 0, 1], [JOY_BUTTON_DPAD_DOWN, 0, -1], [JOY_BUTTON_DPAD_LEFT, -1, 0], [JOY_BUTTON_DPAD_RIGHT, 1, 0]]:
			if Input.is_joy_button_pressed(d, c[0]):
				x = c[1]
				y = c[2]
	ix = x
	iy = y

func edge(b: String) -> bool:
	return down.has(b) and not prev.has(b)

## turn the stick by the heading of the camera and fill in what the match wants to know
func to_match(yaw: float, out: Dictionary) -> void:
	var fx: float = sin(yaw)
	var fz: float = cos(yaw)
	out.mx = -fz * ix + fx * iy
	out.mz = fx * ix + fz * iy
	for b in ["sprint", "close", "pass", "shoot", "lob", "through", "sw", "skill", "press"]:
		out[b] = down.has(b)
	out.tackle = false
	out.slide = false

func rumble(strong: float, sec: float) -> void:
	if pad:
		for d in Input.get_connected_joypads():
			Input.start_joy_vibration(d, strong * 0.6, strong, sec)

const HELP: Array = [["a_move", "W A S D / ← ↑ ↓ →", "L"], ["a_sprint", "Shift", "RT"], ["a_pass", "J / Space", "A"], ["a_shoot", "K", "B"], ["a_lob", "L", "X"], ["a_through", "I", "Y"], ["a_skill", "O", "RB"], ["a_close", "U / Ctrl", "LT"], ["a_tackle", "K", "B"], ["a_slide", "L", "X"], ["a_switch", "Q", "LB"], ["a_press", "J", "A"], ["a_pause", "Esc", "Start"]]
