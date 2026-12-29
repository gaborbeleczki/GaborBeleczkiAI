# GRUND in Godot

A native version of the 11 v 11 match, with 144 clubs, 36 national teams and the ratings of the 2025/26 season.

**Magyarul lentebb.**

## Play

1. Download this folder (`grund/godot`).
2. Open Godot 4.4 or newer (the standard version, no C# needed) and choose **Import**.
3. Pick `project.godot`, then **Import & Edit**. The first opening takes a moment.
4. Press **F5**.

F11 switches to full screen. To make a program that runs without Godot: **Project > Export**, add your system, and let Godot download the export templates.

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

If it stutters: Settings > Graphics one step down, or Resolution 77 %.

## What is different from the browser version

- The ball bounces off the real position of shins, thighs, backs, arms and heads. It can go between a defender's legs, and shots deflect.
- Players who are bumped stagger and catch themselves.
- The net is a sheet that gives way where the ball hits it.
- Gamepads rumble on tackles, shots, the woodwork and goals.
- Shadows, reflections, depth of field and the crowd are drawn by Godot's Forward+ renderer.

The manager career and the world tour are only in the browser version for now.

## Files

| Folder | |
|---|---|
| `sim/` | The football: rules, ball, player decisions. **Generated** from `grund/src/sim` by `node godot/tools/ts2gd.mjs` (run in `grund/`). Do not edit by hand. |
| `human/` | Bodies, faces, hair and movement of the players |
| `kit/` | Shirts, names and numbers |
| `stadium/` | Pitch, stands, crowd, light, weather, goals |
| `game/` | Menu, match, cameras, overlay, sound, controls, settings |
| `data/` | Clubs, players and all texts (`node --experimental-strip-types godot/tools/bake_text.mjs`) |
| `tests/` | Scripts that play and measure matches |

Sources and licences of the motion recordings, body model, fonts and statistics are in `CREDITS.md` (one folder up in the repository). Club crests and sponsors are invented. Real club and player names need licences before any public or commercial release.

## Magyarul

1. Töltsd le ezt a mappát (`grund/godot`).
2. Nyisd meg a Godot 4.4-et vagy újabbat, és válaszd az **Importálás** gombot.
3. Válaszd ki a `project.godot` fájlt. Az első megnyitás eltart egy kicsit.
4. Nyomd meg az **F5**-öt.

A játék nyelve a főmenüben egy gombbal váltható. Ha akadozik: Beállítások > Grafika eggyel lejjebb, vagy Felbontás 77%.
