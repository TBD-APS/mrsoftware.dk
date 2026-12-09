# Shipment world map and hero film

Date: 2026-12-09. Source: the Kimi brief `worldmap_dev_spec.pdf`.

## Intent

Show freight buyers, in one glance, what "every shipment on one map" means:
ports, the routes between them, and which port needs attention. The homepage
gets two pieces that share one data file, `data/world-map.json`:

1. **Hero film:** a 12-second silent loop at the top of the homepage. It sets the
   mood and shows movement. It has no figures.
2. **Shipment map section:** an interactive map further down the page. Visitors
   can point at a port, open its card, follow its routes and share a link to it.

## Constraints

- Public pages load no React (`AGENTS.md`) and keep Lighthouse performance at 85
  or more.
- Homepage rule KR-03: no figures without a source. The map's numbers are example
  data and are labelled "Example data, not customer figures". Real Shippy data,
  or no numbers, is needed before the section ships.
- Brand colours from `css/brand-tokens.css`, not the brief's navy and green.
- Reduced motion, keyboard and no-JavaScript visitors get the same content.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| React + deck.gl on the page, as in the brief | Filmic 3D look, but React and WebGL on a public page, about 1 MB of script, and a Lighthouse drop | Rejected |
| Build-time SVG for the interactive section | Fast and accessible, works without JavaScript; flat look only | Chosen for the section |
| React + deck.gl as a recording tool, published as MP4 | The 3D look of the brief at video cost, and no script on the page | Chosen for the hero (Rasmus, 2026-12-09) |

## Hero film

- The source is `tools/world-map-film/`, a dev-only Vite app (React, deck.gl 9:
  `SolidPolygonLayer` land, `PathLayer` routes, `TripsLayer` pulses,
  `ScatterplotLayer` ports and rings, `TextLayer` names). `tools/**` is in
  `.assetsignore`, so the app is never published.
- `npm run film:world-map` records 360 frames at 30 fps in Chrome, encodes an
  H.264 MP4 with a seamless loop, writes the wide and compact WebP posters
  (frame 0), fingerprints all three into `assets/hero/editorial/`, and points
  `index.html` at them. Run `npm run build:locales` afterwards.
- Budgets come from `tests/hero-media.test.mjs`: film 450 kB, wide poster 75 kB,
  compact poster 45 kB.
- Playback (`js/hero-media.js`, `[data-hero-loop]`): muted, looping, no controls.
  It starts after the page has loaded, only at widths above 760 px, only while it
  is on screen, and never with reduced motion or Save-Data. A pause button stops
  it (WCAG 2.2.2). Phones, those visitors and failed loads keep the poster.
- This replaces the October rule "no autoplay video" for this one loop only. The
  other heroes keep their click-to-play films.

## Shipment map section

- `tools/build-world-map.mjs` writes the land image and the section markup from
  the data file (Natural Earth I projection, world-atlas land-110m).
- Every port card has its own address (`#map-<port>`). Back, reload and shared
  links land on the card.
- Motion runs only while the map is on screen and can be paused.

## Shipment scene (added 2026-12-09)

A dark "use case" scene above the map tells one example delay from start to
finish: a container from Shanghai misses its connection in Singapore, Shippy
puts the new arrival on the order, a person approves the message and the
customer sees the date. The pattern comes from project44's homepage; the copy,
colours, map and code are our own.

How project44 does it, and why we copy the method rather than film it: their
scene is not a video. Each tab is one pre-rendered dark map image (about
18 kB), a route drawn as SVG and cards in HTML, run by a timeline script. Only
their hero is a filmed MP4 (3.1 MB). Text in a film blurs after compression
and colour subsampling, cannot be translated and cannot be read by screen
readers, so the scene keeps every word in HTML.

| Approach | Trade-off | Decision |
| --- | --- | --- |
| MP4 per scene with HTML on top | Filmic, but about 400 kB per scene and the map cannot change with the steps | Rejected |
| deck.gl live on the page | Most alive, but hundreds of kB of script on the homepage and a risk to the Lighthouse minimum of 85 | Rejected |
| deck.gl still + SVG routes + HTML text | 18 kB per scene, sharp text, translatable, no React on the page | **Chosen** |

- `data/world-scenes.json` holds the scene: stops, route legs, order, messages,
  steps and the timeline in seconds. Everything is example data and the
  section says so.
- `npm run film:world-scenes` (`tools/record-world-scenes.mjs`) draws the dark
  background with deck.gl (`tools/world-map-film/scene.html`) in headless
  Chrome at 1.5x, saves `assets/images/world-map/scene-<id>.<hash>.webp`
  (budget 80 kB) and writes where every stop and route point lands to
  `data/world-scenes.points.json`. Routes are centripetal Catmull-Rom curves
  in longitude and latitude, projected through the tilted camera.
- `tools/build-world-scenes.mjs` writes the section between the
  `world-scenes` markers in `index.html`; `--check` and
  `tests/world-scenes.test.mjs` catch drift. The build needs no browser.
- `js/world-scenes.js` plays the timeline: `data-at`/`data-until` switch
  elements, `data-draw` draws a route, the ship follows the drawn routes and
  the step list jumps to a step. It plays only while the scene is on screen,
  loops, and has a pause button. Steps become buttons only when the script
  runs, so nothing looks clickable without it.
- Without JavaScript, and with reduced motion, the scene shows its final state.
  Reduced motion never plays; the steps move through it.
- Layout: cards over the map from 1180 px; below that the map sits on top with
  the steps right under it, so a step's result is on the same screen. The SVG
  covers the scene like the image (`slice`); marks and labels scale back with
  container query units, so labels stay about 13 px on every screen.
- `tests/ux/world-scenes.pw.mjs` covers play, pause, steps in English and
  Danish, reduced motion and the phone layout.

## Left to the builder

- Swap the example numbers for live Shippy figures, or remove them, before the
  section goes live.
- More scenes (for example Roady's "Where is my delivery?") are new entries in
  `data/world-scenes.json`; the scene then needs tabs.
