import { parse } from 'parse5';

const fieldId = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u;
const textContent = node => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(textContent).join('');

export function collectEditorialFields(source) {
  const fields = new Map();
  function visit(node) {
    const id = node.attrs?.find(attr => attr.name === 'data-cms-field')?.value;
    if (id !== undefined) {
      const text = textContent(node).replace(/\s+/gu, ' ').trim();
      if (!fieldId.test(id) || id.length > 80 || !text || text.length > 1200) throw new Error('Invalid CMS field ' + id);
      if (node.childNodes.some(child => child.tagName) && !node.attrs.some(attr => attr.name === 'data-cms-words')) {
        throw new Error('CMS field ' + id + ' must wrap its text without surrounding markup');
      }
      if (fields.has(id) && fields.get(id) !== text) throw new Error('Conflicting copies of CMS field ' + id);
      fields.set(id, text);
      return;
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(source));
  if (!fields.size || fields.size > 128) throw new Error('An editorial page needs 1–128 text fields');
  return Array.from(fields, ([id, text]) => ({ id, text }));
}
