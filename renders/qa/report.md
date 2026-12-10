# QA report

Generated 2026-12-10T15:26:46.008Z in 312s. Headless Chromium with software WebGL (SwiftShader).

## Screenshots

44 captured: page-original-desktop, page-desktop-top, page-desktop-full, cv-desktop, note-desktop, note-side-quests, page-phone-original, page-phone-top, page-phone-full, page-dark-top, studio-evening-home, studio-display-hello, studio-display-approach, studio-display-role, studio-display-work, studio-display-career, studio-display-toolkit, studio-display-faq, studio-display-contact, studio-dossier-hello, studio-dossier-role, studio-dossier-work, studio-dossier-work-p2, studio-dossier-career, studio-dossier-contact, studio-objects, studio-hold-cards, studio-hold-phone, studio-hold-cv, studio-hold-notebook, studio-globe, studio-quests, studio-board-card, studio-run, studio-runlog, studio-runlog-chart, studio-dossier-approach, studio-adoption, studio-legend, studio-shelf, studio-record, studio-evening-window, studio-day-home, studio-day-window.
Console errors: 2

- console: Failed to load resource: the server responded with a status of 404 (Not Found)
- console: Failed to load resource: the server responded with a status of 404 (Not Found)

## Performance

- Page: 2176 KB transferred, load 639 ms, LCP 116 ms
- Studio: 16961 KB transferred, ready in 31944 ms, frame time median 550 ms / p95 666.6 ms (software WebGL (SwiftShader) in headless Chromium)
- dist: 40626 KB total (models 2203 KB, textures 14448 KB, JS 994 KB)

## Pixel difference (WebGL vs Cycles reference, home camera)

- evening: no Cycles reference yet
- day: no Cycles reference yet

## Adversarial checks

- PASS no WebGL → the original page
- PASS no WebGL + ?studio → the original page with a note
- PASS prefers-reduced-motion → the original page
- PASS software WebGL → the original page
- FAIL studio.glb missing → the original page — 404: http://localhost:4326/models/studio.glb?v=a2f52a7934 — errors: console: Failed to load resource: the server responded with a status of 404 (Not Found) | console: Failed to load resource: the server responded with a status of 404 (Not Found) | console: [studio] assets failed Error: 404 /models/studio.glb?v=a2f52a7934
    at On (http://localhost:4326/assets/main-7k7seZgD.js:153:2421) | console: [studio] failed to start Error: 404 /models/studio.glb?v=a2f52a7934
    at On (http://localhost:4326/assets/main-7k7seZgD.js:153:2421) | console: Failed to load resource: the server responded with a status of 404 (Not Found)
- PASS rapid input: keys 0-7, Escape, resizes
- PASS WebGL context lost → the original page
- PASS keyboard: skip link + focus order on the static page
- PASS keyboard: chapters menu opens a dossier
- PASS dossier: opens, turns pages, goes back
- PASS desk: cards, phone, CV, notebook; hotspots
- PASS game: plays with keys, pauses when you leave the desk
- PASS music: 16 s offline render, no clipping, not silent
- PASS page: seven animated case figures
- PASS page view: the original portfolio in a frame, a way back to the studio
- PASS console: the disc, the portfolio game, the xG game
- PASS side quests: wall, board, a card, the training log
- PASS family hub: sort the morning deck
- PASS legend: plays on the display, Escape skips it
- PASS adoption: counted once, remembered
- PASS routes: pages, original, CVs, feeds, assets
