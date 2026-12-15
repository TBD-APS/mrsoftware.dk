import { createCms } from '../vendor/boney/cms-v1/worker.js';
import { authyGuidePath, serveAuthyGuide } from './authy-guide.mjs';
import { createD1EditorialStore } from './d1-store.mjs';
import { findEditorialRevision, mediaKeyParts, publicMediaPath, readEditorialMedia } from './editorial-media.mjs';
import { applyEditorialFields, editorialRoute, homePageEntry } from './editorial-pages.mjs';
import { choicesEntry, choicesPaths, choicesMedia, withEditorialChoices } from './editorial-choices.mjs';
import { editorialEntries } from './editorial-config.mjs';
import { formattedEditorialHtml, usesEditorialBlocks, validEditorialFormatting } from './editorial-formatting.mjs';
import { escapeHtml } from '../js/linking.js';

export { editorialEntries };
export const editorialScope = Object.freeze({ product: 'website', tenant: 'mr-software', site: 'company' });
const policy = {
  blockKind({ scope, entry }) {
    if (!Object.keys(editorialScope).every(key => editorialScope[key] === scope[key])) return null;
    if (entry === choicesEntry) return 'page';
    return Object.hasOwn(editorialEntries, entry) ? editorialEntries[entry] : null;
  },
  isPublicVariant: (document, variant) => document.entry === choicesEntry && variant === choicesMedia.variant,
  isPagePath: (document, locale, path) => document.entry === choicesEntry && choicesPaths[locale] === path,
};

export function createHomeEditorialCms(store, isEnabled) {
  return createCms({ store, policy: { ...policy, isEnabled } });
}

export function applyEditorialHome(rewriter, hero, story, {
  heroMedia, storyMedia, storyFormatting, preview = false, locale = 'en', mediaUrl = key => publicMediaPath + key,
} = {}) {
  const render = (selector, text, path) => rewriter.on(selector, {
    element(element) {
      element.setInnerContent(text);
      if (path) element.setAttribute('href', path);
    },
  });
  if (hero) {
    render('#hero-heading > span', hero.heading);
    render('#hero-heading > em', hero.emphasis);
    render('.workflow-hero .hero-actions > a.button-primary', hero.cta.label, hero.cta.path);
  }
  if (story) {
    render('#results-heading', story.heading);
    let firstParagraph = true;
    rewriter.on('#results .copy > p.lead', {
      element(element) {
        if (!firstParagraph) { element.remove(); return; }
        if (preview) element.setAttribute('data-cms-story-body', story.body);
        const formatting = storyFormatting?.body;
        if (validEditorialFormatting(story.body, formatting)) {
          if (usesEditorialBlocks(formatting)) {
            element.tagName = 'div';
            element.setAttribute('data-cms-rich-body', '');
          }
          element.setInnerContent(formattedEditorialHtml(story.body, formatting, escapeHtml), { html: true });
        } else element.setInnerContent(story.body);
        firstParagraph = false;
      },
    });
    if (story.link) render('#results .text-link > a', story.link.label, story.link.path);
    else rewriter.on('#results .text-link', { element(element) { element.remove(); } });
  }
  if (mediaKeyParts(heroMedia?.image?.key)?.entry === 'home-hero') {
    rewriter.on('.hero-media picture > source', { element(element) { element.remove(); } });
    rewriter.on('.hero-media picture > img', { element(element) {
      element.setAttribute('src', mediaUrl(heroMedia.image.key));
      element.setAttribute('alt', heroMedia.image.alt?.[locale] ?? '');
      element.removeAttribute('srcset');
    } });
    // The homepage map film loops over its own first frame. An editor's own
    // image without a film of its own stays still instead of being covered.
    if (mediaKeyParts(heroMedia?.video?.key)?.kind !== 'video') {
      rewriter.on('.hero-media[data-hero-loop]', { element(element) { element.removeAttribute('data-hero-loop'); } });
    }
  }
  if (mediaKeyParts(heroMedia?.video?.key)?.kind === 'video') {
    rewriter.on('.hero-media[data-hero-video]', { element(element) {
      element.setAttribute('data-hero-video', mediaUrl(heroMedia.video.key));
    } });
    rewriter.on('.hero-media[data-hero-loop]', { element(element) {
      element.setAttribute('data-hero-loop', mediaUrl(heroMedia.video.key));
    } });
    rewriter.on('.hero-media video', { element(element) {
      element.removeAttribute('aria-describedby');
      element.setAttribute('aria-label', locale === 'da' ? 'Forsidevideo' : 'Homepage video');
    } });
    rewriter.on('.hero-media-caption', { element(element) { element.remove(); } });
  }
  if (mediaKeyParts(storyMedia?.image?.key)?.entry === 'workslip-case') {
    rewriter.on('#results .workslip-frame img', { element(element) {
      element.setAttribute('src', mediaUrl(storyMedia.image.key));
      element.setAttribute('alt', storyMedia.image.alt?.[locale] ?? '');
      element.removeAttribute('srcset');
    } });
    rewriter.on('#results .story-label', { element(element) { element.remove(); } });
  }
  return rewriter;
}

export async function readStoredEditorialBlock(store, document, locale) {
  const state = await store.read(document);
  const cms = createHomeEditorialCms({ read: () => state });
  const published = await cms.readPublic(document, locale);
  if (!published) return published;
  const stored = findEditorialRevision(state, published.revision);
  return { ...published, media: stored?.media, formatting: stored?.formatting?.[locale] };
}

// An opting-in Worker supplies its own CMS store. Read approved blocks only through the shared rules.
export function withEditorialHome(next, cms) {
  async function read(entry, locale) {
    try {
      return await cms.readPublic({ scope: editorialScope, entry }, locale);
    } catch {
      // Only a current authoritative read may authorize public content. A prior
      // revision may have been rolled back or withdrawn in another instance.
      return null;
    }
  }

  return async (request, env, context) => {
    const url = new URL(request.url);
    const route = editorialRoute(url.pathname);
    if (!route || url.hostname !== 'mrsoftware.dk' || !['GET', 'HEAD'].includes(request.method))
      return next(request, env, context);
    const { entry, locale } = route;

    // An ETag for the bundled asset cannot also validate a CMS projection.
    const inputHeaders = new Headers(request.headers);
    for (const header of ['If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) inputHeaders.delete(header);
    const sourceRequest = new Request(request, { headers: inputHeaders });
    const source = await next(sourceRequest, env, context);
    if (source.status !== 200 || !source.headers.get('Content-Type')?.startsWith('text/html')) return source;

    const headers = new Headers(source.headers);
    for (const header of ['ETag', 'Last-Modified', 'Content-Length', 'Content-Encoding']) headers.delete(header);
    headers.set('Cache-Control', 'no-store');
    const [page, hero, story] = await Promise.all([
      read(entry, locale),
      ...(entry === homePageEntry ? [read('home-hero', locale), read('workslip-case', locale)] : []),
    ]);
    if (hero) headers.set('X-Cms-Home-Revision', hero.revision);
    if (story) headers.set('X-Cms-Case-Revision', story.revision);
    if (page) headers.set('X-Cms-Page-Revision', page.revision);
    const html = new Response(source.body, { status: source.status, headers });
    if (request.method === 'HEAD' || !page && !hero && !story) return html;
    const rewriter = applyEditorialHome(new HTMLRewriter(), hero?.block, story?.block, {
      heroMedia: hero?.media, storyMedia: story?.media, storyFormatting: story?.formatting, locale,
    });
    return applyEditorialFields(rewriter, page?.block, { formatting: page?.formatting }).transform(html);
  };
}

export function withStoredEditorialHome(next) {
  return (request, env, context) => {
    const url = new URL(request.url);
    const store = createD1EditorialStore(env.EDITORIAL_CMS);
    if (url.pathname.startsWith(publicMediaPath)) return publishedMedia(request, env, url, store);
    if (env.CMS_PUBLIC_ENABLED !== 'true') return next(request, env, context);
    const cms = { readPublic: (document, locale) => readStoredEditorialBlock(store, document, locale) };
    const guideLocale = ['da', 'en'].find(locale => url.pathname === authyGuidePath + locale + '.json');
    if (guideLocale && url.hostname === 'mrsoftware.dk') {
      return serveAuthyGuide(request, guideLocale, (entry, locale) => cms.readPublic({ scope: editorialScope, entry }, locale), publicMediaPath);
    }
    const choicesLocale = Object.keys(choicesPaths).find(locale => choicesPaths[locale] === url.pathname);
    if (choicesLocale && url.hostname === 'mrsoftware.dk' && ['GET', 'HEAD'].includes(request.method)) {
      return withEditorialChoices(next, { scope: editorialScope, entry: choicesEntry }, choicesLocale, cms)(request, env, context);
    }
    return withEditorialHome(next, cms)(request, env, context);
  };
}

async function publishedMedia(request, env, url, store) {
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (url.hostname !== 'mrsoftware.dk' || env.CMS_PUBLIC_ENABLED !== 'true' || !env.EDITORIAL_CMS_MEDIA) return missing();
  const key = url.pathname.slice(publicMediaPath.length);
  const ref = mediaKeyParts(key);
  if (!ref) return missing();
  try {
    const published = await readStoredEditorialBlock(store, { scope: editorialScope, entry: ref.entry }, 'en');
    if (published?.media?.[ref.kind]?.key !== key) return missing();
    return await readEditorialMedia(env.EDITORIAL_CMS_MEDIA, request, key, 'public');
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
