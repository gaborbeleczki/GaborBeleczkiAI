type Kid = Node | string | number | null | undefined | false | Kid[];
/** append that skips empty children, so `cond ? node : null` never prints "null" */
function addAll(this: Element, ...k: any[]) { Element.prototype.append.apply(this, k.flat(3).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (typeof x === 'number' ? String(x) : x))); }
/** tiny element builder: h('button.big', {onclick}, 'text') */
export function h<K extends string>(sel: K, props?: Record<string, any> | null, ...kids: Kid[]): any {
  const [tag, ...cls] = sel.split('.'); const e = document.createElement(tag || 'div'); e.append = addAll; if (cls.length) e.className = cls.join(' '); if (props) for (const k in props) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) (e as any)[k] = v; else if (k === 'style' && typeof v === 'object') for (const q in v) q.startsWith('--') ? e.style.setProperty(q, v[q]) : ((e.style as any)[q] = v[q]); else if (k === 'html') e.innerHTML = v; else if (k in e && k !== 'list' && !k.startsWith('aria')) (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  const add = (k: Kid) => { if (Array.isArray(k)) k.forEach(add); else if (k !== null && k !== undefined && k !== false) e.append(typeof k === 'number' ? String(k) : (k as any)); }; kids.forEach(add); return e;
}
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const clear = (e: Element) => { e.replaceChildren(); return e; };
export const seg = (opts: [any, string][], val: any, on: (v: any) => void, label?: string) => { const w = h('div.seg', { role: 'radiogroup', 'aria-label': label }); opts.forEach(([v, s]) => w.append(h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === val), onclick: (e: any) => { w.querySelectorAll('button').forEach((b: any) => b.setAttribute('aria-checked', 'false')); e.currentTarget.setAttribute('aria-checked', 'true'); on(v); } }, s))); return w; };
export const slider = (val: number, on: (v: number) => void, o: { min?: number; max?: number; step?: number; label: string }) => h('input', { type: 'range', min: o.min ?? 0, max: o.max ?? 1, step: o.step ?? 0.05, value: val, 'aria-label': o.label, oninput: (e: any) => on(+e.target.value) });
