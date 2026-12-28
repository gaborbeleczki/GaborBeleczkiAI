// The Global AI Innovator programme on the portfolio page at /page/.
//
// The portfolio export dropped the programme: its case sheet, the animated hub-and-spoke figure,
// its line in the role, its mention in duty 05, the FAQ answer that described it, and its lines in
// the two CVs the page offers. This site keeps it, so restoreInnovator() puts it back into an
// export, and `npm run portfolio:sync` runs it on every new export so a later sync does not drop
// it again. Every step checks first and leaves the export alone where the programme is already
// there; a step whose anchor has moved in a new export is reported, never forced. The 80+ figure
// stays out: the figure is the export's own `hubViz`, with its count label removed.

const TITLE = 'Global AI Innovator programme';

/** The export's own animated figure (pulsing rings, a turning ring round the hub, enablement
 *  flowing out along the spokes and use cases flowing back), as it was before the export dropped it. */
const HUB_VIZ = "  hubViz(R, T = this.TL, H = 280, fill) {\n    const h = React.createElement, W = 640, cx = 320, cy = H / 2, N = 80, f = n => n.toFixed(1);\n    const ry1 = Math.min(150, (H / 2 - 14) / 1.45), rx1 = 205, hr = Math.max(16, Math.min(26, ry1 * 0.26));\n    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;\n    const P = (a, t) => [cx + rx1 * t * Math.cos(a), cy + ry1 * t * Math.sin(a)];\n    const edge = p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy); return [cx + dx / l * (hr + 4), cy + dy / l * (hr + 4)]; };\n    const inn = [], ch = [];\n    for (let i = 0; i < N; i++) {\n      const a = -Math.PI / 2 + i / N * Math.PI * 2; inn.push({ a, p: P(a, 1), c: [] });\n      const c = 1 + Math.floor(rnd() * 3);\n      for (let j = 0; j < c; j++) { const q = { i, p: P(a + (rnd() - 0.5) * 0.07, 1.16 + rnd() * 0.27) }; ch.push(q); inn[i].c.push(q); }\n    }\n    const fade = (dl, d = 0.5) => R ? { animation: `vizFade ${d}s ease-out ${dl.toFixed(2)}s both` } : undefined;\n    const ln = (a, b) => `M${f(a[0])},${f(a[1])} L${f(b[0])},${f(b[1])}`;\n    const kids = [];\n    if (R) [0, 2].forEach(b => { const t = { dur: '4s', begin: (b + 1.6) + 's', repeatCount: 'indefinite' }; kids.push(h('ellipse', { key: 'pu' + b, cx, cy, rx: hr, ry: hr, fill: 'none', stroke: T.ink, strokeWidth: 1, strokeOpacity: 0 },\n      h('animate', { attributeName: 'rx', values: `${hr};${rx1 * 1.45}`, ...t }), h('animate', { attributeName: 'ry', values: `${hr};${ry1 * 1.45}`, ...t }), h('animate', { attributeName: 'stroke-opacity', values: '0.5;0', ...t }))); });\n    kids.push(h('ellipse', { key: 'r1', cx, cy, rx: rx1, ry: ry1, fill: 'none', stroke: T.div, strokeDasharray: '2 5' }));\n    kids.push(h('path', { key: 'sp', d: inn.map(n => ln(edge(n.p), n.p)).join(' '), stroke: T.div, strokeWidth: 0.8, fill: 'none', style: fade(0.1, 0.8) }));\n    kids.push(h('path', { key: 'cl', d: ch.map(c => ln(inn[c.i].p, c.p)).join(' '), stroke: T.div, strokeWidth: 0.7, fill: 'none', style: fade(1.3, 0.8) }));\n    kids.push(h('path', { key: 'mesh', d: ch.filter((c, k) => k % 3 === 0 && ch[k + 1] && ch[k + 1].i !== c.i).map((c, k) => ln(c.p, ch[ch.indexOf(c) + 1].p)).join(' '), stroke: T.soft, strokeOpacity: 0.6, strokeWidth: 0.8, strokeDasharray: '1 3', fill: 'none', style: fade(1.6, 0.8) }));\n    ch.forEach((c, k) => kids.push(h('circle', { key: 'c' + k, cx: f(c.p[0]), cy: f(c.p[1]), r: 2, fill: T.soft, style: fade(1.3 + c.i * 0.012) })));\n    inn.forEach((n, i) => kids.push(h('rect', { key: 'n' + i, x: f(n.p[0] - 3), y: f(n.p[1] - 3), width: 6, height: 6, fill: T.ink, style: fade(0.3 + i * 0.012, 0.3) })));\n    const tok = (key, pts, dur, begin, c, r) => {\n      if (!R) { const a = pts[1], b = pts[0]; return h('circle', { key, cx: f((a[0] + b[0]) / 2), cy: f((a[1] + b[1]) / 2), r, fill: c }); }\n      const t = { dur: dur + 's', begin: begin + 's', repeatCount: 'indefinite' };\n      return h('circle', { key, r, fill: c, opacity: 0 }, h('animateMotion', { path: 'M' + pts.map(p => f(p[0]) + ',' + f(p[1])).join(' L'), ...t }), h('animate', { attributeName: 'opacity', values: '0;1;1;0', keyTimes: '0;0.08;0.9;1', ...t }));\n    };\n    for (let j = 0; j < 12; j++) { const n = inn[(j * 7 + 3) % N]; kids.push(tok('o' + j, [edge(n.p), n.p, n.c[0].p], 3.4, 1.8 + j * 0.55, T.tok, 2.6)); }\n    for (let j = 0; j < 7; j++) { const n = inn[(j * 11 + 41) % N]; kids.push(tok('i' + j, [n.c[n.c.length - 1].p, n.p, edge(n.p)], 3.8, 2.4 + j * 0.6, T.red, 3)); }\n    kids.push(h('g', { key: 'hub' },\n      h('circle', { cx, cy, r: hr, stroke: T.ink, strokeWidth: 1.5, style: { fill: T.node } }),\n      h('circle', { cx, cy, r: hr + 7, fill: 'none', stroke: T.ink, strokeOpacity: 0.5, strokeDasharray: '3 4' }, R ? h('animateTransform', { attributeName: 'transform', type: 'rotate', from: `0 ${cx} ${cy}`, to: `360 ${cx} ${cy}`, dur: '24s', repeatCount: 'indefinite' }) : null),\n      h('path', { d: `M${cx - 7},${cy} H${cx + 7} M${cx},${cy - 7} V${cy + 7}`, stroke: T.ink, strokeWidth: 1.5 })));\n    return this.svgWrap(W, H, kids, [\n      this.ann('hl', 50, (cy + hr + 17) / H * 100, 'Hub', { c: T.ink, bg: T.node, pad: '0 6px' }),\n      this.ann('il', 50, (cy - ry1 * 0.6) / H * 100, 'Innovators & ambassadors', { c: T.ink, bg: T.node, pad: '2px 8px' }),\n      this.ann('cl', 50, (cy + ry1 * 1.3) / H * 100, 'AI champions', { c: T.ann, bg: T.node, pad: '2px 8px' }),\n      this.ann('lg1', 0, 0, '● Enablement out', { tf: 'translate(0,0)', c: T.tok, fs: 11 }),\n      this.ann('lg2', 0, 0, '● Use cases back', { tf: 'translate(0,18px)', c: T.red, fs: 11 })\n    ], null, fill);\n  }";

const pad = (n: number) => String(n).padStart(2, '0');

export interface Restored {
  html: string;
  /** steps that changed the export */
  applied: string[];
  /** steps whose anchor was not found: the export changed shape there */
  missed: string[];
}

type Step = (name: string, fn: (t: string) => string | null) => void;

/** Edits the JSON held in one of the bundle's <script type="…"> blocks, keeping its encoding. */
export function editScript<T>(html: string, type: string, fn: (v: T) => T): string | null {
  const open = `<script type="${type}">`;
  const a = html.indexOf(open);
  const b = a < 0 ? -1 : html.indexOf('</script>', a);
  if (a < 0 || b < 0) return null;
  const raw = html.slice(a + open.length, b);
  const lead = raw.match(/^\s*/)![0];
  const trail = raw.match(/\s*$/)![0];
  const v = fn(JSON.parse(raw) as T);
  return html.slice(0, a + open.length) + lead + JSON.stringify(v).replace(/<\//g, '<\\u002F') + trail + html.slice(b);
}

/** Runs named steps over a page template, recording what changed and what could not be found. */
function patchTemplate(html: string, label: string, applied: string[], missed: string[], steps: (step: Step) => void): string {
  const out = editScript<string>(html, '__bundler/template', (t0) => {
    let t = t0;
    steps((name, fn) => {
      const r = fn(t);
      if (r === null) missed.push(`${label}${name}`);
      else if (r !== t) {
        t = r;
        applied.push(`${label}${name}`);
      }
    });
    return t;
  });
  if (out === null) missed.push(`${label}template`);
  return out ?? html;
}

/** Where the case sheets sit in a page's script. */
function caseList(t: string) {
  const s = t.indexOf('\n  cases = [\n');
  const e = s < 0 ? -1 : t.indexOf('\n  ];', s);
  if (s < 0 || e < 0) return null;
  const parts = t.slice(s, e).split(/(?=\n    \{ n: ')/); // [header, sheet 01, sheet 02, …]
  return { s, e, parts, at: (title: string) => parts.findIndex((p) => p.includes(`title: '${title}'`)) - 1 };
}

/** Puts the programme's sheet after the adoption programme; later sheets, and references to them, move up one. */
function insertCase(t: string, entry: (n: string, prev: string) => string, crossRef: boolean): string | null {
  const list = caseList(t);
  if (!list) return null;
  if (list.at(TITLE) >= 0) return t;
  const ai = list.at('Finance AI adoption programme') + 1;
  if (ai < 1) return null;
  const n = Number(list.parts[ai].match(/\{ n: '(\d+)'/)![1]) + 1;
  t = t.replace(/\(Sheet (\d\d)\)/g, (m, k) => (Number(k) >= n ? `(Sheet ${pad(Number(k) + 1)})` : m));
  const { s, e, parts } = caseList(t)!;
  const rest = parts.slice(ai + 1).map((p) => p.replace(/\{ n: '(\d+)'/, (_, k) => `{ n: '${pad(Number(k) + 1)}'`));
  let adopt = parts[ai];
  if (crossRef && !adopt.includes('Innovator')) adopt = adopt.replace(/(did: \[[^\]]*)\]/, (_, g) => `${g}, 'Scaled through the ${TITLE} and its AI champions (Sheet ${pad(n)}).']`);
  if (!rest.length) adopt += ',';
  const sheet = `\n    ${entry(pad(n), pad(n - 1))}${rest.length ? ',' : ''}`;
  return t.slice(0, s) + [...parts.slice(0, ai), adopt, sheet, ...rest].join('') + t.slice(e);
}

/** Adds the programme to the current role's bullet list in a CV page. */
function cvRoleBullet(t: string): string | null {
  const s = t.indexOf('>Strategy and delivery.</strong>');
  const ul = s < 0 ? -1 : t.indexOf('</ul>', s);
  if (ul < 0) return null;
  if (t.slice(s, ul).includes('Innovator')) return t;
  const li = t.lastIndexOf('<li>', s);
  const strong = t.slice(li + 4, s); // the list's own <strong …> opening tag
  const indent = t.slice(t.lastIndexOf('\n', li) + 1, li);
  const item = `${indent}<li>${strong}>${TITLE}.</strong> Co-organised a global network of AI innovators and ambassadors who run a decentralised network of AI champions, delivering innovation hub-and-spoke.</li>\n`;
  const at = t.lastIndexOf('\n', ul) + 1;
  return t.slice(0, at) + item + t.slice(at);
}

export function restoreInnovator(html: string): Restored {
  const applied: string[] = [];
  const missed: string[] = [];

  html = patchTemplate(html, '', applied, missed, (step) => {
    // the case sheet, after the adoption programme it scales
    step('case sheet', (t) =>
      insertCase(
        t,
        (n, prev) =>
          `{ n: '${n}', kicker: 'Network', title: '${TITLE}', summary: 'A global network of innovators and ambassadors who run a decentralised network of AI champions, delivering innovation hub-and-spoke.',` +
          `\n      did: ['Co-organised the programme for a global network of AI innovators and ambassadors.', 'Innovators and ambassadors drive a decentralised network of AI champions inside their teams.', 'The hub sends out training, tooling and standards; use cases come back to be shared and reused.', 'Works hand in hand with the Finance AI adoption programme (Sheet ${prev}).'],` +
          `\n      outcomes: [{ v: 'Hub & spoke', l: 'Delivery model' }, { v: 'Two-way', l: 'Training out from the hub, use cases back for reuse' }],` +
          `\n      tags: ['Community building', 'AI champions', 'Hub-and-spoke', 'Change management'] }`,
        true,
      ),
    );

    // "Sheet 05 / 07", the placeholder count, and one tilt per sheet
    step('sheet count', (t) => {
      const list = caseList(t);
      const count = list ? list.parts.length - 1 : 0;
      if (!count || !/Sheet \{\{ cur\.n \}\} \/ \d\d/.test(t)) return null;
      return t
        .replace(/Sheet \{\{ cur\.n \}\} \/ \d\d/, `Sheet {{ cur.n }} / ${pad(count)}`)
        .replace(/(<sc-for list="\{\{ cases \}\}" as="c" hint-placeholder-count=")\d+"/, `$1${count}"`);
    });
    step('sheet tilt', (t) => {
      const list = caseList(t);
      const count = list ? list.parts.length - 1 : 0;
      const m = t.match(/\n  rots = \[([^\]]*)\];/);
      if (!m || !count) return null;
      const rots = m[1].split(',').map((x) => x.trim()).filter(Boolean);
      if (rots.length >= count) return t;
      const more = ['1.8', '-1.5', '2.0', '-2.1'];
      for (let k = 0; rots.length < count; k++) rots.push(more[k % more.length]);
      return t.replace(m[0], `\n  rots = [${rots.join(', ')}];`);
    });

    // the figure: registered under the sheet's index, and the export's own hubViz drawing it
    step('figure', (t) => {
      const idx = caseList(t)?.at(TITLE) ?? -1;
      const s = t.indexOf('\n  vizMeta = {\n');
      const e = s < 0 ? -1 : t.indexOf('\n  };', s);
      if (s < 0 || e < 0 || idx < 0) return null;
      let meta = t.slice(s, e);
      if (meta.includes("fn: 'hubViz'")) return t;
      // figures of later sheets move up one, and so do the references to them
      meta = meta.replace(/\n    (\d+): \{/g, (m, k) => (Number(k) >= idx ? `\n    ${Number(k) + 1}: {` : m));
      meta +=
        `,\n    ${idx}: { fn: 'hubViz', fig: 'Fig. 05 · Hub and spoke: innovators, their champions, use cases coming back', cols: 'repeat(4,minmax(0,1fr))', labels: [` +
        `\n      { t: 'Hub', d: 'Training, tooling and standards go out' }, { t: 'Spokes', d: 'Innovators and ambassadors, globally' },` +
        `\n      { t: 'Champions', d: 'Decentralised, delivering in their teams' }, { t: 'Return', d: 'Use cases flow back to the hub' }] }`;
      return (t.slice(0, s) + meta + t.slice(e)).replace(/this\.vizMeta\[(\d+)\]/g, (m, k) => (Number(k) >= idx ? `this.vizMeta[${Number(k) + 1}]` : m));
    });
    step('animation', (t) => {
      if (t.includes('hubViz(R')) return t;
      const s = t.indexOf('\n  adoptViz(');
      const e = s < 0 ? -1 : t.indexOf('\n  }\n', s);
      if (e < 0) return null;
      return t.slice(0, e + 4) + '\n' + HUB_VIZ + t.slice(e + 4);
    });

    // duty 05 names the programme again
    step('duty 05', (t) => {
      const m = t.match(/\{ n: '05', t: 'Adoption at scale',[^\n]*?d: '([^'\n]*)' \}/);
      if (!m) return null;
      if (m[1].includes('Innovator')) return t;
      const was = 'Drive adoption through pilots, enablement and embedding into daily Finance operations, so tools reach real usage rather than shelfware.';
      if (m[1] !== was) return null;
      const now = `Drive adoption through pilots, enablement and the ${TITLE}, embedding AI into daily Finance operations, so tools reach real usage rather than shelfware.`;
      return t.replace(m[0], m[0].replace(`d: '${was}'`, `d: '${now}'`));
    });

    // the current role lists it again
    step('role', (t) => {
      const s = t.indexOf("{ h: 'Strategy and delivery'");
      const e = s < 0 ? -1 : t.indexOf('}]', s);
      if (e < 0) return null;
      if (t.slice(s, e).includes(`h: '${TITLE}'`)) return t;
      const item = `,\n     { h: '${TITLE}', t: 'Co-organised a global network of AI innovators and ambassadors who run a decentralised network of AI champions, delivering innovation hub-and-spoke: training out from the hub, use cases back for reuse.' }`;
      return t.slice(0, e + 1) + item + t.slice(e + 1);
    });

    // the FAQ answer that described it, after "How do you evaluate AI tools?" as before
    step('FAQ', (t) => {
      const s = t.indexOf('\n  faqs = [\n');
      const e = s < 0 ? -1 : t.indexOf('\n  ];', s);
      if (e < 0) return null;
      const q = 'How do you build AI capability in a team?';
      let faqs = t.slice(s, e);
      if (!faqs.includes(`q: '${q}'`)) {
        const item = `\n    { q: '${q}', a: 'I design training for the audience in front of me. I designed and ran AI training programmes for Finance, organised a Global AI Immersion Week with 2,500 attendees, run bi-weekly executive coaching for senior management, and publish regular global tooling updates so teams stay current. I also co-organised a ${TITLE}: innovators and ambassadors who run a decentralised network of AI champions, hub-and-spoke.' },`;
        const after = faqs.indexOf("\n    { q: 'How do you evaluate AI tools?'");
        const end = after < 0 ? -1 : faqs.indexOf('\n', after + 1);
        if (end > 0) faqs = faqs.slice(0, end) + item + faqs.slice(end);
        else faqs = faqs.replace(/\n    \{ q: [^\n]*\}$/, (last) => `${last},${item.slice(0, -1)}`);
        if (!faqs.includes(`q: '${q}'`)) return null;
      }
      const count = (faqs.match(/\n    \{ q: '/g) ?? []).length;
      // "ask-gabor · 3/9 answered" and the placeholder count follow the list
      return (t.slice(0, s) + faqs + t.slice(e))
        .replace(/(\{\{ askedCount \}\}\/)\d+( answered)/, `$1${count}$2`)
        .replace(/(<sc-for list="\{\{ prompts \}\}" as="p" hint-placeholder-count=")\d+"/, `$1${count}"`);
    });
  });

  // the two CVs the page offers, each a bundle of its own inside the export
  let ext: { id: string; uuid: string }[] = [];
  try {
    const m = html.match(/<script type="__bundler\/ext_resources">([\s\S]*?)<\/script>/);
    ext = m ? JSON.parse(m[1]) : [];
  } catch {
    /* no CVs listed */
  }
  for (const [id, label] of [['cvOne', 'one-page CV'], ['cvLong', 'long CV']] as const) {
    const uuid = ext.find((e) => e.id === id)?.uuid;
    if (!uuid) {
      missed.push(label);
      continue;
    }
    const next = editScript<Record<string, { data: string; compressed?: boolean | string; mime?: string }>>(html, '__bundler/manifest', (man) => {
      const r = man[uuid];
      if (!r) return man;
      const zlib = process.getBuiltinModule('node:zlib');
      let buf = Buffer.from(r.data, 'base64');
      const gz = buf[0] === 0x1f && buf[1] === 0x8b;
      if (gz) buf = zlib.gunzipSync(buf);
      const inner = buf.toString('utf8');
      const patched = patchTemplate(inner, `${label}: `, applied, missed, (step) => {
        if (id === 'cvOne') step('role', cvRoleBullet);
        else {
          // the long CV's two A4 pages are full, so the programme joins lines that are already there,
          // worded to wrap to the same number of lines (measured): nothing moves on either page
          step('role', (t) => {
            const was = 'Drive adoption through pilots, enablement and embedding into daily Finance operations, so tools reach real usage rather than shelfware.';
            const s = t.indexOf('>Adoption at scale.</strong> ');
            if (s < 0) return null;
            const line = t.slice(s, t.indexOf('</li>', s));
            if (line.includes('Innovator')) return t;
            if (!line.endsWith(was)) return null;
            return t.slice(0, s) + line.replace(was, `Drive adoption through pilots, enablement and the ${TITLE}, embedding AI into daily Finance operations so tools reach real usage.`) + t.slice(s + line.length);
          });
          step('selected work', (t) => {
            const list = caseList(t);
            if (!list) return null;
            if (list.parts.some((p) => p.includes('Innovator'))) return t;
            const was = "summary: 'AI training tailored for Finance audiences, built to move tools from licence to daily use.'";
            if (!t.includes(was)) return null;
            return t.replace(was, `summary: 'AI training for Finance audiences, scaled through the ${TITLE} to move tools from licence to daily use.'`);
          });
        }
      });
      if (patched === inner) return man;
      const out = Buffer.from(patched, 'utf8');
      return { ...man, [uuid]: { ...r, data: (gz ? zlib.gzipSync(out) : out).toString('base64') } };
    });
    if (next === null) missed.push(label);
    else html = next;
  }

  return { html, applied, missed };
}
