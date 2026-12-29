## Seeded random numbers (sfc32), bit for bit the same as in the browser game: a seed gives the same match there and here.
class_name JSRng
extends RefCounted

const M: int = 0xffffffff
var _a: int
var _b: int = 0x9e3779b9
var _c: int = 0x243f6a88
var _d: int = 1

func _init(seed_: int) -> void:
	_a = seed_ & M
	for i in 12:
		next()

func next() -> float:
	var t: int = (_a + _b + _d) & M
	_d = (_d + 1) & M
	_a = _b ^ (_b >> 9)
	_b = (_c + (_c << 3)) & M
	_c = ((_c << 21) & M) | (_c >> 11)
	_c = (_c + t) & M
	return t / 4294967296.0

func range_(a: float, b: float) -> float:
	return a + (b - a) * next()

func int_(n: int) -> int:
	return int(next() * n)

func chance(p: float) -> bool:
	return next() < p

func pick(a: Array):
	return a[int(next() * a.size())]

## normal distribution, mean 0, sd 1
func gauss() -> float:
	var u: float = 0.0
	while u == 0.0:
		u = next()
	return sqrt(-2.0 * log(u)) * cos(TAU * next())

func shuffle(a: Array) -> Array:
	for i in range(a.size() - 1, 0, -1):
		var j: int = int(next() * (i + 1))
		var t = a[i]
		a[i] = a[j]
		a[j] = t
	return a
