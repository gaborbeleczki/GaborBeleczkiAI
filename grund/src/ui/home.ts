import { app } from '../game/app.ts';
import { controlsPanel, settingsPanel } from '../game/panels.ts';
import { clear, h, seg } from './dom.ts';
import { getLang, setLang, t, L } from './i18n.ts';
import { careerEntry } from './career.ts';
import { quickScreen } from './quick.ts';
import { worldEntry } from '../world/tour.ts';
import { sound } from '../audio/audio.ts';
export const show = (e: HTMLElement) => { app.ui.querySelectorAll('.screen').forEach((x) => x.remove()); app.ui.append(e); return e; };
export function modal(title: string, body: HTMLElement, foot?: HTMLElement[]) { const o = h('div.overlay', { role: 'dialog', 'aria-label': title, onclick: (e: MouseEvent) => { if (e.target === o) o.remove(); } }, h('div.panel', null, h('h2', null, title), body, h('footer', null, foot ?? h('button.btn.pri', { onclick: () => o.remove() }, t('ok'))))); app.ui.append(o); (o.querySelector('button.pri') as HTMLElement | null)?.focus(); return o; }
const CREDITS = () => h('div', { html: `<p>${L('Klubok, játékosok és szezonadatok', 'Clubs, players and season data')}: transfermarkt-datasets (CC0), salimt/football-datasets, vaastav/Fantasy-Premier-League, RSSSF, Nemzeti Sport. ${L('A képességpontokat a játék számolja ezekből.', 'Ability ratings are computed by the game from these.')}</p><p>${L('Emberi testmodell', 'Human body model')}: MakeHuman (CC0). ${L('Mozgásadatok', 'Motion data')}: CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu; BVH: B. Hahne. Three.js (MIT). Saira Extra Condensed, Archivo (OFL).</p><p>${L('Rajongói prototípus: nem hivatalos, egyik klubbal, ligával vagy játékossal sincs kapcsolatban. A címerek és a szponzorok kitaláltak.', 'Fan-made prototype: unofficial and not affiliated with any club, league or player. Crests and sponsors are invented.')}</p>` });
export async function home() {
  const el = h('div.screen.home'); const draw = () => { clear(el); const item = (k: string, on: () => void, tag?: string) => h('button', { onclick: () => { sound.unlock(); sound.click(); on(); } }, h('b', null, t(k)), h('span', null, t(k + '_d')), tag ? h('em', null, tag) : null); el.append(h('h1.mark', null, 'GRUND'), h('p.tag', null, t('tagline')), h('nav.menu', null, item('world', () => worldEntry(home)), item('career', careerEntry), item('quick', () => show(quickScreen(home)))), h('div.hfoot', null, seg([['hu', 'Magyar'], ['en', 'English']], getLang(), (v) => { app.set.lang = v; setLang(v); app.save(); draw(); }, t('language')), h('button.btn.sm', { onclick: () => modal(t('settings'), settingsPanel(false, draw)) }, t('settings')), h('button.btn.sm', { onclick: () => modal(t('controls'), controlsPanel()) }, t('controls')), h('button.btn.sm', { onclick: () => modal(t('credits'), CREDITS()) }, t('credits')))); }; draw(); show(el);
}
