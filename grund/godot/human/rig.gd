## The 21 bones everybody shares. Arrays are laid out parent before child.
class_name Rig
extends RefCounted

const NB: int = 21
const HIPS: int = 0
const SPINE: int = 1
const CHEST: int = 2
const NECK: int = 3
const HEAD: int = 4
const L_ARM: int = 6
const L_THIGH: int = 9
const L_FOOT: int = 11
const L_TOE: int = 12
const R_ARM: int = 14
const R_THIGH: int = 17
const R_FOOT: int = 19
const R_TOE: int = 20

var bones: Array = []
var parents := PackedInt32Array()
var joints := PackedVector3Array()
## last bone + 1 of the subtree under each bone
var ends := PackedInt32Array()

func _init(head: Dictionary) -> void:
	bones = head.bones
	for p in head.parents:
		parents.append(int(p))
	for j in head.joints:
		joints.append(Vector3(j[0], j[1], j[2]))
	for i in NB:
		var e: int = i + 1
		while e < NB and _under(e, i):
			e += 1
		ends.append(e)

func _under(b: int, a: int) -> bool:
	while b > a:
		b = parents[b]
	return b == a

## forward kinematics, positions only
func positions(q: Array[Quaternion], at: int, root: Vector3) -> PackedVector3Array:
	var P := PackedVector3Array()
	P.resize(NB)
	var G: Array[Quaternion] = []
	G.resize(NB)
	G[0] = q[at]
	P[0] = root
	for i in range(1, NB):
		var p: int = parents[i]
		G[i] = G[p] * q[at + i]
		P[i] = P[p] + G[p] * (joints[i] - joints[p])
	return P
