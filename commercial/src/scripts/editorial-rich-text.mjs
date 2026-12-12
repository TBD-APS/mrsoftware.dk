import { editorialFormattingNodes, safeEditorialHref, validEditorialFormatting } from '../../../cms/editorial-formatting.mjs';

const styles = ['', 'strong', 'em', 'strong-em'];
const blockLabels = { paragraph: 'Paragraph', heading: 'Subheading', bullets: 'Bulleted list', numbered: 'Numbered list' };
const lineAt = (text, offset) => text.slice(0, offset).split('\n').length - 1;

function rangesFromValues(values, lookup = value => value) {
  const ranges = [];
  for (let start = 0; start < values.length;) {
    let end = start + 1;
    while (end < values.length && values[end] === values[start]) end++;
    if (values[start]) ranges.push([start, end, lookup(values[start])]);
    start = end;
  }
  return ranges;
}

function normalizeLine(line, offset, marks, links, kind) {
  let text = '';
  const nextMarks = [];
  const nextLinks = [];
  for (const { 0: word, index } of line.matchAll(/\S+/gu)) {
    if (text) {
      text += ' ';
      nextMarks.push(marks[offset + index - 1]);
      nextLinks.push(links[offset + index - 1]);
    }
    text += word;
    nextMarks.push(...marks.slice(offset + index, offset + index + word.length));
    nextLinks.push(...links.slice(offset + index, offset + index + word.length));
  }
  return { kind, text, marks: rangesFromValues(nextMarks, value => styles[value]), links: rangesFromValues(nextLinks) };
}

function changedSpan(previous, next, edit) {
  if (edit) {
    let { start, end } = edit;
    const delta = next.length - previous.length;
    if (start === end && delta < 0 && edit.type.startsWith('delete')) {
      if (edit.type.endsWith('Backward')) start += delta;
      else end -= delta;
    }
    const after = end + delta;
    if (start >= 0 && end <= previous.length && after >= start &&
        previous.slice(0, start) === next.slice(0, start) && previous.slice(end) === next.slice(after)) {
      return { start, end, after };
    }
  }
  // Some browser edits, such as undo, have no useful target selection.
  let start = 0;
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++;
  let tail = 0;
  while (tail < previous.length - start && tail < next.length - start &&
      previous[previous.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  return { start, end: previous.length - tail, after: next.length - tail };
}

export function renderRichText(node, text, formatting, definition) {
  const doc = node.ownerDocument;
  const render = part => {
    if (typeof part === 'string') return doc.createTextNode(part);
    const child = doc.createElement(part.tag);
    if (part.href) child.setAttribute('href', part.href);
    child.append(...part.children.map(render));
    return child;
  };
  node.replaceChildren(...editorialFormattingNodes(text, formatting, definition).map(render));
}

export function richTextDialog(dialog) {
  const form = dialog.querySelector('form');
  const input = form.querySelector('textarea');
  const preview = dialog.querySelector('[data-format-preview]');
  const err = dialog.querySelector('[role="alert"]');
  const markActions = [...dialog.querySelectorAll('[data-format-style]')];
  const linkActions = dialog.querySelector('[data-format-links]');
  const linkInput = linkActions.querySelector('input');
  const setLink = linkActions.querySelector('[data-set-link]');
  const removeLink = linkActions.querySelector('[data-remove-link]');
  const blockActions = dialog.querySelector('[data-format-blocks]');
  const blockSelect = blockActions.querySelector('select');
  let text = '';
  let marks = [];
  let links = [];
  let kinds = [];
  let definition;
  let apply;
  let trigger;
  let pendingEdit;

  function normalized() {
    const lines = [];
    let offset = 0;
    const raw = definition.blocks.length > 1 ? text.split('\n') : [text];
    raw.forEach((value, index) => {
      const line = normalizeLine(value, offset, marks, links, kinds[index] ?? 'paragraph');
      if (line.text) lines.push(line);
      offset += value.length + 1;
    });
    const value = lines.map(line => line.text).join(' ');
    const only = lines.length === 1 ? lines[0] : null;
    const ranges = only?.kind === 'paragraph' && only.links.length === 0 ? only.marks : { version: 2, lines };
    return { text: value, ranges };
  }

  function refresh() {
    const selection = input.selectionStart !== input.selectionEnd;
    for (const button of markActions) button.disabled = !selection;
    setLink.disabled = removeLink.disabled = !selection;
    blockSelect.value = kinds[lineAt(text, input.selectionStart)] ?? 'paragraph';
    const { text: value, ranges } = normalized();
    renderRichText(preview, value, ranges, definition);
  }

  function selection() {
    let { selectionStart: start, selectionEnd: end } = input;
    if (start !== end) {
      if (/[\uDC00-\uDFFF]/u.test(text[start])) start--;
      if (/[\uDC00-\uDFFF]/u.test(text[end])) end++;
    }
    return [start, end];
  }

  function refocus(start, end) {
    input.focus();
    input.setSelectionRange(start, end);
    err.hidden = true;
    refresh();
  }

  input.addEventListener('beforeinput', event => {
    pendingEdit = { start: input.selectionStart, end: input.selectionEnd, type: event.inputType ?? '' };
  });
  input.addEventListener('input', () => {
    const next = input.value;
    const { start, end, after } = changedSpan(text, next, pendingEdit);
    pendingEdit = undefined;
    const added = next.slice(start, after);
    const removed = text.slice(start, end);
    const line = lineAt(text, start);
    const inherited = ['bullets', 'numbered'].includes(kinds[line]) ? kinds[line] : 'paragraph';
    kinds.splice(line + 1, lineAt(removed, removed.length), ...Array(lineAt(added, added.length)).fill(inherited));
    marks = [...marks.slice(0, start), ...Array(added.length).fill(0), ...marks.slice(end)];
    links = [...links.slice(0, start), ...Array(added.length).fill(''), ...links.slice(end)];
    text = next;
    err.hidden = true;
    refresh();
  });
  for (const event of ['select', 'keyup', 'pointerup']) input.addEventListener(event, refresh);

  for (const button of markActions) button.addEventListener('click', () => {
    const style = Number(button.dataset.formatStyle);
    const [start, end] = selection();
    if (start === end) return;
    const clear = marks.slice(start, end).every(flag => (flag & style) === style);
    for (let index = start; index < end; index++) marks[index] = style === 0 ? 0 : clear ? marks[index] & ~style : marks[index] | style;
    refocus(start, end);
  });
  blockSelect.addEventListener('change', () => {
    const [start, end] = selection();
    if (!definition.blocks.includes(blockSelect.value)) return;
    for (let line = lineAt(text, start); line <= lineAt(text, Math.max(start, end - 1)); line++) kinds[line] = blockSelect.value;
    refocus(start, end);
  });
  setLink.addEventListener('click', () => {
    const [start, end] = selection();
    if (start === end || !definition.links) return;
    const href = linkInput.value.trim();
    if (!safeEditorialHref(href)) {
      err.textContent = 'Use an HTTPS address, a website path starting with /, or a section link starting with #.';
      err.hidden = false;
      linkInput.focus();
      return;
    }
    links.fill(href, start, end);
    linkInput.value = '';
    refocus(start, end);
  });
  linkInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    setLink.click();
  });
  removeLink.addEventListener('click', () => {
    const [start, end] = selection();
    links.fill('', start, end);
    refocus(start, end);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const value = normalized();
    if (!value.text || value.text.length > input.maxLength || !validEditorialFormatting(value.text, value.ranges, definition)) {
      err.textContent = 'Enter text within the field limit. Use at most 16 lines, 64 formatted spans and 16 links on a line.';
      err.hidden = false;
      return;
    }
    apply(value);
    dialog.close();
  });
  dialog.querySelector('[data-close-dialog]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => trigger?.focus());

  return ({ value, ranges, label, limit, locale, definition: allowed, source, onApply }) => {
    definition = allowed;
    trigger = source;
    pendingEdit = undefined;
    input.maxLength = limit;
    input.lang = preview.lang = locale;
    dialog.querySelector('[data-format-label]').textContent = label;
    blockActions.hidden = definition.blocks.length === 1;
    blockSelect.replaceChildren(...definition.blocks.map(kind => new Option(blockLabels[kind], kind)));
    linkActions.hidden = !definition.links;
    linkInput.value = '';
    for (const button of markActions) button.hidden = Number(button.dataset.formatStyle) !== 0 && !definition.marks.includes(styles[button.dataset.formatStyle]);
    const formatting = validEditorialFormatting(value, ranges, definition) ? ranges : [];
    let lines = formatting.lines;
    if (Array.isArray(formatting)) {
      const sourceMarks = Array(value.length).fill(0);
      for (const [start, end, style] of formatting) sourceMarks.fill(styles.indexOf(style), start, end);
      lines = [normalizeLine(value, 0, sourceMarks, Array(value.length).fill(''), 'paragraph')];
    }
    input.value = lines.map(line => line.text).join('\n');
    text = input.value;
    kinds = lines.map(line => line.kind);
    marks = Array(text.length).fill(0);
    links = Array(text.length).fill('');
    let offset = 0;
    for (const line of lines) {
      for (const [start, end, style] of line.marks) marks.fill(styles.indexOf(style), offset + start, offset + end);
      for (const [start, end, href] of line.links) links.fill(href, offset + start, offset + end);
      offset += line.text.length + 1;
    }
    apply = onApply;
    dialog.showModal();
    refocus(0, 0);
  };
}

export function bindRichTextShortcut(button, open) {
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  if (pointer.matches) button.setAttribute('aria-keyshortcuts', 'R');
  button.addEventListener('click', open);
  button.addEventListener('keydown', event => {
    if (event.target !== button || event.defaultPrevented || !pointer.matches || event.repeat || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 'r') return;
    event.preventDefault();
    button.click();
  });
}
