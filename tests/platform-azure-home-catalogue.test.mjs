import assert from 'node:assert/strict';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import { buildAzureHomeCatalogue, projectPublishedAzureHome } from '../tools/platform-azure-home-catalogue.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const seed = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const catalogueVersion = 'a'.repeat(64);
const revision = '12345678-4321-4678-8765-123456789012';
const version = '87654321-4321-4678-8765-123456789012';

test('Azure CMS v2 catalogue contains each of the 21 stable fields exactly once, in both languages', async () => {
  const fields = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
  assert.equal(fields.length, 21);
  assert.equal(new Set(fields.map(field => field.id)).size, fields.length);
  assert.ok(fields.every(field => /^cms_[2-9a-hjkmnp-tv-z]{8}$/.test(field.id)));
  for (const {id, module, key} of homepageFields) {
    for (const locale of ['da', 'en']) assert.equal(fields.find(field => field.id === id).defaults[locale].text, seed.locales[locale][module][key]);
  }
  const cloned = structuredClone(seed);
  cloned.locales.da.proof.after = 'En ny tekst.';
  assert.deepEqual(buildAzureHomeCatalogue(cloned).documents['home-page'].fields.map(field => field.id),
    fields.map(field => field.id));
});

test('public bundle uses only the exact published CMS revision, never draft or approval', async t => {
  const fields = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
  const {id} = homepageFields.find(field => field.module === 'hero' && field.key === 'title');
  const record = {catalogueVersion, publishedRevision: revision, version, fields,
    draft: {content: 'Private draft data must not be in the bundle'}};
  const preview = {catalogueVersion, revision, version, missingLocales: [], locales: ['da', 'en'].map(locale => ({
    locale, proposed: Object.fromEntries(fields.map(field => [field.id, {...field.defaults[locale]}])),
  }))};
  preview.locales[0].proposed[id].text = 'Godkendt dansk tekst';
  const snapshot = projectPublishedAzureHome(record, preview, catalogueVersion, revision);
  assert.equal(snapshot.locales.da.hero.title, 'Godkendt dansk tekst');
  assert.equal(snapshot.locales.en.hero.title, seed.locales.en.hero.title);
  assert.throws(() => projectPublishedAzureHome({...record, publishedRevision: null, approvedRevision: revision}, preview, catalogueVersion, revision), /exact published/);
  assert.throws(() => projectPublishedAzureHome(record, {...preview, revision: version}, catalogueVersion, revision), /exact published/);
  assert.throws(() => projectPublishedAzureHome(record, {...preview, version: revision}, catalogueVersion, revision), /exact published/);
  assert.throws(() => projectPublishedAzureHome(record, {...preview, locales: [preview.locales[0], preview.locales[0]]}, catalogueVersion, revision), /complete languages/);

  const temp = await mkdtemp(join(tmpdir(), 'platform-public-home-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, {profile: 'minimum', homepageSnapshot: snapshot});
  const html = await readFile(join(bundle, 'da/index.html'), 'utf8');
  assert.match(html, /Godkendt dansk tekst/);
  assert.match(html, new RegExp('data-cms-id="' + id + '"'));
  assert.doesNotMatch(html, /Private draft data/);
  await assert.rejects(readFile(join(bundle, 'tools/azure-homepage-content.json')), {code: 'ENOENT'});
});
