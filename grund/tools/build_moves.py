"""Movement library for motion matching: free running, stopping, cutting, shuffling and backpedalling from the CMU database.
Every frame knows where the body is going, so the game can look up the moment that fits what a player is about to do.
usage: python build_moves.py <cmu-mocap/data> <human.bin> <out dir>"""
import sys, json, gzip; from pathlib import Path; from concurrent.futures import ProcessPoolExecutor; sys.path.insert(0, str(Path(__file__).parent))
from bvhlib import *; from gait import astride, closed, springy, Stride, take as run, tracks, untip
TIP = {'141_31': (.045, 9), '141_33': (.045, 9), '143_39': (.05, 7), '143_40': (.06, 7)}  # walked upright: a footballer is on his toes
D, R, OUT = Path(sys.argv[1]), Rig(sys.argv[2]), Path(sys.argv[3]); FPS, SUB = 30, 4; ix, J = R.ix, R.J
# name, first and last second (None = to the end), kind: '' free movement, 'low' = the crouched defending stance
SEGS = [(n, a, b, k) for n, a, b, k in [
    # (cut where the performer shields the face with both arms)
    # fast, from standing and to a stop (the real sprint is grown in gait.py)
    ('139_10', .9, 4.7, ''), ('139_12', .4, 6.9, ''), ('139_13', .5, None, ''), ('143_04', 1.1, None, ''),
    ('127_08', .1, None, ''), ('127_07', .1, None, ''), ('102_10', .1, None, ''), ('104_48', .1, None, ''),
    # starts and stops
    ('104_54', .5, None, ''), ('104_53', .7, None, ''), ('127_03', 1., None, ''), ('127_04', 1.2, None, ''), ('102_30', 0, None, ''), ('104_08', .5, None, ''), ('104_56', .1, 2.3, ''), ('104_57', .1, 2.2, ''), ('104_09', .1, 2.6, ''), ('16_08', .1, None, ''), ('16_57', .1, None, ''),
    ('127_05', 1., None, ''), ('127_17', .1, None, ''), ('127_18', .1, None, ''), ('127_19', 1.4, None, ''), ('127_20', .1, None, ''), ('128_05', .1, None, ''), ('128_06', .1, None, ''), ('128_07', .1, None, ''),
    # curves and corners
    ('16_37', .1, None, ''), ('16_39', .1, None, ''), ('16_41', .1, None, ''), ('16_43', .1, None, ''), ('16_48', .1, None, ''), ('16_50', .1, None, ''), ('16_51', .1, None, ''), ('16_53', .1, None, ''), ('127_09', .1, None, ''), ('127_11', .1, None, ''), ('127_13', .1, None, ''), ('127_15', .1, None, ''), ('127_16', .1, None, ''), ('128_02', .1, None, ''),
    # sideways, backwards and jockeying
    ('102_22', .3, None, 'low'), ('102_23', .2, None, 'low'), ('102_24', 0, None, 'low'), ('102_25', .1, None, 'low'), ('102_26', .1, None, 'low'), ('102_27', .1, None, 'low'), ('102_28', 0, None, 'low'),
    ('141_31', 0, None, ''), ('143_39', .3, None, ''), ('141_33', .3, 8., ''), ('143_40', .3, 7.7, ''),
    # walking: starts, stops, corners, on the spot
    ('09_12', .1, 6.6, ''), ('104_25', 15.7, 17.9, ''), ('16_17', .1, None, ''), ('16_19', .1, None, ''), ('16_11', .1, None, ''), ('16_13', .1, None, ''), ('16_33', .1, None, ''), ('69_13', .3, 9., ''), ('69_24', .2, None, ''), ('69_20', .2, None, ''), ('69_39', .3, 6., '')]]
def gauss(x, s):  # smoothing that carries straight on past the ends
    n = int(3 * s); k = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2); k /= k.sum(); x = np.asarray(x, float); a = 2 * x[0] - x[n:0:-1] if len(x) > n else np.full(n, x[0]); b = 2 * x[-1] - x[-2:-n - 2:-1] if len(x) > n else np.full(n, x[-1]); return np.convolve(np.concatenate([a, x, b]), k, 'valid')
def one(seg):
    n, a, b, kind = seg; p = D / f'{int(n.split("_")[0]):03d}' / f'{n}.bvh'
    if not p.exists(): return seg, None
    hi = FPS * SUB; k_ = n.split('_')[0]; L, r = R.retarget(load(p), hi, PERF.get(n, PERF.get(k_, PERF['*']))); L, r = untip(R, L, r, *TIP[n]) if n in TIP else (L, r); L = astride(R, L, r, fps=hi); T = len(L); G, P = R.fk(L, r)
    # the ground track: hips without their sway, and the way hips and chest face on average
    y = np.unwrap(np.unwrap(heading(G[:, 0])) * .5 + .5 * np.unwrap(heading(G[:, ix['chest']]) - heading(G[:, 0])) + .5 * np.unwrap(heading(G[:, 0]))); yaw = gauss(y, .13 * hi); pos = np.stack([gauss(r[:, 0], .15 * hi), gauss(r[:, 2], .15 * hi)], 1)
    con = []; floor = []; sp = np.hypot(np.gradient(pos[:, 0]), np.gradient(pos[:, 1])) * hi
    for s in 'LR':  # a foot carries when it is slow for the pace and near its own lowest level (every take has a slightly different floor)
        q = P[:, ix['toe' + s]]; v = np.hypot(np.gradient(gauss(q[:, 0], 1.5)), np.gradient(gauss(q[:, 2], 1.5))) * hi; h = gauss(q[:, 1], 1.5); slow = v <= np.percentile(v, 35); fl = np.percentile(h[slow], 12); floor.append(fl - J[ix['toe' + s], 1])
        c = (v < np.maximum(.6, .27 * sp)) & (h - fl < .05); c = np.convolve(c, np.ones(7) / 7, 'same') > .5; con.append(c)
    for part, sg in (('toe', 5), ('hand', 4), ('fore', 3), ('foot', 1.5), ('head', 3), ('neck', 3)):  # markers on small bones shake
        for i in [ix[k] for k in ix if k.rstrip('LR') == part]: Lc = qcont(L[:, i][:, None])[:, 0]; L[:, i] = qnorm(np.stack([gauss(Lc[:, j], sg) for j in range(4)], 1))
    i0, i1 = int(a * hi), min(T, int(b * hi) if b else T - int(.1 * hi)); f = np.arange(i0, i1 - SUB, SUB); q = qaxis([0, 1, 0], -yaw); L = L.copy(); L[:, 0] = qmul(q, L[:, 0]); off = qrot(q, r - np.stack([pos[:, 0], 0 * yaw + np.mean(floor), pos[:, 1]], 1))
    bits = np.zeros(len(f), int)
    for j in range(SUB): bits |= (con[0][f + j].astype(int) << j) | (con[1][f + j].astype(int) << (4 + j))
    track = np.stack([pos[f, 0] - pos[i0, 0], pos[f, 1] - pos[i0, 1], yaw[f]], 1); return seg, dict(L=springy(R, qnorm(L[f]), off[f], gauss(sp, .1 * hi)[f]), r=off[f], t=track, c=bits, cov=[float(c[i0:i1].mean()) for c in con], v=float(np.hypot(*np.gradient(pos[i0:i1], axis=0).T).max() * hi))
head, blob, total = {}, bytearray(), 0
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def grown():
    """sprints: speeding up, slowing down and running curves"""
    hi = FPS * SUB; L, r = R.retarget(load(D / '102' / '102_10.bvh'), hi, PERF['102']); st = Stride(R, tracks(R, closed(R, [('102_10', L[:int(.95 * hi)], r[:int(.95 * hi)])], .25, .42, 4.6), (.05, .09), (3., 7.)))
    for name, prof, w in (('up1', [(0, 4.3), (2.3, 8.9), (2.6, 9.1)], 0), ('up2', [(0, 4.3), (1., 7.2), (1.5, 7.4)], 0), ('down1', [(0, 8.8), (1.5, 4.3)], 0), ('down2', [(0, 7.2), (1.1, 4.3)], 0), ('bend1', [(0, 5.5), (1.7, 5.5)], .55), ('bend2', [(0, 5.5), (1.7, 5.5)], 1.05), ('bend3', [(0, 6.9), (1.7, 6.9)], .4), ('bend4', [(0, 6.9), (1.7, 6.9)], .8), ('bend5', [(0, 8.3), (1.6, 8.3)], .4)):
        L, r, tr, on, v = run(R, st, prof, w); f = np.arange(0, len(L) - SUB, SUB); bits = np.zeros(len(f), int)
        for j in range(SUB): bits |= (on[f + j, 0].astype(int) << j) | (on[f + j, 1].astype(int) << (4 + j))
        t = tr[f].copy(); t[:, :2] -= t[0, :2]; yield (name, 0, None, ''), dict(L=springy(R, L[f], r[f], v[f]), r=r[f], t=t, c=bits, cov=[float(x) for x in on.mean(0)], v=float(v.max()))
with ProcessPoolExecutor(4) as ex: res = list(ex.map(one, SEGS)) + list(grown())
for (n, a, b, kind), c in res:
    if c is None: print(n, 'missing'); continue
    q = R.hinged(c['L']); q = np.stack([qcont(q[:, i][:, None])[:, 0] for i in range(q.shape[1])], 1)[..., [1, 2, 3, 0]]
    # shared between browsers and gzip: quaternions as frame-to-frame differences, which compress far better
    qi = np.round(q * 16383).astype(np.int16); qi[1:] = np.diff(qi, axis=0); head[n] = dict(n=len(q), kind=kind, q=put(qi.transpose(1, 2, 0)), r=put(c['r'].astype(np.float32)), t=put(c['t'].astype(np.float32)), c=put(c['c'].astype(np.uint8))); total += len(q)
    print(f"{n:7s} {kind:4s} {len(q)/FPS:4.1f}s max {c['v']:.1f} m/s contact {c['cov'][0]:.2f} {c['cov'][1]:.2f}")
hj = json.dumps(head, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4); data = len(hj).to_bytes(4, 'little') + hj + bytes(blob); OUT.mkdir(parents=True, exist_ok=True); (OUT / 'moves.bin').write_bytes(gzip.compress(data, 9)); print(f"moves.bin {(OUT / 'moves.bin').stat().st_size // 1024} KB, {total / FPS:.0f} s, {len(head)} takes")
