"""MakeHuman data access: base mesh, morph targets, fitted proxies (hair, shoes, clothes)."""
import json
from pathlib import Path
import numpy as np

class MH:
    def __init__(self, root):
        self.root = Path(root); d = self.root / 'public/data'; self.d = d
        h = json.loads((d / 'models/human_full_size.json').read_text())
        self.v = np.array(h['vertices'], np.float32).reshape(-1, 3); self.n = len(self.v)
        f = np.array(h['faces']).reshape(-1, 10); self.q, self.quv, self.mat = f[:, 1:5], f[:, 6:10], f[:, 5]
        self.uv = np.array(h['uvs'][0], np.float32).reshape(-1, 2)
        self.si = np.array(h['skinIndices']).reshape(-1, 4); self.sw = np.array(h['skinWeights'], np.float32).reshape(-1, 4)
        self.bones = [b['name'] for b in h['bones']] if isinstance(h['bones'], list) else None
        self.bone_raw = h['bones']; self.meta = h['metadata']; self.joints = self.meta['joint_pos_idxs']
        self.tnames = sorted(json.loads((self.root / 'src/json/targets/target-list.json').read_text())['targets'])
        self.tix = {n.split('data/targets/')[1][:-7]: i for i, n in enumerate(self.tnames)}
        self.T = np.memmap(d / 'targets/targets.bin', np.int16, 'r', shape=(len(self.tnames), self.n, 3))
        s = json.loads((d / 'proxies/hair/short02/short02.json').read_text())  # any proxy; just to know the bone order
    def target(self, name): return self.T[self.tix[name]].astype(np.float32) * 1e-3
    def find(self, *parts): return [k for k in self.tix if all(p in k for p in parts)]
    def body(self, mix):
        v = self.v.copy()
        for k, w in mix.items():
            if w: v += self.target(k) * w
        return v
    def joint(self, v, name): return v[self.joints[name]].mean(0)
    def proxy(self, kind, name):
        p = self.d / f'proxies/{kind}/{name}'; js = list(p.glob('*.json'))
        j = json.loads((p / f'{name}.json').read_text() if (p / f'{name}.json').exists() else js[0].read_text()); m = j['metadata']; f = j['faces']
        out = dict(ref=np.array(m['ref_vIdxs'] if m.get('ref_vIdxs') else j['ref_vIdxs']), w=np.array(m['weights'], np.float32), off=np.array(m['offsets'], np.float32), uv=np.array(j['uvs'][0], np.float32).reshape(-1, 2), tex=p / j['materials'][0]['mapDiffuse'], mat=j['materials'][0], dir=p)
        fa = np.array(f).reshape(-1, 10); out['q'], out['quv'] = fa[:, 1:5], fa[:, 6:10]
        if out['ref'].ndim == 1: out['ref'] = np.repeat(out['ref'][:, None], 3, 1); out['w'] = np.tile([1, 0, 0], (len(out['ref']), 1)).astype(np.float32); out['off'] = np.zeros((len(out['ref']), 3), np.float32)
        return out
    @staticmethod
    def fit(p, v): return (v[p['ref']] * p['w'][:, :, None]).sum(1) + p['off']

def athlete(eth=(1, 0, 0), muscle=.74, weight=.46, height=.55, ideal=.12, sex='male'):
    """MakeHuman macro mix for a young athlete. eth = caucasian, african, asian"""
    mix = {}
    for e, w in zip(('caucasian', 'african', 'asian'), eth): mix[f'macrodetails/{e}-{sex}-young'] = w
    mus = {'averagemuscle': max(0, 1 - abs(muscle - .5) * 2), 'maxmuscle': max(0, muscle * 2 - 1), 'minmuscle': max(0, 1 - muscle * 2)}
    wei = {'averageweight': max(0, 1 - abs(weight - .5) * 2), 'maxweight': max(0, weight * 2 - 1), 'minweight': max(0, 1 - weight * 2)}
    for m, a in mus.items():
        for w, b in wei.items():
            if a * b == 0: continue
            mix[f'macrodetails/universal-{sex}-young-{m}-{w}'] = a * b
            mix[f'macrodetails/height/{sex}-young-{m}-{w}-' + ('maxheight' if height > .5 else 'minheight')] = a * b * abs(height * 2 - 1)
            mix[f'macrodetails/proportions/{sex}-young-{m}-{w}-idealproportions'] = a * b * ideal
    return mix
