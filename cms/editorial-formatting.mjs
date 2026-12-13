const styles = ['strong', 'em', 'strong-em'];
const maxRanges = 64;
export const editorialFormatTypes = Object.freeze({
  body: Object.freeze({ blocks: Object.freeze(['paragraph', 'heading', 'bullets', 'numbered']), marks: Object.freeze(['strong', 'em']), links: true }),
  description: Object.freeze({ blocks: Object.freeze(['paragraph']), marks: Object.freeze(['strong', 'em']), links: true }),
});

export function richBodyType(id) {
  if (/-(?:body|intro|lead|bio)$/u.test(id)) return 'body';
  if (/-(?:description|detail|summary)$/u.test(id)) return 'description';
  return null;
}

export function editorialFieldFormat(entry, id, fields) {
  if (entry === 'workslip-case') return id === 'body' ? editorialFormatTypes.body : null;
  const type = fields?.find(field => field.id === id)?.richText;
  const key = type === true ? richBodyType(id) : type;
  return Object.hasOwn(editorialFormatTypes, key) ? editorialFormatTypes[key] : null;
}

export function hasEditorialFormatting(formatting) {
  return Array.isArray(formatting) ? formatting.length > 0 : formatting?.version === 2;
}

// Offsets are UTF-16 indices into the exact stored plain text. Do not allow a
// mark to split a surrogate pair or to introduce an arbitrary tag or attribute.
export function validEditorialRanges(text, ranges) {
  if (typeof text !== 'string' || !Array.isArray(ranges) || ranges.length > maxRanges) return false;
  const boundary = index => index === 0 || index === text.length || !/[\uDC00-\uDFFF]/u.test(text[index]);
  let previous = 0;
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length !== 3) return false;
    const [start, end, style] = range;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < previous || end <= start || end > text.length ||
        !boundary(start) || !boundary(end) || !styles.includes(style)) return false;
    previous = end;
  }
  return true;
}

export function editorialTextParts(text, ranges) {
  if (!validEditorialRanges(text, ranges) || ranges.length === 0) return [{ text }];
  const parts = [];
  let offset = 0;
  for (const [start, end, style] of ranges) {
    if (offset < start) parts.push({ text: text.slice(offset, start) });
    parts.push({ text: text.slice(start, end), style });
    offset = end;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}

export function safeEditorialHref(href) {
  if (typeof href !== 'string' || href.length > 300 || /[\s\\<>\p{Cc}]/u.test(href)) return false;
  if (href.startsWith('#')) return href.length > 1;
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  if (!href.startsWith('https://')) return false;
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && url.hostname !== '' && !url.username && !url.password;
  } catch { return false; }
}

const exactObject = (value, names) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));

function validLinks(text, links, definition) {
  if (!Array.isArray(links) || links.length > 16 || links.length && !definition.links) return false;
  // The range validator also checks ordering, bounds and unicode boundaries.
  return links.every(link => Array.isArray(link) && link.length === 3 && safeEditorialHref(link[2])) &&
    validEditorialRanges(text, links.map(([start, end]) => [start, end, 'strong']));
}

function supportedMarks(ranges, definition) {
  return ranges.every(([, , style]) => style.split('-').every(mark => definition.marks.includes(mark)));
}

export function validEditorialFormatting(text, formatting, definition = editorialFormatTypes.body) {
  if (!definition || typeof text !== 'string') return false;
  if (Array.isArray(formatting)) return validEditorialRanges(text, formatting) && supportedMarks(formatting, definition);
  if (!exactObject(formatting, ['version', 'lines']) || formatting.version !== 2 || !Array.isArray(formatting.lines) ||
      formatting.lines.length === 0 || formatting.lines.length > 16 ||
      definition.blocks.length === 1 && formatting.lines.length !== 1) return false;
  return formatting.lines.every(line => exactObject(line, ['kind', 'text', 'marks', 'links']) &&
    definition.blocks.includes(line.kind) && typeof line.text === 'string' && line.text.length > 0 &&
    line.text === line.text.replace(/\s+/gu, ' ').trim() &&
    validEditorialRanges(line.text, line.marks) && supportedMarks(line.marks, definition) && validLinks(line.text, line.links, definition)) &&
    formatting.lines.map(line => line.text).join(' ') === text;
}

export function usesEditorialBlocks(formatting) {
  return formatting?.version === 2 && Array.isArray(formatting.lines) &&
    (formatting.lines.length > 1 || formatting.lines[0]?.kind !== 'paragraph');
}

function markedNodes(text, marks, start = 0, end = text.length) {
  const selected = marks.filter(([left, right]) => right > start && left < end)
    .map(([left, right, style]) => [Math.max(start, left) - start, Math.min(end, right) - start, style]);
  return editorialTextParts(text.slice(start, end), selected).map(part =>
    part.style ? part.style.split('-').reduceRight((child, tag) => ({ tag, children: [child] }), part.text) : part.text);
}

function lineNodes(line) {
  const nodes = [];
  let offset = 0;
  for (const [start, end, href] of line.links) {
    if (offset < start) nodes.push(...markedNodes(line.text, line.marks, offset, start));
    nodes.push({ tag: 'a', href, children: markedNodes(line.text, line.marks, start, end) });
    offset = end;
  }
  if (offset < line.text.length) nodes.push(...markedNodes(line.text, line.marks, offset));
  return nodes;
}

export function editorialFormattingNodes(text, formatting, definition) {
  if (!validEditorialFormatting(text, formatting, definition)) return [text];
  if (Array.isArray(formatting)) return markedNodes(text, formatting);
  if (!usesEditorialBlocks(formatting)) return lineNodes(formatting.lines[0]);
  const nodes = [];
  for (const line of formatting.lines) {
    const children = lineNodes(line);
    if (line.kind === 'bullets' || line.kind === 'numbered') {
      const tag = line.kind === 'bullets' ? 'ul' : 'ol';
      if (nodes.at(-1)?.tag !== tag) nodes.push({ tag, children: [] });
      nodes.at(-1).children.push({ tag: 'li', children });
    } else nodes.push({ tag: line.kind === 'heading' ? 'h3' : 'p', children });
  }
  return nodes;
}

export function formattedEditorialHtml(text, formatting, escapeHtml, definition) {
  const render = node => typeof node === 'string' ? escapeHtml(node) :
    `<${node.tag}${node.href ? ` href="${escapeHtml(node.href)}"` : ''}>${node.children.map(render).join('')}</${node.tag}>`;
  return editorialFormattingNodes(text, formatting, definition).map(render).join('');
}
