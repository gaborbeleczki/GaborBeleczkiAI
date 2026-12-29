import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
/** the player files live in a folder named after their contents, so a browser never mixes old and new ones */
const stamp = () => { const h = createHash('sha256'); for (const f of readdirSync('public/human').sort()) h.update(f).update(readFileSync(`public/human/${f}`)); return `human-${h.digest('hex').slice(0, 8)}/`; };
/** some hosts serve .bin only as a download, so the build carries the packed model as text in .json */
const packBin = (dir: string): Plugin => ({ name: 'pack-bin', apply: 'build', closeBundle() {
  for (const n of ['human', 'anim', 'moves']) { const f = `dist/human/${n}.bin`; writeFileSync(`dist/human/${n}.json`, JSON.stringify(readFileSync(f).toString('base64'))); rmSync(f); }
  renameSync('dist/human', `dist/${dir}`);
} });
export default defineConfig(({ command }) => { const dir = command === 'build' ? stamp() : 'human/'; return { base: './', define: { __HUMAN__: JSON.stringify(dir) }, plugins: [packBin(dir)], build: { target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 }, server: { port: 5199 } }; });
