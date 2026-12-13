import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { applyEditorialHome, createHomeEditorialCms, editorialEntries, editorialScope, readStoredEditorialBlock } from './editorial-home.mjs';
import { createD1EditorialStore } from './d1-store.mjs';
import { findEditorialRevision, privateMediaPath } from './editorial-media.mjs';
import { applyEditorialFields, editorialPages, homePageEntry, livePreviewPath, liveTemplatePrefix, readFieldCatalogue } from './editorial-pages.mjs';
import { isEditorialTarget, localeDirection, readLocaleDraft } from './editorial-locale-drafts.mjs';

export { livePreviewPath, liveTemplatePrefix };
export const liveFramePath = livePreviewPath + 'frame';
export const liveStylePrefix = livePreviewPath + 'styles/';

export async function serveEditorialFrame(url, env, actor, permissions) {
  const locale = url.searchParams.get('locale');
  const entry = url.searchParams.get('entry');
  const translation = url.searchParams.get('translation') === '1';
  if (!(translation ? isEditorialTarget(locale) : ['da', 'en'].includes(locale)) || !Object.hasOwn(editorialEntries, entry)) throw new CmsError('invalid_request');
  const store = createD1EditorialStore(env.EDITORIAL_CMS);
  const cms = createHomeEditorialCms(store);
  const doc = { scope: editorialScope, entry };
  const grant = () => ({ subject: actor.sub, scope: editorialScope, permissions });
  const record = await cms.callApi('read', { document: doc }, grant);
  const version = record.version ?? '';
  if (version !== url.searchParams.get('version')) throw new CmsError('stale_version');

  const pageEntry = Object.hasOwn(editorialPages, entry) ? entry : homePageEntry;
  const templateLocale = translation ? 'da' : locale;
  const projection = async key => {
    const selected = key === entry;
    const document = { scope: editorialScope, entry: key };
    const draft = selected ? record.draft : null;
    if (translation) {
      const state = selected ? null : await store.read(document);
      const sourceDraft = selected ? draft : findEditorialRevision(state, state?.draft);
      if (selected || sourceDraft?.translationSource) {
        try {
          const fields = Object.hasOwn(editorialPages, key) ? (await readFieldCatalogue(env.ASSETS, key)).fields.da : undefined;
          const block = await readLocaleDraft(env, key, sourceDraft, locale, fields);
          return { block, media: sourceDraft.media };
        } catch (error) {
          if (selected || error.code !== 'translation_job_not_found') throw error;
        }
      }
    }
    if (draft?.content[templateLocale]) return { block: draft.content[templateLocale], media: draft.media, formatting: draft.formatting?.[templateLocale] };
    const published = await readStoredEditorialBlock(store, document, templateLocale);
    return draft ? { block: published?.block, media: draft.media, formatting: published?.formatting } : published;
  };
  const [page, hero, story, template] = await Promise.all([
    projection(pageEntry),
    pageEntry === homePageEntry ? projection('home-hero') : null,
    pageEntry === homePageEntry ? projection('workslip-case') : null,
    env.ASSETS?.fetch(new Request(new URL(liveTemplatePrefix + pageEntry + '/' + templateLocale + '.txt', url))),
  ]);
  if (!template?.ok) throw new CmsError('store_unavailable');

  const source = 'https://mrsoftware.dk' + editorialPages[pageEntry].paths[templateLocale];
  const html = new Response(template.body, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; script-src 'none'; style-src 'self' https://mrsoftware.dk 'unsafe-inline'; font-src 'self'; img-src 'self' https://mrsoftware.dk data:; media-src 'self' https://mrsoftware.dk; base-uri https://mrsoftware.dk; form-action 'none'; frame-ancestors 'self'",
  } });
  const rewriter = new HTMLRewriter().on('head', {
    element(head) {
      head.prepend(`<base href="${source}">`, { html: true });
    },
  }).on('html', {
    element(element) {
      element.setAttribute('data-preview-version', version);
      element.setAttribute('data-preview-revision', record.draft?.info.id ?? '');
      element.setAttribute('data-preview-entry', entry);
      element.setAttribute('data-preview-locale', locale);
      if (translation) {
        element.setAttribute('data-preview-translation', 'true');
        element.setAttribute('lang', locale);
        element.setAttribute('dir', localeDirection(locale));
      }
    },
  }).on('link[href="/css/site.css"]', {
    element(element) { element.setAttribute('href', new URL(liveStylePrefix + 'site.css', url).href); },
  }).on('script, meta[http-equiv="refresh"], link[rel="preload"][as="font"]', { element(element) { element.remove(); } });
  applyEditorialHome(rewriter, hero?.block, story?.block, {
    heroMedia: hero?.media, storyMedia: story?.media, storyFormatting: story?.formatting, locale: templateLocale, preview: true,
    mediaUrl: key => new URL(privateMediaPath + key, url).href,
  });
  return applyEditorialFields(rewriter, page?.block, { preview: true, formatting: page?.formatting }).transform(html);
}
