# made by godot/tools/ts2gd.mjs from src/sim/types.ts -- change it there, then run the tool again
class_name SimP
extends RefCounted

var i: float
var team: int
var def
var slot: float
var gk: bool
var x: float = 0
var z: float = 0
var y: float = 0
var vx: float = 0
var vz: float = 0
var h: float = 0
var ax: float = 0
var az: float = 0
var tx: float = 0
var tz: float = 0
var tv: float = 0.6
var face
var st: float = 1
var act
var cool: float = 0
var stun: float = 0
var think: float = 0
var run
var mark: SimP
var yellow: float = 0
var off: bool = false
var vmax: float = 8
var s = pstat()
var hold: float = 0
var press: float = 9
var it: float = 9
var ix: float = 0
var iz: float = 0
var iy: float = 0
var nextTouch: float = 0
var sprint: bool = false
var ux: float = 0
var uz: float = 0
var rem: float = 99
var want: float = 0
var wob: float = 0
var net: bool = false
var stick
var manual: bool = false
var pend
var wall: bool = false
var hist
var limbs
var jx: float = 0
var jz: float = 0
var guess
var guessT
var speed: float:
	get:
		return sqrt((vx * vx) + (vz * vz))

func _init(i_: float, team_: int, def_, slot_: float) -> void:
	i = i_
	team = team_
	def = def_
	slot = slot_
	gk = slot_ == 0
	var _t1 = def_.get("fit")
	st = (_t1 if _t1 != null else 1)
	tune()

func tune() -> void:
	vmax = (6.75 + (3 * (float(def.a.pac) / 100))) * (0.88 + (0.12 * minf(1, st * 1.25)))

func a(k: String) -> float:
	return (float(def.a[k]) / 100) * (0.9 + (0.1 * minf(1, st * 1.4)))

# ---- module
static var ATTRS: Array = ["pac", "acc", "fin", "pow", "pas", "lng", "dri", "ctl", "tac", "mrk", "hea", "str", "sta", "agg", "cur", "ref", "han", "pos"]

static func defaultTactics(formation: String = "4-3-3"):
	return { "formation": formation, "mentality": 0, "press": 0.5, "line": 0.5, "width": 0.5, "tempo": 0.5 }
static var FULL_PITCH = { "L": 105, "W": 68, "goalHalfW": 3.66, "goalH": 2.44, "goalDepth": 2, "walls": false, "box": 1 }

static func pstat():
	return { "goals": 0, "assists": 0, "shots": 0, "onT": 0, "xg": 0, "pass": 0, "passOk": 0, "tackles": 0, "inter": 0, "saves": 0, "fouls": 0, "dist": 0, "touches": 0, "keyPass": 0, "dribbles": 0 }

static func emptyInput():
	return { "mx": 0, "mz": 0, "sprint": false, "close": false, "pass": false, "shoot": false, "lob": false, "through": false, "tackle": false, "slide": false, "sw": false, "skill": false, "press": false }
