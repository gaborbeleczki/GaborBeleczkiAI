import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
const files = (d: string): string[] => readdirSync(d).sort().flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`).map((x) => `${f}/${x}`) : [f]));
/** every public folder gets a name made from its contents, so a browser never mixes old and new files */
const stamps = () => Object.fromEntries(readdirSync('public').map((d) => { const h = createHash('sha256'); for (const f of files(`public/${d}`)) h.update(f).update(readFileSync(`public/${d}/${f}`)); return [d, `${d}-${h.digest('hex').slice(0, 8)}`]; }));
/** some hosts serve .bin only as a download, so the build carries packed numbers as text in .json */
const pack = (dirs: Record<string, string>): Plugin => { let out = 'dist'; return { name: 'pack', apply: 'build', configResolved(c) { out = c.build.outDir; }, closeBundle() {
  for (const [d, to] of Object.entries(dirs)) { for (const f of files(`${out}/${d}`)) if (f.endsWith('.bin')) { const p = `${out}/${d}/${f}`; writeFileSync(p.replace(/bin$/, 'json'), JSON.stringify(readFileSync(p).toString('base64'))); rmSync(p); } renameSync(`${out}/${d}`, `${out}/${to}`); }
} }; };
export default defineConfig(({ command }) => { const dirs = command === 'build' ? stamps() : {}; return { base: './', define: { __DIRS__: JSON.stringify(dirs) }, plugins: [pack(dirs)], build: { target: 'es2022', chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 }, server: { port: 5199 } }; });
