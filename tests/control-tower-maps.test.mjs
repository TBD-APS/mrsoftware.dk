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

test('the generated interactive land matches the Control Tower canvas', async () => {
  const { buildWorldMap } = await import('../tools/build-world-map.mjs');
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
