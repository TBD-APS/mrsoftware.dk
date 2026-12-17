import { parse } from 'parse5';
import { richBodyType } from '../cms/editorial-formatting.mjs';

export class MissingEditorialFields extends Error {
  constructor() {
    super('An editorial page needs 1–128 text fields');
    this.name = 'MissingEditorialFields';
  }
}

const fieldId = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u;
const textContent = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(textContent).join('');

export function collectEditorialFields(source, { marker = 'data-cms-field' } = {}) {
  const fields = new Map();
  function visit(node) {
    const id = node.attrs?.find(attr => attr.name === marker)?.value;
    if (id !== undefined) {
      const text = textContent(node).replace(/\s+/gu, ' ').trim();
      if (!fieldId.test(id) || id.length > 80 || !text || text.length > 1200) throw new Error('Invalid CMS field ' + id);
      if (node.childNodes.some(child => child.tagName) && !node.attrs.some(attr => attr.name === 'data-cms-words')) {
        throw new Error('CMS field ' + id + ' must wrap its text without surrounding markup');
      }
      const value = { id, text };
      const type = marker === 'data-cms-field' && node.tagName === 'p' && richBodyType(id);
      if (type) value.richText = type;
      if (marker === 'data-cms-id') {
        value.kind = node.attrs.find(attr => attr.name === 'data-cms-kind')?.value;
        value.label = node.attrs.find(attr => attr.name === 'data-cms-label')?.value;
      }
      const previous = fields.get(id);
      if (previous && (previous.text !== value.text || previous.kind !== value.kind || previous.label !== value.label || previous.richText !== value.richText)) {
        throw new Error('Conflicting copies of CMS field ' + id);
      }
      fields.set(id, value);
      return;
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(source));
  if (!fields.size) throw new MissingEditorialFields();
  if (fields.size > 128) throw new Error('An editorial page needs 1–128 text fields');
  return [...fields.values()];
}
