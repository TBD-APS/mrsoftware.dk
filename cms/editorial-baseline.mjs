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
  const body = children(copy).filter(node => node.tagName === 'p' && hasClass(node, 'lead')).map(text).filter(Boolean).join(' ');
  const storyAnchor = node => children(node).find(child => child.tagName === 'a');
  const link = storyAnchor(find(results, node => hasClass(node, 'text-link') && storyAnchor(node)));
  const heroText = { heading: text(heading), emphasis: text(emphasis), cta: { label: text(cta), path: attr(cta, 'href') } };
  const storyTitle = text(storyHeading);
  if (!heroText.heading || !heroText.emphasis || !heroText.cta.label || !storyTitle || !body) {
    throw new Error('The homepage hero or customer story is missing.');
  }
  return {
    'home-hero': {
      kind: 'hero',
      ...heroText,
    },
    'workslip-case': {
      kind: 'story',
      heading: storyTitle,
      body,
      ...(link ? { link: { label: text(link), path: attr(link, 'href') } } : {}),
    },
  };
}
