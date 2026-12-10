// Bring the portfolio export up to date: the page at /page/original/ and the game the studio's
// console plays both come from public/page/original/index.html.
//
//   npm run portfolio:sync -- <exported portfolio .html>
//
// Takes the portfolio as exported (or as saved from its artifact page), checks that the game
// and its duties can be read from it, and replaces the copy in the repo. The next build plays it.
import fs from 'node:fs';
import { extractPortfolioGame, PORTFOLIO_EXPORT } from '../src/site/portfolio-game.ts';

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
const next = extractPortfolioGame(html);
let prev = null;
try {
  prev = extractPortfolioGame(fs.readFileSync(PORTFOLIO_EXPORT, 'utf8'));
} catch {
  /* no usable copy yet */
}
fs.writeFileSync(PORTFOLIO_EXPORT, html);
console.log(`portfolio export → ${PORTFOLIO_EXPORT} (${(html.length / 1e6).toFixed(2)} MB)`);
console.log(`  game ${next.bytes} bytes, version ${next.sha}${prev ? (prev.sha === next.sha ? ' (unchanged)' : ` (was ${prev.sha})`) : ''}`);
if (prev && prev.duties !== next.duties) console.log('  the duties changed');
