// copies every Hungarian and English line of the browser game into data/text.json. Run: node --experimental-strip-types godot/tools/bake_text.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL('../../src/' + f, import.meta.url), 'utf8'), lit = (s, from, open) => { const i = s.indexOf(from), a = s.indexOf(open, i + from.length); const close = open === '{' ? '\n};' : '];'; return new Function('return ' + s.slice(a, s.indexOf(close, a) + (open === '{' ? 2 : 1)))(); };
const ui = lit(src('ui/i18n.ts'), 'const D: Record<string, [string, string]> =', '{'), say = lit(src('game/commentary.ts'), 'const C: Record<string, Pair[]> =', '{'), tips = lit(src('game/play.ts'), 'const TIPS: [string, string][] =', '[');
writeFileSync(new URL('../data/text.json', import.meta.url), JSON.stringify({ ui, say, tips })); console.log(Object.keys(ui).length, Object.keys(say).length, tips.length);
