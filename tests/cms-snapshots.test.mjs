import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { cmsSnapshotPages, fieldLabel, sectionItems, sectionTitles, structuredFields } from '../cms/editorial-config.mjs';
import { editorialBaseline } from '../cms/editorial-baseline.mjs';
import { collectEditorialFields } from '../tools/editorial-fields.mjs';

const manifest = JSON.parse(await readFile(new URL('../commercial/src/data/cms-snapshots.json', import.meta.url), 'utf8'));
const pageFile = path => new URL('..' + path + 'index.html', import.meta.url);
const refresh = 'Run npm run build:cms-snapshots and commit the pictures.';

test('the CMS pictures show every editable text of each page', async () => {
  for (const config of cmsSnapshotPages) {
    const page = manifest.pages.find(item => item.id === config.id);
    assert.ok(page, `${config.id} has no pictures. ${refresh}`);
    const items = page.sections.flatMap(section => section.items);
    const pageFields = collectEditorialFields(await readFile(pageFile(config.paths.en), 'utf8')).map(field => field.id).sort();
    assert.deepEqual(items.filter(item => item.entry === config.entry).map(item => item.field).sort(), pageFields, `${config.id}: ${refresh}`);
    const structured = structuredFields.filter(field => config.entries.includes(field.entry)).map(field => field.entry + ':' + field.field).sort();
    assert.deepEqual(items.filter(item => item.entry !== config.entry).map(item => item.entry + ':' + item.field).sort(), structured, `${config.id}: ${refresh}`);
    assert.equal(new Set(items.map(item => item.entry + ':' + item.field)).size, items.length);
  }
});

test('each CMS picture exists, has a plain name, and keeps its marks inside it', async () => {
  for (const page of manifest.pages) {
    for (const section of page.sections) {
      assert.ok(sectionTitles[page.id]?.[section.id], `${page.id}/${section.id} needs a plain name in sectionTitles`);
      assert.ok(section.image, `${page.id}/${section.id} has no picture`);
      assert.ok((await stat(new URL('../commercial/src/assets/cms-snapshots/' + section.image, import.meta.url))).size > 1000);
      for (const { box } of section.items) {
        if (!box) continue;
        const [x, y, w, h] = box;
        assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= section.width && y + h <= section.height, `${page.id}/${section.id} has a mark outside its picture`);
      }
      const visible = section.items.filter(item => item.box).length;
      // Half of the moving systems band can be outside its crop at any one time.
      const systemsBand = page.id === 'home' && section.id === 'page' && section.items.every(item => item.field.startsWith('ticker-'));
      const minimumVisible = systemsBand ? Math.ceil(section.items.length / 2) : Math.floor(section.items.length / 2) + 1;
      assert.ok(visible >= minimumVisible, `${page.id}/${section.id} has only ${visible} visible texts; expected at least ${minimumVisible}`);
    }
  }
});

test('CMS fields read as plain names', () => {
  assert.equal(fieldLabel('team-rasmus-bio', 'team'), 'Rasmus: about');
  assert.equal(fieldLabel('hero-kicker'), 'Small label above the heading');
  assert.equal(fieldLabel('commercial-link-demos-summary', 'commercial'), 'Demos: short description');
  assert.equal(fieldLabel('ticker-erp', 'ticker'), 'Erp');
  const hero = manifest.pages[0].sections.find(section => section.id === 'hero');
  const items = sectionItems(hero);
  const ctaPath = hero.items.find(item => item.entry === 'home-hero' && item.field === 'cta.path');
  assert.deepEqual(items.find(item => item.entry === 'home-hero' && item.field === 'cta.path'), {
    entry: 'home-hero', field: 'cta.path', box: ctaPath.box, label: 'Button goes to', limit: 200, kind: 'path',
  });
  assert.ok(items.every(item => item.label && !('selector' in item)));

  const mixed = sectionItems({ items: [
    { entry: 'home-hero', field: 'heading' },
    { entry: 'home-page', field: 'team-intro' },
    { entry: 'home-hero', field: 'team-note' },
  ] });
  assert.deepEqual(mixed.map(item => item.label), ['Heading', 'Intro text', 'Note']);
});

test('the CMS page starts from the hero and customer story of both homepages', async () => {
  const english = editorialBaseline(await readFile(pageFile('/'), 'utf8'));
  const danish = editorialBaseline(await readFile(pageFile('/da/'), 'utf8'));
  for (const [hero, path] of [[english['home-hero'], '/contact/#book-demo'], [danish['home-hero'], '/da/contact/#book-demo']]) {
    assert.equal(hero.kind, 'hero');
    assert.ok(hero.heading.trim());
    assert.ok(hero.emphasis.trim());
    assert.ok(hero.cta.label.trim());
    assert.equal(hero.cta.path, path);
  }
  assert.ok(english['workslip-case'].body.trim());
  assert.ok(danish['workslip-case'].link.label.trim());
  assert.equal(danish['workslip-case'].link.path, '/da/stories/the-job/');
  assert.throws(() => editorialBaseline('<main></main>'), /hero or customer story is missing/);
});

test('the CMS start text keeps words apart and refuses a hero or story without its heading', async () => {
  const source = (await readFile(pageFile('/'), 'utf8'))
    .replace('<strong>Before.</strong> The plumbing', '<strong>Before.</strong>The<br>plumbing');
  assert.match(editorialBaseline(source)['workslip-case'].body, /^Before\.The plumbing business /u);
  const page = await readFile(pageFile('/'), 'utf8');
  assert.throws(() => editorialBaseline(page.replace(/<em [^>]*>[^<]+<\/em>/u, '')), /hero or customer story is missing/);
  assert.throws(() => editorialBaseline(page.replace(' id="results-heading"', '')), /hero or customer story is missing/);
  const blank = page.replace(/(<p class="lead[^"]*"[^>]*>)[\s\S]*?(<\/p>)/gu, '$1 $2');
  assert.notEqual(blank, page);
  assert.throws(() => editorialBaseline(blank), /hero or customer story is missing/);
});

test('the CMS start text refuses a blank hero heading, emphasis or button label', async () => {
  const page = await readFile(pageFile('/'), 'utf8');
  const hero = editorialBaseline(page)['home-hero'];
  for (const value of [hero.heading, hero.emphasis, hero.cta.label]) {
    const blank = page.replace(`>${value}<`, '> <');
    assert.notEqual(blank, page, value);
    assert.throws(() => editorialBaseline(blank), /hero or customer story is missing/, value);
  }
});

test('the CMS finds the story link after an empty link wrapper', async () => {
  const page = await readFile(pageFile('/'), 'utf8');
  const marker = '<p class="text-link" data-link-list-from="home-workslip-proof"';
  const source = page.replace(marker, '<p class="text-link"></p>' + marker);
  assert.notEqual(source, page);
  const link = editorialBaseline(source)['workslip-case'].link;
  assert.ok(link.label.trim());
  assert.equal(link.path, '/stories/the-job/');
});
