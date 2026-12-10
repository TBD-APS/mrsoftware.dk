import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { collectEditorialFields } from './editorial-fields.mjs';

const legacyIds = JSON.parse(await readFile(new URL('../cms/platform-home-legacy-ids.json', import.meta.url), 'utf8'));
const idPattern = /^cms_[2-9a-hjkmnp-tv-z]{8}$/u;
const disallowed = /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const maxLength = 1200;

const byId = fields => new Map(fields.map(field => [field.id, field]));
const sameIds = (left, right) => left.size === right.size && [...left.keys()].every(id => right.has(id));

function plain(text, limit, field) {
  if (typeof text !== 'string' || !text.trim() || text.length > limit || disallowed.test(text)) {
    throw new Error('Invalid plain CMS text for ' + field);
  }
  return text;
}

const legacyLabel = id => (id[0].toUpperCase() + id.slice(1)).replace(/[-_]/gu, ' ');

// Export only product-owned bundled text. The release-side Boney contract validates
// and hashes this body; this exporter does not select tenants, connect or write data.
export function buildHomeCatalogue({ da, en }) {
  const sources = { da, en };
  const legacy = {}, marked = {};
  for (const [locale, html] of Object.entries(sources)) {
    legacy[locale] = byId(collectEditorialFields(html));
    marked[locale] = byId(collectEditorialFields(html, { marker: 'data-cms-id' }));
  }
  if (!sameIds(legacy.da, legacy.en) || !sameIds(marked.da, marked.en)) {
    throw new Error('The Danish and English sources must have the same homepage fields');
  }
  if (!sameIds(legacy.en, new Map(Object.entries(legacyIds)))) {
    throw new Error('The homepage source differs from its stable ID registry');
  }
  const specs = [];
  const occupied = new Set();
  function add(id, label, da, en) {
    if (!idPattern.test(id) || occupied.has(id)) throw new Error('Invalid or duplicate stable CMS field ID: ' + id);
    occupied.add(id);
    specs.push({
      id, kind: 'plain', label: plain(label, 80, id), maxLength,
      defaults: {
        da: { kind: 'plain', text: plain(da, maxLength, id) },
        en: { kind: 'plain', text: plain(en, maxLength, id) },
      },
    });
  }
  for (const [id, field] of marked.en) {
    const localized = marked.da.get(id);
    if (field.kind !== 'plain' || localized.kind !== field.kind || localized.label !== field.label) {
      throw new Error('The pilot requires matching explicit plain field metadata for ' + id);
    }
    add(id, field.label, localized.text, field.text);
  }
  for (const [alias, field] of legacy.en) {
    add(legacyIds[alias], legacyLabel(alias), legacy.da.get(alias).text, field.text);
  }
  return { schemaVersion: 'v2', documents: { 'home-page': { kind: 'page', title: 'Forside', fields: specs } } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [da, en] = await Promise.all(['../da/index.html', '../index.html'].map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  process.stdout.write(JSON.stringify(buildHomeCatalogue({ da, en }), null, 2) + '\n');
}
