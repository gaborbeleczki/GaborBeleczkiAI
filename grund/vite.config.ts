import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
/** some hosts serve .bin only as a download, so the build carries the packed model as text in .json */
const packBin = (): Plugin => ({ name: 'pack-bin', apply: 'build', closeBundle() { for (const n of ['human', 'anim']) { const f = `dist/human/${n}.bin`; writeFileSync(`dist/human/${n}.json`, JSON.stringify(readFileSync(f).toString('base64'))); rmSync(f); } } });
export default defineConfig({ base: './', plugins: [packBin()], build: { target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 }, server: { port: 5199 } });
