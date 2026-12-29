## Clubs, nations and players of the 2025/26 season (data/db.json, the same file the browser game uses).
class_name GameDb
extends RefCounted

var season: String
var nats: Array
var leagues: Array
var clubs: Array
var nations: Array
var players: Array = []

static func open(path: String = "res://data/db.json") -> GameDb:
	var d := GameDb.new()
	var j: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	d.season = j.season
	d.nats = j.nats
	d.leagues = j.leagues
	d.clubs = j.clubs
	d.nations = j.nations
	for i in j.players.size():
		var p: Array = j.players[i]
		var a: Dictionary = {}
		for k in SimP.ATTRS.size():
			a[SimP.ATTRS[k]] = p[11][k]
		var s: Array = p[12]
		d.players.append({ "idx": i, "id": p[0], "name": p[1], "short": p[2], "nat": p[3], "birth": p[4], "pos": "AM" if p[5] == "SS" else p[5], "foot": p[6], "height": p[7] / 100.0, "ovr": p[9], "a": a, "real": { "apps": s[0], "goals": s[1], "assists": s[2] }, "look": { "skin": p[13][0], "hair": p[13][1], "hairColor": p[13][2], "beard": p[13][3] }, "num": p[14] })
	return d

func clubs_of(league: String) -> Array:
	return clubs.filter(func(c): return c.lg == league)

static func toDef(p: Dictionary, o: Dictionary = {}) -> Dictionary:
	var d: Dictionary = { "id": p.id, "name": p.name, "short": p.short, "num": p.num, "pos": p.pos, "foot": p.foot, "height": p.height, "ovr": p.ovr, "a": p.a, "look": p.look, "fit": null, "morale": null }
	d.merge(o, true)
	return d
