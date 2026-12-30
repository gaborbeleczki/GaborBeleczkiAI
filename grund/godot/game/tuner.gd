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
var _gpu: float = 0.0
var _all: int = 0
var _rid: RID

func _init(s: Settings, n: Node) -> void:
	set_ = s
	node = n
	var hz: float = DisplayServer.screen_get_refresh_rate()
	goal = minf(60.0, hz if hz > 20.0 else 60.0)
	_rid = n.get_viewport().get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(_rid, true)

## call once per picture while the ball is moving; true when the graphics have just been made lighter
func tick() -> bool:
	var now: int = Time.get_ticks_usec()
	var dt: float = (now - _last) / 1e6
	_last = now
	if not set_.auto:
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
	_gpu += RenderingServer.viewport_get_measured_render_time_gpu(_rid)
	_all += 1
	if _t < 2.0:
		return false
	var fps: float = _n / _t
	var often: bool = _late * 2 > _n
	_t = 0.0
	_n = 0
	_late = 0
	_slow = _slow + 1 if fps < goal * 0.86 and often else 0
	if set_.level_ == 0 or _slow == 0 or not (_slow >= 2 or fps < goal * 0.5):
		return false
	set_.level_ = maxi(0, set_.level_ - (2 if fps < goal * 0.5 else 1))
	set_.cap = set_.level_
	set_.pick()
	set_.picture(node)
	set_.save()
	changed += 1
	_slow = 0
	_wait = 1.5
	_gpu = 0.0
	_all = 0
	return true

## nothing to measure while a menu is open
func rest() -> void:
	_last = Time.get_ticks_usec()

## at the end of a match: is there room for more?
func finish() -> void:
	RenderingServer.viewport_set_measure_render_time(_rid, false)
	if not set_.auto or changed or _all < 1200 or set_.level_ >= mini(set_.cap, Settings.AUTO.size() - 1):
		return
	var ms: float = _gpu / _all
	var next: float = ms * Settings.AUTO[set_.level_ + 1][2] / Settings.AUTO[set_.level_][2]
	if ms > 0.05 and next < 1000.0 / goal * 0.8:
		set_.level_ += 1
		set_.pick()
		set_.save()
