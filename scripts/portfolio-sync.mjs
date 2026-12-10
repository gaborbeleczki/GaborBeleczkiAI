// Bring the portfolio export up to date: the page at /page/original/ and the game the studio's
// console plays both come from public/page/original/index.html.
//
//   npm run portfolio:sync -- <exported portfolio .html>
//
// Takes the portfolio as exported (or as saved from its artifact page), checks that the game
// and its duties can be read from it, and replaces the copy in the repo. The next build plays it.
// It also puts the Global AI Innovator programme back where an export has dropped it.
import fs from 'node:fs';
import { extractPortfolioGame, PORTFOLIO_EXPORT } from '../src/site/portfolio-game.ts';
import { restoreInnovator } from '../src/site/portfolio-innovator.ts';
import { splitCvs } from '../src/site/portfolio-split.ts';
import path from 'node:path';

const src = process.argv[2];
if (!src) {
  console.error('usage: npm run portfolio:sync -- <exported portfolio .html>');
  process.exit(2);
}
let html = fs.readFileSync(src, 'utf8');
// a page saved from the artifact viewer comes inside the viewer's own small skeleton
const inner = html.indexOf('<!DOCTYPE html>');
if (inner > 0 && /^<!doctype html><html><head><meta charset=utf8>/i.test(html.slice(0, 60))) {
  html = html.slice(inner).replace(/<\/body><\/html>\s*$/, '').trimEnd() + '\n';
}
// the site keeps the Global AI Innovator programme, with its animated figure, even where the
// export has dropped it (see src/site/portfolio-innovator.ts)
const innovator = restoreInnovator(html);
html = innovator.html;
// the two CVs ride inside the export; they become pages of their own beside it, fetched only
// when someone opens one (see src/site/portfolio-split.ts)
const split = splitCvs(html);
html = split.html;
const next = extractPortfolioGame(html);
let prev = null;
try {
  prev = extractPortfolioGame(fs.readFileSync(PORTFOLIO_EXPORT, 'utf8'));
} catch {
  /* no usable copy yet */
}
fs.writeFileSync(PORTFOLIO_EXPORT, html);
for (const f of split.files) {
  const out = path.join(path.dirname(PORTFOLIO_EXPORT), f.path);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, f.html);
}
console.log(`portfolio export → ${PORTFOLIO_EXPORT} (${(html.length / 1e6).toFixed(2)} MB)`);
console.log(`  game ${next.bytes} bytes, version ${next.sha}${prev ? (prev.sha === next.sha ? ' (unchanged)' : ` (was ${prev.sha})`) : ''}`);
if (prev && prev.duties !== next.duties) console.log('  the duties changed');
if (innovator.applied.length) console.log(`  Innovator programme restored: ${innovator.applied.join(', ')}`);
if (split.moved.length) console.log(`  CVs as pages of their own: ${split.files.map((f) => f.path).join(', ')} (${split.moved.join(', ')})`);
if (split.missed.length) console.warn(`  CVs left inside the export: ${split.missed.join(', ')} (this export changed shape there)`);
if (innovator.missed.length) console.warn(`  Innovator programme: could not find ${innovator.missed.join(', ')} in this export (it changed shape there); check /page/`);
