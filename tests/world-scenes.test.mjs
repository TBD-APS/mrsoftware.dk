import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { checkWorldScenes, sceneMarkup } from '../tools/build-world-scenes.mjs';
import { currentStep, progressAt, stateAt } from '../js/world-scenes.js';

const read = async path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/world-scenes.json'));
const points = JSON.parse(await read('data/world-scenes.points.json'));
const html = await read('index.html');
const danish = await read('da/index.html');

test('the shipment scene section matches data/world-scenes.json and its background exists', async () => {
  assert.deepEqual(await checkWorldScenes(), []);
});

test('every scene has a recorded background within budget and a timeline that fits', async () => {
  for (const scene of data.scenes) {
    const projected = points.scenes[scene.id];
    assert.ok(projected, `no projected points for ${scene.id}`);
    assert.match(projected.background, new RegExp(`^/assets/images/world-map/scene-${scene.id}\\.[a-f0-9]{12}\\.webp$`));
    const { size } = await stat(new URL(`..${projected.background}`, import.meta.url));
    assert.ok(size <= 80_000, `${projected.background} is ${size} bytes`);
    for (const stop of scene.stops) assert.ok(projected.stops[stop.id], `no point for ${stop.id}`);
    const { end } = scene.timeline;
    const starts = scene.phases.map(phase => phase.at);
    assert.deepEqual(starts, [...starts].sort((a, b) => a - b), 'steps run in order');
    assert.equal(starts[0], 0);
    for (const time of [...starts, ...scene.messages.map(message => message.at), scene.timeline.order]) assert.ok(time >= 0 && time < end);
    for (const [from, to] of [scene.timeline.sailed, scene.timeline.planned, scene.timeline.alert, scene.timeline.rebooked]) assert.ok(from < to && to <= end);
  }
});

test('the scene draws routes as SVG and keeps every word in HTML', () => {
  const [scene] = data.scenes;
  const markup = sceneMarkup(scene, { ...points.size, ...points.scenes[scene.id] });
  const [sx, sy] = points.scenes[scene.id].stops[scene.legs.sailed[0]];
  assert.match(markup, new RegExp(`class="scene-leg scene-leg-sailed" d="M${Number(sx.toFixed(1))} ${Number(sy.toFixed(1))}L`));
  for (const message of scene.messages) assert.ok(markup.includes(`data-at="${message.at}"`) && markup.includes(message.text));
  for (const phase of scene.phases) assert.ok(markup.includes(`<li data-seek="${phase.at}"`) && markup.includes(phase.label));
  // The map image carries no text: it is decoration, and the SVG is hidden from screen readers.
  assert.match(markup, /<img class="scene-map"[^>]* alt=""/);
  assert.match(markup, /<svg class="scene-svg"[^>]* aria-hidden="true"/);
  // Steps are plain text until the script makes them buttons.
  assert.doesNotMatch(markup, /<li data-seek[^>]*><button/);
});

test('the homepage loads the scene without React or deck.gl, and the Danish page is translated', () => {
  assert.match(html, /<script type="module" src="\/js\/world-scenes\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/css\/world-scenes\.css" fetchpriority="low">/);
  assert.doesNotMatch(html, /deck\.gl|react-dom|world-map-film/i);
  assert.ok(danish.includes('En container er forsinket'));
  assert.ok(danish.includes('Mistet forbindelse i Singapore'));
});

test('the timeline switches, draws and steps at the right moments', () => {
  assert.equal(stateAt(3.5, { at: 3.6 }), false);
  assert.equal(stateAt(3.6, { at: 3.6 }), true);
  assert.equal(stateAt(10.2, { at: 3.6, until: 10.2 }), false);
  assert.equal(progressAt(-1, [0, 3]), 0);
  assert.equal(progressAt(1.5, [0, 3]), 0.5);
  assert.equal(progressAt(9, [0, 3]), 1);
  assert.equal(currentStep(0, [0, 3.6, 6.2, 9.6]), 0);
  assert.equal(currentStep(6.19, [0, 3.6, 6.2, 9.6]), 1);
  assert.equal(currentStep(16, [0, 3.6, 6.2, 9.6]), 3);
});
