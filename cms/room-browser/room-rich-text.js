// Structured rich text. A plain string is one paragraph. HTML, colour and font size are refused.
const fields = {
  heading: { marks: ['italic'], lists: false, lines: false },
  body: { marks: ['bold', 'italic', 'link'], lists: true, lines: true },
  text: { marks: ['bold', 'italic', 'link'], lists: true, lines: false },
};
const pathPattern = /^\/(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?:\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)*\/?)?(?:#[a-zA-Z0-9_-]+)?$/;
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/u;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = (value, names) => object(value) && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const plainText = (value, lines) => typeof value === 'string' && !/[<>]/.test(value) && !controls.test(value) && (lines || !/[\n\r]/.test(value));

export const roomRichField = path => path === 'heading' || path.endsWith('.heading') ? 'heading'
  : path === 'body' || path.endsWith('.body') ? 'body' : path === 'text' || path.endsWith('.text') ? 'text' : null;

export function roomRichTextFromPlain(value) {
  return { type: 'doc', content: [{ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : [] }] };
}

export function roomRichPlain(value) {
  if (typeof value === 'string') return value;
  const parts = [];
  const walk = node => {
    if (node?.type === 'text') parts.push(node.text);
    else if (Array.isArray(node?.content)) node.content.forEach(walk);
  };
  walk(value);
  return parts.join('');
}

function readMarks(marks, allowed) {
  if (marks === undefined) return [];
  if (!Array.isArray(marks) || marks.length > 3) return null;
  const seen = new Set();
  const result = [];
  for (const mark of marks) {
    if (!object(mark) || !allowed.includes(mark.type) || seen.has(mark.type)) return null;
    if (mark.type === 'link') {
      if (!keys(mark, ['type', 'path']) || typeof mark.path !== 'string' || !pathPattern.test(mark.path) || mark.path.length > 200) return null;
      result.push({ type: 'link', path: mark.path });
    } else if (!keys(mark, ['type'])) return null;
    else result.push({ type: mark.type });
    seen.add(mark.type);
  }
  return result;
}

function readText(node, field) {
  if (!keys(node, node?.marks === undefined ? ['type', 'text'] : ['type', 'text', 'marks']) || node.type !== 'text') return null;
  if (!plainText(node.text, fields[field].lines) || node.text.length === 0) return null;
  const marks = readMarks(node.marks, fields[field].marks);
  return marks && (marks.length ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text });
}

function readParagraph(node, field) {
  if (!keys(node, ['type', 'content']) || node.type !== 'paragraph' || !Array.isArray(node.content) || node.content.length > 40) return null;
  const content = [];
  for (const child of node.content) {
    const text = readText(child, field);
    if (!text) return null;
    content.push(text);
  }
  return { type: 'paragraph', content };
}

export function readRoomRichText(value, field, max) {
  if (!fields[field]) return null;
  if (typeof value === 'string') return plainText(value, fields[field].lines) && value.length <= max ? roomRichTextFromPlain(value) : null;
  if (!keys(value, ['type', 'content']) || value.type !== 'doc' || !Array.isArray(value.content) || value.content.length < 1 || value.content.length > 20) return null;
  if (!fields[field].lists && (value.content.length !== 1 || value.content[0]?.type !== 'paragraph')) return null;
  const content = [];
  for (const node of value.content) {
    let block = null;
    if (node?.type === 'bulletList' && fields[field].lists && keys(node, ['type', 'content']) && Array.isArray(node.content) && node.content.length >= 1 && node.content.length <= 12) {
      const items = [];
      for (const item of node.content) {
        if (!keys(item, ['type', 'content']) || item.type !== 'listItem' || item.content?.length !== 1) return null;
        const paragraph = readParagraph(item.content[0], field);
        if (!paragraph) return null;
        items.push({ type: 'listItem', content: [paragraph] });
      }
      block = { type: 'bulletList', content: items };
    } else block = readParagraph(node, field);
    if (!block) return null;
    content.push(block);
  }
  const doc = { type: 'doc', content };
  return roomRichPlain(doc).length <= max ? doc : null;
}

export function roomRichValue(value, field, max, empty = false) {
  if (typeof value === 'string') return (empty && value === '' || value.trim().length > 0) && readRoomRichText(value, field, max) !== null;
  const doc = readRoomRichText(value, field, max);
  return doc !== null && (empty || roomRichPlain(doc).trim().length > 0);
}

export function roomHasRichText(value) {
  if (Array.isArray(value)) return value.some(roomHasRichText);
  if (!object(value)) return false;
  if (value.type === 'doc') return true;
  return Object.values(value).some(roomHasRichText);
}

export function storeRoomRichText(doc, field) {
  const plain = roomRichPlain(doc);
  const simple = doc.content.length === 1 && doc.content[0].type === 'paragraph' && doc.content[0].content.every(node => !node.marks?.length);
  return simple ? plain : doc;
}

export function paintRoomRichText(root, value, field) {
  const doc = readRoomRichText(value, field, 500) ?? roomRichTextFromPlain(typeof value === 'string' ? value : '');
  root.replaceChildren();
  for (const node of doc.content) {
    if (node.type === 'bulletList') {
      const list = document.createElement('ul');
      for (const item of node.content) {
        const li = document.createElement('li');
        for (const text of item.content[0].content) li.append(markNode(text));
        list.append(li);
      }
      root.append(list);
    } else {
      const paragraph = document.createElement('p');
      for (const text of node.content) paragraph.append(markNode(text));
      root.append(paragraph);
    }
  }
}

function markNode(node) {
  let current = document.createTextNode(node.text);
  for (const mark of node.marks ?? []) {
    const wrap = document.createElement(mark.type === 'bold' ? 'strong' : mark.type === 'italic' ? 'em' : 'a');
    if (mark.type === 'link') wrap.setAttribute('href', mark.path);
    wrap.append(current);
    current = wrap;
  }
  return current;
}

export function readRoomRichEditor(root, field, max) {
  const content = [];
  const paragraph = parent => {
    const nodes = [];
    const walk = (node, marks) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent) nodes.push(marks.length ? { type: 'text', text: node.textContent, marks } : { type: 'text', text: node.textContent });
      else if (node instanceof HTMLElement) {
        const next = [...marks];
        if ((node.tagName === 'STRONG' || node.tagName === 'B') && field !== 'heading') next.push({ type: 'bold' });
        if (node.tagName === 'EM' || node.tagName === 'I') next.push({ type: 'italic' });
        const href = node.tagName === 'A' ? node.getAttribute('href') ?? '' : '';
        if (href.startsWith('/') && !href.startsWith('//')) next.push({ type: 'link', path: href });
        for (const child of node.childNodes) walk(child, next);
      }
    };
    for (const child of parent.childNodes) walk(child, []);
    return { type: 'paragraph', content: nodes };
  };
  for (const child of root.childNodes) {
    if (child instanceof HTMLUListElement && field !== 'heading') {
      const items = [...child.children].filter(item => item.tagName === 'LI').map(item => ({ type: 'listItem', content: [paragraph(item)] }));
      if (items.length) content.push({ type: 'bulletList', content: items });
    } else content.push(paragraph(child));
  }
  if (!content.length) content.push({ type: 'paragraph', content: [] });
  const doc = readRoomRichText({ type: 'doc', content }, field, max);
  return doc && storeRoomRichText(doc, field);
}
