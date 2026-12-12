# Homepage Control Tower maps

## Decision

Use the approved **Control Tower** direction for the two shipment maps on the homepage. The hero map is the primary cinematic scene; the interactive shipment map lower on the page uses the same visual language. This is a visual upgrade, not a new dashboard or a change to the recently released company and supply-chain story.

## Scope

- Restyle the animated hero map and its wide and compact posters.
- Restyle the interactive shipment map, including land, graticule, routes, port labels, status marks and selection states.
- Make Aarhus read as the network's home hub through scale and a restrained double-ring treatment, without adding claims or customer metrics.
- Preserve existing routes, example data, port interactions, Danish and English copy, anchor links and the new supply-chain panels.
- Do not add external map services, runtime React/deck.gl dependencies, ship or vehicle illustrations, extra statistics or new dashboard chrome.

## Visual system

The map sits on a near-black navy/burgundy field that complements MR Software's existing burgundy accent. Continents use raised slate surfaces with subtle lighter coastlines. A low-contrast graticule supplies geographic texture without competing with routes.

Routes have a quiet light base stroke and a burgundy/coral animated pulse. A wider, low-opacity pulse beneath the crisp pulse creates a restrained glow. Port status remains independently legible: mint for on schedule, amber for delayed and coral red for attention. Labels use the existing Geist font, a dark halo and clear hierarchy. Aarhus receives a second restrained ring and a slightly stronger label; its existing shipment volume still controls the main mark size.

The hero uses a mildly more cinematic camera angle and slow, periodic camera drift. Motion must remain smooth and subordinate to the headline. The interactive map repeats the dark canvas and luminous route treatment while retaining its light tooltip, detail cards and surrounding page.

## Components and implementation boundaries

- `tools/world-map-film/main.js` owns the hero scene palette, graticule, route glow, hub treatment and camera. It remains a recording-time tool only.
- `tools/record-world-map-film.mjs` regenerates the hashed MP4 and WebP assets through the existing recording pipeline. Public pages continue to serve only the recorded assets.
- `tools/build-world-map.mjs` owns the interactive map's generated land and graticule colours. Its existing hashed-asset and homepage-generation flow remains intact.
- `css/world-map.css` owns the interactive canvas, route, node, label, hover, focus and selected-state styling. Existing JavaScript behaviour should not require changes.
- `index.html` changes only through existing asset/map generation unless a small style hook is unavoidable. `da/index.html` is regenerated with the locale build and is never edited directly.

## Responsive and accessibility behaviour

- Desktop hero: play the seamless film only under the existing motion and viewport rules.
- Phones and reduced motion: keep the optimised static poster and do not download the film.
- Compact poster: preserve legible primary hubs and labels without shrinking the full desktop scene indiscriminately.
- Interactive map: retain keyboard focus, tooltips, port cards, pause/play, no-JavaScript fallback and reduced-motion behaviour.
- Status must never depend on glow alone; fill colour, ring/edge and existing textual status remain available.
- Text and interactive states must remain readable against the new dark canvas, with no horizontal overflow at existing test widths.

## Performance and failure handling

The final quality revision records 720 frames at 60 fps with CRF 18. Desktop media is 1280 × 800 and the compact poster is 1152 × 864. Homepage-specific budgets are 4,000,000 bytes for MP4, 240,000 bytes for the wide poster and 48,000 bytes for the compact poster; the compact encoder selects the highest available quality within that mobile LCP budget. Other editorial hero media retain their existing tighter budgets. Frame zero remains the wide poster so the poster-to-film swap does not jump. If video loading fails, the existing poster remains visible with no dead control. No new runtime media or third-party requests are allowed.

## Verification

1. Inspect the regenerated wide poster, compact poster and film for composition, label collisions, route glow and seamless looping.
2. Run the focused hero and interactive-map Playwright journeys in English and Danish, including phone and reduced-motion cases.
3. Check port hover, selection, keyboard focus, close/back/reload and no-JavaScript behaviour against the dark canvas.
4. Verify no browser errors, failed resources, unexpected film downloads or horizontal overflow.
5. Run the applicable asset/unit tests and full `npm run ux-gate` before proposing a release pull request.
6. Review desktop and mobile screenshots of both maps before considering the visual work complete.

## Acceptance criteria

The hero immediately reads as a premium global supply-chain network rather than a pale geographic illustration. Routes and status hubs are clear at a glance, Aarhus is recognisable as the home hub, and the lower interactive map visibly belongs to the same system. Existing content, interactions, localisation, accessibility and performance safeguards remain intact.
