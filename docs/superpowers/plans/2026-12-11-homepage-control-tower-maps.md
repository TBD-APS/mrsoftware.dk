# Homepage Control Tower Maps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. This session uses inline execution without subagents.

**Goal:** Turn the homepage hero and interactive shipment maps into a cohesive, premium Control Tower visual while preserving all existing behaviour and performance safeguards.

**Architecture:** Keep the existing recording-time deck.gl hero pipeline and the generated static SVG interactive map. Change only their visual parameters and CSS, regenerate hashed assets, and verify the actual rendered results. No drawing library reaches the public runtime.

**Tech Stack:** JavaScript, React/deck.gl at recording time, SVG, CSS, Node test runner, Playwright, existing locale and asset build tools.

**Final quality revision:** The completed implementation records 720 frames at 60 fps with CRF 18, producing 1280 × 800 desktop media and a 1152 × 864 compact poster. The homepage-specific budgets are now 4,000,000 bytes for MP4, 240,000 bytes for wide WebP and 48,000 bytes for compact WebP, with the compact encoder selecting the highest available quality within the mobile LCP budget. These values supersede the original capture sizes and budgets below; other editorial hero budgets are unchanged.

## Global Constraints

- Preserve existing routes, example data, port interactions, Danish and English copy, anchors and supply-chain panels.
- No external map services, runtime React/deck.gl, extra statistics or dashboard chrome.
- Hero budgets: MP4 ≤ 440,000 bytes; wide WebP ≤ 72,000 bytes; compact WebP ≤ 43,000 bytes.
- Phones and reduced motion keep the still poster and download no film.
- Do not edit `da/index.html` directly; run `npm run build:locales`.
- Do not commit or deploy without a separate explicit user request.
- Follow `AGENTS.md`: keep the applicable UX gate green and preserve whitelabel behaviour.

## File Structure

- Modify `tools/world-map-film/main.js`: hero palette, graticule, route glow, Aarhus hub and camera.
- Modify `tools/build-world-map.mjs`: generated interactive land/graticule colours.
- Modify `css/world-map.css`: dark interactive canvas, routes, nodes, labels and interaction states.
- Create `tests/control-tower-maps.test.mjs`: focused source/generated-SVG/CSS regressions.
- Regenerate `assets/hero/editorial/home-map*`, `assets/images/world-map/land.*.svg`, `index.html` and `da/index.html` through existing tools.
- Modify `README.md`: add the two map generation commands to the homepage maintenance notes.

---

### Task 1: Hero Control Tower scene

**Files:**
- Modify: `tools/world-map-film/main.js`
- Create: `tests/control-tower-maps.test.mjs`

**Interfaces:**
- Consumes: existing `data/world-map.json`, deck.gl layers and `window.renderFilmFrame(time)` recorder contract.
- Produces: the same 12-second `window.filmLoop`, `window.renderFilmFrame(time)` and 1120×700 / 768×576 capture sizes.

- [x] **Step 1: Write the failing visual-source regression**

Create `tests/control-tower-maps.test.mjs`:

```js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const hero = await readFile(new URL('../tools/world-map-film/main.js', import.meta.url), 'utf8');

test('the hero uses the Control Tower palette and a distinct home hub', () => {
  assert.match(hero, /const NIGHT = \[18, 24, 33\];/);
  assert.match(hero, /const LAND = \[53, 64, 77\];/);
  assert.match(hero, /const ACCENT = \[218, 75, 98\];/);
  assert.match(hero, /id: 'route-glow'/);
  assert.match(hero, /id: 'home-hub'/);
  assert.match(hero, /node\.id === 'aarhus'/);
  assert.match(hero, /id: 'graticule'/);
});
```

Run: `node --test tests/control-tower-maps.test.mjs`
Expected: FAIL because `NIGHT`, `route-glow`, `home-hub` and `graticule` are absent.

- [x] **Step 2: Replace the hero palette and camera values**

At the palette block in `tools/world-map-film/main.js`, use:

```js
const NIGHT = [18, 24, 33];
const PAPER = [242, 240, 236];
const LAND = [53, 64, 77];
const LAND_EDGE = [83, 98, 116];
const GRID = [199, 208, 220, 16];
const ROUTE = [215, 224, 233, 70];
const INK = PAPER;
const ACCENT = [218, 75, 98];
const STATUS = {
  optimal: { fill: [79, 214, 155], edge: [158, 239, 202] },
  warning: { fill: [255, 193, 84], edge: [255, 222, 157] },
  critical: { fill: [255, 107, 100], edge: [255, 174, 165] },
};
```

Use pitch `46` for wide and `34` for compact. Keep the existing periodic camera function and loop duration.

- [x] **Step 3: Add the graticule and layered route glow**

Add a local geographic grid generator beside `routeCurve`:

```js
function graticule(step = 15) {
  const lines = [];
  for (let longitude = -180; longitude <= 180; longitude += step) {
    lines.push(Array.from({ length: 81 }, (_, index) => [longitude, -80 + index * 2]));
  }
  for (let latitude = -75; latitude <= 75; latitude += step) {
    lines.push(Array.from({ length: 181 }, (_, index) => [-180 + index * 2, latitude]));
  }
  return lines;
}
```

Insert a `PathLayer` with `id: 'graticule'` before land, using `getColor: GRID`, `getWidth: 1`, `widthUnits: 'pixels'` and `parameters: FLAT`. Set the route layer colour to `ROUTE`. Immediately before the existing `pulses` TripsLayer, add a second TripsLayer with `id: 'route-glow'`, the same `trips`, timestamps and `currentTime`, `getColor: [...ACCENT, 48]`, a width 8 pixels greater than the crisp pulse, and the same `trailLength: 1.1`.

- [x] **Step 4: Add Aarhus's hub treatment and readable labels**

Before the existing animated `rings` layer, add a `ScatterplotLayer` with `id: 'home-hub'`, filtered to `data.nodes.filter(node => node.id === 'aarhus')`, `getRadius: node => radius(node) + 8`, `getLineColor: [242, 240, 236, 165]`, `getLineWidth: 1.25`, pixel units, `stroked: true`, `filled: false`, `billboard: true` and `parameters: FLAT`.

For labels, use `getSize: node => node.id === 'aarhus' ? CAMERA.label + 1 : CAMERA.label`, `getColor: PAPER` and `outlineColor: [...NIGHT, 255]`. Set the DeckGL background to `rgb(${NIGHT.join(',')})`.

- [x] **Step 5: Run the focused regression**

Run: `node --test tests/control-tower-maps.test.mjs`
Expected: PASS.

### Task 2: Record and inspect the hero assets

**Files:**
- Regenerate: `assets/hero/editorial/home-map.*.mp4`
- Regenerate: `assets/hero/editorial/home-map-wide.*.webp`
- Regenerate: `assets/hero/editorial/home-map-compact.*.webp`
- Modify through recorder: `index.html`
- Regenerate through locale build: `da/index.html`

**Interfaces:**
- Consumes: Task 1's unchanged recording contract.
- Produces: three hashed public assets referenced by both homepages; no runtime drawing dependencies.

- [x] **Step 1: Record the film and posters**

Run: `npm run film:world-map`
Expected: 360 frames at 30 fps; MP4 ≤ 440 kB, wide ≤ 72 kB and compact ≤ 43 kB. If the budget fails, reduce visual noise or encoding CRF within the existing recorder loop rather than raising the budgets.

- [x] **Step 2: Inspect the generated media**

Open the new wide WebP, compact WebP and MP4 with the media reader. Verify dark land/coast separation, crisp route cores, restrained glow, readable labels, Aarhus's home ring and a clean loop. Adjust only Task 1 visual parameters and re-record if labels collide or the map becomes visually crowded.

- [x] **Step 3: Build the Danish homepage and run asset tests**

Run: `npm run build:locales && node --test tests/world-map.test.mjs tests/hero-media.test.mjs`
Expected: PASS; both languages reference all three new hashed files and no public page loads React/deck.gl.

### Task 3: Interactive Control Tower map

**Files:**
- Modify: `tools/build-world-map.mjs`
- Modify: `css/world-map.css`
- Modify: `tests/control-tower-maps.test.mjs`
- Regenerate: `assets/images/world-map/land.*.svg`, `index.html`, `da/index.html`

**Interfaces:**
- Consumes: existing `buildWorldMap()`, `checkWorldMap()`, `sectionMarkup()` and `js/world-map.js` behaviour.
- Produces: identical node/route/card markup and interactions with a dark generated land asset and dark-canvas CSS.

- [x] **Step 1: Add failing generated-SVG and CSS regressions**

Append to `tests/control-tower-maps.test.mjs`:

```js
import { buildWorldMap } from '../tools/build-world-map.mjs';

test('the generated interactive land matches the Control Tower canvas', async () => {
  const { svg } = await buildWorldMap();
  assert.match(svg, /stroke="#c7d0dc" stroke-opacity="\.10"/);
  assert.match(svg, /fill="#35404d"[^>]+stroke="#647386"/);
});

test('the interactive CSS preserves bright labels and focus on the dark canvas', async () => {
  const css = await readFile(new URL('../css/world-map.css', import.meta.url), 'utf8');
  assert.match(css, /--map-canvas: #121821;/);
  assert.match(css, /--map-ok: #4fd69b;/);
  assert.match(css, /fill: var\(--map-label\);/);
  assert.match(css, /stroke: var\(--map-canvas\);/);
  assert.match(css, /\.world-map-node:focus-visible \.world-map-hit \{ stroke: var\(--map-focus\);/);
});
```

Run: `node --test tests/control-tower-maps.test.mjs`
Expected: the two new tests FAIL.

- [x] **Step 2: Restyle the generated land and graticule**

In `buildWorldMap()`, generate:

```js
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.width} ${view.height}">`
  + `<path d="${graticule}" fill="none" stroke="#c7d0dc" stroke-opacity=".10" stroke-width=".6"/>`
  + `<path d="${land}" fill="#35404d" fill-rule="evenodd" stroke="#647386" stroke-width=".5" stroke-linejoin="round"/>`
  + '</svg>\n';
```

- [x] **Step 3: Apply the interactive canvas and node styling**

Extend `.world-map-section` with:

```css
--map-canvas: #121821;
--map-label: #f2f0ec;
--map-focus: #ffffff;
--map-ok: #4fd69b;
--map-ok-edge: #9eefca;
--map-warn: #ffc154;
--map-warn-edge: #ffde9d;
--map-bad: #ff6b64;
--map-bad-edge: #ffaea5;
```

Set `.world-map-canvas` background to `var(--map-canvas)`, border to `1px solid rgba(242, 240, 236, .14)` and add a restrained shadow. Routes use `#d7e0e9` at `.22` opacity. Pulses use `#da4b62`, retain their existing dash animation and add `filter: drop-shadow(0 0 2px rgba(218, 75, 98, .65))`. Labels use `fill: var(--map-label)` and `stroke: var(--map-canvas)`. Selected dots and keyboard focus use `var(--map-focus)`. The legend's line sample uses the same quiet route colour. Do not change tooltip or detail-card surfaces.

- [x] **Step 4: Regenerate and run focused tests**

Run: `node tools/build-world-map.mjs && npm run build:locales && node --test tests/control-tower-maps.test.mjs tests/world-map.test.mjs`
Expected: PASS and `checkWorldMap()` reports no generated drift.

### Task 4: Visual and behavioural release gate

**Files:**
- Modify if needed: only files from Tasks 1–3 to correct observed regressions.
- Modify: `README.md` homepage maintenance notes with `npm run film:world-map` and `node tools/build-world-map.mjs` guidance.

**Interfaces:**
- Consumes: all generated assets and styles from Tasks 1–3.
- Produces: verified desktop/mobile rendering and unchanged public interactions.

- [x] **Step 1: Run focused browser journeys**

Run: `npx playwright test tests/ux/hero-loop.pw.mjs tests/ux/hero-media.pw.mjs tests/ux/world-map.pw.mjs`
Expected: PASS for film pause/play, phone/reduced-motion posters, failed-film fallback, port cards, tooltips, motion control and no-JavaScript behaviour.

- [x] **Step 2: Capture and inspect both maps**

Start the existing development server temporarily. Capture English and Danish homepages at desktop and phone widths, including the hero and `#world-map`, with normal and reduced motion. Inspect the actual screenshots for clipping, contrast, label collisions, excessive glow, layout shift and overflow. Stop the temporary server before delivery.

- [x] **Step 3: Run the full applicable gate**

Run: `npm run ux-gate`
Expected: PASS. If unrelated existing failures appear, record the exact failing test and establish whether it reproduces on the base revision; do not claim a green gate.

- [x] **Step 4: Review the final diff and leave a clean previewable project**

Run: `git status --short && git diff --stat && git diff --check`
Expected: only the approved design/plan, source styles/tools/tests, README and generated homepage assets are changed; no whitespace errors or temporary screenshots/processes remain. Report implementation and verification separately. Do not merge or deploy without explicit approval.
