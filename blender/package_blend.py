"""Save a self-contained copy of the scene for opening in Blender: blender/studio.blend
(images packed in, compressed). The working copy in blender/out/ stays unpacked.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

Image.MAX_IMAGE_PIXELS = None

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, 'blender', 'out', 'studio.blend'))
# drop transient bake targets so the file stays small
for img in list(bpy.data.images):
    if img.name.endswith(('_albedo', '_light_evening', '_light_day')) or img.users == 0:
        bpy.data.images.remove(img)
# the composed plates of wood are big PNGs (the bake wants them exact): WebP at 92 looks the same
# and takes a tenth of the room
lean = os.path.join(ROOT, 'blender', 'out', 'lean')
os.makedirs(lean, exist_ok=True)
for img in bpy.data.images:
    src = bpy.path.abspath(img.filepath) if img.filepath else ''
    if not (src.endswith('.png') and os.path.isfile(src) and os.path.getsize(src) > 500_000):
        continue
    dst = os.path.join(lean, os.path.basename(src)[:-4] + '.webp')
    im = Image.open(src)
    if im.mode.startswith('I'):
        im = Image.fromarray((np.asarray(im, dtype=np.float32) / 257).round().astype(np.uint8))
    im.save(dst, 'WEBP', quality=92, method=4)
    space = img.colorspace_settings.name
    img.filepath = dst
    img.reload()
    img.colorspace_settings.name = space
bpy.ops.file.pack_all()
dst = os.path.join(ROOT, 'blender', 'studio.blend')
bpy.ops.wm.save_as_mainfile(filepath=dst, compress=True, copy=True)
print(f'[package] {dst} {os.path.getsize(dst) / 1e6:.1f} MB')
