# GRUND in Godot

A native version of the 11 v 11 match and the world tour, with 144 clubs, 36 national teams and the ratings of the 2025/26 season.

**Magyarul lentebb.**

## Play

No Godot, nothing to install:

- **Mac** with an Apple chip, macOS 14 or later: unpack `GRUND-Mac.zip` and double-click GRUND.
- **Windows** (64-bit): unpack `GRUND-Windows.zip` and double-click `GRUND.exe`.

The very first start prepares the graphics and takes about a minute, and so does the first world tour. Later ones take a few seconds. The preparation heats up a laptop, so it can run slower for some minutes afterwards.
Both files are made by `tools/build_mac.sh` and `tools/build_windows.sh` (Godot 4.8 and its export templates) and land in `build/`. Build the Mac version on a Mac: only there Godot can prepare the shaders.

To work on the game: open Godot 4.4 or newer, choose **Import**, pick `project.godot`, press **F5**.

F11 switches full screen (Cmd+F on a Mac), F3 shows the speed. The buttons that matter are shown during the match (Settings > Buttons on screen).

| | Keyboard | Gamepad |
|---|---|---|
| Move | WASD / arrows | left stick |
| Sprint | Shift | RT |
| Pass (hold: harder), press when defending | J / Space | A |
| Shoot (hold: harder), tackle | K | B |
| Lob, slide | L | X |
| Through ball | I | Y |
| Skill move | O | RB |
| Close control | U / Ctrl | LT |
| Switch player | Q | LB |
| Pause, tactics, substitutions | Esc | Start |
| World tour: talk | E / Enter | A |
| World tour: look around | mouse | right stick |
| World tour: ball back | Q | LB |

Graphics are automatic: the game makes the picture lighter when the computer cannot keep up, and richer for the next match when there is room.

## Test runs

`GRUND.exe -- test` (on a Mac `GRUND.app/Contents/MacOS/GRUND -- test`) plays four different matches by itself with real key presses, takes pictures and writes speed, graphics card and results to `%APPDATA%\GRUND\test\report.json` (Mac: `~/Library/Application Support/GRUND/test`). Afterwards your own settings come back. `only=2`, `sec=60` or any setting (`quality=3 auto=0`) can be added. `-- test world` creates a footballer, then walks and plays a street match in all eight cities (`ids=bud,rio`, `sec=8`); it uses a save of its own. `-- test bench` measures how long one picture takes with each kind of graphics.

## What is different from the browser version

- The ball bounces off the real position of shins, thighs, backs, arms and heads. It can go between a defender's legs, and shots deflect.
- Players who are bumped stagger and catch themselves.
- The net is a sheet that gives way where the ball hits it.
- Gamepads rumble on tackles, shots, the woodwork and goals.
- Shadows, reflections, depth of field and the crowd are drawn by Godot's Forward+ renderer.

## World tour

Eight cities to roam with a ball: Budapest, London, Barcelona, Naples, Marrakech, Rio de Janeiro, Buenos Aires and Tokyo. Quests, street matches, stickers with true stories, boots and shirts, a professional contract and a World Cup. Progress is saved in `tour.json` next to the settings; the save code is the same as in the browser version.

The manager career is only in the browser version for now.

## Files

| Folder | |
|---|---|
| `sim/` | The football: rules, ball, player decisions. **Generated** from `grund/src/sim` by `node godot/tools/ts2gd.mjs` (run in `grund/`). Do not edit by hand. |
| `human/` | Bodies, faces, hair and movement of the players |
| `kit/` | Shirts, names and numbers |
| `stadium/` | Pitch, stands, crowd, light, weather, goals |
| `world/` | The world tour: cities, people, quests, globe. `world/data` is baked from the browser version with `tools/pack_world.mjs` |
| `game/` | Menu, match, cameras, overlay, sound, controls, settings |
| `data/` | Clubs, players and all texts (`node --experimental-strip-types godot/tools/bake_text.mjs`) |
| `tests/` | Scripts that play and measure matches |

Sources and licences of the motion recordings, body model, fonts and statistics are in `CREDITS.md` (one folder up in the repository). Club crests and sponsors are invented. Real club and player names need licences before any public or commercial release.

## Magyarul

Godot nem kell hozzá, telepíteni sem kell semmit. Apple chipes Macen (macOS 14-től) csomagold ki a `GRUND-Mac.zip` fájlt, és kattints duplán a GRUND-ra. Windowson csomagold ki a `GRUND-Windows.zip` fájlt, és kattints duplán a `GRUND.exe`-re. A legelső indítás nagyjából egy perc, utána gyors.

A világjárás a főmenüből indul: nyolc város, küldetések, utcai meccsek, matricák, profi szerződés és világbajnokság. A menedzserkarrier egyelőre csak a böngészős változatban van meg.

A nyelv a főmenüben egy gombbal váltható. A grafikát a játék magától a géphez igazítja. F11: teljes képernyő, F3: sebesség.
