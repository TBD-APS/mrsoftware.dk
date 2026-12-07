export const choicesEntry = 'the-choices';
export const choicesPaths = Object.freeze({ da: '/da/stories/the-choices/', en: '/stories/the-choices/' });
export const choicesMedia = Object.freeze({
  variant: 'choices-workflow',
  compact: '/assets/hero/editorial/stories-compact.e8369cde0bea.webp',
  wide: '/assets/hero/editorial/stories-wide.a23c7f6e08b3.webp',
});

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = text => text.replace(/[&<>"']/g, character => htmlEntities[character]);

function renderChoices(html, page) {
  const [hero, story] = page.blocks.map(slot => slot.content);
  const link = ({ label, path }, className) => `<a class="${className}" href="${escape(path)}">${escape(label)}</a>`;
  const storyMedia = story.media?.variant === choicesMedia.variant ?
    `<figure class="hero-media"><picture><source media="(max-width: 760px)" srcset="${choicesMedia.compact}" width="768" height="576"><img src="${choicesMedia.wide}" width="1120" height="700" alt="${escape(story.media.alt)}" loading="lazy" decoding="async"></picture></figure>` : '';

  return new HTMLRewriter().on('#choices-title', {
    element(element) {
      element.setInnerContent(`${escape(hero.heading)} <em>${escape(hero.emphasis)}</em>`, { html: true });
    },
  }).on('.page-hero .editorial-hero-grid > div:first-child > .story-label', {
    element(element) {
      element.after(`<p class="hero-actions">${link(hero.cta, 'button button-primary')}</p>`, { html: true });
    },
  }).on('#place-heading', {
    element(element) {
      element.setInnerContent(story.heading);
      const storyLink = story.link ? `<p>${link(story.link, 'text-link')}</p>` : '';
      element.after(`<p class="lead">${escape(story.body)}</p>${storyLink}${storyMedia}`, { html: true });
    },
  }).transform(html);
}

export function withEditorialChoices(next, document, locale, cms) {
  return async (request, env, context) => {
    let published;
    try { published = await cms.readPublic(document, locale); }
    catch { return next(request, env, context); }
    if (!published) return next(request, env, context);

    const requestHeaders = new Headers(request.headers);
    for (const header of ['If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) requestHeaders.delete(header);
    const source = await next(new Request(request, { headers: requestHeaders }), env, context);
    if (source.status !== 200 || !source.headers.get('Content-Type')?.startsWith('text/html')) return source;

    const headers = new Headers(source.headers);
    for (const header of ['ETag', 'Last-Modified', 'Content-Length', 'Content-Encoding']) headers.delete(header);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Cms-Page-Revision', published.revision);
    const html = new Response(source.body, { status: source.status, headers });
    return request.method === 'HEAD' ? html : renderChoices(html, published.block);
  };
}
