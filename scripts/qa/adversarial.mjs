// Adversarial checks: every hostile situation must land somewhere sensible (usually the original
// portfolio at /page/), and the studio's things must work with the keyboard and in any order.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, browser, serve, waitForStudio, watch, writeJson } from './lib.mjs';

/** All checks, in two halves side by side (QA_PARTS=1 for one after the other), in their usual order. */
export async function adversarial(base, parts = Number(process.env.QA_PARTS || 2)) {
  const done = await Promise.all(Array.from({ length: parts }, (_, part) => half(base, part, parts)));
  const checks = done.flat().sort((a, b) => a.at - b.at).map(({ at, ...c }) => c);
  const failed = checks.filter((c) => !c.pass || c.errors.length);
  return { passed: checks.length - failed.length, total: checks.length, checks };
}

async function half(base, part, parts) {
  const checks = [];
  // QA_ONLY=legend node scripts/qa/adversarial.mjs runs just the checks whose name contains it
  const only = process.env.QA_ONLY;
  let next = 0;
  const run = async (name, fn) => {
    if (only && !name.includes(only)) return;
    const at = next++;
    if (at % parts !== part) return;
    const errors = [];
    try {
      const detail = await fn(errors);
      checks.push({ at, name, pass: true, detail, errors });
    } catch (e) {
      checks.push({ at, name, pass: false, detail: String(e && e.message ? e.message : e), errors });
    }
  };

  // Visitors who cannot have the studio read the original portfolio at /page/. (Headless
  // browsers count as crawlers and keep the static HTML, so these checks pose as a desktop.)
  const REAL_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  // the original page asks for an unfilled '{{ cvHref }}' once before it renders (it does on
  // its own site too); that one 404 is expected, any other is not
  const quirk = (u) => /%7B%7B|\{\{/.test(u);
  // `expected`: a URL the check itself made fail (its 404 is the point, not a fault)
  const onOriginal = async (page, reason, errors, expected = null) => {
    const missing = [];
    page.on('response', (r) => r.status() === 404 && missing.push(r.url()));
    await page.waitForURL((u) => u.pathname === '/page/' && (!reason || u.search.includes(`reason=${reason}`)), { timeout: 60000 });
    const src = await page.locator('iframe.original').getAttribute('src');
    if (src !== './original/') throw new Error(`iframe src ${src}`);
    await page.frameLocator('iframe.original').locator('text=Béleczki').first().waitFor({ timeout: 60000 });
    const unexpected = missing.filter((u) => !quirk(u) && !(expected && expected.test(u)));
    if (unexpected.length) throw new Error(`404: ${unexpected.join(', ')}`);
    // the placeholder request can also be cancelled before it 404s (the lazy CV preview's src is
    // bound while it is in flight): that is the same quirk
    if (errors) errors.splice(0, errors.length, ...errors.filter((e) => !(/^requestfailed: /.test(e) && quirk(e))));
    if (errors) errors.splice(0, errors.length, ...errors.filter((e) => !/status of 404/.test(e) || unexpected.length));
    return page.url().replace(base, '');
  };

  // 1. No WebGL at all: auto-detection sends a visitor to the page; forcing the studio fails over.
  {
    const b = await browser(['--disable-webgl', '--disable-3d-apis']);
    await run('no WebGL → the original page', async (errors) => {
      const ctx = await b.newContext({ userAgent: REAL_UA });
      const page = await ctx.newPage();
      watch(page, errors);
      await page.goto(`${base}/`, { waitUntil: 'load' });
      const at = await onOriginal(page, 'unsupported', errors);
      await ctx.close();
      return { at };
    });
    await run('no WebGL + ?studio → the original page with a note', async (errors) => {
      const ctx = await b.newContext({ userAgent: REAL_UA });
      const page = await ctx.newPage();
      watch(page, errors);
      await page.goto(`${base}/?studio`, { waitUntil: 'load' });
      const at = await onOriginal(page, 'studio-error', errors);
      const note = await page.locator('.note').textContent();
      await ctx.close();
      // the WebGL failure is expected here; keep only unexpected errors
      errors.splice(0, errors.length, ...errors.filter((e) => !/WebGL|webgl|context|stopped|failed to start/i.test(e)));
      return { at, note };
    });
    await b.close();
  }

  const b = await browser();
  // 2. Reduced motion preference → the page.
  await run('prefers-reduced-motion → the original page', async (errors) => {
    const ctx = await b.newContext({ reducedMotion: 'reduce', userAgent: REAL_UA });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/`, { waitUntil: 'load' });
    const at = await onOriginal(page, undefined, errors);
    await ctx.close();
    return { at };
  });

  // 3. Software-only WebGL (this test browser) → the page, with a word on why.
  await run('software WebGL → the original page', async (errors) => {
    const ctx = await b.newContext({ userAgent: REAL_UA });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/`, { waitUntil: 'load' });
    const at = await onOriginal(page, 'unsupported', errors);
    await ctx.close();
    return { at };
  });

  // 4. Missing model → the page, no crash.
  await run('studio.glb missing → the original page', async (errors) => {
    const ctx = await b.newContext({ userAgent: REAL_UA });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.route('**/models/studio.glb*', (r) => r.fulfill({ status: 404, body: 'gone' }));
    await page.goto(`${base}/?studio`, { waitUntil: 'load' });
    // (the studio asks for the gzipped model, then the plain one: both are refused here)
    const at = await onOriginal(page, 'studio-error', errors, /\/models\/studio\.glb/);
    await ctx.close();
    errors.splice(0, errors.length, ...errors.filter((e) => !/studio\.glb|404|assets failed|Failed to load|failed to start/i.test(e)));
    return { at };
  });

  // 5. Hammering: rapid dossier picks with the number keys, resizes, light switching.
  await run('rapid input: keys 0-7, Escape, resizes', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.evaluate(() => window.__studio.step(1 / 30, 30));
    for (let round = 0; round < 3; round++) {
      for (const k of ['3', '0', '7', '1', '6', '2', '5', '4']) {
        await page.keyboard.press(k);
        await page.evaluate(() => window.__studio.step(1 / 60, 2));
      }
    }
    for (const [w, h] of [[800, 600], [1920, 1080], [390, 844], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => window.__studio.step(1 / 30, 3));
    }
    await page.evaluate(() => window.__studio.step(1 / 30, 60));
    const held = await page.evaluate(() => window.__studio.hand());
    await page.keyboard.press('Escape');
    await page.keyboard.press('l');
    await page.keyboard.press('l');
    await page.evaluate(() => window.__studio.step(1 / 30, 90));
    const after = await page.evaluate(() => window.__studio.hand());
    await ctx.close();
    // the last key pressed was 4 → dossier 04 (Career), open in the reader's hands
    if (!held || held.id !== 'career' || held.open < 0.9) throw new Error(`expected the Career dossier open, got ${JSON.stringify(held)}`);
    if (after) throw new Error(`Escape should put it back: ${JSON.stringify(after)}`);
    return { held };
  });

  // 6. Losing the WebGL context → the page within a few seconds.
  await run('WebGL context lost → the original page', async (errors) => {
    const ctx = await b.newContext();
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.evaluate(() => window.__studio.loseContext());
    const at = await onOriginal(page, 'studio-error', errors);
    await ctx.close();
    errors.splice(0, errors.length, ...errors.filter((e) => !/context|stopped/i.test(e)));
    return { at };
  });

  // 7. Keyboard only on the static page (what crawlers and no-JS visitors read).
  await run('keyboard: skip link + focus order on the static page', async (errors) => {
    const ctx = await b.newContext();
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?static`, { waitUntil: 'networkidle' });
    const seen = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => (document.activeElement?.textContent || document.activeElement?.getAttribute('aria-label') || '').trim().slice(0, 40)));
    }
    await ctx.close();
    if (!/skip/i.test(seen[0])) throw new Error(`first tab stop was "${seen[0]}"`);
    return { tabStops: seen };
  });

  // 8. Studio HUD reachable by keyboard; the Chapters menu takes a dossier down.
  await run('keyboard: chapters menu opens a dossier', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.locator('[data-act="menu"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-open="career"]').focus();
    await page.keyboard.press('Enter');
    await page.evaluate(() => window.__studio.step(1 / 30, 90));
    const held = await page.evaluate(() => window.__studio.hand());
    await ctx.close();
    if (!held || held.id !== 'career') throw new Error(`in hand: ${JSON.stringify(held)}`);
    return held;
  });

  // 9. Reading a dossier: it opens, pages turn both ways, it goes back on the shelf.
  await run('dossier: opens, turns pages, goes back', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.evaluate(() => window.__studio.open('work'));
    await page.evaluate(() => window.__studio.step(1 / 30, 90));
    const opened = await page.evaluate(() => window.__studio.hand());
    for (let i = 0; i < 3; i++) await page.evaluate(() => (window.__studio.turn(1), window.__studio.step(1 / 30, 30)));
    await page.evaluate(() => (window.__studio.turn(-1), window.__studio.step(1 / 30, 30)));
    const turned = await page.evaluate(() => window.__studio.hand());
    await page.evaluate(() => (window.__studio.putDown(), window.__studio.step(1 / 30, 120)));
    const back = await page.evaluate(() => window.__studio.hand());
    await ctx.close();
    if (!opened || opened.open < 0.95 || opened.total < 8) throw new Error(`opened: ${JSON.stringify(opened)}`);
    if (turned.left !== 4 || turned.right !== 5) throw new Error(`after 3 forward, 1 back: ${JSON.stringify(turned)}`);
    if (back) throw new Error(`still in hand: ${JSON.stringify(back)}`);
    return { opened, turned };
  });

  // 10. The desk: every object can be picked up (or used), and the dots show where they are.
  await run('desk: cards, phone, CV, notebook; hotspots', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.evaluate(() => window.__studio.step(1 / 30, 90));
    const homeSpots = await page.evaluate(() => window.__studio.spots());
    await page.evaluate(() => (window.__studio.focus('objects'), window.__studio.step(1 / 30, 90)));
    const deskSpots = await page.evaluate(() => window.__studio.spots());
    const held = {};
    for (const id of ['cards', 'phone', 'cv', 'notebook']) {
      await page.evaluate((id) => (window.__studio.use(id), window.__studio.step(1 / 30, 80)), id);
      held[id] = await page.evaluate(() => window.__studio.hand());
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__studio.step(1 / 30, 80));
    }
    for (const id of ['globe', 'coffee']) await page.evaluate((id) => (window.__studio.use(id), window.__studio.step(1 / 30, 10)), id);
    const caption = await page.locator('.hud__caption.is-on h3').textContent().catch(() => null);
    await ctx.close();
    for (const id of Object.keys(held)) if (!held[id] || held[id].id !== id || held[id].travel < 0.95) throw new Error(`${id}: ${JSON.stringify(held[id])}`);
    if (homeSpots.length < 4) throw new Error(`home dots: ${homeSpots.join(', ')}`);
    if (deskSpots.length < 6) throw new Error(`desk dots: ${deskSpots.join(', ')}`);
    if (!caption) throw new Error('no caption for the portrait');
    return { homeSpots, deskSpots, caption };
  });

  // 8. The role game: keys reach it at the desk, walking away pauses it.
  await run('game: plays with keys, pauses when you leave the desk', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    await page.evaluate(() => (window.__studio.focus('desk'), window.__studio.showOnScreen('role')));
    await page.evaluate(() => window.__studio.step(1 / 60, 30));
    await page.keyboard.press('g');
    // the display plays the portfolio's own game (virtual:portfolio-game), which runs its own frames
    await page.waitForFunction(() => window.__studio.game()?.phase === 'ready', null, { timeout: 20000 });
    await page.keyboard.press('Enter');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.__studio.step(1 / 60, 30));
    await page.keyboard.up('ArrowRight');
    const playing = await page.evaluate(() => window.__studio.game());
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__studio.step(1 / 60, 10));
    const left = await page.evaluate(() => window.__studio.game());
    await ctx.close();
    if (!playing || playing.phase !== 'playing' || !(playing.taken > 0) || !playing.sha) throw new Error(`while playing: ${JSON.stringify(playing)}`);
    if (left.phase !== 'paused') throw new Error(`after Escape: ${JSON.stringify(left)}`);
    return { playing, left };
  });

  // 9. The soundtrack renders without clipping (offline, no speakers).
  await run('music: 16 s offline render, no clipping, not silent', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 800, height: 500 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const per = await page.evaluate(() => window.__studio.music(16));
    await ctx.close();
    const peak = Math.max(...per.map((p) => p.peak));
    const rms = Math.max(...per.map((p) => p.rms));
    if (peak >= 0.98) throw new Error(`peak ${peak}`);
    if (rms < 0.005) throw new Error(`silent: rms ${rms}`);
    return { peak, rms };
  });

  // 10. The page's case figures are there and animated.
  await run('page: seven animated case figures', async (errors) => {
    const page = await b.newPage();
    watch(page, errors);
    await page.goto(`${base}/?static`, { waitUntil: 'load' });
    const figs = await page.evaluate(() => [...document.querySelectorAll('svg.fig__svg')].map((s) => s.querySelectorAll('animateMotion, animate, animateTransform, [style*="animation"]').length));
    await page.close();
    if (figs.length !== 7) throw new Error(`${figs.length} figures`);
    if (figs.some((n) => n === 0)) throw new Error(`a figure without motion: ${figs.join(',')}`);
    return { animationsPerFigure: figs };
  });

  // The page view: the original portfolio, untouched, inside a full-screen frame.
  await run('page view: the original portfolio in a frame, a way back to the studio', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/page/`, { waitUntil: 'load' });
    const frame = page.frameLocator('iframe.original');
    await frame.locator('text=Béleczki').first().waitFor({ timeout: 60000 });
    const href = await page.locator('[data-studio]').getAttribute('href');
    const title = await page.title();
    await ctx.close();
    // the original page asks for an unfilled '{{ cvHref }}' before it renders (as it does live)
    errors.splice(0, errors.length, ...errors.filter((e) => !/cvHref|%7B%7B|404/.test(e)));
    if (href !== '/?studio') throw new Error(`pill href ${href}`);
    return { title };
  });

  // The console corner: the disc goes in, the television plays the portfolio's own game (read
  // from /page/original/ at build time), Escape steps back one view at a time. And Matchday Lab's
  // xG game, from the football: six shots, then the full-time score.
  await run('console: the disc, the portfolio game, the xG game', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    const focus = () => page.evaluate(() => window.__studio.info().focus);
    const arcade = () => page.evaluate(() => window.__studio.arcade());
    await step(110);
    await page.evaluate(() => window.__studio.use('quests'));
    await step(110);
    const wall = await page.evaluate(() => window.__studio.spots());
    await page.evaluate(() => window.__studio.use('console'));
    await step(60);
    const corner = { focus: await focus(), spots: await page.evaluate(() => window.__studio.spots()), caption: await page.locator('.hud__caption.is-on h3').textContent().catch(() => null) };
    await page.locator('.hud__caption.is-on [data-act="x:arcade:insert"]').click();
    // the lid, the disc, the lid again, the warm-up, the camera: about four seconds
    for (let i = 0; i < 8; i++) {
      await step(20);
      await page.waitForTimeout(150);
    }
    await page.waitForFunction(() => window.__studio.arcade()?.phase === 'ready', null, { timeout: 30000 });
    const inserted = { ...(await arcade()), focus: await focus() };
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__studio.arcade()?.phase === 'playing', null, { timeout: 10000 });
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(1200);
    await page.keyboard.up('ArrowRight');
    await step(2);
    const png = await page.evaluate(() => window.__studio.arcadePng());
    fs.writeFileSync(path.join(OUT, 'console-tv.png'), Buffer.from(png.split(',')[1], 'base64'));
    await page.keyboard.press('Escape'); // pauses the game
    const paused = (await arcade()).phase;
    await page.keyboard.press('Escape'); // the television -> the console
    await step(40);
    const backOne = await focus();
    await page.keyboard.press('Escape'); // the console -> the wall
    await step(40);
    const backTwo = await focus();
    // the football kicks off Matchday Lab's game: six chances, a shot or a pass each, then full time
    await page.evaluate(() => window.__studio.use('ball'));
    await step(5);
    const open = await page.evaluate(() => window.__studio.xg());
    const picks = [];
    for (let i = 0; i < 6; i++) {
      await page.waitForFunction(() => window.__studio.xg()?.phase === 'pick', null, { timeout: 10000 });
      const opts = await page.locator('.xg__opt').count();
      // shots and passes, in turn
      await page.locator('.xg__opt').nth(i % opts).click();
      await page.waitForFunction(() => window.__studio.xg()?.phase === 'reveal', null, { timeout: 10000 });
      picks.push(opts);
      await page.locator('.xg__next').click();
    }
    const fullTime = await page.locator('.xg__title').textContent();
    const score = await page.evaluate(() => window.__studio.xg());
    await page.screenshot({ path: path.join(OUT, 'xg-full-time.png') });
    const adoption = await page.evaluate(() => window.__studio.adoption());
    await page.keyboard.press('Escape');
    const closed = !(await page.evaluate(() => window.__studio.xg()));
    await ctx.close();
    if (!wall.some((x) => /Retro console/.test(x)) || !wall.some((x) => /Matchday/.test(x))) throw new Error(`wall dots: ${wall.join(', ')}`);
    if (corner.focus !== 'console' || !corner.spots.some((x) => /Yellow disc/.test(x)) || corner.caption !== 'The console corner') throw new Error(`console: ${JSON.stringify(corner)}`);
    if (!inserted.discIn || inserted.focus !== 'crt') throw new Error(`insert: ${JSON.stringify(inserted)}`);
    if (paused !== 'paused' || backOne !== 'console' || backTwo !== 'quests') throw new Error(`Escape: ${paused}, ${backOne}, ${backTwo}`);
    if (!open || picks.some((n) => n < 2) || !/^Full time/.test(fullTime) || score?.phase !== 'final' || !closed) throw new Error(`xG: ${JSON.stringify({ open, picks, fullTime, score, closed })}`);
    if (!adoption.done.includes('console') || !adoption.done.includes('xg')) throw new Error(`adoption: ${JSON.stringify(adoption)}`);
    return { wall: wall.length, inserted, paused, picks, fullTime, quality: score.quality, adoption: adoption.percent };
  });

  // The side quests: the wall behind the visitor, the cork board, a card; Escape steps back
  // one view at a time; the runner's corner and the training log.
  await run('side quests: wall, board, a card, the training log', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    await step(110); // the arrival dolly has to settle before the dots show
    const home = await page.evaluate(() => window.__studio.spots());
    // easy to find: a button in the toolbar, and Q, both turn you round (and Q turns you back)
    const focus = () => page.evaluate(() => window.__studio.info().focus);
    const button = await page.locator('.hud__quests').isVisible();
    await page.locator('.hud__quests').click();
    await step(110);
    const byButton = await focus();
    await page.keyboard.press('q');
    await step(110);
    const qBack = await focus();
    await page.keyboard.press('q');
    await step(110);
    const qThere = await focus();
    await page.keyboard.press('q');
    await step(110);
    await page.evaluate(() => window.__studio.use('quests'));
    await step(110);
    const wall = await page.evaluate(() => window.__studio.spots());
    await page.evaluate(() => window.__studio.use('quest:oven')); // from the wall: steps up to the board
    await step(110);
    const board = await page.evaluate(() => ({ focus: window.__studio.info().focus, spots: window.__studio.spots() }));
    await page.evaluate(() => window.__studio.use('quest:oven'));
    await step(5);
    const card = await page.locator('.hud__caption.is-on h3').textContent().catch(() => null);
    // a card says what the thing does and what is in it, with a sketch of it
    const detail = await page.evaluate(() => ({
      parts: document.querySelectorAll('.hud__caption.is-on .hud__caption-parts li').length,
      snap: !document.querySelector('.hud__caption.is-on .hud__caption-snap')?.hidden,
    }));
    await page.keyboard.press('Escape'); // the caption
    await page.keyboard.press('Escape'); // board -> wall
    await step(30);
    const backOne = await page.evaluate(() => window.__studio.info().focus);
    await page.keyboard.press('Escape'); // wall -> room
    await step(60);
    const backTwo = await page.evaluate(() => window.__studio.info().focus);
    await page.evaluate(() => window.__studio.use('bib'));
    await step(110);
    const run = await page.evaluate(() => ({ focus: window.__studio.info().focus, spots: window.__studio.spots() }));
    await page.evaluate(() => window.__studio.use('runlog'));
    await step(140);
    const log = await page.evaluate(() => window.__studio.hand());
    const text = await page.locator('.hud__text').textContent();
    await page.keyboard.press('ArrowRight');
    await step(60);
    const turned = await page.evaluate(() => window.__studio.hand());
    await page.keyboard.press('Escape');
    await step(90);
    const down = await page.evaluate(() => window.__studio.hand());
    await ctx.close();
    if (!home.some((x) => /Side quests/.test(x)) || !home.some((x) => /Training log/.test(x))) throw new Error(`home dots: ${home.join(', ')}`);
    if (!button || byButton !== 'quests' || qBack !== 'home' || qThere !== 'quests') throw new Error(`finding the wall: button ${button} -> ${byButton}, Q -> ${qBack}, Q -> ${qThere}`);
    if (wall.length < 4) throw new Error(`wall dots: ${wall.join(', ')}`);
    if (!wall.some((x) => /Back to the desk/.test(x))) throw new Error(`no way back from the wall: ${wall.join(', ')}`);
    if (detail.parts < 3 || !detail.snap) throw new Error(`card detail: ${JSON.stringify(detail)}`);
    if (board.focus !== 'board' || board.spots.length < 9) throw new Error(`board: ${JSON.stringify(board)}`);
    if (card !== 'Oven door repair') throw new Error(`card caption: ${card}`);
    // every board dot names a different card, and the wall has no leftover from the old board
    if (new Set(board.spots).size !== board.spots.length) throw new Error(`duplicate board names: ${board.spots.join(', ')}`);
    if (!wall.some((x) => /Family Hub/.test(x)) || wall.some((x) => /Dragon|The bench/.test(x))) throw new Error(`wall dots: ${wall.join(', ')}`);
    if (backOne !== 'quests' || backTwo !== 'home') throw new Error(`Escape: ${backOne}, ${backTwo}`);
    if (run.focus !== 'run' || run.spots.length < 3) throw new Error(`runner's corner: ${JSON.stringify(run)}`);
    if (!log || log.id !== 'runlog' || log.open < 0.95 || log.total < 4) throw new Error(`log: ${JSON.stringify(log)}`);
    if (!/Milan didn’t fail at km 26/.test(text) || !/Status report/.test(text)) throw new Error('the log has no words for screen readers');
    if (turned.left !== 2 || turned.right !== 3) throw new Error(`after one turn: ${JSON.stringify(turned)}`);
    if (down) throw new Error(`still in hand: ${JSON.stringify(down)}`);
    return { wall: wall.length, board: board.spots.length, card, parts: detail.parts, log: log.total };
  });

  // The window is a photograph: past its edge it is mirrored, and a bridge tower would stand there
  // twice. Follow every line of sight through the glass, from every view, as far as the mouse
  // can turn it, on five shapes of screen, and while the camera arrives.
  await run('the window never looks past its photographs', async (errors) => {
    const shapes = [[640, 360], [860, 360], [512, 384], [410, 590], [300, 640]];
    const reach = () => {
      const { camera, view } = window.__studio.tune;
      camera.updateMatrixWorld();
      const m = camera.matrixWorld.elements, p = camera.projectionMatrixInverse.elements, u = view.material.uniforms;
      const o = u.origin.value, { width, height } = view.pane.geometry.parameters, k = (o.z - m[14]);
      const turn = ([x, y, z], c) => {
        const a = Math.cos(c.z), b = Math.sin(c.z), X = a * x + b * z, Z = -b * x + a * z, e = Math.cos(c.w), f = Math.sin(c.w);
        return [X, y * e + Z * f, -y * f + Z * e];
      };
      const out = { A: [9, -9], B: [9, -9] };
      for (let i = -24; i <= 24; i++) {
        for (let j = -16; j <= 16; j++) {
          const nx = i / 24, ny = j / 16, w = p[3] * nx + p[7] * ny + p[11] + p[15];
          const v = [0, 1, 2].map((r) => (p[r] * nx + p[4 + r] * ny + p[8 + r] + p[12 + r]) / w);
          const d = [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2]);
          const t = k / d[2];
          const at = [m[12] + d[0] * t - o.x, m[13] + d[1] * t - o.y, 0];
          // (the near trees slide against the city as seen from where the photo was taken)
          const from = [at[0] - u.stand.value.x, at[1] - u.stand.value.y, -u.stand.value.z];
          if (!(t > 0) || Math.abs(at[0]) > width / 2 || Math.abs(at[1]) > height / 2) continue;
          for (const s of ['A', 'B']) {
            const c = u[`cam${s}`].value, D = turn([d[0], d[1], -d[2]], c), P = turn(from, c), n = D[0] / D[2];
            // at infinity, and on the nearest plane of the picture (the trees under the terrace)
            for (const near of [0, u[`fg${s}`].value.x]) {
              const x = 0.5 + (n + (P[0] - n * P[2]) * near) / (2 * c.x);
              out[s][0] = Math.min(out[s][0], x);
              out[s][1] = Math.max(out[s][1], x);
            }
          }
        }
      }
      return out;
    };
    const worst = { lo: [9, ''], hi: [-9, ''] };
    const note = (r, where) => {
      for (const s of ['A', 'B']) {
        if (r[s][0] < worst.lo[0]) worst.lo = [r[s][0], `${where} ${s === 'A' ? 'evening' : 'day'}`];
        if (r[s][1] > worst.hi[0]) worst.hi = [r[s][1], `${where} ${s === 'A' ? 'evening' : 'day'}`];
      }
    };
    await Promise.all(shapes.map(async ([w, h]) => {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      watch(page, errors);
      await page.goto(`${base}/?studio&capture&evening`, { waitUntil: 'load' });
      await waitForStudio(page);
      for (let i = 0; i < 14; i++) {
        await page.evaluate(() => window.__studio.step(1 / 30, 8));
        note(await page.evaluate(reach), `${w}x${h} arriving`);
      }
      for (const view of ['home', 'desk', 'objects', 'window', 'scope', 'record', 'shelf', 'run', 'shoes']) {
        for (const [x, y] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          await page.evaluate(([f, x, y]) => (window.__studio.focus(f), window.__studio.lookAt(x, y), window.__studio.step(1 / 20, 70)), [view, x, y]);
          note(await page.evaluate(reach), `${w}x${h} ${view} ${x},${y}`);
        }
      }
      await ctx.close();
    }));
    const said = `left ${worst.lo[0].toFixed(3)} (${worst.lo[1]}), right ${worst.hi[0].toFixed(3)} (${worst.hi[1]})`;
    if (worst.lo[0] < 0 || worst.hi[0] > 1) throw new Error(`past the edge of the photo: ${said}`);
    return said;
  });

  // Names belong to what you look at: none may show while the camera is still on its way, when they
  // would sit on something else.
  await run('names: none until the camera is there', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 960, height: 540 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture&evening`, { waitUntil: 'load' });
    await waitForStudio(page);
    const go = (view, steps) => page.evaluate(([v, n]) => {
      const s = window.__studio;
      s.focus(v);
      for (let i = 0; i < n; i++) s.step(1 / 60, 1);
      const early = s.spots();
      s.step(1 / 30, 150);
      return { early, there: s.spots() };
    }, [view, steps]);
    const said = [];
    for (const [view, steps] of [['objects', 1], ['quests', 3], ['board', 1], ['run', 2], ['home', 1]]) {
      const { early, there } = await go(view, steps);
      if (early.length) throw new Error(`on the way to ${view}: ${early.join(', ')}`);
      if (!there.length) throw new Error(`nothing is named at ${view}`);
      said.push(`${view} ${there.length}`);
    }
    await ctx.close();
    return said.join(', ');
  });

  // The closer views: the running shoes, the telescope and the balcony. Escape goes back one step
  // at a time; rain falls only when asked for, and only in the evening.
  await run('closer views: running shoes, telescope, rain on request', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture&evening`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    const use = async (id, n = 110) => (await page.evaluate((x) => window.__studio.use(x), id), step(n));
    const focus = () => page.evaluate(() => window.__studio.info().focus);
    const caption = () => page.locator('.hud__caption.is-on h3').textContent().catch(() => null);
    const back = async () => (await page.keyboard.press('Escape'), await step(60), focus());
    await step(110);
    await use('bib');
    await use('shoes');
    const shoes = { focus: await focus(), caption: await caption() };
    await page.keyboard.press('Escape'); // the caption
    const fromShoes = [await back(), await back()];
    await use('telescope');
    const scope = await focus();
    const fromScope = [await back(), await back()];
    await use('window');
    await use('garden', 5);
    const actions = () => page.locator('.hud__caption.is-on button').allTextContents();
    const dry = await actions();
    await page.locator('.hud__caption.is-on button', { hasText: 'Let it rain' }).click();
    await step(5);
    const wet = await actions();
    await page.keyboard.press('Escape');
    await page.keyboard.press('l');
    await step(90);
    await use('garden', 5);
    const day = await actions();
    await ctx.close();
    if (shoes.focus !== 'shoes' || !/Megablasts/.test(shoes.caption ?? '')) throw new Error(`shoes: ${JSON.stringify(shoes)}`);
    if (fromShoes.join() !== 'run,home') throw new Error(`back from the shoes: ${fromShoes}`);
    if (scope !== 'scope' || fromScope.join() !== 'window,home') throw new Error(`telescope: ${scope}, back: ${fromScope}`);
    if (!dry.some((x) => /Let it rain/.test(x)) || !wet.some((x) => /Stop the rain/.test(x))) throw new Error(`rain: ${dry} -> ${wet}`);
    if (day.some((x) => /rain/i.test(x))) throw new Error(`rain is offered by day: ${day}`);
    return { shoes: shoes.caption, fromShoes, fromScope, rain: `${dry.at(-1)} -> ${wet.at(-1)}` };
  });

  // Half of the room loads after the first frame. A download that is dropped on the way is asked
  // for again. The shoes, a tip of which the first view shows, fade in by even steps and are solid
  // afterwards. (Live, not stepped: capture mode puts them in at once.)
  await run('late arrivals: dropped downloads come again, the shoes fade in', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.addInitScript(() => {
      const seen = (window.__seen = []);
      const tick = () => {
        if (window.__studio) seen.push(window.__studio.info().arriving);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const lost = ['studio-rear.glb.gz', 'quests_albedo_lo.webp', 'props_albedo_md.webp', 'window_evening.webp', 'window_day.webp'];
    const dropped = new Map(lost.map((f) => [f, 0]));
    for (const f of lost) await page.route(`**/${f}*`, (r) => (dropped.set(f, dropped.get(f) + 1), dropped.get(f) === 1 ? r.abort('connectionreset') : r.continue()));
    await page.goto(`${base}/?studio`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__seen.some((x) => x !== null) && window.__seen.at(-1) === null, null, { timeout: 120000 });
    const steps = (await page.evaluate(() => window.__seen)).filter((x) => x !== null && x < 1);
    const sharp = await page.evaluate(() => window.__studio.sharpened());
    await ctx.close();
    errors.splice(0, errors.length, ...errors.filter((e) => !/ERR_CONNECTION_RESET/.test(e))); // the ones dropped here
    const asked = [...dropped].map(([f, n]) => `${f} ${n}`).join(', ');
    if (!sharp || [...dropped.values()].some((n) => n !== 2)) throw new Error(`sharp: ${sharp}, asked for: ${asked}`);
    if (steps.length < 3 || steps.some((x, i) => i && x < steps[i - 1])) throw new Error(`steps: ${steps.map((x) => x.toFixed(2)).join(' ')}`);
    return { steps: steps.length };
  });

  // A phone held upright shows a third to two thirds of a view's width. A swipe goes along it and
  // the view stays where the finger left it, so every dot a wide screen shows can be tapped; and
  // the arrow at the screen's edge lies over none of them.
  await run('phone: a swipe reaches every dot', async (errors) => {
    const views = ['home', 'objects', 'quests', 'board', 'run', 'window'];
    const open = async (options) => {
      const ctx = await b.newContext(options);
      const page = await ctx.newPage();
      watch(page, errors);
      await page.goto(`${base}/?studio&capture&evening`, { waitUntil: 'load' });
      await waitForStudio(page);
      return { ctx, page, look: (v) => page.evaluate((f) => (window.__studio.focus(f), window.__studio.step(1 / 30, 170), window.__studio.spots()), v) };
    };
    const wide = await open({ viewport: { width: 1120, height: 630 } });
    const all = {};
    for (const v of views) all[v] = await wide.look(v);
    await wide.ctx.close();
    const phone = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const { page } = phone;
    const cdp = await phone.ctx.newCDPSession(page);
    // a quick flick, as a thumb does it: about 2,500 pixels a second, lifted on the move
    const swipe = async (dx) => {
      const x0 = dx < 0 ? 372 : 18;
      const t0 = Date.now() / 1000;
      const touch = (type, i, x) => cdp.send('Input.dispatchTouchEvent', { type, timestamp: t0 + i * 0.016, touchPoints: x === undefined ? [] : [{ x, y: 655 }] });
      await touch('touchStart', 0, x0);
      for (let i = 1; i <= 8; i++) {
        await page.waitForTimeout(10);
        await touch('touchMove', i, x0 + (dx * i) / 8);
      }
      await touch('touchEnd', 8.5);
      await page.evaluate(() => window.__studio.step(1 / 30, 80));
    };
    // dots in view, and any that the edge arrow (or its name) lies over
    const dots = () =>
      page.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        const list = [...document.querySelectorAll('.spot:not(.is-hidden)')].map((el) => ({ name: el.getAttribute('aria-label'), edge: el.classList.contains('is-edge'), x: box(el).x + box(el).width / 2, y: box(el).y + box(el).height / 2, label: box(el.querySelector('.spot__label')) }));
        const under = list.filter((d) => !d.edge && list.some((e) => e.edge && Math.abs(d.y - e.y) < 24 && d.x > Math.min(e.label.left, e.x - 22) - 6 && d.x < Math.max(e.label.right, e.x + 22) + 6));
        // and any that a bar lies over, so that a finger would meet the bar first
        under.push(...list.filter((d) => !under.includes(d) && !document.elementFromPoint(d.x, d.y)?.closest('.spot')));
        return { names: list.map((d) => d.name), under: under.map((d) => d.name) };
      });
    const missed = [];
    const covered = [];
    for (const v of views) {
      await phone.look(v);
      const seen = new Set();
      for (const dx of [0, -300, 340, 340]) {
        if (dx) await swipe(dx);
        const d = await dots();
        d.names.forEach((n) => seen.add(n));
        covered.push(...d.under.map((n) => `${v}: ${n}`));
      }
      missed.push(...all[v].filter((n) => !seen.has(n)).map((n) => `${v}: ${n}`));
    }
    // on its side the phone shows most of a view at once; the bars take up a third of the height
    await page.setViewportSize({ width: 844, height: 390 });
    for (const v of views) {
      await phone.look(v);
      covered.push(...(await dots()).under.map((n) => `${v}, on its side: ${n}`));
    }
    await page.setViewportSize({ width: 390, height: 780 });
    // the card at the far right of the board: swiped to, then tapped
    await phone.look('board');
    await swipe(-300);
    const spot = page.locator('.spot[aria-label="Matchday Lab"]');
    await spot.tap();
    const opened = await page.waitForSelector('.hud__caption.is-on h3', { timeout: 3000 }).then((h) => h.textContent(), () => null);
    await phone.ctx.close();
    if (missed.length) throw new Error(`out of reach: ${missed.join(', ')}`);
    if (covered.length) throw new Error(`covered by the arrow or a bar: ${[...new Set(covered)].join(', ')}`);
    if (opened !== 'Matchday Lab') throw new Error(`tapping the card at the far right, straight after the swipe, opens ${opened}`);
    return `${Object.values(all).flat().length} dots in ${views.length} views; a tap straight after a swipe opens "${opened}"`;
  });

  // The Family Hub on the bench: the tablet opens the morning deck; the arrow keys and the
  // buttons sort all eight cards, each lights the integration it uses; Escape closes it.
  await run('family hub: sort the morning deck', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    await step(110);
    await page.evaluate(() => window.__studio.use('quests'));
    await step(110);
    await page.evaluate(() => window.__studio.use('hub'));
    const open = await page.evaluate(() => window.__studio.hub());
    const keys = ['ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowDown'];
    for (const k of keys) {
      await page.keyboard.press(k);
      await page.waitForTimeout(320);
    }
    const end = await page.evaluate(() => window.__studio.hub());
    const lit = await page.locator('.hub__wires li.is-on').count();
    const title = await page.locator('.hub__title').textContent();
    await page.screenshot({ path: path.join(OUT, 'hub-sorted.png') });
    const adoption = await page.evaluate(() => window.__studio.adoption());
    await page.keyboard.press('Escape');
    const closed = !(await page.evaluate(() => window.__studio.hub()));
    await ctx.close();
    if (!open || open.left !== 8) throw new Error(`open: ${JSON.stringify(open)}`);
    if (!end?.done || end.log !== 8 || !/^Morning sorted/.test(title)) throw new Error(`end: ${JSON.stringify(end)}, ${title}`);
    if (lit < 6) throw new Error(`integrations lit: ${lit}`);
    if (!adoption.done.includes('hub') || !closed) throw new Error(`adoption ${JSON.stringify(adoption)}, closed ${closed}`);
    return { lit, title, adoption: adoption.percent };
  });

  // The film on the display: it starts from the menu, plays, and Escape ends it without leaving
  // the desk. (It never starts by itself here: captures and reduced motion are spared.)
  await run('legend: plays on the display, Escape skips it', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    await page.evaluate(() => window.__studio.focus('desk'));
    await step(80);
    const auto = await page.evaluate(() => window.__studio.intro());
    await page.locator('[data-act="menu"]').click();
    await page.locator('[data-act="x:legend"]').click();
    await step(10);
    await page.waitForTimeout(2500);
    await step(3);
    const playing = await page.evaluate(() => ({ intro: window.__studio.intro(), focus: window.__studio.info().focus }));
    const hint = await page.locator('.hud__hint').textContent();
    await page.keyboard.press('Escape');
    await step(20);
    const after = await page.evaluate(() => ({ intro: window.__studio.intro(), focus: window.__studio.info().focus }));
    const head = await fetch(`${base}/media/legend.mp4`, { method: 'HEAD' });
    await ctx.close();
    if (auto) throw new Error('the film started by itself in a capture');
    if (!playing.intro || playing.focus !== 'desk') throw new Error(`while playing: ${JSON.stringify(playing)}`);
    if (!/Legend/.test(hint)) throw new Error(`hint: ${hint}`);
    if (after.intro || after.focus !== 'desk') throw new Error(`after Escape: ${JSON.stringify(after)}`);
    if (head.status !== 200) throw new Error(`legend.mp4 → ${head.status}`);
    return { playing, after, bytes: Number(head.headers.get('content-length') || 0) };
  });

  // The adoption meter: firsts are counted once and remembered across a reload.
  await run('adoption: counted once, remembered', async (errors) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, errors);
    await page.goto(`${base}/?studio&capture`, { waitUntil: 'load' });
    await waitForStudio(page);
    const step = (n) => page.evaluate((n) => window.__studio.step(1 / 30, n), n);
    const zero = await page.evaluate(() => window.__studio.adoption());
    await page.evaluate(() => (window.__studio.focus('window'), window.__studio.focus('home'), window.__studio.focus('window')));
    await page.keyboard.press('l');
    await page.evaluate(() => window.__studio.use('globe'));
    await step(20);
    const some = await page.evaluate(() => window.__studio.adoption());
    const label = await page.locator('[data-act="adoption"] b').textContent();
    await page.reload({ waitUntil: 'load' });
    await waitForStudio(page);
    const kept = await page.evaluate(() => window.__studio.adoption());
    await ctx.close();
    if (zero.percent !== 0) throw new Error(`fresh: ${JSON.stringify(zero)}`);
    if (some.done.sort().join() !== 'lights,sphere,window') throw new Error(`after three firsts: ${JSON.stringify(some)}`);
    if (label !== `${some.percent}%`) throw new Error(`meter: ${label}, adoption ${some.percent}%`);
    if (kept.percent !== some.percent) throw new Error(`after reload: ${JSON.stringify(kept)}`);
    return some;
  });

  // Every generated page and feed responds.
  await run('routes: pages, original, CVs, feeds, assets', async () => {
    const out = {};
    for (const p of ['/', '/cv/', '/notes/', '/notes/building-the-studio/', '/notes/side-quests-and-a-legend/', '/rss.xml', '/sitemap.xml', '/robots.txt', '/models/studio.json', '/page/', '/page/original/', '/page/original/cv-one-pager/', '/page/original/cv-long/', '/page/cv/', '/page/cv-long/', '/models/studio.glb.gz', '/models/studio-rear.glb', '/models/studio-rear.glb.gz', '/textures/room_day.hdr.gz', '/textures/room_evening.hdr.gz', '/models/vehicles.json', '/textures/vehicles_day.webp', '/textures/cv_page.webp', '/textures/quests_albedo.webp', '/textures/lookout_albedo.webp', '/textures/lookout_light_evening.webp', '/textures/lookout_light_day.webp', '/textures/props_sun.webp', '/textures/lookout_sun.webp', '/textures/plaster_n.webp', '/textures/window_evening_data.webp', '/textures/window_day_data.webp', '/img/studio-shoes.jpg', '/img/studio-scope.jpg', '/media/legend.mp4', '/media/legend-poster.jpg', '/media/legend.vtt']) {
      const r = await fetch(base + p);
      out[p] = r.status;
      if (r.status !== 200) throw new Error(`${p} → ${r.status}`);
    }
    return out;
  });
  await b.close();
  return checks;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const srv = await serve(4324);
  const res = await adversarial(srv.url);
  srv.close();
  // (a run of a few checks leaves the last full report alone)
  if (!process.env.QA_ONLY) writeJson('adversarial.json', res);
  for (const c of res.checks) console.log(`${c.pass && !c.errors.length ? 'PASS' : 'FAIL'}  ${c.name}${c.pass ? '' : ' — ' + c.detail}${c.errors.length ? ' — errors: ' + c.errors.join(' | ') : ''}`);
  console.log(`[qa] adversarial ${res.passed}/${res.total}`);
  process.exit(res.passed === res.total ? 0 : 1);
}
