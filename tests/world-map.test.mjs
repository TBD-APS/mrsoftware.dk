import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkWorldMap } from '../tools/build-world-map.mjs';
import { frame, landPolygons, project, routePath, unwrap } from '../tools/world-map.mjs';
import { pointHomepageAt, replaceAssets } from '../tools/record-world-map-film.mjs';
import { cardIdFromHash, formatters, placeTooltip } from '../js/world-map.js';

const data = JSON.parse(await readFile(new URL('../data/world-map.json', import.meta.url), 'utf8'));
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the map section and land image match data/world-map.json', async () => {
  assert.deepEqual(await checkWorldMap(), []);
});

test('the Natural Earth projection matches its reference values', () => {
  const [x0, y0] = project([0, 0]);
  assert.equal(x0, 0);
  assert.equal(Math.abs(y0), 0);
  // On the equator x is longitude in radians times 0.8707.
  assert.equal(project([180, 0])[0].toFixed(6), (Math.PI * 0.8707).toFixed(6));
  // North is up: a higher latitude has a smaller y.
  assert.ok(project([0, 60])[1] < project([0, 30])[1]);
});

test('a ring across the antimeridian stays continuous and inside ±180', () => {
  const ring = unwrap([[170, 65], [179, 66], [-178, 67], [-175, 66], [178, 64], [170, 65]]);
  for (let index = 1; index < ring.length; index += 1) assert.ok(Math.abs(ring[index][0] - ring[index - 1][0]) < 180);
  const middle = ring.map(point => point[0]).sort((a, b) => a - b)[Math.floor(ring.length / 2)];
  assert.ok(middle >= -180 && middle <= 180);
});

test('every port sits inside the view and no route leaves its top', () => {
  const view = frame(data.view);
  const nodes = new Map(data.nodes.map(node => [node.id, node]));
  for (const node of data.nodes) {
    const [x, y] = view.toView(node.coordinates);
    assert.ok(x > 0 && x < view.width && y > 0 && y < view.height, `${node.name} is outside the view`);
  }
  for (const route of data.routes) {
    const path = routePath(nodes.get(route.source).coordinates, nodes.get(route.target).coordinates, view);
    const [, , , controlY, , endY] = path.match(/-?[\d.]+/g).map(Number);
    const [, startY] = path.match(/-?[\d.]+/g).map(Number);
    // The curve's highest point lies halfway between the chord and the control point.
    assert.ok((startY + endY) / 4 + controlY / 2 >= 15, `${route.source} to ${route.target} leaves the top`);
  }
});

test('every port has a map mark, a list link and a card with its address', () => {
  for (const node of data.nodes) {
    assert.match(html, new RegExp(`<a class="world-map-node" href="#map-${node.id}"`));
    assert.match(html, new RegExp(`<li><a href="#map-${node.id}" data-node="${node.id}">`));
    assert.match(html, new RegExp(`<article class="world-map-card" id="map-${node.id}"`));
  }
  assert.match(html, /<p class="world-map-badge">Example data, not customer figures<\/p>/);
  assert.match(html, /<script type="module" src="\/js\/world-map.js"><\/script>/);
});

test('the map writes numbers in the page language', () => {
  const en = formatters('en');
  const da = formatters('da');
  assert.equal(en.number(1034), '1,034');
  assert.equal(da.number(1034), '1.034');
  assert.equal(en.percent(98.2), '98.2%');
  assert.equal(da.percent(98.2), '98,2 %');
  assert.equal(en.trend(12), '+12%');
  assert.equal(en.trend(-3), '-3%');
});

test('card addresses and the tooltip position', () => {
  assert.equal(cardIdFromHash('#map-new-york'), 'new-york');
  assert.equal(cardIdFromHash('#world-map'), null);
  assert.equal(cardIdFromHash('#map-<b>'), null);
  const area = { width: 800, height: 300 };
  const box = { width: 200, height: 100 };
  assert.deepEqual(placeTooltip({ x: 100, y: 200 }, box, area), { left: 120, top: 80 });
  // Near the right edge the tooltip flips to the pointer's left; near the top it drops below.
  assert.deepEqual(placeTooltip({ x: 750, y: 40 }, box, area), { left: 530, top: 60 });
});

test('the film land keeps every outline closed and inside one world width', async () => {
  const topology = JSON.parse(await readFile(new URL('../node_modules/world-atlas/land-110m.json', import.meta.url), 'utf8'));
  // Antarctica circles the pole, so it cannot close in one world width; the
  // film leaves it out, as it does here.
  const polygons = landPolygons(topology).filter(([outer]) => Math.max(...outer.map(([, latitude]) => latitude)) > -60);
  assert.ok(polygons.length > 100);
  for (const polygon of polygons) {
    for (const ring of polygon) {
      assert.deepEqual(ring.at(-1), ring[0]);
      const longitudes = ring.map(([longitude]) => longitude);
      assert.ok(Math.max(...longitudes) - Math.min(...longitudes) <= 360);
    }
  }
});

test('the recorder points both homepage posters and the film at the new files', async () => {
  const before = [
    'data-hero-loop="/assets/hero/editorial/home-map.000000000000.mp4"',
    'srcset="/assets/hero/editorial/home-map-compact.111111111111.webp" width="768" height="576"',
    'src="/assets/hero/editorial/home-map-wide.222222222222.webp" width="1120" height="700"',
  ].join('\n');
  const after = await pointHomepageAt(before, {
    video: 'home-map.aaaaaaaaaaaa.mp4', wide: 'home-map-wide.bbbbbbbbbbbb.webp', compact: 'home-map-compact.cccccccccccc.webp',
  });
  assert.match(after, /home-map\.aaaaaaaaaaaa\.mp4/);
  assert.match(after, /home-map-wide\.bbbbbbbbbbbb\.webp/);
  assert.match(after, /home-map-compact\.cccccccccccc\.webp/);
  await assert.rejects(pointHomepageAt('<p>no film</p>', {}), /does not reference home-map/);
});

test('the recorder updates the homepage and demo centre before it removes the old files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hero-film-'));
  try {
    const indexPath = join(directory, 'index.html');
    const demoPath = join(directory, 'demo.html');
    const old = ['home-map.000000000000.mp4', 'home-map-compact.111111111111.webp', 'home-map-wide.222222222222.webp'];
    const page = [
      'data-hero-loop="/assets/hero/editorial/home-map.000000000000.mp4"',
      'srcset="/assets/hero/editorial/home-map-compact.111111111111.webp" width="768" height="576"',
      'src="/assets/hero/editorial/home-map-wide.222222222222.webp" width="1120" height="700"',
    ].join('\n');
    // Mirrors demo/index.html, where alt sits between the file name and the dimensions.
    const demoPage = '<img src="/assets/hero/editorial/home-map-compact.111111111111.webp" alt="" width="768" height="576">';
    for (const name of old) await writeFile(join(directory, name), 'old');
    const files = {
      video: { base: 'home-map', extension: 'mp4', bytes: Buffer.from('video') },
      wide: { base: 'home-map-wide', extension: 'webp', bytes: Buffer.from('wide') },
      compact: { base: 'home-map-compact', extension: 'webp', bytes: Buffer.from('compact') },
    };
    const media = async () => (await readdir(directory)).filter(name => !name.endsWith('.html')).sort();

    // A homepage the recorder cannot update keeps its old files, and no new file is left behind.
    await writeFile(indexPath, '<p>no film</p>');
    await assert.rejects(replaceAssets(files, { directory, indexPath, demoPath }), /does not reference home-map/);
    assert.deepEqual(await media(), [...old].sort());
    assert.equal(await readFile(indexPath, 'utf8'), '<p>no film</p>');

    // A good run points both public surfaces at the new files, then removes the old ones.
    await writeFile(indexPath, page);
    await writeFile(demoPath, demoPage);
    const written = await replaceAssets(files, { directory, indexPath, demoPath });
    const after = await readFile(indexPath, 'utf8');
    for (const name of Object.values(written)) assert.ok(after.includes(`/assets/hero/editorial/${name}`), name);
    const demoAfter = await readFile(demoPath, 'utf8');
    assert.ok(demoAfter.includes(`/assets/hero/editorial/${written.compact}`));
    assert.ok(demoAfter.includes('width="1152" height="864"'));
    assert.deepEqual(await media(), Object.values(written).sort());
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('public home map references resolve and never load the drawing tool', async () => {
  const files = await readdir(new URL('../assets/hero/editorial/', import.meta.url));
  for (const pagePath of ['index.html', 'da/index.html', 'demo/index.html', 'da/demo/index.html']) {
    const page = await readFile(new URL(`../${pagePath}`, import.meta.url), 'utf8');
    const used = [...page.matchAll(/\/assets\/hero\/editorial\/(home-map[a-z-]*\.[a-f0-9]{12}\.(?:mp4|webp))/g)].map(match => match[1]);
    assert.equal(new Set(used).size, pagePath.includes('demo/') ? 1 : 3, pagePath);
    for (const name of used) assert.ok(files.includes(name), `${pagePath}: ${name}`);
    assert.doesNotMatch(page, /deck\.gl|@deck\.gl|world-map-film|react-dom/);
  }
  const ignored = await readFile(new URL('../.assetsignore', import.meta.url), 'utf8');
  assert.match(ignored, /^tools\/\*\*$/m);
});
