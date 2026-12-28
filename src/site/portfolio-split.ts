// The portfolio export carries its two CVs inside it, each a complete page of its own (about
// 760 KB apiece, with their fonts), so every visit to /page/ downloaded and unpacked both before
// anyone asked for a CV. They only open from the CV dialog's buttons and its preview.
//
// The export already knows how to do without them: where its bundle holds no CV it links to a
// file of that name beside the page. So the sync takes them out of the bundle and writes them
// as pages of their own next to it (/page/original/cv-one-pager/ and /page/original/cv-long/),
// pointing the page's fallback at those paths. Same CVs, same buttons, same preview; they are
// fetched when the dialog opens. The preview frame also loads lazily.

import { editScript } from './portfolio-innovator.ts';

export interface SplitCv {
  /** the export without the CVs inside it */
  html: string;
  /** pages to write, relative to the export's folder */
  files: { path: string; html: string }[];
  moved: string[];
  missed: string[];
}

const CVS = [
  { id: 'cvOne', label: 'one-page CV', fallback: "'Gabor%20Beleczki%20CV%20-%20One-pager.html'", dir: 'cv-one-pager' },
  { id: 'cvLong', label: 'long CV', fallback: "'Gabor%20Beleczki%20CV%20-%20Long.html'", dir: 'cv-long' },
] as const;

type Manifest = Record<string, { data: string; compressed?: boolean | string; mime?: string }>;

export function splitCvs(source: string): SplitCv {
  let html = source;
  const files: SplitCv['files'] = [];
  const moved: string[] = [];
  const missed: string[] = [];
  let ext: { id: string; uuid: string }[] = [];
  try {
    const m = html.match(/<script type="__bundler\/ext_resources">([\s\S]*?)<\/script>/);
    ext = m ? JSON.parse(m[1]) : [];
  } catch {
    /* nothing listed */
  }
  const template = html.match(/<script type="__bundler\/template">([\s\S]*?)<\/script>/)?.[1] ?? '';
  for (const cv of CVS) {
    const uuid = ext.find((e) => e.id === cv.id)?.uuid;
    // the page must know where to find it once it is not inside: its fallback names the file
    if (!uuid || !template.includes(JSON.stringify(cv.fallback).slice(1, -1))) {
      missed.push(cv.label);
      continue;
    }
    let page: string | null = null;
    const next = editScript<Manifest>(html, '__bundler/manifest', (man) => {
      const r = man[uuid];
      if (!r) return man;
      const zlib = process.getBuiltinModule('node:zlib');
      let buf = Buffer.from(r.data, 'base64');
      if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
      page = buf.toString('utf8');
      const rest = { ...man };
      delete rest[uuid];
      return rest;
    });
    if (next === null || page === null) {
      missed.push(cv.label);
      continue;
    }
    html = next;
    html =
      editScript<{ id: string; uuid: string }[]>(html, '__bundler/ext_resources', (list) => list.filter((e) => e.uuid !== uuid)) ?? html;
    html =
      editScript<string>(html, '__bundler/template', (t) => t.split(cv.fallback).join(`'${cv.dir}/'`)) ?? html;
    files.push({ path: `${cv.dir}/index.html`, html: page });
    moved.push(cv.label);
  }
  // the CV preview's frame waits until it is shown
  html =
    editScript<string>(html, '__bundler/template', (t) =>
      t.includes('title="CV preview" loading="lazy"') ? t : t.replace('<iframe src="{{ cvHref }}" title="CV preview"', '<iframe src="{{ cvHref }}" title="CV preview" loading="lazy"'),
    ) ?? html;
  return { html, files, moved, missed };
}
