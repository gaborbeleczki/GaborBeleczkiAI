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
