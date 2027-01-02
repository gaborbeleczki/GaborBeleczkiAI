// Capture the page's hero images and social card from the live WebGL studio, so they match
// the hero video: public/img/studio-{evening,day}.{webp,jpg} and public/img/og.jpg, plus five
// views for the notes (studio-window-rain, studio-quests, studio-runlog, studio-shoes, studio-scope).
// Drawn at twice the size and scaled down: the software renderer leaves specks along long edges.
import path from 'node:path';
import sharp from 'sharp';
import { CLOCK, ROOT, browser, holdClock, serve, waitForStudio } from './lib.mjs';

export async function posters(base) {
  const b = await browser();
  const img = (f) => path.join(ROOT, 'public', 'img', f);
  const light = async (state) => {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await holdClock(page, CLOCK[state]);
    await page.goto(`${base}/?studio&capture&${state}`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.addStyleTag({ content: '.hud,.spots{display:none!important}' });
    await page.evaluate(() => {
      window.__studio.lookAt(0, 0);
      window.__studio.step(1 / 30, 150);
    });
    const buf = await page.locator('canvas.studio__gl').screenshot({ timeout: 120000 });
    const grab = async (name, prepare, ready) => {
      await page.evaluate(prepare);
      if (ready) await page.waitForFunction(ready, null, { timeout: 30000 });
      const b2 = await page.locator('canvas.studio__gl').screenshot({ timeout: 120000 });
      await sharp(b2).resize(1600, 900).jpeg({ quality: 82, mozjpeg: true }).toFile(img(`${name}.jpg`));
    };
    if (state === 'day') {
      // for the notes: the running shoes in daylight, and the bridge through the telescope
      await grab('studio-shoes', () => (window.__studio.focus('shoes'), window.__studio.step(1 / 30, 150)));
      // (its eyepiece is a layer of the page, which fades in on the page's own clock)
      await grab(
        'studio-scope',
        () => (window.__studio.focus('scope'), window.__studio.lookAt(1, -0.5), window.__studio.step(1 / 30, 150)),
        () => getComputedStyle(document.querySelector('.studio'), '::after').opacity === '1',
      );
    } else {
      // the window in the rain, the side-quest wall, the training log
      // the rain is off unless asked for (?rain); this picture is the one with it on
      await grab('studio-window-rain', () => (window.__studio.rain(0.4), window.__studio.focus('window'), window.__studio.step(1 / 30, 150)));
      await grab('studio-quests', () => (window.__studio.rain(0), window.__studio.focus('quests'), window.__studio.step(1 / 30, 150)));
      await grab('studio-runlog', () => {
        window.__studio.focus('home');
        window.__studio.step(1 / 30, 90);
        window.__studio.use('runlog');
        window.__studio.step(1 / 30, 140);
        // (the inside cover and the baseline; one leaf on: the plan and the status report)
        window.__studio.turn(1);
        window.__studio.step(1 / 30, 45);
      });
    }
    await ctx.close();
    await sharp(buf).resize(1600, 900).webp({ quality: 84, effort: 6 }).toFile(img(`studio-${state}.webp`));
    await sharp(buf).resize(1600, 900).jpeg({ quality: 82, mozjpeg: true }).toFile(img(`studio-${state}.jpg`));
    if (state === 'evening') await sharp(buf).resize(1200, 630, { fit: 'cover', position: 'centre' }).jpeg({ quality: 84, mozjpeg: true }).toFile(img('og.jpg'));
  };
  await Promise.all([light('evening'), light('day')]);
  await b.close();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const srv = await serve(4327);
  await posters(srv.url);
  srv.close();
  console.log('[posters] written');
  process.exit(0);
}
