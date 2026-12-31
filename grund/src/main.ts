import '@fontsource/saira-extra-condensed/800.css';
import '@fontsource/saira-extra-condensed/700.css';
import '@fontsource-variable/archivo';
import './ui/style.css';
import { PerspectiveCamera } from 'three';
import { parseDb } from './core/db.ts';
import { app } from './game/app.ts';
import { h } from './ui/dom.ts';
import { t } from './ui/i18n.ts';
import { home } from './ui/home.ts';
import { asset } from './core/asset.ts';
(async () => {
  const cv = document.getElementById('gl') as HTMLCanvasElement, ui = document.getElementById('ui')!; const bar = h('i'), boot = h('div.boot', null, h('b', null, 'GRUND'), h('div.ld-bar', null, bar)); ui.append(boot); const p = (f: number) => (bar.style.transform = `scaleX(${f})`);
  try { app.init(cv, ui); p(0.1); const [j] = await Promise.all([fetch(asset('data/db.json')).then((r) => r.json()), app.lib.load('human/', (f) => p(0.2 + f * 0.6)), document.fonts.load("800 40px 'Saira Extra Condensed'", 'Őű').catch(() => {}), document.fonts.load("800 40px 'Archivo Variable'", 'Őű').catch(() => {})]); app.db = parseDb(j); p(0.9); await home(); p(1); boot.classList.add('out'); setTimeout(() => boot.remove(), 600); (window as any).ready = true; if (location.hash === '#dev') { const w = window as any; w.app = app; w.app.mkcam = () => new PerspectiveCamera(45, 1, 0.1, 1600); const er = app.eng.render.bind(app.eng); /* headless stepping for tests: advance n frames, draw only the last */ w.ff = (n: number, f?: (i: number) => any, draw = true) => { const L = app.loop ?? w.held; app.loop = null; const R = app.eng.render; app.eng.render = () => {}; let l = L; let i = 0; for (; i < n && l; i++) { if (f?.(i) === 'stop') break; app.ctl.poll(); l(1 / 60); if (app.loop) { l = app.loop; app.loop = null; } } app.eng.render = er; void R; if (l && draw) l(1 / 600); w.held = l; return i; }; w.go = () => { app.loop = w.held; }; } }
  catch (e) { console.error(e); boot.append(h('p', { style: { maxWidth: '40ch', textAlign: 'center' } }, t('loading') === 'Betöltés' ? 'A játék nem tudott elindulni. WebGL 2-re és friss böngészőre van szükség.' : 'The game could not start. It needs WebGL 2 and an up-to-date browser.'), h('small', null, String((e as Error).message ?? e))); }
})();
