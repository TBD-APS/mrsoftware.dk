// Text addresses for the structured blocks. Named text fields use their catalogue IDs.
const paths = {
  hero: { heading: ['heading'], emphasis: ['emphasis'], 'cta-label': ['cta', 'label'] },
  story: { heading: ['heading'], body: ['body'], 'link-label': ['link', 'label'] },
};
const limits = { heading: 120, emphasis: 100, 'cta-label': 80, body: 1200, 'link-label': 80 };

export const oppositeLocale = locale => locale === 'da' ? 'en' : 'da';

export function editorialTextLimits(kind, catalogue = []) {
  const entries = kind === 'fields' ? catalogue.map(({ id }) => [id, 1200])
    : Object.keys(paths[kind] ?? {}).map(id => [id, limits[id]]);
  return new Map(entries);
}

// The browser and the server use the same IDs and plain-text limits.
export function validateEditorialTranslation(input, fieldLimits) {
  const revision = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
  if (!input || Object.keys(input).length !== 4 || !Object.hasOwn(input, 'document') ||
      (input.expectedVersion !== null && (typeof input.expectedVersion !== 'string' || !revision.test(input.expectedVersion))) ||
      !['da', 'en'].includes(input.sourceLocale) || !Array.isArray(input.fields) || input.fields.length < 1 ||
      input.fields.length > 128) return false;
  const seen = new Set();
  for (const field of input.fields) {
    if (!field || Object.keys(field).length !== 2 || !fieldLimits.has(field.id) || seen.has(field.id) ||
        typeof field.text !== 'string' || !field.text.trim() || field.text.length > fieldLimits.get(field.id) ||
        /[<>\u0000-\u001f\u007f-\u009f]/u.test(field.text)) return false;
    seen.add(field.id);
  }
  return true;
}

function fieldValue(block, path) {
  return path.reduce((value, key) => value?.[key], block);
}

export function editorialTexts(block, catalogue = []) {
  if (block?.kind === 'fields') {
    const overrides = new Map(block.fields.map(({ id, text }) => [id, text]));
    return new Map(catalogue.map(({ id, text }) => [id, overrides.get(id) ?? text]));
  }
  return new Map(Object.entries(paths[block?.kind] ?? {})
    .map(([id, path]) => [id, fieldValue(block, path)])
    .filter(([, value]) => typeof value === 'string'));
}

export function editorialTranslationPlan(content, original, catalogue = {}) {
  const changes = ['da', 'en'].map(sourceLocale => {
    const targetLocale = oppositeLocale(sourceLocale);
    const before = editorialTexts(original[sourceLocale], catalogue[sourceLocale]);
    const source = editorialTexts(content[sourceLocale], catalogue[sourceLocale]);
    return { sourceLocale, targetLocale, changes: Array.from(source).filter(([id, text]) => text !== before.get(id)) };
  }).filter(({ changes }) => changes.length);
  if (changes.length !== 1) return null;
  const [{ sourceLocale, targetLocale, changes: source }] = changes;
  const target = editorialTexts(content[targetLocale], catalogue[targetLocale]);
  const fields = source.filter(([id, text]) => target.has(id) && text.trim())
    .map(([id, text]) => ({ id, text }));
  return fields.length ? { sourceLocale, targetLocale, fields } : null;
}

export function applyEditorialTranslations(block, texts, catalogue = []) {
  if (block.kind === 'fields') {
    const bundled = new Map(catalogue.map(({ id, text }) => [id, text]));
    const fields = new Map(block.fields.map(({ id, text }) => [id, text]));
    for (const { id, text } of texts) {
      if (text === bundled.get(id)) fields.delete(id);
      else fields.set(id, text);
    }
    block.fields = Array.from(fields, ([id, text]) => ({ id, text }));
    return;
  }
  for (const { id, text } of texts) {
    const path = paths[block.kind][id];
    const parent = fieldValue(block, path.slice(0, -1));
    if (parent) parent[path.at(-1)] = text;
  }
}
