import test from 'node:test';
import assert from 'node:assert/strict';
import { writeEditorialCatalogues } from '../tools/build-commercial.mjs';

const marked = (id, text) => `<p data-cms-field="${id}">${text}</p>`;

async function capture(pages, html) {
  const saved = [];
  await writeEditorialCatalogues(pages, {
    readHtml: async route => html[route],
    saveFile: async (name, body) => { saved.push([name, body]); },
  });
  return saved;
}

test('pages without CMS markers are still written to fields.json', async () => {
  const saved = await capture({
    'plain-page': { title: 'Plain', paths: { da: '/da/plain/', en: '/plain/' } },
  }, {
    '/da/plain/': '<p>Ingen felt</p>',
    '/plain/': '<p>No field</p>',
  });
  const catalogue = saved.find(([name]) => name.endsWith('fields.json'));
  assert.equal(catalogue[0], '/backoffice/cms/live/templates/plain-page/fields.json');
  assert.deepEqual(JSON.parse(catalogue[1]).fields, { da: [], en: [] });
  assert.deepEqual(saved.filter(([name]) => name.endsWith('.txt')).map(([name]) => name).sort(), [
    '/backoffice/cms/live/templates/plain-page/da.txt',
    '/backoffice/cms/live/templates/plain-page/en.txt',
  ]);
});

test('a broken CMS marker fails the page before any of its files are written', async () => {
  const saved = [];
  await assert.rejects(() => writeEditorialCatalogues({
    'broken-page': { title: 'Broken', paths: { da: '/da/broken/', en: '/broken/' } },
  }, {
    readHtml: async route => route.startsWith('/da/') ? marked('Bad ID', 'Hej') : marked('intro', 'Hi'),
    saveFile: async name => { saved.push(name); },
  }), /Invalid CMS field/);
  assert.deepEqual(saved, []);
});

test('too many CMS fields is a build error, not an empty catalogue', async () => {
  const saved = [];
  const crowded = Array.from({ length: 129 }, (_, index) => marked('f' + index, 'Text')).join('');
  await assert.rejects(() => writeEditorialCatalogues({
    'crowded-page': { title: 'Crowded', paths: { da: '/da/crowded/', en: '/crowded/' } },
  }, {
    readHtml: async () => crowded,
    saveFile: async name => { saved.push(name); },
  }), /needs 1–128 text fields/);
  assert.deepEqual(saved, []);
});

test('a language mismatch fails before the page files are written', async () => {
  const saved = [];
  await assert.rejects(() => writeEditorialCatalogues({
    'mismatch-page': { title: 'Mismatch', paths: { da: '/da/mismatch/', en: '/mismatch/' } },
  }, {
    readHtml: async route => route.startsWith('/da/') ? marked('intro', 'Hej') : marked('other', 'Hi'),
    saveFile: async name => { saved.push(name); },
  }), /CMS fields differ between languages for mismatch-page/);
  assert.deepEqual(saved, []);
});
