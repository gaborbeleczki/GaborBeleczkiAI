---
title: Building the studio
date: 2026-11-05
summary: How this site's 3D room was made — modeled with Python in Blender, lit and baked with Cycles, and rendered live in the browser with Three.js.
---

This site has two faces. On a desktop browser it opens as a small Nordic study in Budapest: an oak desk under a wide window, eight chapter dossiers on a shelf, a record player, the Danube outside. Everywhere else, and one click away, it is the original portfolio page, exactly as it was designed.

## Modeled in code

Nothing in the room was placed by hand. A set of Python scripts drive Blender 5.2 headlessly and build the scene: the herringbone floor, the plaster walls with a deep window reveal, the fluted sideboard, the plants, a shelf of Hungarian classics in cloth, and the things on the desk — business cards in an oak tray, a phone, the printed CV under a binder clip, a linen notebook, a brass armillary sphere.

The pieces that carry the room came later, and from a different bench. The chair with its paper-cord seat, the lamps, the clock, the record player, the headphones, the rope basket, the lantern and the telescope were each designed in 3D Builds, Claude's CAD workspace, the way a product is: real joints, real thicknesses, screws where screws go. Blender reads the parts, gives every one its material, and runs the grain along each leg and rail. Oak, linen, wool and plaster are photographed surfaces (scans from [Poly Haven](https://polyhaven.com)); glazes, metals and leaves are still procedural. The whole room can be rebuilt, restyled and re-baked with a single command.

The running shoes took the most care, because anyone who owns a pair would notice. They are traced on the maker's product photos from five sides: the outline mostly to within a millimetre, the cut in the foam under the heel, the crossing stripes, the tongue that stands higher than the heel. The knit, the braid of the laces and the lettering are drawn in code at their measured places, and the left shoe is the right one in a mirror, as it should be.

![The running shoes by the window, close up](/img/studio-shoes.jpg)

The room is deliberately small: a focused study, where everything you can use is within reach and marked with a dot.

The view out of the window is real: two photographs of Budapest from the Castle District, the Chain Bridge at night and the river with Pest behind it by day. A script draws a handful of lines on each photo (the far bank, the bridge deck, the towers, the trees in front) and works out depth from the geometry of a camera standing above the Danube.

## Baked light

Real-time global illumination is expensive, so the room's lighting is computed ahead of time. For every surface, Cycles bakes two things into texture atlases:

- **Albedo**, the surface colour, at high resolution, once.
- **Light**, how much light arrives there, at lower resolution, once per lighting state (evening and day), cleaned up with OpenImageDenoise.

In the browser a tiny shader multiplies them back together and cross-fades between the two lighting states when you click a lamp. Because albedo and light are stored separately, the day and evening versions share the same colour atlas and the download stays small.

![The studio rendered offline with Cycles: the reference for the bake](/img/cycles-evening.jpg)

![The same view in the browser: baked atlases, a live display and the window shader](/img/studio-evening.jpg)

The first image is a full path-traced Cycles render; the second is the browser. The differences are mostly in the window, which is live, and in the reflections, which the browser adds back from a small panorama of the room.

## Twelve steps towards real

A list went round on Instagram with twelve steps that make a 3D scene look real, one at a time and in this order. It is a good list, so the room went through it. In a room that is mostly baked, each step has to be asked a second question: *can this be paid for once, in Blender, instead of sixty times a second in your browser?*

| Step | Here |
| --- | --- |
| 1. HDRI sky | The daylight in the bake comes from a photographed sky, and the evening's from a photographed twilight. By day the sky in the window is the photo's own; the evening photo's was black, so that same twilight stands behind its skyline |
| 2. Water shader | The Danube has three trains of waves that drift downstream and fade out before they get finer than a pixel, so the far river is smooth instead of sparkling |
| 3. Planar reflection | The river mirrors the far bank, pixel by pixel, from the same photograph, and the lamps of the embankment stretch towards you |
| 4. Textures | Photographed oak, linen, wool and plaster in place of drawn ones |
| 5. Normal maps | The relief of the plaster is a scan; the grain of the oak and the weave of the cloth are read from their own colour, so they cost no extra download |
| 6. Soft shadows | A sun two degrees wide and a sky, so a shadow is crisp at a chair leg and gone a metre further on. Where the sun falls is kept in a small map of its own, so the varnish can shine there and the shine can move as you do |
| 7. Ambient occlusion | Not faked: every bounce is path-traced in the bake, and the reflections are held back wherever the bake is dark |
| 8. Particles | Rain over the balcony, if you ask the geraniums for it. Dust in the light was tried and taken out: on a screen it reads as flicker |
| 9. Environment map | Every surface reflects the room: a panorama of it, bent to the room's own box, sharper on glaze and brass, a mere sheen on oil-finished oak |
| 10. Volumetric light | The afternoon sun stands in the air as six soft beams, one for each pane. No samples and no noise: the light in a beam is worked out exactly, so it is as still as the real thing |
| 11. Path tracing | Cycles, offline, for all of the light in the room |
| 12. Colour grade | A filmic curve with a little more contrast, warm in the lights and cool in the shadows, baked into the shader itself |

## Live where it matters

Some things cannot be baked because they move or glow: the display, the dossiers, the things you can pick up, the record and its tonearm, the lamp bulbs, the candle. Those are lit live in WebGL, using small panoramas rendered from inside the room so they sit in the same light as the baked surfaces. The bake leaves the desk clean under the things you can lift, and the browser draws their soft shadows instead, so nothing leaves a dark patch behind.

Behind the panes hangs a single quad with a shader. For every pixel it follows your viewing ray into the photo's depth: the city and the river settle by fixed-point parallax, and the trees right below the terrace are a separate plane in front, with a guessed background behind them for the slivers they uncover (by day the script carries the street on behind the leaves, window by window, from the houses next to them). Lean in at the window and the bridge slides against the far bank. The yellow tram on line 2 slows into its stops and waits for the doors, and two river boats ride the swell with wakes and reflections. Cars, a plane and birds were there for a while; they made the view busy, and went.

Between the glass and the city there is now a French balcony, its iron rail modelled like the rest, with boxes of geraniums on it, a storm lantern on the sill, and a small brass telescope. Look through it and you can pan along the far bank. The panes themselves do what panes do: in the evening, seen at a slant, they hold a faint reflection of the lit room.

![The Chain Bridge through the telescope](/img/studio-scope.jpg)

Everything that moves runs on a fixed 120 Hz physics step: the camera on critically damped springs, a dossier's cover swinging open on its hinge and landing flat, pages that curl as they turn, the brass sphere coasting on its bearings, the record player's platter with real inertia and a tonearm that lifts while it travels. Everything else holds still: the pendant, the curtains and the leaves moved once, and it read as flicker. At the desk the camera holds perfectly still.

Photos: [Széchenyi Chain Bridge in Budapest at night](https://commons.wikimedia.org/wiki/File:Sz%C3%A9chenyi_Chain_Bridge_in_Budapest_at_night.jpg) by Wilfredor (CC0) and [View from Buda Castle](https://commons.wikimedia.org/wiki/File:View_from_Buda_Castle.jpg) by Yair-haklai ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); cropped, a parked tram, two boats, an aeroplane and a bird painted out, graded, depth added — the edited image is shared under the same licence). Skies: [Poly Haven](https://polyhaven.com) (CC0).

## Dossiers and the display

Each dossier on the shelf is a chapter: hello, approach, role, work, career, toolkit, questions and contact. Take one down and it opens in your hands: the contents on the inside of the cover, the chapter typeset onto A4 pages, links you can click on the paper, pages that turn with the arrow keys, a click, a swipe or the scroll wheel. On a phone the type grows and the view pans from page to page.

The display on the desk shows the same chapters as interactive modules, each drawing onto the display's canvas and handling its own clicks and keys. Its dock switches between them, and the arrow keys work too.

The desk is part of the portfolio as well: take a business card, pick up the printed CV or the phone, open the notebook (these notes), spin the armillary sphere for the global network, or have a coffee.

The case files open on the motion figures from the original portfolio — the governed route, the use-case funnel, adoption week by week, hub and spoke — plus three new ones drawn in the same style. Each figure is described once and drawn twice: on the display's canvas and as animated SVG on this page. The Role chapter has "A day in the role", the platformer from the original site, playable on the display.

## Music

Click the record player for "Budapest sessions": lounge deep house at 118 BPM, generated live in the browser. A soft four-on-the-floor kick pumps the pads and bass, hats and a shaker swing, an FM electric piano plays jazzy stabs over Dm9, Gm9, Cmaj9 and Am9, and plucks bounce through a ping-pong delay. The arrangement moves through an intro, grooves, a lift and a breakdown with small random variations, so it never repeats note for note. There are no samples: every sound is built from oscillators and noise.

## Checked by machines

The build is tested in a headless browser: screenshots of every chapter, frame-time measurements, a pixel-difference check of the WebGL render against a Cycles reference from the same camera, and a set of hostile checks — no WebGL, a lost graphics context, keyboard-only use, reduced motion — which must all land somewhere sensible, usually the original page.

The design takes its calm from Nordic interiors and its clarity from Apple's interfaces: warm paper whites, oak, a fjord blue, one lingonberry accent, system type with tight tracking, frosted glass where controls float above content.
