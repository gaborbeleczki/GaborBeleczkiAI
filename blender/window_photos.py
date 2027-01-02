"""The window: two photographs of Budapest turned into a small 3D scene.

  python blender/window_photos.py

For each lighting state this writes
  public/textures/window_{state}.webp        the colour plate, full resolution
  public/textures/window_{state}_lo.webp     a 1024 px plate for the first frames
  public/textures/window_{state}_data.webp   R depth, G water, B lights/glints (lossless: they are numbers)
and public/models/window.json: the camera of each photo and the paths of everything that moves
(tram 2 and the river boats).

Nothing here is measured. Depth comes from a handful of lines drawn on each photo (the far bank,
the bridge deck, the towers, the trees in front) and the geometry of a camera standing 55-60 m
above the Danube: the river is a plane, so its distance follows from how far below the horizon
a pixel sits; buildings stand on the far bank; the bridge stands on its deck line.

  R = sqrt(10 m / depth)   (0 = sky)      G = river surface
  B = point lights (evening) or sun glints on the water (day)
  A = how much a pixel belongs to a tree crown that moves in the wind

Photos (credited on the page and in the README), kept in blender/assets/plates/:
  evening  "Széchenyi Chain Bridge in Budapest at night", Wilfredor, CC0
  day      "View from Buda Castle", Yair-haklai, CC BY-SA 4.0. Cropped, a parked tram painted out;
           the edited plate is shared under the same licence.

They are the real photographs, pixel for pixel: only their colour changes (blender/window_grade.py:
blue hour and a mild autumn afternoon), and by day two boats in mid-river are painted out because
the animated ones sail there, and an aeroplane and a bird because they would hang still in the sky.
"""

from __future__ import annotations

import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import window_grade as grade

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'blender', 'assets', 'plates')
TEX = os.path.join(ROOT, 'public', 'textures')
QA = os.path.join(ROOT, 'blender', 'out', 'window')
DATA_W = 1536
LO_W = 1024


# ---------------------------------------------------------------------------- helpers

def interp(pts, x):
    xs, ys = zip(*pts)
    return np.interp(x, xs, ys)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Grid:
    """Data-map pixels with their position in source-photo coordinates (x right, y down, 0..1)."""

    def __init__(self, crop, w, h):
        self.crop, self.w, self.h = crop, w, h
        x0, y0, x1, y1 = crop
        px = (np.arange(w) + 0.5) / w
        py = (np.arange(h) + 0.5) / h
        self.X = np.broadcast_to(x0 + px[None, :] * (x1 - x0), (h, w)).copy()
        self.Y = np.broadcast_to(y0 + py[:, None] * (y1 - y0), (h, w)).copy()

    def to_px(self, x, y):
        x0, y0, x1, y1 = self.crop
        return ((x - x0) / (x1 - x0) * self.w, (y - y0) / (y1 - y0) * self.h)

    @staticmethod
    def mask(pts, w, h):
        """A polygon as a soft mask of any size."""
        im = Image.new('L', (w, h), 0)
        ImageDraw.Draw(im).polygon([(x * w, y * h) for x, y in pts], fill=255)
        return np.asarray(im.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255

    def polygon(self, pts, ss=4):
        """Anti-aliased polygon coverage (0..1), points in source coordinates."""
        im = Image.new('L', (self.w * ss, self.h * ss), 0)
        d = ImageDraw.Draw(im)
        d.polygon([tuple(v * ss for v in self.to_px(x, y)) for x, y in pts], fill=255)
        im = im.resize((self.w, self.h), Image.BOX)
        return np.asarray(im, dtype=np.float32) / 255.0


def blur(a, sigma):
    """Separable Gaussian blur (edges clamped)."""
    rad = max(1, int(3 * sigma + 0.5))
    k = np.exp(-0.5 * (np.arange(-rad, rad + 1) / sigma) ** 2)
    k /= k.sum()
    out = a.astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (rad, rad)
        p = np.pad(out, pad, mode='edge')
        acc = np.zeros_like(out)
        n = out.shape[axis]
        for i, w in enumerate(k):
            acc += w * (p[i:i + n, :] if axis == 0 else p[:, i:i + n])
        out = acc
    return out


def _rank(a, size, fn):
    rad = size // 2
    p = np.pad(a.astype(np.float32), rad, mode='edge')
    h, w = a.shape
    out = None
    for dy in range(size):
        for dx in range(size):
            v = p[dy:dy + h, dx:dx + w]
            out = v.copy() if out is None else fn(out, v)
    return out


def maxf(a, size):
    return _rank(a, size, np.maximum)


def minf(a, size):
    return _rank(a, size, np.minimum)


def hue_sat(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    c = np.maximum(mx - mn, 1e-6)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / c) % 6, np.where(mx == g, (b - r) / c + 2, (r - g) / c + 4)) * 60
    return h, (mx - mn) / np.maximum(mx, 1e-6)




def lum_of(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


# A boat that passes just behind the bridge must be hidden by it, pixel for pixel. The depth map
# is 8-bit, so the bridge is entered a little nearer than it is: a clear margin for the test in
# the shader, and at five hundred metres the extra parallax is far below a pixel.
OCCLUDE = 0.88


def rooted(mask):
    """Only what hangs together with the bottom or the left edge of the picture: a crown or a roof
    does, a dark trough between two waves does not."""
    m = mask > 0.5
    keep = np.zeros_like(m)
    keep[-1], keep[:, 0] = m[-1], m[:, 0]
    h, w = m.shape
    for turn in range(6):
        before = keep.sum()
        for y in (range(h - 2, -1, -1) if turn % 2 == 0 else range(1, h)):
            near = keep[y + 1 if turn % 2 == 0 else y - 1]
            seed = m[y] & (keep[y] | near | np.r_[near[1:], False] | np.r_[False, near[:-1]])
            run = np.cumsum(~m[y])                       # every stretch of the row has a number of its own
            keep[y] = m[y] & (np.bincount(run, seed, w + 1) > 0)[run]
        if turn and keep.sum() == before:
            break
    return mask * keep


def feather(water):
    """The river's mask, drawn in a little and feathered, so that waves die down at quays, piers and
    hulls instead of being cut off there."""
    return np.clip(blur(minf(water, 5), 1.8), 0, 1)


# ---------------------------------------------------------------------------- evening

NIGHT = {
    'file': 'evening.webp',
    'source': (3580, 2000),   # the photograph before cropping, in pixels
    'crop': (0.0, 0.0, 1.0, 1.0),
    'fpx': 6800.0,          # Nikon D300 at 38 mm, in source pixels
    'horizon': 0.21,
    'height': 55.0,         # metres above the river (Castle Hill)
    'foreground': 40.0,     # metres to the trees and roofs below the terrace
    # the Pest bank: where the water meets the quay wall
    'bank': [(0.0, 0.398), (0.17, 0.42), (0.31, 0.44), (0.5, 0.458), (0.7, 0.465), (0.88, 0.47), (1.0, 0.475)],
    # road level on the bridge, Buda end (left, near) to Pest end (right, far)
    'deck': [(0.06, 0.73), (0.10, 0.71), (0.20, 0.68), (0.31, 0.665), (0.44, 0.635), (0.6, 0.575), (0.79, 0.515), (0.88, 0.495), (1.0, 0.485)],
    'chain': [(0.06, 0.74), (0.15, 0.655), (0.22, 0.59), (0.30, 0.515), (0.33, 0.50), (0.42, 0.50), (0.5, 0.525), (0.6, 0.548), (0.7, 0.53), (0.8, 0.47), (0.88, 0.405), (0.92, 0.385), (0.98, 0.39), (1.0, 0.42)],
    'deck_low': [(0.06, 0.785), (0.15, 0.758), (0.22, 0.733), (0.31, 0.705), (0.44, 0.66), (0.6, 0.598), (0.79, 0.533), (0.88, 0.512), (1.0, 0.5)],
    'tower_a': [(0.315, 0.415), (0.425, 0.415), (0.425, 0.70), (0.442, 0.70), (0.442, 0.79), (0.298, 0.79), (0.298, 0.70), (0.315, 0.70)],
    'tower_b': [(0.873, 0.34), (0.968, 0.34), (0.968, 0.52), (0.982, 0.52), (0.982, 0.585), (0.868, 0.585), (0.868, 0.52), (0.873, 0.52)],
    # the towers and their piers as they stand in the water, traced: where the waves stop
    'dry': [
        [(.3082, .4624), (.3193, .4345), (.4122, .4345), (.4247, .4624), (.4147, .4914), (.4176, .6108), (.4198, .6188), (.4232, .6546), (.4281, .6984), (.4298, .7382),
         (.4332, .7481), (.4387, .7561), (.4403, .7780), (.4387, .7860), (.3943, .7900), (.3588, .7820), (.3026, .7700), (.3033, .7422), (.3100, .7322), (.3122, .7135), (.3177, .6148), (.3206, .4914)],
        [(.8800, .3694), (.8871, .3509), (.9559, .3509), (.9623, .3694), (.9559, .3875), (.9582, .4681), (.9609, .4713), (.9644, .4984), (.9662, .5222), (.9666, .5493),
         (.9724, .5541), (.9778, .5637), (.9792, .5748), (.9787, .5812), (.9502, .5818), (.8809, .5738), (.8702, .5716), (.8720, .5541), (.8818, .5445), (.8827, .5270), (.8859, .4984), (.8853, .4697), (.8880, .3875)],
    ],
    # where the haze hides the edge between hills and sky: what is sky there (a crane's jib and a
    # dark speck hang in it), and what is not
    'open': [
        [(0.560, 0.0), (0.600, 0.0), (0.600, 0.243), (0.560, 0.243)],
        [(0.742, 0.0), (0.8405, 0.0), (0.8405, 0.2440), (0.825, 0.2445), (0.805, 0.2440), (0.785, 0.2455), (0.765, 0.2480), (0.742, 0.2490)],
    ],
    'hills': [[(0.742, 0.2490), (0.765, 0.2480), (0.785, 0.2455), (0.805, 0.2440), (0.825, 0.2445), (0.8405, 0.2440), (0.8405, 0.36), (0.742, 0.36)]],
    # dark trees and roofs below the terrace (only their dark pixels count; the big crown on the
    # left stands before water just as dark, so its outline is traced)
    'fore': [
        [(.0000, .7237), (.0098, .6964), (.0109, .6768), (.0218, .6612), (.0273, .6456), (.0273, .6240), (.0360, .6201), (.0371, .6104), (.0502, .6065), (.0589, .6162),
         (.0622, .6045), (.0709, .5967), (.0829, .6045), (.0916, .6104), (.1004, .6123), (.1047, .6045), (.1135, .6025), (.1222, .6123), (.1287, .6240), (.1309, .6377),
         (.1396, .6495), (.1440, .6612), (.1506, .6690), (.1527, .6886), (.1506, .7120), (.1604, .7276), (.1615, .7589), (.1746, .7570), (.1876, .7609), (.1953, .7746),
         (.1964, .7941), (.1996, .8058), (.1964, .8293), (.1942, .8527), (.1898, .8645), (.2051, .8684), (.2215, .8559), (.2346, .8742), (.2400, .8750), (.39, .8750), (.39, 1.0), (.0, 1.0)],
        [(0.38, 0.83), (0.495, 0.83), (0.495, 1.0), (0.38, 1.0)],
        [(0.495, 0.9), (0.83, 0.9), (0.83, 1.0), (0.495, 1.0)],
        [(0.83, 0.925), (1.0, 0.925), (1.0, 1.0), (0.83, 1.0)],
    ],
    # a roof whose tiles catch the light: all of it is in front
    'roof': [(.255, .889), (.300, .889), (.372, .896), (.3915, 1.0), (.255, 1.0)],
    # tree crowns that sway: polygon, crown top y, crown base y
    'trees': [
        ([(0.0, 0.57), (0.07, 0.57), (0.13, 0.63), (0.21, 0.7), (0.21, 0.86), (0.0, 0.86)], 0.58, 0.86),
        ([(0.38, 0.82), (0.5, 0.82), (0.5, 1.0), (0.38, 1.0)], 0.83, 1.0),
        ([(0.5, 0.89), (1.0, 0.89), (1.0, 1.0), (0.5, 1.0)], 0.9, 1.0),
    ],
}


def evening_maps(rgb, g: Grid):
    c = NIGHT
    X, Y = g.X, g.Y
    lum = lum_of(rgb)
    K = c['height'] * c['fpx'] / 2000.0          # river plane: depth = K / (y - horizon)
    Kd = (c['height'] - 10.0) * c['fpx'] / 2000.0  # bridge road ~10 m above the water
    yh = c['horizon']
    bank = interp(c['bank'], X)
    d_bank = K / (bank - yh)

    # city: building fronts stand on the quay, then the roofs recede towards the skyline
    up = np.clip(bank - Y, 0, None)
    depth = d_bank * (1.0 + np.clip(up - 0.06, 0, None) * 40.0)
    # river
    river = smoothstep(bank - 0.002, bank + 0.006, Y)
    d_river = K / np.maximum(Y - yh, 1e-3)
    depth = depth * (1 - river) + d_river * river
    water = river.copy()

    # bridge: chains and deck between the chain line and the deck's underside, plus the towers
    chain = interp(c['chain'], X) - 0.012
    low = interp(c['deck_low'], X) + 0.006
    band = smoothstep(chain - 0.004, chain + 0.004, Y) * (1 - smoothstep(low - 0.004, low + 0.004, Y))
    band *= smoothstep(0.04, 0.06, X)
    d_deck = Kd / np.maximum(interp(c['deck'], X) - yh, 1e-3)
    ta = g.polygon(c['tower_a'])
    tb = g.polygon(c['tower_b'])
    bridge = np.maximum(band, np.maximum(ta, tb))
    d_bridge = d_deck
    d_bridge = d_bridge * (1 - ta) + (K / (0.79 - yh)) * ta
    d_bridge = d_bridge * (1 - tb) + (K / (0.585 - yh)) * tb
    # the occluding depth reaches two pixels past the bridge's edge, so no hull shows along it
    reach = maxf(bridge, 5)
    depth = depth * (1 - reach) + maxf(d_bridge * bridge, 5) * OCCLUDE * reach
    water *= 1 - band
    for poly in c['dry']:
        water *= 1 - g.polygon(poly)

    # the moored cruise boat on the Pest side should not ripple with the river
    water *= 1 - g.polygon([(0.612, 0.452), (0.812, 0.452), (0.812, 0.509), (0.612, 0.509)])

    # foreground: the dark trees and roofs right below the terrace
    region = np.zeros_like(lum)
    for poly in c['fore']:
        region = np.maximum(region, g.polygon(poly))
    dark = (lum < 0.12).astype(np.float32)
    fore = np.maximum(region * dark, g.polygon(c['roof']))
    fore = minf(maxf(fore, 5), 5)            # close small holes
    fore = maxf(minf(fore, 3), 3)            # drop thin dark lines (the deck's shadows)
    fore = rooted(fore)
    fore = np.clip(blur(fore, 1.0), 0, 1) * region
    water *= 1 - fore

    # crowns that sway, more towards the top
    sway = np.zeros_like(lum)
    for poly, top, base in c['trees']:
        w = g.polygon(poly) * (0.25 + 0.75 * np.clip((base - Y) / (base - top), 0, 1))
        sway = np.maximum(sway, w)
    sway *= fore

    # point lights: bright and brighter than their surroundings (not their reflections)
    local = lum - blur(lum, 3.0)
    lights = np.clip(local * 5.0, 0, 1) * smoothstep(0.32, 0.6, lum) * (1 - water) * (1 - fore)
    lights = np.maximum(lights, smoothstep(0.75, 0.95, lum) * (1 - water))
    # where there is water at all, also between the hangers; beside the floodlit piers it is what is dark
    lit = smoothstep(0.13, 0.24, maxf(blur(lum, 1.2), 5))
    below = smoothstep(low + 0.002, low + 0.012, Y)
    piers = np.maximum(ta, tb) * np.maximum(1 - below, lit)
    c['wet'] = blur(river * (1 - fore) * (1 - piers), 1.5)
    c['bridge_mask'] = bridge
    return depth, feather(water), lights, fore, sway


# ---------------------------------------------------------------------------- day

DAY = {
    'file': 'day.webp',
    'source': (3840, 2162),
    'crop': (0.0, 0.0, 1.0, 0.85),
    'fpx': 2795.0,          # ~69° across 3840 px (phone main camera)
    'horizon': 0.42,
    'height': 60.0,         # the palace terrace
    'foreground': 110.0,    # the big tree in front. It stands nearer, but then it slides so far against the city that what is guessed behind it shows
    'bank': [(0.0, 0.452), (0.02, 0.468), (0.048, 0.48), (0.1, 0.489), (0.174, 0.513), (0.25, 0.522), (0.315, 0.528), (0.45, 0.537), (0.6, 0.548), (0.73, 0.556), (0.85, 0.559), (1.0, 0.562)],
    # road centre on the bridge, Buda end (bottom) to Pest end
    'deck': [(0.598, 0.735), (0.612, 0.708), (0.627, 0.682), (0.643, 0.656), (0.656, 0.632), (0.668, 0.61), (0.68, 0.588), (0.693, 0.565), (0.705, 0.543), (0.716, 0.523), (0.722, 0.515)],
    'tower_a': [(0.629, 0.533), (0.679, 0.533), (0.679, 0.62), (0.693, 0.62), (0.693, 0.702), (0.644, 0.702), (0.644, 0.62), (0.629, 0.62)],
    'tower_b': [(0.687, 0.487), (0.721, 0.487), (0.721, 0.589), (0.687, 0.589)],
    # the bridge from end to end with its piers, the rocks at their feet and a lorry on the near
    # bank, traced: where the waves stop. And a raft in mid-river
    'dry': [
        [(.5850, .7600), (.5850, .7000), (.6000, .6760), (.6100, .6575), (.6175, .6370), (.6215, .6170), (.6225, .6070), (.6245, .6070), (.6255, .6110), (.6295, .5970), (.6320, .5850),
         (.6318, .5600), (.6270, .5500), (.6300, .5340), (.6745, .5340), (.6768, .5490), (.6800, .5450), (.6900, .5200), (.6900, .5000), (.7165, .5000), (.7170, .5350), (.7225, .5300),
         (.7225, .5450), (.7185, .5505), (.7185, .5620), (.7235, .5635), (.7265, .5690), (.7280, .5835), (.7370, .5835), (.7350, .5865), (.7225, .5860), (.7000, .5845), (.6935, .5865),
         (.6830, .6060), (.6818, .6180), (.6835, .6262), (.6778, .6405), (.6772, .6560), (.6800, .6568), (.6870, .6620), (.6902, .6670), (.6918, .6910), (.6990, .6955), (.6965, .6995),
         (.6765, .7005), (.6720, .7038), (.6600, .7038), (.6510, .7005), (.6485, .6940), (.6440, .6905), (.6400, .6975), (.6305, .7195), (.6305, .7270), (.6338, .7270), (.6300, .7360),
         (.6335, .7305), (.6505, .7315), (.6505, .7600)],
        [(.7490, .5840), (.7670, .5840), (.7670, .5885), (.7490, .5885)],
    ],
    # the near shore on the left: roofs of Víziváros below the castle
    'shore': [(0.0, 0.573), (0.1, 0.578), (0.2, 0.591), (0.3, 0.604), (0.37, 0.608), (0.42, 0.615)],
    # the big tree in the middle, right in front of the terrace
    'big_tree': [(0.25, 0.85), (0.27, 0.74), (0.3, 0.68), (0.34, 0.63), (0.39, 0.592), (0.43, 0.565), (0.47, 0.546), (0.52, 0.547), (0.57, 0.56), (0.605, 0.6), (0.615, 0.65), (0.6, 0.71), (0.6, 0.78), (0.63, 0.85)],
    # its tips, which reach up in front of the far quay and the houses there, traced: the quay has
    # trees of its own just as green
    'tips': [
        [(.360, .5483), (.362, .5338), (.371, .5219), (.377, .5202), (.380, .5126), (.3835, .5083), (.3835, .4947), (.381, .4862), (.386, .4837), (.392, .4794), (.394, .4735),
         (.398, .4760), (.401, .4811), (.405, .4871), (.411, .4871), (.413, .4832), (.4155, .4748), (.420, .4760), (.4215, .4811), (.4268, .4850), (.4262, .4922), (.422, .4964),
         (.4205, .5015), (.414, .5049), (.4135, .5151), (.4105, .5194), (.4105, .5245), (.415, .5287), (.422, .5338), (.425, .5415), (.4285, .5483)],
        [(.464, .5483), (.4655, .5355), (.468, .5287), (.465, .5202), (.4628, .5126), (.4628, .5010), (.466, .4990), (.470, .5032), (.4725, .4939), (.4755, .5007), (.484, .5075),
         (.4875, .5117), (.485, .5194), (.4862, .5287), (.4888, .5372), (.4925, .5483)],
        [(.5005, .5483), (.5050, .5380), (.5055, .5278), (.509, .5202), (.5082, .5075), (.5145, .5007), (.5165, .5066), (.5232, .5100), (.5232, .5160), (.5215, .5253), (.5310, .5321),
         (.5295, .5372), (.5315, .5483)],
    ],
    # two boats under way in mid-river, replaced by the water beside them: (where, how far to copy from)
    'boats': [
        ([(0.2105, 0.5235), (0.2445, 0.5235), (0.2445, 0.5435), (0.2105, 0.5435)], (0.040, 0.0)),
        ([(0.2585, 0.5745), (0.3175, 0.5765), (0.3175, 0.5945), (0.304, 0.5965), (0.300, 0.6075), (0.2585, 0.6075)], (0.0, -0.0345)),
    ],
    # ships moored at the quay stand in front of the far lane: polygon, waterline
    'moored': [
        ([(0.305, 0.516), (0.37, 0.516), (0.37, 0.5435), (0.305, 0.5435)], 0.5425),
        ([(0.417, 0.521), (0.472, 0.521), (0.472, 0.549), (0.417, 0.549)], 0.548),
    ],
}


def day_bridge_band(g: Grid):
    # girders and chains around the road, wider at the near end (the bridge is seen almost end-on)
    pts = DAY['deck']
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        t = i / (len(pts) - 1)
        left.append((x - 0.03 * (1 - t) - 0.012 * t, y))
        right.append((x + 0.026 * (1 - t) + 0.01 * t, y))
    return g.polygon([(0.585, 0.76)] + left + right[::-1] + [(0.625, 0.76)])


def day_maps(rgb, g: Grid):
    c = DAY
    X, Y = g.X, g.Y
    r, gg, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    lum = lum_of(rgb)
    H = 2162.0
    K = c['height'] * c['fpx'] / H
    Kd = (c['height'] - 10.0) * c['fpx'] / H
    yh = c['horizon']
    bank = interp(c['bank'], X)
    d_bank = K / (bank - yh)

    up = np.clip(bank - Y, 0, None)
    depth = d_bank * (1.0 + np.clip(up - 0.05, 0, None) * 60.0)
    # sky: blue and above the skyline
    sky = ((b > r + 0.12) & (b > 0.45) & (Y < 0.47)).astype(np.float32)
    sky = minf(maxf(sky, 3), 3) * (Y < 0.47)
    depth = np.where(sky > 0.5, 1e5, depth)

    river = smoothstep(bank - 0.002, bank + 0.005, Y)
    d_river = K / np.maximum(Y - yh, 1e-3)
    depth = depth * (1 - river) + d_river * river
    # along the quay its pale stone, the landing stages and the ships are not water
    dry = ((lum > 0.35) & (b < r + 0.03) & (Y < bank + 0.03)).astype(np.float32)
    water = river * (1 - maxf(minf(dry, 3), 5))
    for poly, base in c['moored']:
        hull = g.polygon(poly)
        depth = np.where((hull > 0.5) & (depth > K / (base - yh)), K / (base - yh), depth)

    # near shore on the left: roofs on the slope below the castle
    shore = smoothstep(interp(c['shore'], X) - 0.002, interp(c['shore'], X) + 0.004, Y) * (X < 0.42)
    d_shore = 50.0 / np.maximum(Y - yh, 1e-3)
    depth = depth * (1 - shore) + d_shore * shore
    water *= 1 - shore

    # the bridge
    band = day_bridge_band(g)
    ta = g.polygon(c['tower_a'])
    tb = g.polygon(c['tower_b'])
    bridge = np.maximum(band, np.maximum(ta, tb))
    # seen almost end-on: distance along the bridge shows up as height in the picture
    d_bridge = Kd / (np.clip(Y, 0.515, 0.735) - yh)
    d_bridge = d_bridge * (1 - ta) + 285.0 * ta
    d_bridge = d_bridge * (1 - tb) + 500.0 * tb
    reach = maxf(bridge, 5)
    depth = depth * (1 - reach) + maxf(d_bridge * bridge, 5) * OCCLUDE * reach
    for poly in c['dry']:
        water *= 1 - g.polygon(poly)

    # trees: yellow-green to green (beige facades sit below 50° hue), or the shade inside a crown
    hue, sat = hue_sat(rgb)
    veg = ((hue > 52) & (hue < 135) & (sat > 0.28)) | ((lum < 0.13) & (gg > b * 1.03))
    # (the leaves of the tips are yellower, and nothing but houses and sky stands behind them)
    leaf = ((hue > 45) & (hue < 135) & (sat > 0.36)) | ((lum < 0.16) & (gg > b * 1.12) & (gg > r * 0.9))
    tips = np.max([g.polygon(p) for p in c['tips']], axis=0) > 0.5
    veg = np.where(Y > 0.545, veg, leaf & tips).astype(np.float32)
    veg = minf(maxf(veg, 5), 5)
    veg = maxf(minf(veg, 3), 3)
    veg = np.clip(blur(veg, 1.0), 0, 1)
    water *= 1 - veg

    sway = veg * (0.3 + 0.7 * np.clip((0.85 - Y) / 0.27, 0, 1))
    # sun glints: bright specks on the river
    glints = water * np.clip((lum - blur(lum, 2.0)) * 6.0 + 0.25, 0, 1)
    return depth, feather(water), glints, veg, sway


# ---------------------------------------------------------------------------- paths

def path(points, depth_fn, plate_crop):
    """Polyline in source coords -> plate coords (x right, y down) with depth (m) per vertex."""
    x0, y0, x1, y1 = plate_crop
    out = []
    for x, y in points:
        out.append([round((x - x0) / (x1 - x0), 5), round((y - y0) / (y1 - y0), 5), round(float(depth_fn(x, y)), 1)])
    return out


def evening_paths():
    c = NIGHT
    K = c['height'] * c['fpx'] / 2000.0
    Kd = (c['height'] - 10.0) * c['fpx'] / 2000.0
    yh = c['horizon']
    river = lambda x, y: K / max(y - yh, 1e-3)
    road = lambda x, y: Kd / max(y - yh, 1e-3)
    bank = lambda x: float(interp(c['bank'], x))
    quay = [(x, bank(x) - 0.007) for x in np.linspace(-0.05, 1.05, 12)]
    upper = [(x, bank(x) - 0.019) for x in np.linspace(-0.05, 1.05, 12)]
    crop = c['crop']
    return {
        'deck': path(c['deck'], road, crop),
        'quay': path(quay, lambda x, y: K / (bank(x) - yh), crop),
        'upper': path(upper, lambda x, y: K / (bank(x) - yh), crop),
        # the near lane passes in front of the cruise ship moored on the Pest side, not through it
        'river': [
            path([(x, bank(x) + 0.075) for x in np.linspace(-0.15, 1.15, 12)], river, crop),
            path([(x, bank(x) + 0.16) for x in np.linspace(-0.2, 1.2, 12)], river, crop),
        ],
        'sky': path([(-0.08, 0.11), (0.5, 0.075), (1.08, 0.045)], lambda x, y: 9000.0, crop),
    }


def day_paths():
    c = DAY
    H = 2162.0
    K = c['height'] * c['fpx'] / H
    Kd = (c['height'] - 10.0) * c['fpx'] / H
    yh = c['horizon']
    crop = c['crop']
    river = lambda x, y: K / max(y - yh, 1e-3)
    road = lambda x, y: Kd / max(y - yh, 1e-3)
    bank = lambda x: float(interp(c['bank'], x))
    tram = [(0.0, 0.452), (0.05, 0.4715), (0.1, 0.481), (0.17, 0.4985), (0.25, 0.508), (0.315, 0.514), (0.45, 0.522), (0.6, 0.53), (0.72, 0.5355), (0.85, 0.5375), (1.0, 0.539), (1.05, 0.5395)]
    return {
        'deck': path(c['deck'], road, crop),
        'tram': path(tram, lambda x, y: K / (bank(min(max(x, 0.0), 1.0)) - yh), crop),
        'upper': path([(x, y + 0.0035) for x, y in tram], lambda x, y: K / (bank(min(max(x, 0.0), 1.0)) - yh), crop),
        'quay': path([(0.72, 0.5505), (0.85, 0.551), (1.0, 0.5515), (1.05, 0.552)], lambda x, y: K / (bank(min(x, 1.0)) - yh) - 8, crop),
        'river': [
            path([(-0.1, 0.49), (0.1, 0.5), (0.3, 0.522), (0.5, 0.545), (0.7, 0.567), (0.9, 0.585), (1.1, 0.6)], river, crop),
            path([(-0.1, 0.505), (0.1, 0.515), (0.3, 0.535), (0.45, 0.56), (0.6, 0.59), (0.75, 0.62), (0.9, 0.645), (1.1, 0.67)], river, crop),
        ],
        'sky': path([(1.06, 0.07), (0.5, 0.1), (-0.06, 0.13)], lambda x, y: 9000.0, crop),
        'birds': path([(-0.06, 0.36), (0.3, 0.33), (0.7, 0.35), (1.06, 0.31)], lambda x, y: 140.0, crop),
    }


# ---------------------------------------------------------------------------- output

def encode_data(depth, water, lights, fore, sway):
    """RGB data map. Background depth in R; G and B are shared between the two layers:
    G = river (background) or sway (foreground); B = 0.45 * lights (background) or 0.5 + 0.5 * cover."""
    r = np.sqrt(10.0 / np.clip(depth, 10.0, None))
    r = np.where(depth >= 5e4, 0.0, r)
    r = blur(r, 0.8)
    fg = np.clip(fore, 0, 1)
    gch = fg * sway + (1 - fg) * water
    bch = np.where(fg > 0.02, 0.5 + 0.5 * fg, 0.45 * np.clip(lights, 0, 1))
    rgb = np.stack([r, gch, bch], axis=-1)
    return Image.fromarray(np.round(np.clip(rgb, 0, 1) * 255).astype(np.uint8), mode='RGB')


def push_pull(img, known):
    """Fill unknown pixels from their surroundings (multi-scale average). img (h,w,3), known (h,w)."""
    levels = [(img.astype(np.float32), known.astype(np.float32))]
    while min(levels[-1][1].shape) > 2:
        c, k = levels[-1]
        h, w = k.shape
        h2, w2 = h - h % 2, w - w % 2
        cs = (c * k[..., None])[:h2, :w2].reshape(h2 // 2, 2, w2 // 2, 2, 3).sum((1, 3))
        ks = k[:h2, :w2].reshape(h2 // 2, 2, w2 // 2, 2).sum((1, 3))
        # the mean of what is known, and how far to trust it
        levels.append((cs / np.maximum(ks, 1e-6)[..., None], np.minimum(ks / 4 * 2, 1.0)))
    out = levels[-1][0]
    for c, k in reversed(levels[:-1]):
        h, w = k.shape
        up = np.repeat(np.repeat(out, 2, 0), 2, 1)
        up = np.pad(up, ((0, max(0, h - up.shape[0])), (0, max(0, w - up.shape[1])), (0, 0)), mode='edge')[:h, :w]
        for ch in range(3):
            up[..., ch] = blur(up[..., ch], 1.0)
        out = c * k[..., None] + up * (1 - k[..., None])
    return out


def continued(rgb, hole, deep=18, half=4, up=5, along=170):
    """Carry the street on behind the trees: from the edge of the hole inwards, patch by patch, each
    time with the piece from nearby, at about the same height, that fits best what is there already
    (after Criminisi, Perez and Toyama, 2004). Only `deep` texels: no more than that ever shows.
    Returns the picture and how far it holds (1 at the edge, 0 where it ends)."""
    h, w = hole.shape
    s = 2 * half + 1
    view = np.lib.stride_tricks.sliding_window_view
    out, known = rgb.copy(), ~hole
    whole = np.zeros_like(hole)
    whole[half:h - half, half:w - half] = view(known, (s, s)).all(axis=(2, 3))
    src = view(rgb, (s, s), axis=(0, 1))                          # [y - half, x - half] is the patch around (y, x)
    far = np.zeros(hole.shape, np.float32)
    reached = known.copy()
    for layer in range(deep):
        grown = maxf(reached.astype(np.float32), 3) > 0.5
        ring = grown & ~reached & hole
        far[ring] = 1 - smoothstep(deep * 0.55, deep, layer)
        reached = grown
        ys, xs = np.nonzero(ring & ~known)
        keep = (ys >= half) & (ys < h - half) & (xs >= half) & (xs < w - half)
        ys, xs = ys[keep], xs[keep]
        # edges first: a cornice or a row of windows goes on, and the plain wall follows
        lum = out.mean(axis=2)
        around = [np.s_[y - half:y + half + 1, x - half:x + half + 1] for y, x in zip(ys, xs)]
        edge = [lum[b][known[b]].std() if known[b].sum() > s else -1 for b in around]
        for k in np.argsort(edge)[::-1]:
            y, x = ys[k], xs[k]
            if known[y, x]:
                continue
            box = around[k]
            have = known[box]
            if have.sum() <= s:                                                    # nothing to go by: left to the soft fill
                continue
            y0, y1, x0, x1 = max(half, y - up), min(h - half, y + up + 1), max(half, x - along), min(w - half, x + along + 1)
            cy, cx = np.nonzero(whole[y0:y1, x0:x1])
            if not len(cy):
                continue
            cand = src[y0 - half:y1 - half, x0 - half:x1 - half][cy, cx]       # (n, 3, s, s)
            want = out[box].transpose(2, 0, 1)
            off = ((cand - want) ** 2 * have).sum(axis=(1, 2, 3)) / have.sum()
            best = np.argmin(off + 2e-4 * np.abs(cy + y0 - y) + 1e-5 * np.abs(cx + x0 - x))
            piece = cand[best]
            tone = np.clip(((want - piece) * have).sum(axis=(1, 2)) / have.sum(), -.05, .05)
            out[box] = np.where(have[..., None], out[box], (piece + tone[:, None, None]).transpose(1, 2, 0))
            known[box] = True
    return np.clip(out, 0, 1), far * known


def fill_layer(plate, fore, size, street=False):
    """The background behind the foreground layer, guessed from its surroundings. Behind the trees
    there is mostly river and embankment, which run across the picture, so each row is bridged
    from its nearest visible pixels left and right, then softened. Only thin slivers of it ever
    show (where the foreground slides aside), so a soft fill reads as depth of field. By day, with
    houses right behind the leaves, it does not: there the street goes on (`street`)."""
    w, h = size
    rgb = np.asarray(plate.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255.0
    hole = maxf(np.clip(fore, 0, 1), 7)
    known = hole < 0.2
    out = rgb.copy()
    xs = np.arange(w)
    for y in range(h):
        k = known[y]
        if k.all() or not k.any():
            continue
        for c in range(3):
            out[y, ~k, c] = np.interp(xs[~k], xs[k], rgb[y, k, c])
    # rows with nothing visible, and vertical smoothness: blend with a multi-scale fill
    pp = push_pull(rgb, known.astype(np.float32))
    none = ~known.any(axis=1)
    out[none] = pp[none]
    soft = np.stack([blur(out[..., c], 2.5) for c in range(3)], -1)
    m = np.clip(blur((~known).astype(np.float32), 2.0) * 1.5, 0, 1)[..., None]
    out = rgb * (1 - m) + soft * m
    if street:
        on, far = continued(rgb, maxf(np.clip(fore, 0, 1), 5) > 0.2)
        out = np.where((far > 0)[..., None], on * far[..., None] + out * (1 - far[..., None]), out)
    # the shader looks here only behind the foreground (give or take a ripple): past a margin around
    # it, let the picture fade into a smooth tone, which costs next to nothing to download
    near = (blur((hole > 0).astype(np.float32), 12.0) > 0.02).astype(np.float32)
    m = np.clip(blur(near, 6.0), 0, 1)[..., None]
    out = out * m + push_pull(out, near) * (1 - m)
    return Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype(np.uint8), mode='RGB')


def qa_views(name, plate, depth, water, lights, fore, sway, fill):
    os.makedirs(QA, exist_ok=True)
    w, h = depth.shape[1], depth.shape[0]
    small = np.asarray(plate.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255
    inv = np.sqrt(10.0 / np.clip(depth, 10.0, None))
    t = np.clip(np.where(depth >= 5e4, 0, inv), 0, 1)
    turbo = np.stack([np.clip(1.5 - abs(4 * t - 3), 0, 1), np.clip(1.5 - abs(4 * t - 2), 0, 1), np.clip(1.5 - abs(4 * t - 1), 0, 1)], -1)
    Image.fromarray((turbo * 255).astype(np.uint8)).save(os.path.join(QA, f'{name}_depth.png'))
    over = small * 0.45 + np.stack([fore * (0.4 + 0.6 * sway), water, lights], -1) * 0.75
    Image.fromarray((np.clip(over, 0, 1) * 255).astype(np.uint8)).save(os.path.join(QA, f'{name}_masks.png'))
    fill.save(os.path.join(QA, f'{name}_fill.png'))


def process(state, cfg, maps_fn, paths_fn, fix=None):
    plate = Image.open(os.path.join(SRC, cfg['file'])).convert('RGB')
    src_size = cfg['source']
    if fix:
        plate = fix(plate, src_size)
    pw, ph = plate.size
    dh = round(DATA_W * ph / pw)
    g = Grid(cfg['crop'], DATA_W, dh)
    rgb = np.asarray(plate.resize((DATA_W, dh), Image.LANCZOS), dtype=np.float32) / 255.0
    depth, water, lights, fore, sway = maps_fn(rgb, g)
    # geometry from the photograph as it was taken; then its colour
    inv = grade.resize(np.where(depth >= 5e4, 0.0, np.sqrt(10.0 / np.clip(depth, 10.0, None))), pw, ph, Image.BILINEAR)
    full = np.asarray(plate, dtype=np.float32) / 255.0
    if state == 'evening':
        vspan = 2 * np.tan(np.radians(46.0)) * ph / pw
        big = lambda a: grade.resize(a, pw, ph, Image.BILINEAR)
        full = grade.evening(full, inv, big(cfg['wet']), big(cfg['bridge_mask']), cfg['horizon'], vspan,
                             [Grid.mask(p, pw, ph) for p in cfg['open']], [Grid.mask(p, pw, ph) for p in cfg['hills']])
    else:
        full = grade.day(full, inv)
    plate = Image.fromarray(np.round(full * 255).astype(np.uint8), 'RGB')
    fill = fill_layer(plate, fore, (DATA_W, dh), street=state == 'day')
    os.makedirs(TEX, exist_ok=True)
    plate.save(os.path.join(TEX, f'window_{state}.webp'), 'WEBP', quality=84, method=6)
    lo = plate.resize((LO_W, round(LO_W * ph / pw)), Image.LANCZOS)
    lo.save(os.path.join(TEX, f'window_{state}_lo.webp'), 'WEBP', quality=80, method=6)
    encode_data(depth, water, lights, fore, sway).save(os.path.join(TEX, f'window_{state}_data.webp'), 'WEBP', lossless=True, quality=100, method=6)
    fill.save(os.path.join(TEX, f'window_{state}_fill.webp'), 'WEBP', quality=82, method=6)
    qa_views(state, plate, depth, water, lights, fore, sway, fill)
    x0, y0, x1, y1 = cfg['crop']
    W, H = src_size
    crop_w, crop_h = (x1 - x0) * W, (y1 - y0) * H
    info = {
        'size': [pw, ph],
        # focal length in plate widths / heights: a thing L metres wide at depth d spans L*fx/d
        'fx': round(cfg['fpx'] / crop_w, 5),
        'fy': round(cfg['fpx'] / crop_h, 5),
        'horizon': round((cfg['horizon'] - y0) / (y1 - y0), 5),
        # the river is a plane: this over the height below the horizon (in plates) is metres away
        'river': round(cfg['height'] * cfg['fpx'] / crop_h, 3),
        # the foreground layer (trees and roofs below the terrace) sits at one distance
        'foreground': cfg['foreground'],
        # the far bank's waterline, for the river to mirror the city over
        'bank': [round((float(interp(cfg['bank'], x)) - y0) / (y1 - y0), 5) for x in np.linspace(x0, x1, 17)],
        'paths': paths_fn(),
    }
    print(f'[window] {state}: plate {pw}x{ph}, data {DATA_W}x{dh}, '
          f'{os.path.getsize(os.path.join(TEX, f"window_{state}.webp")) / 1e6:.2f} MB')
    return info


def paint_water(plate, crop, src_size, region, shift):
    """Take a boat off the river: its place gets the tone of the water around it and the ripples
    of the water `shift` away."""
    W, H = src_size
    x0, y0, x1, y1 = crop
    pw, ph = plate.size
    pts = [((x - x0) / (x1 - x0) * pw, (y - y0) / (y1 - y0) * ph) for x, y in region]
    pad = 70
    bx0, by0 = int(min(p[0] for p in pts)) - pad, int(min(p[1] for p in pts)) - pad
    bx1, by1 = int(max(p[0] for p in pts)) + pad, int(max(p[1] for p in pts)) + pad
    dx, dy = round(shift[0] / (x1 - x0) * pw), round(shift[1] / (y1 - y0) * ph)
    here = np.asarray(plate.crop((bx0, by0, bx1, by1)), np.float32) / 255
    there = np.asarray(plate.crop((bx0 + dx, by0 + dy, bx1 + dx, by1 + dy)), np.float32) / 255
    mask = Image.new('L', (bx1 - bx0, by1 - by0), 0)
    ImageDraw.Draw(mask).polygon([(x - bx0, y - by0) for x, y in pts], fill=255)
    hole = np.asarray(mask, np.float32) / 255
    low = push_pull(here, 1 - maxf(hole, 9))
    low = np.stack([blur(low[..., c], 6) for c in range(3)], -1)
    ripples = there - np.stack([blur(there[..., c], 6) for c in range(3)], -1)
    soft = blur(maxf(hole, 5), 3.0)[..., None]
    out = here * (1 - soft) + np.clip(low + ripples, 0, 1) * soft
    plate = plate.copy()
    plate.paste(Image.fromarray(np.round(out * 255).astype(np.uint8)), (bx0, by0))
    return plate


def fix_evening(plate, src_size):
    """A blue neon sign on a roof in Pest and a blue marker light on the river caught the eye like
    a fault in the picture: they become small warm lamps among the others."""
    a = np.asarray(plate, np.float32) / 255
    blue = a[..., 2] - np.maximum(a[..., 0], a[..., 1] * .92)
    lamp = blur(maxf(smoothstep(.14, .32, blue), 1), 1.2)[..., None]
    halo = blur(smoothstep(.02, .10, blue) * smoothstep(.01, .10, blur(lamp[..., 0], 22)), 2.5)[..., None]
    y = lum_of(a)[..., None]
    a = a * (1 - halo) + y * np.array([1.07, .97, .99], np.float32) * halo          # the halo keeps its light, not its blue
    a = a * (1 - lamp) + y * np.array([1.25, .93, .58], np.float32) * .8 * lamp
    return Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8))


# an aeroplane and a bird, caught in mid-air: nothing that flies hangs still (plate pixels: x, y, radius)
SKY_SPECKS = [(2984, 644, 24), (1733, 166, 22)]


def paint_sky(plane, scale=1):
    """Take the specks out of the day sky: each gets the tone of the sky around it. Works on a
    picture or on one of its colour planes (at `scale` of the plate's size)."""
    out = plane.astype(np.float32).copy()
    a = out if out.ndim == 3 else out[..., None]
    for x, y, r in SKY_SPECKS:
        x, y, r = round(x * scale), round(y * scale), max(3, round(r * scale))
        m = 3 * r
        win = a[max(0, y - m):y + m, x - m:x + m]
        yy, xx = np.mgrid[0:win.shape[0], 0:win.shape[1]]
        d = np.hypot(xx - m, yy - (y - max(0, y - m)))
        tone = push_pull(np.repeat(win, 3, 2)[..., :3] if win.shape[2] == 1 else win, (d > r).astype(np.float32))[..., :win.shape[2]]
        soft = (1 - smoothstep(r, r * 1.5, d))[..., None]
        win[:] = win * (1 - soft) + tone * soft
    return out


def fix_day(plate, src_size):
    for region, shift in DAY['boats']:
        plate = paint_water(plate, DAY['crop'], src_size, region, shift)
    return Image.fromarray(np.round(paint_sky(np.asarray(plate))).astype(np.uint8))


# The two boats under way in the day photograph, cut out to sail again: outline in plate pixels from
# `at`, the waterline's slope in the picture, metres long and high (from their distance), and which
# sprite they become (blender/vehicles.py draws the tram; its modelled boats give way to these).
BOATS = [
    {'sprite': 'sightseeing', 'at': (806, 1124), 'slope': 0.092, 'metres': (26.7, 5.8), 'depth': 649.0,
     'outline': [(11, 36), (18, 31), (24, 30), (40, 28.5), (41, 22), (47, 20.5), (55, 20.5), (59, 24), (58, 28.5), (75, 28.3), (100, 30.5), (118, 32), (122, 35),
                 (121, 38), (121, 43), (125, 45), (126, 49), (120, 51.8), (100, 50.6), (75, 49), (50, 47), (35, 45.5), (20, 43.5), (13, 42), (12, 39.5)]},
    {'sprite': 'cruise', 'at': (983, 1238), 'slope': 0.063, 'metres': (30.7, 5.2), 'depth': 438.0,
     'outline': [(26, 50), (30, 44), (31, 39.5), (50, 38), (57, 32), (55, 29.5), (60, 25), (68, 24), (72, 22), (75, 22), (74, 26), (82, 26.5), (110, 29), (150, 30),
                 (168, 31), (160, 34.5), (160, 38), (165, 36), (180, 36), (190, 38), (203, 37), (205, 35.5), (209, 40), (205, 44), (208, 50), (220, 53), (222, 55.5),
                 (210, 60), (205, 63), (180, 62), (140, 61), (100, 60), (70, 58), (60, 55), (30, 52)]},
]


def boats():
    """Cut both boats out of the photograph, level them, and put them in the sprite sheets by day
    (graded like the plate) and by night (dark hull, cabin lights behind its real windows)."""
    photo = Image.open(os.path.join(SRC, DAY['file'])).convert('RGB')
    meta_path = os.path.join(ROOT, 'public', 'models', 'vehicles.json')
    meta = json.load(open(meta_path))
    sheets = {n: Image.open(os.path.join(TEX, f'vehicles_{n}.webp')).convert('RGBA') for n in ('day', 'night')}
    AW, AH = meta['size']
    rng = np.random.default_rng(5)
    K = 8
    for boat in BOATS:
        x0, y0 = boat['at']
        xs, ys = [p[0] for p in boat['outline']], [p[1] for p in boat['outline']]
        w, h = int(max(xs)) + 3, int(max(ys)) + 3
        crop = photo.crop((x0, y0, x0 + w, y0 + h))
        mask = Image.new('L', (w * K, h * K), 0)
        ImageDraw.Draw(mask).polygon([(x * K, y * K) for x, y in boat['outline']], fill=255)
        big = crop.resize((w * K, h * K), Image.LANCZOS)
        # level the waterline, mirror it so the bow is on the right, trim to the hull
        level = lambda im: im.transform(im.size, Image.AFFINE, (1, 0, 0, boat['slope'], 1, 0), Image.BICUBIC).transpose(Image.FLIP_LEFT_RIGHT)
        big, mask = level(big), level(mask)
        box = mask.getbbox()
        sprite = next(v for v in meta['sprites'] if v['name'] == boat['sprite'])
        u, v, uw, vh = sprite['uv']
        sw, sh = round(uw * AW), round(vh * AH)
        rgb = np.asarray(big.crop(box).resize((sw, sh), Image.LANCZOS), np.float32) / 255
        rgb = np.clip(rgb + .2 * (rgb - np.stack([blur(rgb[..., c], 1.6) for c in range(3)], -1)), 0, 1)
        alpha = np.asarray(mask.crop(box).filter(ImageFilter.GaussianBlur(4)).resize((sw, sh), Image.LANCZOS), np.float32) / 255
        alpha = smoothstep(.35, .85, alpha)
        lit = {'day': grade.day(rgb, np.full((sh, sw), np.sqrt(10 / boat['depth']), np.float32))}
        # night: the same hull under a dusk sky; glass is what is dark in the daylight picture
        l = lum_of(rgb)
        y = np.linspace(0, 1, sh)[:, None]
        glass = (1 - smoothstep(.16, .34, blur(l, .8))) * smoothstep(.10, .2, y) * (1 - smoothstep(.74, .84, y)) * minf(alpha, 5)
        cabin = np.repeat(rng.uniform(.35, 1.0, sw // 14 + 1), 14)[:sw][None]
        night = grade.lin(rgb) * np.array([.030, .036, .056], np.float32) + .002
        night += blur(glass * cabin, .7)[..., None] * np.array([.95, .56, .21], np.float32) * .95
        night += blur(glass * cabin, 7)[..., None] * np.array([.95, .56, .21], np.float32) * .16      # spill on the deck
        lit['night'] = np.clip(grade.srgb(night), 0, 1)
        px, py = round(u * AW), round((1 - v - vh) * AH)
        for n, c in lit.items():
            out = np.concatenate([c * alpha[..., None], alpha[..., None]], -1)
            sheets[n].paste((0, 0, 0, 0), (px - 5, py - 6, px + sw + 5, py + sh + 6))
            sheets[n].paste(Image.fromarray(np.round(out * 255).astype(np.uint8), 'RGBA'), (px, py))
        sprite['length'], sprite['height'] = boat['metres']
        sprite['lamps'] = {'head': [0.97, 0.5], 'tail': [0.02, 0.45]}
    for n, im in sheets.items():
        im.save(os.path.join(TEX, f'vehicles_{n}.webp'), 'WEBP', lossless=True, exact=True, method=6)
    with open(meta_path, 'w') as fh:
        json.dump(meta, fh, indent=1)
    print('[window] the two boats of the photograph are in the sprite sheets')


def main():
    only = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None
    path_json = os.path.join(ROOT, 'public', 'models', 'window.json')
    had = json.load(open(path_json)) if only else {}
    run = lambda state, *args: process(state, *args) if not only or state in only else had[state]
    out = {
        'credits': {
            'evening': {'title': 'Széchenyi Chain Bridge in Budapest at night', 'author': 'Wilfredor', 'license': 'CC0 1.0',
                        'url': 'https://commons.wikimedia.org/wiki/File:Sz%C3%A9chenyi_Chain_Bridge_in_Budapest_at_night.jpg',
                        'changes': 'two blue neon lights turned warm, colour graded to blue hour, a dusk sky from an HDRI panorama (Poly Haven, CC0) behind the skyline'},
            'day': {'title': 'View from Buda Castle', 'author': 'Yair-haklai', 'license': 'CC BY-SA 4.0',
                    'url': 'https://commons.wikimedia.org/wiki/File:View_from_Buda_Castle.jpg',
                    'changes': 'cropped, a parked tram, two boats, an aeroplane and a bird painted out, warmed a little towards an autumn afternoon; shared under the same licence'},
        },
        'evening': run('evening', NIGHT, evening_maps, evening_paths, fix_evening),
        'day': run('day', DAY, day_maps, day_paths, fix_day),
    }
    with open(path_json, 'w') as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)
    print(f'[window] wrote {path_json}')
    if not only or 'boats' in only:
        boats()


if __name__ == '__main__':
    main()
