## Every sound is worked out when the game starts: no recordings needed.
class_name Sound
extends Node

const SR: int = 22050
var _play: Dictionary = {}
var _crowd: Array[AudioStreamPlayer] = []
var _gain: Array[float] = [0.0, 0.0, 0.0]
var _swell: float = 0.0
var _lvl: float = 0.0
var _clap_t: float = 4.0
var _clap_n: int = 0
var _t: float = 0.0
var _r := RandomNumberGenerator.new()
var _noise := PackedFloat32Array()
var _air: AudioStreamPlayer
var _air_t: float = 4.0
var _air_kind: String = ""

## may run in a thread: fills all samples
func make() -> Dictionary:
	_r.seed = 5
	var p: float = 0.0
	_noise.resize(SR * 3)
	for i in _noise.size():
		var w: float = _r.randf() * 2.0 - 1.0
		p = p * 0.86 + w * 0.14
		_noise[i] = p * 2.2 + w * 0.25
	var s: Dictionary = {}
	s.kick = _mix(0.2, [_tone(200, 52, 0.5, 0.15), _burst(2700, 0.8, 0.35, 0.045)])
	s.touch = _mix(0.08, [_tone(170, 80, 0.09, 0.05), _burst(900, 1.0, 0.05, 0.03)])
	s.bounce = _mix(0.12, [_tone(130, 60, 0.24, 0.09), _burst(500, 0.8, 0.1, 0.05)])
	s.net = _mix(0.5, [_burst(3600, 0.5, 0.42, 0.4), _burst(900, 0.7, 0.2, 0.3)])
	s.post = _mix(0.62, [_tone(620, 617, 0.3, 0.55), _tone(1480, 1472, 0.18, 0.55), _tone(2710, 2697, 0.1, 0.5), _tone(4190, 4169, 0.05, 0.4), _burst(2000, 1.0, 0.3, 0.04)])
	s.body = _mix(0.16, [_tone(95, 55, 0.4, 0.14), _burst(300, 0.8, 0.3, 0.1)])
	s.tackle = _mix(0.2, [_burst(420, 0.8, 0.4, 0.12), _burst(2400, 0.7, 0.09, 0.16)])
	s.clap = _mix(0.12, [_burst(1150, 0.9, 0.6, 0.05), _burst(1600, 0.9, 0.6, 0.05, 0.02), _burst(1350, 0.9, 0.6, 0.05, 0.035), _burst(1850, 0.9, 0.5, 0.05, 0.05)])
	s.click = _mix(0.06, [_tone(900, 640, 0.08, 0.05)])
	s.move = _mix(0.04, [_tone(520, 480, 0.04, 0.03)])
	s.whistle = _whistle(0.36)
	s.whistle2 = _whistle(0.26, 2, 0.26)
	s.whistle_long = _whistle(0.95)
	s.whistle_end = _whistle(0.26, 3, 0.95)
	s.ooh = _ooh()
	s.wall = _mix(0.16, [_tone(95, 55, 0.5, 0.13), _burst(300, 0.8, 0.35, 0.08)])
	s.glass = _mix(0.9, [_burst(5200, 0.7, 0.5, 0.35), _tone(3100, 3060, 0.12, 0.4), _shift(_tone(4300, 4260, 0.1, 0.35), 0.07), _shift(_tone(2600, 2570, 0.1, 0.45), 0.13), _shift(_burst(6400, 0.9, 0.3, 0.4), 0.1)])
	s.good = _tune([[523, 0.0], [659, 0.09], [784, 0.18], [1046, 0.27]], 0.42, 0.2)
	s.bad = _mix(0.6, [_tone(240, 150, 0.24, 0.3), _shift(_tone(180, 110, 0.24, 0.35), 0.18)])
	s.pick = _mix(0.24, [_tone(780, 1240, 0.16, 0.1), _shift(_tone(1240, 1660, 0.14, 0.14), 0.07)])
	s.coin = _tune([[1320, 0.0], [1760, 0.07]], 0.3, 0.13)
	s.tram = _mix(1.3, [_tone(1180, 1174, 0.16, 0.6), _tone(2950, 2930, 0.07, 0.4), _shift(_tone(1180, 1174, 0.14, 0.7), 0.28), _shift(_tone(2950, 2930, 0.06, 0.4), 0.28)])
	s.bird = _mix(0.7, [_tone(3400, 4300, 0.07, 0.09), _shift(_tone(4200, 3500, 0.07, 0.1), 0.14), _shift(_tone(3500, 4400, 0.07, 0.09), 0.3), _shift(_tone(4300, 3700, 0.05, 0.12), 0.44)])
	s.air_city = _bed(170, 0.4)
	s.air_sea = _bed(900, 0.35)
	s.crowd0 = _bed(330, 0.5)
	s.crowd1 = _bed(760, 0.7)
	s.crowd2 = _bed(1500, 0.6)
	return s

func use(s: Dictionary) -> void:
	for k: String in s:
		var a := AudioStreamPlayer.new()
		a.stream = s[k]
		a.max_polyphony = 5
		add_child(a)
		if k.begins_with("air_"):
			a.volume_db = -80.0
			_play[k] = a
		elif k.begins_with("crowd"):
			a.volume_db = -80.0
			_crowd.append(a)
		else:
			_play[k] = a

static func _wav(d: PackedFloat32Array, loop: bool = false) -> AudioStreamWAV:
	var b := PackedByteArray()
	b.resize(d.size() * 2)
	for i in d.size():
		b.encode_s16(i * 2, int(clampf(d[i], -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = SR
	w.data = b
	if loop:
		w.loop_mode = AudioStreamWAV.LOOP_FORWARD
		w.loop_end = d.size()
	return w

static func _mix(sec: float, parts: Array) -> AudioStreamWAV:
	var o := PackedFloat32Array()
	o.resize(int(sec * SR))
	for p: PackedFloat32Array in parts:
		for i in mini(o.size(), p.size()):
			o[i] += p[i]
	return _wav(o)

static func _tone(f0: float, f1: float, g: float, dur: float) -> PackedFloat32Array:
	var o := PackedFloat32Array()
	var n: int = int(dur * SR)
	o.resize(n)
	var ph: float = 0.0
	for i in n:
		var k: float = float(i) / n
		ph += TAU * f0 * pow(f1 / f0, k) / SR
		o[i] = sin(ph) * g * pow(0.001, k)
	return o

static func _shift(p: PackedFloat32Array, sec: float) -> PackedFloat32Array:
	var o := PackedFloat32Array()
	o.resize(int(sec * SR))
	o.append_array(p)
	return o

## soft notes one after the other: [pitch, start]
static func _tune(notes: Array, dur: float, g: float) -> AudioStreamWAV:
	var parts: Array = []
	for n in notes:
		var p: PackedFloat32Array = _tone(n[0], n[0], g, dur)
		for i in p.size():
			p[i] += asin(clampf(p[i] / g, -1.0, 1.0)) * g * 0.12
		parts.append(_shift(p, n[1]))
	return _mix(notes[-1][1] + dur, parts)

## band-pass filtered noise
func _band(f: float, q_: float, n: int, from: int = 0) -> PackedFloat32Array:
	var w: float = TAU * f / SR
	var al: float = sin(w) / (2.0 * q_)
	var a0: float = 1.0 + al
	var b0: float = al / a0
	var a1: float = -2.0 * cos(w) / a0
	var a2: float = (1.0 - al) / a0
	var x1: float = 0.0
	var x2: float = 0.0
	var y1: float = 0.0
	var y2: float = 0.0
	var o := PackedFloat32Array()
	o.resize(n)
	var m: int = _noise.size()
	for i in n:
		var x: float = _noise[(i + from) % m]
		var y: float = b0 * (x - x2) - a1 * y1 - a2 * y2
		x2 = x1
		x1 = x
		y2 = y1
		y1 = y
		o[i] = y
	return o

func _burst(f: float, q_: float, g: float, dur: float, at: float = 0.0) -> PackedFloat32Array:
	var n: int = int(dur * SR)
	var a: int = int(at * SR)
	var b: PackedFloat32Array = _band(f, q_, n, _r.randi() % SR)
	var o := PackedFloat32Array()
	o.resize(n + a)
	for i in n:
		o[a + i] = b[i] * g * pow(0.001, float(i) / n) * minf(1.0, i / 40.0)
	return o

func _whistle(d: float, n: int = 1, last: float = 0.0) -> AudioStreamWAV:
	var o := PackedFloat32Array()
	for k in n:
		var dur: float = last if k == n - 1 and last > 0.0 else d
		var c: int = int(dur * SR)
		var ph: Array = [0.0, 0.0]
		for i in c:
			var t: float = float(i) / SR
			var tr: float = 70.0 if fmod(t * 38.0, 1.0) < 0.5 else -70.0 # the pea
			var y: float = 0.0
			for j in 2:
				ph[j] += TAU * ([2180.0, 2790.0][j] + tr) / SR
				y += asin(sin(ph[j])) * 0.08
			o.append((y + _noise[i % _noise.size()] * 0.02) * minf(1.0, minf(t / 0.02, (dur - t) / 0.05)))
		for i in int(0.13 * SR):
			o.append(0.0)
	return _wav(o)

## a stand full of people breathing in: the near miss
func _ooh() -> AudioStreamWAV:
	var n: int = int(1.3 * SR)
	var o := PackedFloat32Array()
	o.resize(n)
	for f in [240.0, 300.0, 360.0, 720.0, 1040.0]:
		var b: PackedFloat32Array = _band(f, 9.0, n, int(f * 13.0))
		for i in n:
			var t: float = float(i) / n
			o[i] += b[i] * 1.1 * smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.35, t)
	return _wav(o)

func _bed(f: float, q_: float) -> AudioStreamWAV:
	var n: int = SR * 3
	var over: int = SR / 2
	var b: PackedFloat32Array = _band(f, q_, n + over)
	for i in over: # blend the end into the beginning so the loop has no seam
		var k: float = float(i) / over
		b[i] = b[i] * sqrt(k) + b[n + i] * sqrt(1.0 - k)
	b.resize(n)
	return _wav(b, true)

# ---------------------------------------------------------------- playing
func hit(name: String, vol: float = 1.0, pitch: float = 1.0) -> void:
	var a: AudioStreamPlayer = _play.get(name)
	if a:
		a.volume_db = linear_to_db(clampf(vol, 0.001, 1.5))
		a.pitch_scale = pitch * _r.randf_range(0.96, 1.04)
		a.play()

func kick(v: float) -> void:
	var k: float = clampf(v / 28.0, 0.12, 1.0)
	hit("kick", k, 0.85 + 0.3 * k)

func crowd_on(size: float) -> void:
	_lvl = clampf(0.25 + log(maxf(100.0, size)) / log(10.0) * 0.15, 0.3, 1.0) if size > 50.0 else 0.2 # a few people at the fence
	_swell = 0.0
	for a in _crowd:
		a.play(_r.randf() * 2.0)

## the town around the player: traffic or the sea, now and then a bird or a tram bell
func air_on(kind: String) -> void:
	air_off()
	_air_kind = kind
	_air = _play.get("air_" + kind, _play.get("air_city"))
	_air.play(_r.randf() * 2.0)

func air_off() -> void:
	if _air:
		_air.stop()
	_air = null

func air(dt: float) -> void:
	if _air == null:
		return
	_t += dt
	var sea: bool = _air_kind == "sea"
	_air.volume_db = linear_to_db(0.10 + 0.07 * sin(_t * 0.55) * sin(_t * 0.17 + 1.0) if sea else 0.22 + 0.05 * sin(_t * 0.31))
	_air_t -= dt
	if _air_t < 0.0:
		_air_t = 6.0 + _r.randf() * 12.0
		hit("tram" if not sea and _r.randf() < 0.35 else "bird", 0.10 + _r.randf() * 0.14, _r.randf_range(0.9, 1.15))

func crowd_off() -> void:
	_lvl = 0.0

func roar(k: float = 1.0) -> void:
	_swell = maxf(_swell, 1.35 * k)

func ooh() -> void:
	_swell = maxf(_swell, 0.55)
	hit("ooh", 0.8 * _lvl)

func crowd(dt: float, ex: float) -> void:
	_t += dt
	_swell = maxf(0.0, _swell - dt * 0.22)
	var e: float = clampf(ex * 0.75 + _swell, 0.0, 1.4)
	var w: float = 0.85 + 0.15 * sin(_t * 0.7) * sin(_t * 0.23 + 1.0)
	var g: Array = [(0.16 + 0.24 * e) * _lvl * w, (0.04 + 0.4 * e * e) * _lvl, (0.01 + 0.2 * e * e * e) * _lvl]
	for i in _crowd.size():
		_gain[i] += (g[i] - _gain[i]) * minf(1.0, dt * [4.0, 6.0, 8.0][i])
		_crowd[i].volume_db = linear_to_db(maxf(0.0001, _gain[i] * 1.6))
		if i == 1:
			_crowd[i].pitch_scale = 0.9 + 0.35 * e
	_clap_t -= dt
	if _clap_t <= 0.0 and _lvl > 0.0:
		if _clap_n > 0: # clap, clap, clap-clap-clap
			_clap_n -= 1
			hit("clap", 0.7 * _lvl)
			_clap_t = [0.84, 0.21, 0.21, 0.42, 0.42][_clap_n % 5]
		else:
			_clap_t = 7.0 + _r.randf() * 16.0
			_clap_n = 20 if _r.randf() < 0.6 else 0

static func volume(v: float) -> void:
	AudioServer.set_bus_volume_db(0, linear_to_db(maxf(0.0001, v)))
	AudioServer.set_bus_mute(0, v < 0.005)
