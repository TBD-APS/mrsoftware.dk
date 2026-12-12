import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { escapeHtml } from '../js/linking.js';
import { editorialFormatTypes, formattedEditorialHtml, richBodyType, usesEditorialBlocks, validEditorialFormatting } from './editorial-formatting.mjs';

export const livePreviewPath = '/backoffice/cms/live/';
export const liveTemplatePrefix = livePreviewPath + 'templates/';
export const homePageEntry = 'home-page';
export const editorialPages = Object.freeze({
  [homePageEntry]: { title: 'Øvrige forsidetekster', paths: { da: '/da/', en: '/' } },
  'workslip-page': { title: 'Workslip-produktsiden', paths: { da: '/da/products/workslip/', en: '/products/workslip/' } },
});

export function editorialRoute(pathname) {
  for (const [entry, page] of Object.entries(editorialPages)) {
    for (const [locale, path] of Object.entries(page.paths)) {
      if (pathname === path) return { entry, locale };
    }
  }
  return null;
}

export async function readFieldCatalogue(assets, entry) {
  const response = await assets?.fetch(new Request('https://backoffice.mrsoftware.dk' + liveTemplatePrefix + entry + '/fields.json'));
  if (!response?.ok) throw new CmsError('store_unavailable');
  return response.json();
}

export function applyEditorialFields(rewriter, block, { preview = false, formatting } = {}) {
  if (block?.kind !== 'fields' || !block.fields.length) return rewriter;
  const values = new Map(block.fields.map(({ id, text }) => [id, text]));
  return rewriter.on('[data-cms-field]', {
    element(element) {
      const id = element.getAttribute('data-cms-field');
      const text = values.get(id);
      if (text === undefined) return;
      if (element.hasAttribute('data-cms-words')) {
        // Keep the existing word animation on the product heading. Each word is literal text.
        const words = text.trim().split(/\s+/u).map((word, index) =>
          '<span style="--i:' + index + '">' + escapeHtml(word) + '</span>');
        element.setInnerContent(words.join(' '), { html: true });
      } else {
        const definition = element.tagName === 'p' ? editorialFormatTypes[richBodyType(id)] : null;
        const value = formatting?.[id];
        if (definition && validEditorialFormatting(text, value, definition)) {
          if (usesEditorialBlocks(value)) element.tagName = 'div';
          element.setInnerContent(formattedEditorialHtml(text, value, escapeHtml, definition), { html: true });
        } else element.setInnerContent(text);
      }
      if (preview) element.setAttribute('data-cms-override', text);
    },
  });
}
