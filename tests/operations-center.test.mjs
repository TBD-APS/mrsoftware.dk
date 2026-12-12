import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildOperationsCenter, checkOperationsCenter } from '../tools/build-operations-center.mjs';
import { sectionMarkup } from '../tools/operations-center.mjs';
import { frame } from '../tools/world-map.mjs';

test('the operations center screen on the page is up to date', async () => {
  assert.deepEqual(await checkOperationsCenter(), []);
});

test('every route and alert names a known gateway', async () => {
  const data = JSON.parse(await readFile(new URL('../data/operations-center.json', import.meta.url), 'utf8'));
  const ids = new Set(data.nodes.map(node => node.id));
  for (const route of data.routes) {
    assert.ok(ids.has(route.source), `route source ${route.source}`);
    assert.ok(ids.has(route.target), `route target ${route.target}`);
  }
  for (const alert of data.alerts) assert.ok(ids.has(alert.node), `alert node ${alert.node}`);
});

test('the screen states its example-data boundary and stays script-free', async () => {
  const { section } = await buildOperationsCenter();
  assert.match(section, /Model with example data/);
  assert.doesNotMatch(section, /<script/);
  // Cards open by address without JavaScript: every node links at #ops-<id>.
  const data = JSON.parse(await readFile(new URL('../data/operations-center.json', import.meta.url), 'utf8'));
  for (const node of data.nodes) {
    assert.match(section, new RegExp(`href="#ops-${node.id}"`));
    assert.match(section, new RegExp(`id="ops-${node.id}"`));
  }
});

test('markup escapes node copy and rejects unknown cities', async () => {
  const base = JSON.parse(await readFile(new URL('../data/operations-center.json', import.meta.url), 'utf8'));
  const view = frame(base.view);
  const hostile = structuredClone(base);
  hostile.nodes[0].name = 'Aarhus <script>';
  assert.doesNotMatch(sectionMarkup(hostile, view, '/x.svg'), /<script>/i);
  const broken = structuredClone(base);
  broken.routes[0].target = 'nowhere';
  assert.throws(() => sectionMarkup(broken, view, '/x.svg'), /Unknown city/);
});
