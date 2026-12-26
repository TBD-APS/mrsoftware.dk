import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import { completeAzureHomepageContent, validateAzureHomepageContent } from './azure-minimum-pages.mjs';

const locales = ['da', 'en'];
const hash = /^[a-f0-9]{64}$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const plainOnly = /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const dataFile = new URL('./azure-homepage-content.json', import.meta.url);

export function buildAzureHomeCatalogue(snapshot) {
  const values = validateAzureHomepageContent(snapshot);
  const fields = homepageFields.map(({module, key, id, label, maxLength}) => {
    const defaults = Object.fromEntries(locales.map(locale => {
      const text = values[locale][module][key];
      if (plainOnly.test(text)) throw new Error('Invalid plain CMS text: ' + id);
      return [locale, {kind: 'plain', text}];
    }));
    return {id, label, kind: 'plain', maxLength, defaults};
  });
  return {schemaVersion: 'v2', documents: {'home-page': {kind: 'page', title: 'Forside', fields}}};
}

// Feed only results fetched via the protected release actor for the bound website installation:
// read(home-page) and preview(home-page, publishedRevision). Neither may be supplied by an editor or MCP.
export function projectPublishedAzureHome(record, preview, expectedCatalogue, expectedRevision) {
  if (!hash.test(expectedCatalogue ?? '') || !uuid.test(expectedRevision ?? '') ||
      !uuid.test(record?.version ?? '') || record.publishedRevision !== expectedRevision ||
      record.catalogueVersion !== expectedCatalogue || preview?.version !== record.version ||
      preview?.revision !== expectedRevision || preview.catalogueVersion !== expectedCatalogue ||
      !Array.isArray(preview.locales) || preview.locales.length !== locales.length ||
      !Array.isArray(preview.missingLocales) || preview.missingLocales.length ||
      !Array.isArray(record.fields) || record.fields.length !== homepageFields.length) {
    throw new Error('Expected the exact published homepage revision and catalogue.');
  }
  for (const {id, maxLength} of homepageFields) {
    const matches = record.fields.filter(field => field?.id === id && field.kind === 'plain' && field.maxLength === maxLength);
    if (matches.length !== 1) throw new Error('Published homepage catalogue does not match the template.');
  }
  const result = {version: 1, locales: {}};
  for (const locale of locales) {
    const matches = preview.locales.filter(entry => entry?.locale === locale);
    const proposed = matches[0]?.proposed;
    if (matches.length !== 1 || !proposed || Object.keys(proposed).length !== homepageFields.length) {
      throw new Error('Published homepage must include both complete languages.');
    }
    const modules = result.locales[locale] = {};
    for (const {module, key, id} of homepageFields) {
      const value = Object.hasOwn(proposed, id) ? proposed[id] : undefined;
      if (value?.kind !== 'plain' || typeof value.text !== 'string' || plainOnly.test(value.text)) {
        throw new Error('Invalid published homepage field: ' + id);
      }
      (modules[module] ??= {})[key] = value.text;
    }
  }
  return {version: 1, locales: completeAzureHomepageContent(result)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 2) throw new Error('The catalogue exporter takes no arguments.');
  process.stdout.write(JSON.stringify(buildAzureHomeCatalogue(JSON.parse(await readFile(dataFile, 'utf8'))), null, 2) + '\n');
}
