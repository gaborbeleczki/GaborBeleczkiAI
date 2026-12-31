import type { DB } from '../core/db.ts';
import { Engine, type Quality } from '../render/engine.ts';
import { HumanLib } from '../render/human.ts';
import { sound } from '../audio/audio.ts';
import { L, setLang, t, type Lang } from '../ui/i18n.ts';
import { Controls } from './input.ts';
export interface Settings { lang: Lang; quality: Quality; /** the player chose the level, so the game keeps it */ picked?: boolean; auto: boolean; vol: number; voice: boolean; text: boolean; radar: boolean; cam: 'tele' | 'pro' | 'end' | 'high'; diff: number; half: number; seenHelp: boolean }
const DEF: Settings = { lang: (navigator.language || 'hu').startsWith('hu') ? 'hu' : 'en', quality: 'high', auto: true, vol: 0.7, voice: false, text: true, radar: true, cam: 'tele', diff: 1, half: 4, seenHelp: false };
/** localStorage may be blocked; the game then simply forgets */
export const store = { get<T>(k: string): T | null { try { const s = localStorage.getItem('grund.' + k); return s ? (JSON.parse(s) as T) : null; } catch { return null; } }, set(k: string, v: unknown): boolean { try { localStorage.setItem('grund.' + k, JSON.stringify(v)); return true; } catch { return false; } }, del(k: string) { try { localStorage.removeItem('grund.' + k); } catch { /* nothing to remove */ } } };
class App {
  eng!: Engine; lib = new HumanLib(); db!: DB; ctl!: Controls; set: Settings = { ...DEF }; ui!: HTMLElement; loop: ((dt: number) => void) | null = null; private last = 0; fps = 60; frames = 0;
  init(canvas: HTMLCanvasElement, ui: HTMLElement) { const saved = store.get<Partial<Settings>>('settings'); const mobile = matchMedia('(pointer: coarse)').matches; if (!saved && mobile) this.set.quality = 'medium'; Object.assign(this.set, saved ?? {}); setLang(this.set.lang); this.ui = ui; this.eng = new Engine(canvas); this.eng.setQuality(this.set.quality); this.eng.auto = this.set.auto; this.lib.aniso = this.eng.set.aniso; this.eng.tired = () => this.simpler(); sound.vol = this.set.vol; this.ctl = new Controls(); const f = (t: number) => { requestAnimationFrame(f); const dt = Math.min(0.1, (t - this.last) / 1000 || 0.016); this.last = t; if (document.hidden) return; this.fps = this.fps * 0.95 + (1 / Math.max(0.001, dt)) * 0.05; this.frames++; this.ctl.poll(); const l = this.loop; if (l) { l(dt); this.eng.pace(dt * 1000); } }; requestAnimationFrame(f); addEventListener('pointerdown', () => sound.unlock()); addEventListener('keydown', () => sound.unlock()); }
  save() { store.set('settings', this.set); }
  setQuality(q: Quality) { this.set.quality = q; this.eng.setQuality(q); this.lib.aniso = this.eng.set.aniso; this.save(); }
  /** the machine cannot keep up: one level down, unless the player wants this one */
  private simpler() {
    const Q: Quality[] = ['low', 'medium', 'high', 'ultra'], i = Q.indexOf(this.eng.q); if (this.set.picked || i < 1) return false; const n = Q[i - 1]; this.setQuality(n);
    this.notice(L(`Hogy ne akadozzon a kép, a grafikát „${t('q_' + n)}” szintre vettem. A Beállításokban bármikor átállíthatod.`, `Graphics are now on “${t('q_' + n)}” so the picture stays smooth. You can change this in Settings at any time.`)); return true;
  }
  /** a line at the bottom of the screen that leaves by itself */
  notice(s: string) { this.ui.querySelector('.notice')?.remove(); const e = document.createElement('div'); e.className = 'notice'; e.setAttribute('role', 'status'); e.textContent = s; this.ui.append(e); setTimeout(() => e.classList.add('out'), 7000); setTimeout(() => e.remove(), 7600); }
}
export const app = new App();
