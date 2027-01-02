# Gábor Béleczki · Studio

A personal site in two layers:

- **The studio** — a small, cozy Nordic study in Budapest, modeled in Blender with Python, lit and baked with Cycles, and rendered live in the browser with Three.js. Chapter dossiers on the shelf come to lie open on the desk as typeset A4 pages, read from above and turned like a book's pages; the desk display shows the chapters as interactive modules; the things on the desk (business cards, the printed CV, a phone, the notebook, a brass armillary sphere, coffee) are ways into the portfolio, each marked with a dot; the window looks out on real photographs of Budapest rebuilt in depth, with tram 2 and the river boats, modelled in Blender, moving slowly through them; lamps and fairy lights switch between day and evening; a record player plays generated lounge deep house. An upright phone is narrower than any view of the room: a swipe moves along the view, which stays where the finger leaves it.
- **The lighter layer** — the first time you sit at the desk, the display plays a one-minute film, *The Legend of the AI Program Manager*. Behind you is a cork board of nine side quests (press Q, or *Side quests* in the toolbar): each card opens with a sketch of the project's screen, what it does and what is in it, and the same button takes you back to the desk. Beside it hangs a still from the film, *The roadmap, unrolled*, which plays the film; under it, a console corner: put the yellow disc in the top-loading console and the small television plays *A day in the role*, the platformer from the portfolio page (its own code, read from the portfolio at every build); by the bench, a football that kicks off a game from *Matchday Lab*, a football analytics course: six chances from the 2022 World Cup final, where you shoot or pass with the model's odds in view, the ball and the keeper play it out, and you are scored on your decisions; on the bench, a tablet running the *Family Hub*, the family inbox turned into a morning deck of cards you swipe, each swipe lighting the integration it sets off (Gmail, Claude, Google Calendar, payments, Spotify, Open-Meteo and Strava, Postgres); under the window, a runner's corner with a training log (*Project Sub-2:55*) that opens like the dossiers; every dossier has a sticky note in it; and a small meter in the toolbar counts the studio's own adoption. The jokes live in `content/gags.ts` and follow one rule: kind, true to the work, nothing about colleagues or an employer.
- **The page** — the original portfolio, served untouched at `/page/` (with the original one-page and long CVs at `/page/cv/` and `/page/cv-long/`). Phones, reduced-motion users, browsers without WebGL 2 and anyone who presses *Page* get it. Crawlers and no-JS visitors read a static HTML version of the same content at `/` (also at `/?static`).

```
content/            profile.ts (single source of content) · gags.ts (captions, sticky notes, achievements)
                    running.ts (the training log's numbers) · notes/*.md (blog posts)
media/legend/       sources of the intro film: stills, video clips and their prompts, narration, word timings
src/site/           static page: build-time HTML, styles, mode switching; portfolio-game.ts reads the
                    console's game out of the portfolio export at build time
src/studio/         Three.js studio
  core/             baked materials, window shader + traffic + rain, camera rig, dossiers (book.ts, shelf.ts),
                    things you hold (held.ts, desk.ts), turntable, the console corner (arcade.ts), the glow pass (post.ts)
  print/            typesetting the chapters onto A4 pages for the dossiers and the notebook
  screen/           display canvas + one module per chapter (hello … contact)
  ui/  audio/       glass HUD, hotspots, the adoption meter, generative Web Audio soundtrack
blender/            Python pipeline that builds, bakes, renders and exports the scene
scripts/            asset optimisation, the intro film (legend-video.py), QA (Playwright) and video capture
public/             baked atlases, window photos and data maps, glTF, stills, video
```

## Develop

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` (add `?studio` or `?page` to force a mode; `?day` / `?evening` for the light).

```bash
npm run build      # dist/: page, studio chunk, notes, CV, RSS, sitemap
npm run preview
npm run typecheck
```

## The Blender pipeline

Blender 5.2 runs headless as a Python module (`pip install bpy==5.2.3`). One command regenerates every asset:

```bash
BLENDER_PY=/path/to/venv/bin/python npm run blender
```

| Step | Script | Output |
| --- | --- | --- |
| Window | `blender/fetch_photos.py` + `blender/window_photos.py` | two Budapest photos (evening, day) → colour plates, a depth/river/lights/foreground data map, a fill for what the trees hide, the paths of tram 2 and two boats (`public/models/window.json`) and the boats themselves, cut from the day photo. The plates are the photographs, pixel for pixel: only their colour is graded (`blender/window_grade.py`), and the evening has a real dusk sky from an HDRI panorama behind its skyline |
| Vehicles | `blender/vehicles.py` | cars, a taxi, a van, a city bus, the line 2 tram and two river boats modelled in Blender, rendered as side views by day and by night into sprite atlases (`public/textures/vehicles_*.webp`, layout in `public/models/vehicles.json`) |
| Scene | `blender/build_scene.py` | the room, merged into eight bake groups (floor, walls, furniture, props, quests, shoes, arcade, lookout) with packed UV atlases; camera poses and click targets in `public/models/studio.json`. Three kinds of things stand in it: pieces designed in 3D Builds (`blender/assets/pieces/`, read by `blender/lib/pieces.py`), things modelled in Python (`furniture.py`, `props.py`, `books.py`, `keyboard.py`, `plants.py`, `cozy.py`, `arcade.py`) and prints drawn in code (`art.py`, `cards.py`, `shoe_art.py`, the spines in `books.py`) |
| Bake | `blender/bake.py` | per group: albedo (up to 4096²) and light (up to 2048², evening + day, denoised with OpenImageDenoise, then evened out along each narrow face by `lib/calm.py` so that no speckle is left on a skirting board or a window bar; each colour of light fills its file's range on a scale of its own, or the little blue there is in lamplight drowns in the compression); `_lo` previews load first, then the full set on desktops or the 2K `_md` set on tablets and low-memory devices. One more map per group says where the day's sun falls and how squarely (`_sun.webp`, grey, 2–40 KB). `BAKE_GROUPS` and `BAKE_STATES` bake a part of it; `SKIP_LIGHT=1` redoes only the colour, when a print has changed, and `SKIP_SUN=1` leaves the sun maps; `KEEP=walls` on `build_scene.py` keeps the bake of a group that was only nudged; `FINISH_ONLY=1` cleans the last bake again without tracing it |
| Env maps | `blender/envmap.py` | small HDR panoramas of the room: they light the moving objects and are what shiny surfaces reflect |
| Stills | `blender/render_stills.py` | Cycles references of the main view (pixel diff, build notes) |
| Export | `blender/export.py` + `scripts/optimize-assets.mjs` | glTF → two meshopt-compressed models: `public/models/studio.glb` (what the visitor faces first) and `studio-rear.glb` (the side-quest wall, the console corner and the shoes, which follow right after the first frame), WebP textures |
| Package | `blender/package_blend.py` | `blender/studio.blend` with its images packed in (the large ones as WebP, to keep the file small enough for GitHub) |

**The pieces.** The chair, the lamps, the clock, the record player, the headphones, the rope basket, the storm lantern, the telescope, the balcony's rail and planter, the shells of the console and the television, and the running shoes were designed in [3D Builds](https://claude.ai), Claude's CAD workspace, and exported one STL per part with a `piece.json` that names each part's material, its moving axes and where things attach. `pieces.py` welds and smooths them, thins meshes to what a screen can show, and runs the grain along every leg and rail. To change one, edit its design, export it into its folder again and rerun the pipeline.

**The shoes** (after the ASICS Megablast, Ekiden colourway) were shaped from measurements taken off ASICS's own product photos, from five sides. `shoe_art.py` draws what is woven into, moulded into and printed on them: the knit's flowing threads, the darker bands where the foot bends, the two-tone foam, the stripes (outlines in `blender/assets/shoe/marks.json`) and the lettering. `shoes.py` unrolls the upper, so that a stripe drawn in the side view runs on over the top of the foot, and mirrors the right shoe into the left one with its words still the right way round. No photograph is pasted onto the model.

**Against photographs.** The record player, the geraniums, the headphones, the telescope and the lantern were held next to photographs of real ones (Open Images, for looking at only) and put right where they differed: flower heads and leaves in the proportions and colours of the photograph, each petal modelled, and vinyl that is near black, with the light of every lamp fanning out across its grooves (worked out per pixel from where the lamps stand, in `turntable.ts`).

**The surfaces.** Oak, linen and wool are photographed ones (Poly Haven scans in `blender/assets/scans/`), laid out at their true size by `scans.py`: one board per parquet stave, boards across the desk and the sideboard. Glazes, metals, leaves and paint are procedural.

**The atlases** spend their pixels where a visitor looks. `attention.py` sends rays from every camera pose, and a little to each side of it, and scales each UV island by the number of screen pixels it can ever cover; what nobody can see gets almost nothing. A group whose meshes have not changed keeps its atlas from one build to the next, so it need not be baked again (`REPACK=1` packs everything afresh). Edges thinner than a texel, which a bake misses, get their colour and light from the nearest surface that faces the same way (`fill.py`).

Open `blender/studio.blend` to look at or restyle the room in Blender; rerun the pipeline to bake the changes.

The browser recombines the bake as `albedo × light` and cross-fades the two light maps, so day and evening share one colour atlas. What a bake cannot hold, because it depends on where you stand, is added live, per surface (`blender/lib/surfaces.py` lists roughness, reflectance and relief; `src/studio/core/materials.ts` uses them): a reflection of the room, bent to the room's own box (`reflect.ts`), the grain of oak and the weave of cloth read from their own colour, the plaster's relief from a scan, the sun's own shine on varnish, paint and metal wherever the sun map lets it through (one GGX highlight, widened where a curve is finer than a pixel so that it cannot sparkle), the afternoon sun standing in the air as one soft beam per pane (`air.ts`, worked out exactly, so there is no noise in it), and a fixed colour grade (`grade.ts`). Moving or glowing things (display, dossiers, the things you can pick up, record, tonearm, bulbs, candle) are lit live from the HDR panoramas. The things you can lift are left out of the light bake (no dark patch where they stood); the browser draws their contact shadows.

The window is a photograph turned into a small 3D scene: every pixel of the glass follows the viewer's ray into the photo's depth (the city and river by fixed-point parallax, the trees below the terrace as a plane in front, with a guessed background behind them). At the window and the telescope you stand exactly where the photo was taken, so there it is the photograph itself; the guessed strips behind the trees only show from further back in the room, where they are a few pixels wide. By day those strips are façades, so the street is carried on there patch by patch from the houses, the quay and the boats next to the leaves (`continued` in `blender/window_photos.py`). On top runs a little world simulated in `src/studio/core/window.ts`, kept deliberately calm: tram 2 along the embankment and two river boats, at a walking pace, and the Danube itself, three trains of waves that fade out before they get finer than a pixel and mirror the far bank. Each vehicle is hidden, pixel by pixel, behind whatever stands in front of it in the photo, and the boat lanes keep clear of the moored ships. In front of the city stands a French balcony with geraniums, a storm lantern and a small brass telescope you can look through and pan along the river. Rain falls past the rail if you ask the geraniums for it in the evening, or with `?rain` (`rain.ts`). A photograph ends, though, and past its edge the shader can only mirror it, which would show a bridge tower twice. So each view turns each photo by the few degrees that keep its edges out of sight (up to ten, from the runner's corner; nothing at all from the middle of the room), and on a very wide screen hangs it a little wider (`src/studio/core/sight.ts`).

Motion runs on a fixed 120 Hz physics step (`src/studio/core/physics.ts`): the camera glides on critically damped springs, holds still at the desk and leans at the window, dossiers slide out of the shelf, settle flat on the desk and open on a sprung hinge with curling page turns, the armillary sphere coasts on its bearings, window traffic follows a car-following model (tram 2 stops at its stops, boats bob with wakes), and the record player has inertia and a cueing tonearm. Everything else holds still: the pendant, the curtains and the leaves keep the sway data written in Blender, but nothing in the room moves on its own any more, and there is no dust in the light and no flicker in the candle (all of it read as flicker on screen).

The console corner: the console's lid swings on its hinge, the disc is carried over to the well and spun as it goes, and the television warms up from a line across the middle. Its picture is a canvas: the status bar of the portfolio page, the game's own canvas under it, the page's start, pause and game-over panels, the note for each deliverable collected, then scanlines and a little vignette. The game never knows it is on a television: it is mounted, exactly as the portfolio page mounts it, into a box that is laid out but never seen, and it gets its keys from the studio while you sit in front of the set.

The case studies carry the motion figures of the original portfolio (`src/shared/figures.ts`), drawn once and rendered twice: on the display's canvas and as animated SVG on the page. The Role chapter plays the original platformer on the display, from the same module as the console (see below).

Light that spills: lamps, fairy lights, the candle and the brightest city lights live on their own layer; `src/studio/core/post.ts` draws them once more at a third of the size (over a black copy of the room, so a lamp behind the plant stays behind it), blurs that twice and lays it over the frame, with a slight vignette. That small copy is multisampled, so a fairy bulb smaller than a pixel does not blink as the view moves; on a standard-density screen a fast GPU also draws the room at up to 1.5x and lets the browser scale it down, which keeps thin edges from crawling. `?nopost` turns it off.

## The intro film

```bash
python3 scripts/legend-video.py     # -> public/media/legend.mp4, legend-poster.jpg, legend.vtt
```

Needs `numpy`, `Pillow` and `ffmpeg`. The film is cut from snippets, the way footage is edited: a quick dissolve between scenes, hard cuts to a closer framing within one. Every scene is a live-action video clip (`media/legend/NN_name.mp4`, made with an image-to-video model from the still of the same name; the prompts and settings are in `media/legend/clips.json`); a closer shot within a scene is a gentle punch-in on the same take. Without a clip a scene falls back to its still, with a slow camera move and punch-in cuts. Nothing is painted on that changes from frame to frame (no candle flicker, dust or rain: on the display it read as flicker). The last shot is the studio's own recording (`public/media/studio-loop.mp4`), so run `node scripts/qa/video.mjs` first when the room has changed. The script sets the captions from the narration's word timings (`words.json`, from a forced alignment), synthesises a small score, and pipes the frames into FFmpeg.

## The portfolio game on the console

Neither the console nor the display holds a copy of the game. `vite.config.ts` has a small plugin (`virtual:portfolio-game`, in `src/site/portfolio-game.ts`) that opens the portfolio export at `public/page/original/index.html` on every build, unpacks the game module (`roleGame`) from the export's bundle and the five duties from its page script, and hands both to the studio as one lazily loaded module (`src/studio/core/hosted-game.ts` mounts it off-screen and the studio paints its canvas onto the television or the display). So the console and the display play whatever the portfolio plays. To bring a newer portfolio in, export it (or save it from its artifact page) and run:

```bash
npm run portfolio:sync -- ~/Downloads/portfolio.html   # checks the game can be read, then replaces /page/original/
npm run build
```

If the export ever stops carrying a readable game, the build still succeeds (with a warning) and the television shows a *disc error* that points to the page.

The sync also keeps the **Global AI Innovator programme** on the page when an export has dropped it (`src/site/portfolio-innovator.ts`): it puts back the case sheet after the adoption programme (later sheets move up one), the export's own animated hub-and-spoke figure (`hubViz`: pulsing rings, a turning ring round the hub, enablement flowing out along the spokes and use cases flowing back), the programme's line in the current role, its mention in duty 05, the FAQ answer "How do you build AI capability in a team?" (after "How do you evaluate AI tools?"; the ask counter follows), and the programme in both CVs the page offers for download: a bullet in the one-page CV's current role, and in the long CV, whose pages are full, woven into the existing Adoption-at-scale bullet and the adoption case summary with wording measured to wrap to the same lines. The 80+ figure stays out. Each step leaves an export alone where the programme is already there, and the sync names any step whose place in a new export could not be found, rather than forcing it.

## The glass

Every panel that floats over the room is made of the same glass (`src/studio/ui/hud.css`). The room behind it is blurred, saturated and lifted a touch; the tinted body is denser at the bottom, where the text sits; a fine grain keeps the blur from banding; a specular rim is bright where the light comes from and fades round the edge; and a soft light follows the mouse (`src/shared/glass.ts`, only for a mouse and not with reduced motion). The tint follows the room: cool by day, lamplight in the evening. The Matchday Lab card is smoked glass with a floodlight-green glow, the Family Hub card frosted like the app's home screen, and the page's navigation bar, *Step inside* button and toast, and the `/page/` pill, use the same layers. Without backdrop blur, or when the visitor asks for less transparency or more contrast, every panel turns solid.

## Loading

The first visit is built to reach a moving room quickly and stay smooth while the rest arrives, with the same pixels in the end.

- **Only what the first frame needs.** The model, the room's metadata and the bake's small previews for the light the visitor arrives in; that light's window photo, traffic and reflections. The other light's files follow straight after the first frame (the light switch waits the moment they take), then the full 4K/2K atlases. Before the first frame: 4.3 MB, where it once was 9.2.
- **Smaller, losslessly.** The host compresses text but sends models and HDR images as they are, so the build writes a gzipped copy beside each (`studio.glb.gz` is 59% of the model); the studio unpacks it in the browser (`DecompressionStream`) and falls back to the plain file (`src/studio/core/textures.ts`, `vite.config.ts`).
- **Started early, in parallel.** `index.html` asks for the model and the three metadata files before the scripts run, and the studio picks those requests up (plain requests, not `<link rel=preload>`: in Chrome a fetch that joins a preload still on its way fails at the end, and the model came twice); the window, traffic and reflections start before the metadata arrives; the handwriting font loads alongside rather than ahead.
- **No stutter.** Images are decoded off the main thread (`createImageBitmap`; an `<img>` decoded ahead where it is unsupported), handed to WebGL from a queue (each frame takes one big one, or a few small ones together), and released once WebGL has its copy (read again if the graphics context is ever restored). Shaders compile in parallel before the first frame (`compileAsync`), each in the variant it is drawn with: the glow is drawn off screen and without lights, which makes other programs than the room's. Full-resolution downloads run three at a time.
- **Nothing stays missing.** A download that is dropped on the way, or refused by a busy server, is asked for again after half a second, two seconds and six (or when the connection is back); only a file that does not exist fails at once (`download` in `src/studio/core/textures.ts`).
- **No waste.** The page's hero clip no longer downloads behind the studio (it plays only on the page view). A hotspot's name blurs the room behind it only while it shows. A dot that has not moved is not rewritten.
- **The page view.** The portfolio export carried both its CVs inside it (2 MB of its 4 MB). The sync now writes them as pages of their own beside it (`/page/original/cv-one-pager/`, `/page/original/cv-long/`), the export's own fallback for when they are not bundled, so they load when the CV dialog opens (`src/site/portfolio-split.ts`). /page/ is about 0.6 MB compressed instead of 1.1 MB.

## Drawing

What keeps a frame cheap, without touching the picture:

- **Coloured in once.** Closed things are drawn from the outside only; leaves, curtains and sheets of paper, which have two sides, carry a mirrored copy of their triangles instead. Nearer pieces come first within each model (`scripts/optimize-assets.mjs`) and between the models (`FRONT_TO_BACK` in `src/studio/studio.ts`), so what stands behind them is skipped before it is shaded.
- **Only what shows.** One light map is read unless the light is changing; only the lamps that are on are added up, and only for surfaces that have a relief; a line of sight that misses the window skips the sunbeams; the room stops redrawing while a game dialog is open.
- **A pace for each machine.** `src/studio/core/pace.ts` judges frames a second and a half at a time and steps down when they run late: fewer pixels first, down to one per point of the screen, then no glow, then no fine relief. A step up that proved too slow is not tried again for a couple of minutes, then longer, so the picture does not keep changing. If fewer pixels do not help, as on a phone in low-power mode that shows thirty frames a second whatever it draws, the sharpness comes back.

## Content

Edit `content/profile.ts` — both the page and the studio's display read from it. Notes are Markdown files in `content/notes/` with a small front-matter block (`title`, `date`, `summary`); they become `/notes/…` pages and items in `/rss.xml`.

## QA

```bash
npm run build && npm run qa        # report in renders/qa/report.md
node scripts/qa/posters.mjs        # hero images, social card and the notes' illustrations, captured from the live studio
node scripts/qa/video.mjs          # re-record public/media/studio-loop.mp4
node scripts/qa/window.mjs         # the window up close: evening/day, leaning left/right, a few seconds apart
```

Headless Chromium (software WebGL) takes screenshots of every view, chapter, dossier and desk object, measures load and frame times, compares the WebGL render with the Cycles reference from the same camera, and runs hostile checks: no WebGL, software-only WebGL, a missing model, a lost graphics context, reduced motion, keyboard-only use and rapid input. Each must end somewhere sensible, usually the original portfolio at `/page/`. It also opens a dossier and turns its pages both ways, picks up every desk object, counts the hotspot dots, walks to the side-quest wall and back with Escape, steps up to the running shoes and the telescope and back again, drops five downloads on the way and checks that each is asked for again, watches the shoes fade in after the first frame, lets it rain and stops it, follows every line of sight through the window to prove that no view on any screen shape looks past the edge of its photographs (there the picture is mirrored, and a bridge tower would stand twice), swipes along every view on an upright phone until each dot has come within reach (none of them under a bar or the arrow) and taps the farthest one straight after, opens the training log, plays and skips the film, checks that the adoption meter counts each first once and remembers it, plays the role game with the keyboard, puts the disc in the console and plays the portfolio game on the television (then steps back with Escape), plays the xG game through to full time, renders the soundtrack offline to check it neither clips nor goes silent, and checks that the static page's seven case figures are animated.

## Deploy

Vercel builds it as a Vite static site (`vercel.json`): `npm run build`, output `dist/`, clean URLs, long-lived caching for hashed assets. Set `SITE_URL` in the project's environment variables to the final domain so canonical links, the sitemap and RSS use it.

## Credits

The room, its procedural materials, the print, the record sleeves, the cards on the cork board and the vehicles outside are generated by the scripts in `blender/`, its larger pieces designed in 3D Builds. The printed CV on the desk and the page view are the author's original portfolio. The soundtrack ("Budapest sessions", lounge deep house) is synthesised live with the Web Audio API, and the film's score with numpy: no samples, no recordings.

From [Poly Haven](https://polyhaven.com), all CC0: oak by Dimitrios Savva ([oak_wood_planks](https://polyhaven.com/a/oak_wood_planks)) and Jenelle van Heerden ([grey_oak_veneer_01](https://polyhaven.com/a/grey_oak_veneer_01), [white_oak_veneer](https://polyhaven.com/a/white_oak_veneer)), linen and wool by colormass and Rico Cilliers ([rough_linen](https://polyhaven.com/a/rough_linen), [poly_wool_herringbone](https://polyhaven.com/a/poly_wool_herringbone)), plaster by Amal Kumar ([clay_plaster](https://polyhaven.com/a/clay_plaster)), and the two skies the room is lit by, by Greg Zaal ([kiara_1_dawn](https://polyhaven.com/a/kiara_1_dawn), [venice_sunset](https://polyhaven.com/a/venice_sunset)). Cropped, resampled and toned to the room's palette.

The running shoes are modelled after the ASICS Megablast; its name, marks and design belong to ASICS, and the site has no connection with the company.

Made with generative models (through Higgsfield), and labelled as such on the site:
- **Image model (GPT Image):** the film's eight stills (`media/legend/`; one of them, cropped, is the portrait in the Hello dossier), the crayon drawing, the photo print on the cork board, and the knit, boucle and rug textures (`blender/assets/gen/`).
- **Video model (Seedance 2.5, image-to-video):** all eight scenes of the film, as hyper-realistic live action (`media/legend/NN_name.mp4`, 720p), each from its still; prompts and settings in `media/legend/clips.json`.
- **Text-to-speech (a preset voice):** the film's narration (`media/legend/narration.mp3`). The script is the author's.

Window photos, via Wikimedia Commons:
- [Széchenyi Chain Bridge in Budapest at night](https://commons.wikimedia.org/wiki/File:Sz%C3%A9chenyi_Chain_Bridge_in_Budapest_at_night.jpg) by Wilfredor — CC0 1.0. Graded to blue hour, two blue neon lights turned warm, a dusk sky (Poly Haven, CC0) behind the skyline.
- [View from Buda Castle](https://commons.wikimedia.org/wiki/File:View_from_Buda_Castle.jpg) by Yair-haklai — [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Cropped, a parked tram, two boats, an aeroplane and a bird painted out, warmed a little towards an autumn afternoon, depth and masks derived; `blender/assets/plates/day.webp` and `public/textures/window_day*` are shared under the same licence.

The training log's numbers are the author's own, from Strava. The motion figures and the platformer (on the display and on the console) come from the author's original portfolio. The six World Cup final chances in the Matchday game are StatsBomb open data, with the expected-goals numbers of the author's *Matchday Lab*; the odds of the other options (other corners, passes) come from a small model fitted to those numbers, for the game only. The Family Hub's deck is a made-up morning: no real mail, family or accounts. The console, the television and the disc are this room's own designs, with no maker's shapes or names. Type: the system font on Apple devices, otherwise [Inter](https://rsms.me/inter/) (SIL OFL); the handwriting on sticky notes is [Caveat](https://github.com/googlefonts/caveat) (SIL OFL). Rendering: [three.js](https://threejs.org) (MIT).
