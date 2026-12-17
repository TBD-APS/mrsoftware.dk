import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { escapeHtml } from '../js/linking.js';
import { editorialFormatTypes, formattedEditorialHtml, richBodyType, usesEditorialBlocks, validEditorialFormatting } from './editorial-formatting.mjs';

export const livePreviewPath = '/backoffice/cms/live/';
export const liveTemplatePrefix = livePreviewPath + 'templates/';
export const homePageEntry = 'home-page';

// Every public page with a Danish and an English version can be edited.
// The entry name is stable and used as the stored document key.
const page = (entry, title, da, en) => [entry, { title, paths: { da, en } }];
export const editorialPages = Object.freeze(Object.fromEntries([
  page(homePageEntry, 'Forside', '/da/', '/'),
  page('contact-page', 'Kontakt', '/da/contact/', '/contact/'),
  page('pricing-page', 'Priser', '/da/pricing/', '/pricing/'),
  page('integrations-page', 'Integrationer', '/da/integrations/', '/integrations/'),
  page('stories-page', 'Kundehistorier', '/da/stories/', '/stories/'),
  page('story-job-page', 'Historie: Jobbet', '/da/stories/the-job/', '/stories/the-job/'),
  page('story-shipment-page', 'Historie: Forsendelsen', '/da/stories/the-shipment/', '/stories/the-shipment/'),
  page('story-offer-page', 'Historie: Tilbuddet', '/da/stories/the-offer/', '/stories/the-offer/'),
  page('story-choices-page', 'Historie: Valgene', '/da/stories/the-choices/', '/stories/the-choices/'),
  page('product-shippy-page', 'Produkt: Shippy', '/da/products/shippy/', '/products/shippy/'),
  page('product-roady-page', 'Produkt: Roady', '/da/products/roady/', '/products/roady/'),
  page('product-tradey-page', 'Produkt: Tradey', '/da/products/tradey/', '/products/tradey/'),
  page('product-producey-page', 'Produkt: Producey', '/da/products/producey/', '/products/producey/'),
  page('demo-page', 'Demo', '/da/demo/', '/demo/'),
  page('demo-shippy-page', 'Demo: Shippy', '/da/demo/shippy/', '/demo/shippy/'),
  page('demo-roady-page', 'Demo: Roady', '/da/demo/roady/', '/demo/roady/'),
  page('demo-tradey-page', 'Demo: Tradey', '/da/demo/tradey/', '/demo/tradey/'),
  page('demo-operations-page', 'Demo: Drift', '/da/demo/operations/', '/demo/operations/'),
  page('demo-mobility-page', 'Demo: Mobilitet', '/da/demo/mobility/', '/demo/mobility/'),
  page('demo-roady-live-page', 'Demo: Roady live', '/da/demo/roady-live/', '/demo/roady-live/'),
  page('research-page', 'Research', '/da/research/', '/research/'),
  page('roadmap-page', 'Roadmap', '/da/roadmap/', '/roadmap/'),
  page('roadmap-report-page', 'Roadmap-rapport', '/da/roadmap/report/', '/roadmap/report/'),
  page('status-page', 'Status', '/da/status/', '/status/'),
  page('privacy-page', 'Privatlivspolitik', '/da/privacy-policy/', '/privacy-policy/'),
  page('terms-page', 'Vilkår', '/da/terms-of-service/', '/terms-of-service/'),
  page('data-deletion-page', 'Datasletning', '/da/data-deletion/', '/data-deletion/'),
  page('security-page', 'Sikkerhed og dataprivatliv', '/da/sikkerhed-og-dataprivatliv/', '/sikkerhed-og-dataprivatliv/'),
  page('security-validation-page', 'Sådan validerer vi os selv', '/da/sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/', '/sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/'),
  page('case-dansk-auto-logik-page', 'Case: Dansk Auto Logik', '/da/cases/dansk-auto-logik/', '/cases/dansk-auto-logik/'),
  page('foodtrader-page', 'Foodtrader', '/da/foodtrader/', '/foodtrader/'),
]));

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
