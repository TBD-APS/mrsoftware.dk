import { createCms } from '../vendor/boney/cms-v1/worker.js';
import { createD1EditorialStore } from './d1-store.mjs';

export const editorialScope = Object.freeze({ product: 'website', tenant: 'mr-software', site: 'company' });
export const editorialEntries = Object.freeze({ 'home-hero': 'hero', 'workslip-case': 'story' });
const policy = {
  blockKind({ scope, entry }) {
    return Object.keys(editorialScope).every(key => editorialScope[key] === scope[key]) && Object.hasOwn(editorialEntries, entry)
      ? editorialEntries[entry]
      : null;
  },
  // This template has no approved public CMS media slot.
  isPublicVariant: () => false,
};

export function createHomeEditorialCms(store, isEnabled) {
  return createCms({ store, policy: { ...policy, isEnabled } });
}

export function applyEditorialHome(rewriter, hero, story) {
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
        if (firstParagraph) element.setInnerContent(story.body);
        else element.remove();
        firstParagraph = false;
      },
    });
    if (story.link) render('#results .text-link > a', story.link.label, story.link.path);
    else rewriter.on('#results .text-link', { element(element) { element.remove(); } });
  }
  return rewriter;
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
    const locale = url.pathname === '/' ? 'en' : url.pathname === '/da/' ? 'da' : null;
    if (!locale || url.hostname !== 'mrsoftware.dk' || !['GET', 'HEAD'].includes(request.method))
      return next(request, env, context);

    // An ETag for the bundled asset cannot also validate a CMS projection.
    const inputHeaders = new Headers(request.headers);
    for (const header of ['If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) inputHeaders.delete(header);
    const sourceRequest = new Request(request, { headers: inputHeaders });
    const source = await next(sourceRequest, env, context);
    if (source.status !== 200 || !source.headers.get('Content-Type')?.startsWith('text/html')) return source;

    const headers = new Headers(source.headers);
    for (const header of ['ETag', 'Last-Modified', 'Content-Length', 'Content-Encoding']) headers.delete(header);
    headers.set('Cache-Control', 'no-store');
    const [hero, story] = await Promise.all(Object.keys(editorialEntries).map(entry => read(entry, locale)));
    if (hero) headers.set('X-Cms-Home-Revision', hero.revision);
    if (story) headers.set('X-Cms-Case-Revision', story.revision);
    const html = new Response(source.body, { status: source.status, headers });
    return request.method === 'HEAD' || !hero && !story ? html
      : applyEditorialHome(new HTMLRewriter(), hero?.block, story?.block).transform(html);
  };
}

export function withStoredEditorialHome(next) {
  return (request, env, context) => {
    if (env.CMS_PUBLIC_ENABLED !== 'true') return next(request, env, context);
    const cms = createHomeEditorialCms(createD1EditorialStore(env.EDITORIAL_CMS));
    return withEditorialHome(next, cms)(request, env, context);
  };
}
