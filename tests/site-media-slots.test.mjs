import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { filledPlaces, mediaFormat, mediaPages, mediaPlace, mediaSlots } from '../cms/site-media-slots.mjs';
import { publicLocales } from '../tools/azure-locales.mjs';
import { agentProductIds, renderAzureHomepage, renderAzureHomepagePreview } from '../tools/azure-minimum-pages.mjs';
import { renderAzureProductPage } from '../tools/azure-product-pages.mjs';
import { bundleLayoutPreview } from '../tools/package-azure-platform-cms.mjs';
import { disableOrderMapPreview } from '../tools/azure-order-map.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const snapshot = JSON.parse(await read('tools/azure-homepage-content.json'));
const places = html => [...html.matchAll(/data-media-slot="([^"]+)"/g)].map(match => match[1]);
const asset = path => '/private' + path;
const preview = (page, locale = 'da') => (page === 'home'
  ? renderAzureHomepagePreview(locale, snapshot, asset) : renderAzureProductPage(locale, page, snapshot, { previewAsset: asset }));

test('every place has one permanent id and tells what to show, why and in which format', () => {
  assert.equal(new Set(mediaSlots.map(slot => slot.id)).size, mediaSlots.length);
  assert.deepEqual(Object.keys(mediaPages), ['home', ...agentProductIds]);
  for (const slot of mediaSlots) {
    assert.match(slot.id, new RegExp('^' + slot.page + '-[a-z]+$'));
    assert.ok(slot.title && slot.show && slot.why, slot.id);
    assert.match(mediaFormat(slot), slot.kind === 'video' ? /^Film · 16:9 · højst \d+ sekunder · uden lyd$/ : /^Billede · \d+:\d+$/);
  }
  assert.throws(() => mediaPlace('home-unknown', true), /Unknown media place/);
});

test('the private preview shows each place once, in the order of the list', () => {
  for (const page of Object.keys(mediaPages)) {
    for (const locale of ['da', 'en']) {
      assert.deepEqual(places(preview(page, locale)), mediaSlots.filter(slot => slot.page === page).map(slot => slot.id), page + ' ' + locale);
    }
  }
});

test('a place counts as filled only when its picture is there', () => {
  const html = preview('home');
  const empty = [...html.matchAll(/data-media-slot="([^"]+)" data-media-empty/g)].map(match => match[1]);
  assert.ok(empty.length > 0 && filledPlaces(html).length > 0);
  assert.deepEqual([...filledPlaces(html), ...empty].sort(), places(html).sort());
  assert.ok(filledPlaces(html).includes('home-hero'));
});

test('the private preview covers the four parcel pictures and keeps the editor still', () => {
  const html = preview('home');
  const scenes = [...html.matchAll(/<img class="minimum-journey-image" data-media-slot="([^"]+)" src="[^"]*\/([^"/]+)\.webp"/g)]
    .map(match => [match[1], match[2]]);
  assert.deepEqual(scenes, [['home-ready', 'ready'], ['home-underway', 'transit'], ['home-ramp', 'ramp'], ['home-arrived', 'received']]);
  // The current homepage uses the received photograph for the hero and the final scene.
  assert.match(html, /data-media-slot="home-hero" src="[^"]*\/received\.webp"[^>]*fetchpriority="high"/);
  assert.match(html, /data-media-slot="home-arrived" src="[^"]*\/received\.webp"[^>]*loading="lazy"/);
  assert.ok(html.indexOf('data-media-slot="home-demo"') < html.indexOf('data-media-slot="home-proof"'));
  assert.match(html, /href="\/private\/css\/homepage\.css"/);
  assert.doesNotMatch(html, /data-example=/);
  assert.equal(mediaSlots.length, 27);
  assert.equal(filledPlaces(html).length, 8);
  assert.match(html, /id="minimum-motion" type="checkbox" checked disabled/);
  assert.doesNotMatch(html, /<script|<form|<a\b[^>]*\shref=/i);
});

test('a visitor never sees an empty place or a mark from the CMS', () => {
  for (const locale of publicLocales) {
    for (const html of [renderAzureHomepage(locale, snapshot), ...agentProductIds.map(id => renderAzureProductPage(locale, id, snapshot))]) {
      assert.doesNotMatch(html, /data-media|media-place|(?:Billede|Film) mangler/);
    }
  }
});

test('a product preview has no working link, form or script', () => {
  for (const id of agentProductIds) assert.doesNotMatch(preview(id), /<script|<form|<a\b[^>]*\shref=/i);
});

test('every image that renders these pages carries the list', async () => {
  for (const file of ['Dockerfile.azure-public', 'Dockerfile.azure-platform-cms', 'Dockerfile.azure-platform-cms-room']) {
    if (file !== 'Dockerfile.azure-public') assert.match(await read(file), /^COPY .*cms\/site-media-gateway\.mjs.* cms\/$/m, file);
    assert.match(await read(file), /^COPY .*cms\/site-media-slots\.mjs.* cms\/$/m, file);
  }
  assert.match(await read('Dockerfile.azure-public.dockerignore'), /^!cms\/site-media-slots\.mjs$/m);
});


test('packaged layout preserves literal dollar sequences in localized preview HTML', () => {
  const html = '<main data-layout-preview="unpackaged"></main>';
  const source = "<p>$$ $& $' $`</p>";
  const encoded = "&lt;p&gt;$$ $&amp; $' $`&lt;/p&gt;";
  assert.equal(bundleLayoutPreview(html, () => source),
    `<main data-layout-preview="bundled" data-layout-da="${encoded}" data-layout-en="${encoded}"></main>`);
});


test('Shippy preview includes the example map without an active link or selectable shipment stops', () => {
  const html = preview('shippy');
  assert.match(html, /id="order-map"/);
  assert.match(html, /<fieldset class="mappy-order" disabled>/);
  assert.match(html, /href="\/private\/css\/mappy-order.css"/);
  assert.doesNotMatch(html, /<script|<form|<a\b[^>]*\shref=/i);
  const published = renderAzureProductPage('da', 'shippy', snapshot);
  assert.match(published, /<fieldset class="mappy-order">/);
  assert.match(published, /href="\/css\/mappy-order.css"/);
});

test('a changed order map template must not silently enable private preview controls', () => {
  const fieldset = '<fieldset class="mappy-order">';
  assert.equal(disableOrderMapPreview(fieldset + '<input></fieldset>'), '<fieldset class="mappy-order" disabled><input></fieldset>');
  for (const altered of ['<fieldset  class="mappy-order">', '<fieldset id="map" class="mappy-order">', '<div class="mappy-order">', fieldset + '<fieldset>'])
    assert.throws(() => disableOrderMapPreview(altered), /Expected exactly one public order map fieldset/);
});
