import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectEditorialFields } from '../tools/editorial-fields.mjs';
import { buildHomeCatalogue } from '../tools/platform-home-catalogue.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const sources = { da: read('../da/index.html'), en: read('../index.html') };
const legacy = JSON.parse(read('../cms/platform-home-legacy-ids.json'));
const fields = catalogue => catalogue.documents['home-page'].fields;

test('the first catalogue carries the actual bilingual homepage text, including its heading and CTA', () => {
  const catalogue = buildHomeCatalogue(sources);
  assert.equal(catalogue.schemaVersion, 'v2');
  assert.deepEqual(Object.keys(catalogue.documents), ['home-page']);
  assert.equal(catalogue.documents['home-page'].kind, 'page');
  const actual = fields(catalogue);
  assert.equal(actual.length, Object.keys(legacy).length + 3);
  assert.equal(new Set(actual.map(field => field.id)).size, actual.length);
  for (const locale of ['da', 'en']) {
    const sourceFields = collectEditorialFields(sources[locale]);
    assert.deepEqual(sourceFields.map(field => field.id).sort(), Object.keys(legacy).sort());
    for (const field of sourceFields) {
      assert.deepEqual(actual.find(spec => spec.id === legacy[field.id]).defaults[locale], { kind: 'plain', text: field.text });
    }
  }
  assert.ok(actual.slice(0, 3).every(field => field.defaults.da.text.trim() && field.defaults.en.text.trim()));
  assert.ok(actual.every(field => field.kind === 'plain' && /^cms_[2-9a-hjkmnp-tv-z]{8}$/u.test(field.id)));
  assert.equal(JSON.stringify(buildHomeCatalogue(sources)).includes('book-demo'), false, 'button destinations are not editorial text');
});

test('IDs are stable after copy changes, and locale or registry drift fails closed', () => {
  const heading = fields(buildHomeCatalogue(sources))[0].defaults.da.text;
  const edited = { ...sources, da: sources.da.replace('>' + heading + '</span>', '>Få overblik i</span>') };
  const changed = fields(buildHomeCatalogue(edited));
  assert.deepEqual(changed.map(field => field.id), fields(buildHomeCatalogue(sources)).map(field => field.id));
  assert.equal(changed[0].defaults.da.text, 'Få overblik i');
  assert.throws(() => buildHomeCatalogue({ ...sources, da: sources.da.replace('data-cms-field="hero-kicker"', '') }), /same homepage fields/);
  const added = html => html.replace('</main>', '<p data-cms-field="new-home-field">New copy</p></main>');
  assert.throws(() => buildHomeCatalogue({ da: added(sources.da), en: added(sources.en) }), /stable ID registry/);
  const englishHeading = fields(buildHomeCatalogue(sources))[0].defaults.en.text;
  assert.throws(() => buildHomeCatalogue({ ...sources, en: sources.en.replace('>' + englishHeading + '</span>', '>Save &lt;mark&gt;</span>') }), /Invalid plain CMS text/);
});

test('local export is a deterministic catalogue, independent of the caller directory', () => {
  const script = fileURLToPath(new URL('../tools/platform-home-catalogue.mjs', import.meta.url));
  const run = () => execFileSync(process.execPath, [script], { cwd: tmpdir(), encoding: 'utf8' });
  const result = run();
  assert.equal(run(), result);
  assert.deepEqual(JSON.parse(result), buildHomeCatalogue(sources));
});
