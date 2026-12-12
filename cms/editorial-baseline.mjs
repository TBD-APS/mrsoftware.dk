import { parse } from 'parse5';

// The homepage's own hero and customer story, read from the bundled page. The
// CMS page starts from this copy until an entry has a draft or a publication.
const attr = (node, name) => node?.attrs?.find(attribute => attribute.name === name)?.value;
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/u).includes(name) ?? false;
// A line break separates words, as it does on the page.
const raw = node => node?.value ?? (node?.tagName === 'br' ? ' ' : (node?.childNodes ?? []).map(raw).join(''));
const text = node => raw(node).replace(/\s+/gu, ' ').trim();
const children = node => (node?.childNodes ?? []).filter(child => child.tagName);

function find(node, match) {
  if (!node) return null;
  if (match(node)) return node;
  for (const child of node.childNodes ?? []) {
    const result = find(child, match);
    if (result) return result;
  }
  return null;
}

export function editorialBaseline(source) {
  const page = parse(source);
  const hero = find(page, node => hasClass(node, 'workflow-hero'));
  const title = find(hero, node => attr(node, 'id') === 'hero-heading');
  const heading = children(title).find(node => node.tagName === 'span');
  const emphasis = children(title).find(node => node.tagName === 'em');
  const actions = find(hero, node => hasClass(node, 'hero-actions'));
  const cta = children(actions).find(node => node.tagName === 'a' && hasClass(node, 'button-primary'));
  const results = find(page, node => attr(node, 'id') === 'results');
  const storyHeading = find(results, node => attr(node, 'id') === 'results-heading');
  const copy = find(results, node => hasClass(node, 'copy'));
  // The story's text replaces every lead paragraph, as in the live preview.
  const body = children(copy).filter(node => node.tagName === 'p' && hasClass(node, 'lead'));
  const link = children(find(results, node => hasClass(node, 'text-link'))).find(node => node.tagName === 'a');
  // A lead paragraph only counts when it has text, so a blank story is refused like a missing one.
  const lead = body.find(node => text(node));
  const required = [title, heading, emphasis, cta, results, storyHeading, lead];
  if (required.some(node => !node)) throw new Error('The homepage hero or customer story is missing.');
  return {
    'home-hero': {
      kind: 'hero',
      heading: text(heading),
      emphasis: text(emphasis),
      cta: { label: text(cta), path: attr(cta, 'href') },
    },
    'workslip-case': {
      kind: 'story',
      heading: text(storyHeading),
      body: body.map(text).filter(Boolean).join(' '),
      ...(link ? { link: { label: text(link), path: attr(link, 'href') } } : {}),
    },
  };
}
