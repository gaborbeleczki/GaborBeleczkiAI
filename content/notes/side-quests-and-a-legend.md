---
title: Side quests and a legend
date: 2026-11-16
summary: The studio got warmer and less serious — a throw draped by a cloth simulation, rain on the window, a cork board of side quests, a marathon plan run like a programme, and a one-minute film told by a wise old storyteller.
---

The first version of the studio was tidy. Tidy is not the same as lived in, so this round was about the things a real desk collects: a blanket, bad weather, a child's drawing, running shoes, and a few jokes.

## Warmer

The throw on the chair is not sculpted. It starts as a flat sheet lying across the back of the chair, and Blender's cloth solver lets it fall for five simulated seconds: one half slides down the outside, the other into the seat, and eight stitches stay where the sheet crosses the rim, the way a throw stays where it was put. The result is frozen into the mesh and baked like everything else.

*Later still:* the chair was replaced, and its throw with it. The new one is wool, folded in three lengthways and laid over the rail; it follows the curve of the back, settles into a few lazy folds on the way down and ends in a twisted fringe. It looks more like a blanket somebody put there, which it is not: it is a hundred and some lines of geometry.

Around it: a knitted pouf, a cream wool rug, a little lamp on a stack of books, a crayon drawing taped to the wall, and two strings of fairy lights. The seventy bulbs are one mesh that glows in the evening; for the light bake, fifteen small lamps stand in for them. A last pass in the browser lets anything that emits light spill softly into what is around it.

![The room in the evening: fairy lights, the throw, the city across the river](/img/studio-evening.jpg)

## Weather

The view is still two real photographs of Budapest, rebuilt in depth. What changed is the season. An image model restyled each photo (a golden autumn afternoon; a misty evening after rain), and a script registers the result back onto the original: matching features between the two, fitting a homography, checking that the bridge still lands within about two pixels of where it was. Depth, the river, the tram's track and the traffic all still come from the photograph itself, so nothing that moves had to learn that the weather changed.

In the evening it rains on the pane. The drops are procedural: they run down the glass, leave a trail that wipes the mist, and each one bends the city behind it like a small lens.

![The window up close: rain on the glass, the Chain Bridge behind it](/img/studio-window-rain.jpg)

*A day later:* the rain made the window too busy, so the glass now stays dry unless you ask for it with `?rain`. The view holds still too, and only tram 2 and the boats on the river move through it, slowly.

*Later still:* the restyled weather went, and the photographs came back: a blue hour and a mild autumn afternoon, their colours only nudged and, in the evening, a photographed twilight where the sky had been plain black. Real stone beats a painted version of it. There is a balcony now, and if you click its geraniums in the evening you can have the rain back, falling past the rail as well as down the glass. That is how the picture above was taken.

## Side quests

Turn around (press Q, or use *Side quests* in the toolbar) and there is a cork board. None of it was on the roadmap; all of it shipped: a city break with a KPI (dwarfs found), kitchen-table maths puzzles, a scorekeeper for card night, a family hub that reads the school mail, a football analytics course, a family flight planner, home-made learning games, a ski trip planner, and an oven door repaired with a home-written guide. Most were built with an AI on a weekend, for an audience of one family. Pick a card and it opens with a sketch of the project's screen, what it does and what it is made of. The house rules are on the banner: it must ship; see rule one.

Beside the board hangs a still from the film, the traveller unrolling the roadmap above the Danube at dawn. It plays the film.

![The side-quest wall: a cork board, a film still, a bench with a tablet, and the console corner](/img/studio-quests.jpg)

## A disc, a ball and a tablet

*Later:* the wall got a console corner. Under the poster stands a low oak cabinet with a small television, rabbit ears and all, and a top-loading console. Its one game is a yellow disc lying in an open case. Put it in and the lid lifts, the disc goes over, the lid shuts and the set warms up from a thin line across the middle: it plays *A day in the role*, the platformer from my portfolio page, where you collect the five deliverables of the job and reach HQ.

It is not a copy. When the site is built, a small plugin opens the portfolio's own export, unpacks the game's module and the five duties it is played with, and the television runs that code as it is (so does the display on the desk, in the Role chapter). Change the game on the portfolio, sync the export, and both play the new one.

By the bench there is a football, for *Matchday Lab*: a course in football analytics you play in the browser, seven levels on open match data, from a first shot map to pitch control, then last weekend's Premier League round and a recruitment game. The card on the board says what is in it. Kick the ball and you play a level of it: six chances from the 2022 World Cup final, with every player where StatsBomb's freeze frame put them. You have the ball. Shoot for a corner or pass to a ringed team-mate; every option shows its chance of a goal before you choose, and *Show the model* paints the whole pitch. Then the ball and the keeper play it out, and you see your option, the best one on the pitch and the real shot as the lab's model saw it. Goals are luck; the game scores your decisions, and ends with the full-time score against the final.

On the bench stands a tablet with the *Family Hub*: the family mailbox, read every morning, turned into to-dos, calendar blocks and a packed bag. Tap it and you sort a made-up morning: a maths test, lunch money, a podcast, a bill, a tempo run. Swipe right and it does the thing, and the integration it uses lights up: study blocks and a 19:30 reminder in Google Calendar, a payment marked paid, an episode added on Spotify, a run planned in the best weather window from Open-Meteo and ticked off when it comes in from Strava, every action logged in Postgres with an undo. Left dismisses, up stars, down waits.

## Project Sub-2:55

The marathon gets its own corner: racing shoes under the window, a race number that is really a target, a medal on the window handle, and a training log on the sill. The log opens like the dossiers do, and it is written the way I would write up any programme, kept short: a baseline (Milan, 3:10, lost at the start line), the plan in four phases, and a status report with eighteen weeks of distance from Strava.

![The training log, open at the status report](/img/studio-runlog.jpg)

## The legend

Sit at the desk for the first time and the display tells a story: *The Legend of the AI Program Manager*, one minute, narrated by a wise old storyteller who has clearly sat through a few steering committees.

<video controls preload="none" poster="/media/legend-poster.jpg" style="width:100%;height:auto;border-radius:14px;background:#000">
  <source src="/media/legend.mp4" type="video/mp4">
  <track kind="captions" src="/media/legend.vtt" srclang="en" label="English" default>
</video>

The script is mine. The voice is a preset text-to-speech voice; the eight pictures were made with an image model; the last shot is the studio itself. Everything else is assembled by a script, which cuts the film like footage rather than a slideshow: every scene is a live-action video clip, made with an image-to-video model from its still, with a punch-in on the line that needs it, and the last shot is a recording of this room. The captions are timed from a forced alignment of the narration, and a small score (a drone, four chords and a plucked string) is synthesised with numpy.

## What was generated, and by what

Worth being exact about, on a site about applied AI:

- **Image model** (GPT Image, through Higgsfield): the film's eight stills (one of them, cropped, is the portrait in the Hello dossier, another hangs on the side-quest wall), the crayon drawing, a photo print on the cork board, and a few fabric and rug textures. (The two window photos wore restyled weather for a while; they are the plain photographs again.)
- **Video model** (Seedance 2.5, through Higgsfield): all eight scenes of the film, as hyper-realistic live action, each from its still.
- **Text-to-speech** (a preset voice, through Higgsfield): the film's narration.
- **3D Builds** (Claude's CAD workspace): the chair, the lamps, the clock, the record player, the headphones, the basket, the lantern, the telescope, the balcony, the shells of the television and the console, and the running shoes, each a design of its own.
- **Code**: everything else. The room, the cloth, the light, the rain, the pages, the score, and the jokes.

## Adoption

The studio also measures its own adoption, because of course it does: a small meter in the toolbar counts the things you have tried, and remembers them in your browser only. It is at zero until you sit down.
