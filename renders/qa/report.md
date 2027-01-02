# QA report

Generated 2027-01-02T16:46:30.932Z in 341s. Headless Chromium with software WebGL (SwiftShader).

## Screenshots

45 captured: page-original-desktop, page-desktop-top, page-desktop-full, cv-desktop, note-desktop, note-side-quests, page-phone-original, page-phone-top, page-phone-full, page-dark-top, studio-evening-home, studio-display-hello, studio-display-approach, studio-display-role, studio-display-work, studio-display-career, studio-display-toolkit, studio-display-faq, studio-display-contact, studio-dossier-hello, studio-dossier-role, studio-dossier-work, studio-dossier-work-p2, studio-dossier-career, studio-dossier-contact, studio-objects, studio-hold-cards, studio-hold-phone, studio-hold-cv, studio-hold-notebook, studio-globe, studio-quests, studio-board-card, studio-run, studio-shoes, studio-runlog, studio-runlog-chart, studio-dossier-approach, studio-adoption, studio-legend, studio-shelf, studio-record, studio-evening-window, studio-day-home, studio-day-window.
No console errors.

## Performance

- Page: 1853 KB transferred, load 535 ms, LCP 968 ms
- Studio: 18882 KB transferred, ready in 64706 ms, frame time median 750 ms / p95 883.2 ms (software WebGL (SwiftShader) in headless Chromium)
- dist: 42111 KB total (models 4223 KB, textures 14127 KB, JS 1037 KB)

## Pixel difference (WebGL vs Cycles reference, home camera)

- evening: 13.02% pixels differ beyond threshold, mean |Δluma| 13.18 (WebGL 97.4 vs Cycles 99.8)
- day: 15.63% pixels differ beyond threshold, mean |Δluma| 16.07 (WebGL 119.6 vs Cycles 129.1)

## Adversarial checks

- PASS no WebGL → the original page
- PASS no WebGL + ?studio → the original page with a note
- PASS prefers-reduced-motion → the original page
- PASS software WebGL → the original page
- PASS studio.glb missing → the original page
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
- PASS the window never looks past its photographs
- PASS names: none until the camera is there
- PASS closer views: running shoes, telescope, rain on request
- PASS late arrivals: dropped downloads come again, the shoes fade in
- PASS phone: a swipe reaches every dot
- PASS family hub: sort the morning deck
- PASS legend: plays on the display, Escape skips it
- PASS adoption: counted once, remembered
- PASS routes: pages, original, CVs, feeds, assets
