"""Cuts the maps of the globe into clean single channels; the browser puts them back together on the graphics card.
Source: Solar System Scope (CC BY 4.0), as merged in the three.js examples.
build_earth.py <folder with the three jpgs> <public/earth>"""
import sys
import numpy as np
from PIL import Image, ImageFilter as F
src, out = sys.argv[1], sys.argv[2]
rd = lambda f: Image.open(f'{src}/{f}').convert('RGB')
g8 = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
ar = lambda i: np.asarray(i, np.float32)
rd('earth_day_4096.jpg').save(f'{out}/day.webp', quality=84, method=6)
n = ar(rd('earth_night_4096.jpg')); m = ar(rd('earth_bump_roughness_clouds_4096.jpg'))
# city lights: whatever is brighter than the moonlit land
l = n @ np.array([.3, .59, .11], np.float32)
g8((l - 30) * 1.5).save(f'{out}/night.webp', quality=80, method=6)
land = np.clip((ar(g8(m[..., 1]).filter(F.GaussianBlur(.6))) - 70) * 2.2, 0, 255)
g8(land).save(f'{out}/land.webp', quality=74, method=6)
# coasts shine through into the clouds of the jpg: near the shore, thin bright lines are taken out
e = g8(land); edge = ar(e.filter(F.MaxFilter(11))) - ar(e.filter(F.MinFilter(11)))
edge = np.clip(ar(g8(edge).filter(F.GaussianBlur(2))) / 160, 0, 1)
c = m[..., 2]; op = ar(g8(c).filter(F.MinFilter(5)).filter(F.MaxFilter(5)).filter(F.GaussianBlur(1.2))) * 1.12
c = c * (1 - edge) + op * edge
g8((c - 16) * 1.14).save(f'{out}/clouds.webp', quality=78, method=6)
g8(m[..., 0]).resize((2048, 1024), 3).filter(F.GaussianBlur(.7)).save(f'{out}/height.webp', quality=86, method=6)
