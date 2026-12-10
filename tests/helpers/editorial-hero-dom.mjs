import { parse } from 'parse5';

const attribute = (node, name) => node.attrs?.find(attr => attr.name === name)?.value;
const hasClass = (node, name) => attribute(node, 'class')?.split(/\s+/u).includes(name);
const text = node => node?.nodeName === '#text' ? node.value : (node?.childNodes ?? []).map(text).join('');
function find(node, condition) {
  if (condition(node)) return node;
  for (const child of node.childNodes ?? []) {
    const candidate = find(child, condition);
    if (candidate) return candidate;
  }
}

export function readHeroDom(html) {
  const section = find(parse(html), node => hasClass(node, 'workflow-hero'));
  if (!section) throw new Error('Expected the homepage hero');
  const title = find(section, node => node.tagName === 'h1' && attribute(node, 'id') === 'hero-heading');
  if (!title) throw new Error('Expected the homepage hero heading');
  const actions = find(section, node => hasClass(node, 'hero-actions'));
  const button = actions?.childNodes?.find(node => node.tagName === 'a' && hasClass(node, 'button-primary'));
  if (!button) throw new Error('Expected the homepage hero primary action');
  return {
    heading: text(title.childNodes.find(node => node.tagName === 'span')),
    emphasis: text(title.childNodes.find(node => node.tagName === 'em')),
    cta: { path: attribute(button, 'href'), label: text(button) },
  };
}
