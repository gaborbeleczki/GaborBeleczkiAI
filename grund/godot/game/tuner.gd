## Watches how smoothly a match runs. Makes the picture lighter at once when the computer cannot keep up,
## and heavier for the next match when there is plenty of room.
class_name Tuner
extends RefCounted

var set_: Settings
var node: Node
var goal: float = 60.0 ## pictures per second worth having
var changed: int = 0
var _last: int = 0
var _wait: float = 3.0 ## the first seconds after loading say little
var _t: float = 0.0
var _n: int = 0
var _late: int = 0 ## pictures that came too late: one long hiccup is not a slow computer
var _slow: int = 0
var _gaps: int = 0
var needs: float = 0.0 ## milliseconds for one picture at full speed
var _all: int = 0

func _init(s: Settings, n: Node) -> void:
	set_ = s
	node = n
	var hz: float = DisplayServer.screen_get_refresh_rate()
	goal = minf(60.0, hz if hz > 20.0 else 60.0)

## How fast could it go? For a second the pictures do not wait for the screen: a graphics chip that has
## time to spare runs slowly to save power, so what it needs while waiting says little.
func probe() -> void:
	if not set_.auto or Jobs.preparing or DisplayServer.get_name() == "headless":
		return
	var tree: SceneTree = node.get_tree()
	await tree.create_timer(1.2).timeout
	var was: DisplayServer.VSyncMode = DisplayServer.window_get_vsync_mode()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	await tree.create_timer(0.35).timeout
	var t0: int = Time.get_ticks_usec()
	var n: int = 0
	while Time.get_ticks_usec() - t0 < 700000:
		await tree.process_frame
		n += 1
	needs = (Time.get_ticks_usec() - t0) / 1000.0 / n
	DisplayServer.window_set_vsync_mode(was)
	if not is_instance_valid(node) or not set_.auto:
		return
	var up: bool = false
	while _room() and Settings.AUTO[set_.level_ + 1][0] == set_.quality: # only sharper: that can change at once
		needs *= _cost()
		set_.level_ += 1
		up = true
	if up:
		set_.pick()
		set_.picture(node)
		set_.save()

func _cost() -> float:
	return float(Settings.AUTO[set_.level_ + 1][2]) / Settings.AUTO[set_.level_][2]

## A laptop without a fan can keep up full load for three minutes, then it slows down a lot (measured on a
## MacBook Air M3 at 85 %), so Apple chips get more of a break
func _room() -> bool:
	return needs > 0.0 and set_.level_ < mini(set_.cap, Settings.AUTO.size() - 1) and needs * _cost() < 1000.0 / goal * (0.55 if Settings.plain else 0.8)

## call once per picture while the ball is moving; true when the graphics have just been made lighter
func tick() -> bool:
	var now: int = Time.get_ticks_usec()
	var dt: float = (now - _last) / 1e6
	_last = now
	if not set_.auto or Jobs.preparing:
		return false
	if _wait > 0.0:
		_wait -= minf(dt, 0.1)
		return false
	if dt > 0.2: # the computer did something else for a moment; only counts when it goes on like that
		_gaps += 1
		if _gaps < 4:
			return false
	else:
		_gaps = 0
	_t += dt
	_n += 1
	_late += 1 if dt > 1.0 / (goal * 0.86) else 0
	_all += 1
	if _t < 2.0:
		return false
	var fps: float = _n / _t
	var often: bool = _late * 2 > _n
	_t = 0.0
	_n = 0
	_late = 0
	_slow = _slow + 1 if fps < goal * 0.86 and often else 0
	if set_.level_ == 0 or _slow == 0 or _slow < 2:
		return false
	set_.level_ = maxi(0, set_.level_ - (2 if fps < goal * 0.5 else 1))
	if not set_.fresh: # a computer that is only hot from preparing gets another chance
		set_.cap = set_.level_
	set_.pick()
	set_.picture(node)
	set_.save()
	Jobs.calm(node.get_tree(), 0.0) # other graphics need other shaders
	changed += 1
	_slow = 0
	_wait = 1.5
	_all = 0
	return true

## nothing to measure while a menu is open
func rest() -> void:
	_last = Time.get_ticks_usec()

## at the end of a match: is there room for more?
func finish() -> void:
	if set_.auto and changed == 0 and _all >= 1200 and _room():
		set_.level_ += 1
		set_.pick()
		set_.save()
