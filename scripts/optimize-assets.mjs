// Optimise the Blender export for the web and copy rendered images into public/.
//   node scripts/optimize-assets.mjs [models|atlases|stills|env|cv …]
// - studio_raw.glb -> public/models/studio.glb and studio-rear.glb (weld, quantise, meshopt)
// - baked atlases -> small *_lo.webp previews (shown while the full textures stream in)
// - Cycles stills -> public/img/*.webp|jpg (hero, OG card)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...p) => path.join(root, ...p);
const exists = (p) => fs.existsSync(p);
/** bake groups behind the visitor in the home view, and the shoes, of which it shows but a tip */
const REAR = ['quests', 'arcade', 'shoes'];

/**
 * Cut a mesh into its pieces (a book, a leaf, a table leg): what hangs together by its edges.
 * Returns one number per triangle, its piece, and which pieces are sheets: those with an open edge,
 * where no neighbour carries on.
 */
function pieces(P, I) {
  // corners that lie in the same place are one, whatever their normals and texture coordinates
  const places = new Map();
  const id = new Int32Array(P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
    if (!places.has(k)) places.set(k, places.size);
    id[i] = places.get(k);
  }
  const n = I.length / 3;
  const parent = Int32Array.from({ length: n }, (_, t) => t);
  const piece = (t) => {
    while (parent[t] !== t) t = parent[t] = parent[parent[t]];
    return t;
  };
  // an edge inside a surface is walked once in each direction
  const edges = new Map();
  for (let t = 0; t < n; t++) {
    for (let e = 0; e < 3; e++) {
      const u = id[I[3 * t + e]];
      const v = id[I[3 * t + ((e + 1) % 3)]];
      if (u === v) continue;
      const k = Math.min(u, v) * 2 ** 26 + Math.max(u, v);
      const edge = edges.get(k);
      if (edge) {
        edge.walked += u < v ? 1 : -1;
        parent[piece(t)] = piece(edge.t);
      } else edges.set(k, { walked: u < v ? 1 : -1, t });
    }
  }
  const sheets = new Set();
  for (const { walked, t } of edges.values()) if (walked) sheets.add(piece(t));
  return { of: Int32Array.from({ length: n }, (_, t) => piece(t)), sheets };
}

/** where the visitor stands: at the door, and for what hangs and stands on the side-quest wall */
const EYES = { home: [0.95, 1.5, 0.8], quests: [-0.42, 1.22, -0.28] };

/**
 * Two things that make the room quicker to draw and change nothing in the picture.
 * - It is drawn from the outside only. A box or a book never shows its inside, but a leaf, a curtain
 *   or a sheet of paper has two sides: sheets get every triangle a second time, facing the other way.
 * - Pieces nearer to the visitor come first, so that what stands behind them is never coloured in.
 */
function forDrawing(doc) {
  let twice = 0;
  let all = 0;
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getName().startsWith('bake_') || !node.getMesh()) continue;
    const eye = /quests|arcade/.test(node.getName()) ? EYES.quests : EYES.home;
    for (const prim of node.getMesh().listPrimitives()) {
      const P = prim.getAttribute('POSITION').getArray();
      const indices = prim.getIndices();
      const I = indices.getArray();
      const { of, sheets } = pieces(P, I);
      const parts = new Map();
      for (let t = 0; t < of.length; t++) {
        const part = parts.get(of[t]) ?? { tris: [], near: Infinity };
        if (!part.tris.length) parts.set(of[t], part);
        part.tris.push(t);
        const c = [0, 1, 2].map((k) => (P[3 * I[3 * t] + k] + P[3 * I[3 * t + 1] + k] + P[3 * I[3 * t + 2] + k]) / 3 - eye[k]);
        part.near = Math.min(part.near, Math.hypot(...c));
      }
      const order = [];
      for (const [id, { tris }] of [...parts].sort((a, b) => a[1].near - b[1].near)) {
        for (const t of tris) order.push(I[3 * t], I[3 * t + 1], I[3 * t + 2]);
        if (!sheets.has(id)) continue;
        for (const t of tris) order.push(I[3 * t], I[3 * t + 2], I[3 * t + 1]);
        twice += tris.length;
      }
      indices.setArray(Uint32Array.from(order));
      all += of.length;
    }
  }
  console.log(`[assets] ${twice} of ${all} triangles belong to sheets and are seen from both sides`);
}

async function optimizeGlb() {
  const src = out('blender/out/studio_raw.glb');
  if (!exists(src)) return console.log('[assets] no studio_raw.glb yet, skipping');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
  });
  // what the first view does not need: a file of its own, fetched after the first frame
  const isRear = (node) => REAR.some((g) => node.getName() === `bake_${g}`);
  const was = fs.statSync(src).size;
  for (const [name, keep] of [['studio', (n) => !isRear(n)], ['studio-rear', isRear]]) {
    const doc = await io.read(src);
    if (name === 'studio-rear') {
      for (const scene of doc.getRoot().listScenes()) for (const node of scene.listChildren()) if (!keep(node)) scene.removeChild(node);
    }
    for (const node of doc.getRoot().listNodes()) if (!keep(node) && !node.isDisposed()) node.dispose();
    await doc.transform(
      dedup(),
      weld(),
      prune({ keepLeaves: false, keepExtras: true, keepAttributes: true }),
      forDrawing,
      // 'high' packs normals as octahedra in two bytes: a quarter less to download than plain ones
      meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeTexcoord: 14 }),
    );
    const dst = out(`public/models/${name}.glb`);
    await io.write(dst, doc);
    console.log(`[assets] ${name}.glb ${(was / 1e6).toFixed(2)} MB -> ${(fs.statSync(dst).size / 1e6).toFixed(2)} MB`);
  }
  const json = out('public/models/studio.json');
  const meta = JSON.parse(fs.readFileSync(json, 'utf8'));
  meta.rear = REAR;
  fs.writeFileSync(json, JSON.stringify(meta, null, 2));
}

async function atlasPreviews() {
  // The studio shows these first (a few hundred KB in all), then swaps in the full atlases.
  const dir = out('public/textures');
  // _lo: shown first everywhere; _md: the sharp set for tablets and low-memory devices, where the
  // full one is any bigger. studio.json lists those that have one (the rest use the full one).
  const medium = [];
  const tiers = { lo: { albedo: 1024, light_evening: 512, light_day: 512 }, md: { albedo: 2048, light_evening: 1024, light_day: 1024 } };
  for (const g of ['floor', 'walls', 'furniture', 'props', 'quests', 'shoes', 'arcade', 'lookout']) {
    for (const [tier, sizes] of Object.entries(tiers)) {
      for (const [kind, px] of Object.entries(sizes)) {
        const src = path.join(dir, `${g}_${kind}.webp`);
        if (!exists(src)) continue;
        const meta = await sharp(src).metadata();
        const dst = path.join(dir, `${g}_${kind}_${tier}.webp`);
        if (tier === 'md') {
          if ((meta.width ?? 0) <= px) {
            fs.rmSync(dst, { force: true });
            continue;
          }
          medium.push(`${g}_${kind}`);
        }
        await sharp(src).resize(px, px).webp({ quality: tier === 'lo' ? 80 : 86, effort: 6 }).toFile(dst);
      }
    }
  }
  const json = out('public/models/studio.json');
  const meta = JSON.parse(fs.readFileSync(json, 'utf8'));
  meta.medium = medium;
  fs.writeFileSync(json, JSON.stringify(meta, null, 2));
  console.log('[assets] atlas previews written');
}

async function stills() {
  // Cycles renders of the home view: references for QA and illustrations for the build notes.
  // (The page hero and social card are WebGL captures, see scripts/qa/posters.mjs.)
  const dir = out('blender/out/stills');
  if (!exists(dir)) return;
  for (const state of ['evening', 'day']) {
    const p = path.join(dir, `hero_${state}.png`);
    if (!exists(p)) continue;
    await sharp(p).resize(1600, 900).jpeg({ quality: 82, mozjpeg: true }).toFile(out(`public/img/cycles-${state}.jpg`));
  }
  console.log('[assets] stills written');
}

async function envMaps() {
  const dir = out('blender/out/env');
  if (!exists(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.hdr')) fs.copyFileSync(path.join(dir, f), out('public/textures', f));
  }
  console.log('[assets] env maps copied');
}

async function printedArt() {
  // the one-page CV printed on the desk (blender/out/art/cv_page.png, a render of the original
  // portfolio's CV): the browser shows it on the sheet you pick up
  const src = out('blender/out/art/cv_page.png');
  if (!exists(src)) return;
  await sharp(src).resize(1400).webp({ quality: 90, effort: 6 }).toFile(out('public/textures/cv_page.webp'));
  console.log('[assets] printed CV written');
}

fs.mkdirSync(out('public/models'), { recursive: true });
fs.mkdirSync(out('public/textures'), { recursive: true });
fs.mkdirSync(out('public/img'), { recursive: true });
// node scripts/optimize-assets.mjs [models|atlases|stills|env|cv …]: all of it, or only some
const only = process.argv.slice(2);
const step = async (name, run) => { if (!only.length || only.includes(name)) await run(); };
await step('models', optimizeGlb);
await step('atlases', atlasPreviews);
await step('stills', stills);
await step('env', envMaps);
await step('cv', printedArt);
