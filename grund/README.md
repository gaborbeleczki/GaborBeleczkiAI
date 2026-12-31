# GRUND

**HU** – Háromdimenziós focijáték böngészőben. Meccs valódi labdafizikával, menedzser karrier a 2025/26-os szezonban, és világjárás nyolc városban, utcai focis küldetésekkel.
**EN** – A 3D football game in the browser: matches with real ball physics, a manager career in the 2025/26 season, and a world tour of eight cities with street football quests.

## Indítás / Run

```bash
npm install
```
```bash
npm run dev
```

Kész csomag / production build: `npm run build` → `dist/` (any static host).

## Godot

A 11 a 11 elleni meccs és a világjárás natív Godot 4 változata a [`godot/`](godot/README.md) mappában van. / A native Godot 4 version of the 11 v 11 match and the world tour lives in [`godot/`](godot/README.md).

## Irányítás / Controls

| | Billentyűzet / Keyboard | Kontroller / Gamepad |
|---|---|---|
| Mozgás / Move | WASD, nyilak / arrows | bal kar / left stick |
| Sprint | Shift | RT |
| Passz / Pass | J / Space | A |
| Lövés / Shoot | K | B |
| Ívelés / Lob | L | X |
| Kiugratás / Through ball | I | Y |
| Csel / Skill | O | RB |
| Szerelés, becsúszás / Tackle, slide | K, L | B, X |
| Beszélgetés / Talk | E | A |

A teljes lista a főmenü **Irányítás** pontjában van. The full list is under **Controls** in the main menu. Phones get a touch pad.

## Felépítés / Structure

- `src/sim` – physics and football: ball flight (drag, Magnus, bounce, spin), contacts, AI, keeper, rules. Fixed 60 Hz, no rendering.
- `src/render` – three.js renderer: players, animation, stadiums, crowd, grass, sky, weather. `light.ts` patches the light model (soft shadows, bounce light, haze), `gi.ts` loads the path-traced light of a city, `mirror.ts` draws wet streets and water, `post.ts` does ambient occlusion, light shafts, bloom, depth of field and the film look, `engine.ts` also develops the pictures of the photo mode.
- `src/anim` – how bodies move: `drive.ts` turns the match state into a request, `moves.ts` holds the library of recorded movement and finds the best next piece, `animator.ts` blends it, plants the feet and aims the head. No three.js, so `tests/motion.ts` can measure sliding feet from the command line.
- `src/world` – the eight cities, people, quests, globe, tour progress. `cities1.ts`/`cities2.ts` describe the maps, `facade.ts`, `marks*.ts`, `dress.ts`, `trees.ts` and `cars.ts` build them, `surfaces.ts` gives every surface its scanned material, `hours.ts` lists the times of day, `arrival.ts` flies in, `life.ts` adds birds, fountains, boats and leaves.
- `src/manager`, `src/ui` – career world, fast match engine, screens.
- `tools` – the scripts that build the data and the human model. `public/data/db.json` and `public/human` are their output. The players are built in this order: `hair.py` (haircuts), `skinpaint.py` (skin, hairline, beard, brows), `kitcut.py` (cloth simulation of shirt and shorts), `kitflat.py` (sewing pattern, seams and folds), `build_human.py` (packs everything). The motion comes from the CMU recordings: `build_mocap.py` (kicks, dives, falls, gestures) and `build_moves.py` (running, turning, stopping).
- Light and materials: `build_mats.py` (scanned surfaces), `build_sky.py` (360 degree sky photos), `build_leaves.py`, `build_cars.py`, `build_earth.py`; `tools/bake` traces the light of every city and hour with Blender Cycles into `public/light`, `smooth.py` then cleans the night hours.
- `tests` – `npm test` for the rules, physics and career; `tests/street.ts` measures small-sided balance.

See [CREDITS.md](CREDITS.md) for sources and licences.
