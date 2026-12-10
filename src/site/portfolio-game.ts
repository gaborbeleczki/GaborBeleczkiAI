// The console in the studio plays the game from Gábor's portfolio page ("A day in the role"),
// not a copy of it: at build time this reads the portfolio's own export, unpacks the game module
// and the five duties it is played with, and hands both to the studio as one virtual module.
// Replace the export (npm run portfolio:sync -- <file>) and the next build plays the new game.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';

/** The portfolio, as exported: the page at /page/original/ and the source of the console's game. */
export const PORTFOLIO_EXPORT = 'public/page/original/index.html';

interface Extracted {
  code: string;
  duties: string;
  sha: string;
  bytes: number;
}

function block(html: string, type: string): string {
  const open = `<script type="${type}">`;
  const i = html.indexOf(open);
  if (i < 0) throw new Error(`no ${type} block`);
  const j = html.indexOf('</script>', i + open.length);
  return html.slice(i + open.length, j).trim();
}

/** The array literal after `duties = [`, matched bracket for bracket (strings respected). */
function arrayAfter(src: string, marker: string): string {
  const i = src.indexOf(marker);
  if (i < 0) throw new Error(`no "${marker}"`);
  let k = src.indexOf('[', i);
  const start = k;
  let depth = 0;
  let quote = '';
  for (; k < src.length; k++) {
    const c = src[k];
    if (quote) {
      if (c === '\\') k++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) return src.slice(start, k + 1);
    }
  }
  throw new Error(`unbalanced "${marker}"`);
}

/** Unpack the portfolio's game ("roleGame") and its duties from a bundled export. */
export function extractPortfolioGame(html: string): Extracted {
  const manifest = JSON.parse(block(html, '__bundler/manifest')) as Record<string, { mime?: string; data: string; compressed?: boolean | string }>;
  const ext = JSON.parse(block(html, '__bundler/ext_resources')) as { id: string; uuid: string }[];
  const entry = ext.find((e) => e.id === 'roleGame');
  if (!entry) throw new Error('the export has no roleGame resource');
  const res = manifest[entry.uuid];
  if (!res) throw new Error('roleGame is not in the manifest');
  let buf = Buffer.from(res.data, 'base64');
  if (res.compressed || (buf[0] === 0x1f && buf[1] === 0x8b)) buf = zlib.gunzipSync(buf);
  const code = buf.toString('utf8');
  if (!/export\s+function\s+mount\s*\(/.test(code)) throw new Error('roleGame has no mount()');
  // the template is one JSON string holding the page's markup and its script
  const template = JSON.parse(block(html, '__bundler/template')) as string;
  const duties = arrayAfter(template, 'duties = [');
  return { code, duties, sha: createHash('sha1').update(code).update(duties).digest('hex').slice(0, 10), bytes: code.length };
}

export const VIRTUAL_ID = 'virtual:portfolio-game';

/**
 * The module the studio imports. The game's own code, as it is on the portfolio, plus:
 *   portfolioDuties  the five duties the page mounts it with
 *   portfolioGame    where it came from (or why it could not be read)
 * If the export cannot be read the build still succeeds and the console says so.
 */
export function portfolioGameModule(file = PORTFOLIO_EXPORT): { code: string; ok: boolean; reason?: string } {
  try {
    const g = extractPortfolioGame(fs.readFileSync(file, 'utf8'));
    const info = { ok: true, sha: g.sha, bytes: g.bytes, from: '/page/original/' };
    return {
      ok: true,
      code: `${g.code}\nexport const portfolioDuties = ${g.duties};\nexport const portfolioGame = ${JSON.stringify(info)};\n`,
    };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      reason,
      code: `export const mount = null;\nexport const portfolioDuties = [];\nexport const portfolioGame = ${JSON.stringify({ ok: false, reason })};\n`,
    };
  }
}
