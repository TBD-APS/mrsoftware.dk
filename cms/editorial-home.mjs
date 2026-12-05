import { CmsError, createCms } from '../vendor/boney/cms-v1/worker.js';

export const editorialScope = Object.freeze({ product: 'website', tenant: 'mr-software', site: 'company' });
const entries = Object.freeze({ 'home-hero': 'hero', 'workslip-case': 'story' });
const policy = {
  blockKind({ scope, entry }) {
    return Object.keys(editorialScope).every(key => editorialScope[key] === scope[key]) && Object.hasOwn(entries, entry)
      ? entries[entry]
      : null;
  },
  // This template has no approved public CMS media slot.
  isPublicVariant: () => false,
};

export function createHomeEditorialCms(store, isEnabled) {
  return createCms({ store, policy: { ...policy, isEnabled } });
}

// An opting-in Worker supplies its own CMS store. Read approved blocks only through the shared rules.
export function withEditorialHome(next, cms) {
  const lastPublished = new Map();
  let attempt = 0;

  async function read(entry, locale, sequence) {
    const key = locale + '/' + entry;
    let published;
    try {
      published = await cms.readPublished({ scope: editorialScope, entry }, locale);
    } catch (error) {
      // A refused revision must fall back to the template. A store outage may use already validated public copy.
      if (!(error instanceof CmsError) || error.code === 'store_unavailable')
        return lastPublished.get(key)?.published ?? null;
      published = null;
    }
    const cached = lastPublished.get(key);
    if (cached && cached.sequence > sequence) return cached.published;
    if (published) {
      lastPublished.set(key, { sequence, published });
    } else {
      // Both locales share a publication pointer. Clear stale fallbacks for this entry.
      for (const language of ['da', 'en']) {
        const sibling = language + '/' + entry;
        if ((lastPublished.get(sibling)?.sequence ?? 0) <= sequence)
          lastPublished.set(sibling, { sequence, published: null });
      }
    }
    return published;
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
    const sequence = ++attempt;
    const [hero, story] = await Promise.all(Object.keys(entries).map(entry => read(entry, locale, sequence)));
    const rewriter = new HTMLRewriter();
    const render = (selector, text, path) => rewriter.on(selector, {
      element(element) {
        element.setInnerContent(text);
        if (path) element.setAttribute('href', path);
      },
    });
    if (hero) {
      render('#hero-heading > span', hero.block.heading);
      render('#hero-heading > em', hero.block.emphasis);
      render('.workflow-hero .hero-actions > a.button-secondary', hero.block.cta.label, hero.block.cta.path);
      headers.set('X-Cms-Home-Revision', hero.revision);
    }
    if (story) {
      render('#results-heading', story.block.heading);
      render('#results .result-caption', story.block.body);
      if (story.block.link) render('#results a.text-link', story.block.link.label, story.block.link.path);
      headers.set('X-Cms-Case-Revision', story.revision);
    }
    const html = new Response(source.body, { status: source.status, headers });
    return request.method === 'HEAD' || !hero && !story ? html : rewriter.transform(html);
  };
}
