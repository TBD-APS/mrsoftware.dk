import { editorialTextParts, validEditorialRanges } from '../../../cms/editorial-formatting.mjs';

const styles = ['', 'strong', 'em', 'strong-em'];

function rangesFromFlags(flags) {
  const ranges = [];
  for (let start = 0; start < flags.length;) {
    let end = start + 1;
    while (end < flags.length && flags[end] === flags[start]) end++;
    if (flags[start]) ranges.push([start, end, styles[flags[start]]]);
    start = end;
  }
  return ranges;
}

function withNormalizedWhitespace(value, flags) {
  let text = '';
  const next = [];
  for (const { 0: word, index } of value.matchAll(/\S+/gu)) {
    if (text) {
      text += ' ';
      next.push(flags[index - 1]);
    }
    text += word;
    next.push(...flags.slice(index, index + word.length));
  }
  return { text, ranges: rangesFromFlags(next) };
}

function previewParts(text, ranges) {
  return editorialTextParts(text, ranges).map(part => {
    if (!part.style) return document.createTextNode(part.text);
    const node = document.createElement(part.style === 'em' ? 'em' : 'strong');
    if (part.style === 'strong-em') {
      const emphasis = document.createElement('em');
      emphasis.textContent = part.text;
      node.append(emphasis);
    } else node.textContent = part.text;
    return node;
  });
}

export function richTextDialog(dialog) {
  const form = dialog.querySelector('form');
  const input = form.querySelector('textarea');
  const preview = dialog.querySelector('[data-format-preview]');
  const err = dialog.querySelector('[role="alert"]');
  const actions = [...dialog.querySelectorAll('[data-format-style]')];
  let text = '';
  let flags = [];
  let apply;

  function refresh() {
    const hasSelection = input.selectionStart !== input.selectionEnd;
    for (const button of actions) button.disabled = !hasSelection;
    const normalized = withNormalizedWhitespace(text, flags);
    preview.replaceChildren(...previewParts(normalized.text, normalized.ranges));
    err.hidden = true;
  }

  input.addEventListener('input', () => {
    const replacement = input.value;
    let head = 0;
    while (head < text.length && head < replacement.length && text[head] === replacement[head]) head++;
    let tail = 0;
    while (tail < text.length - head && tail < replacement.length - head && text[text.length - 1 - tail] === replacement[replacement.length - 1 - tail]) tail++;
    // Keep the formatting on unchanged text. A plain-text paste or newly
    // typed characters start unmarked, even over a previously marked selection.
    flags = [...flags.slice(0, head), ...Array(replacement.length - head - tail).fill(0), ...flags.slice(text.length - tail)];
    text = replacement;
    refresh();
  });
  input.addEventListener('select', refresh);
  input.addEventListener('keyup', refresh);
  input.addEventListener('pointerup', refresh);

  for (const button of actions) button.addEventListener('click', () => {
    const style = Number(button.dataset.formatStyle);
    let { selectionStart: start, selectionEnd: end } = input;
    if (start === end) return;
    if (/[\uDC00-\uDFFF]/u.test(text[start])) start--;
    if (/[\uDC00-\uDFFF]/u.test(text[end])) end++;
    const clear = flags.slice(start, end).every(flag => (flag & style) === style);
    for (let index = start; index < end; index++) {
      flags[index] = style === 0 ? 0 : clear ? flags[index] & ~style : flags[index] | style;
    }
    input.focus();
    input.setSelectionRange(start, end);
    refresh();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const normalized = withNormalizedWhitespace(text, flags);
    if (!normalized.text || normalized.text.length > input.maxLength || !validEditorialRanges(normalized.text, normalized.ranges)) {
      err.textContent = 'Enter some text within the field limit and use at most 64 formatted spans.';
      err.hidden = false;
      return;
    }
    apply(normalized);
    dialog.close();
  });
  dialog.querySelector('[data-close-dialog]').addEventListener('click', () => dialog.close());

  return ({ value, ranges, label, limit, locale, onApply }) => {
    text = input.value = value;
    input.maxLength = limit;
    input.lang = preview.lang = locale;
    dialog.querySelector('[data-format-label]').textContent = label;
    flags = Array(value.length).fill(0);
    if (validEditorialRanges(value, ranges)) {
      for (const [start, end, style] of ranges) flags.fill(styles.indexOf(style), start, end);
    }
    apply = onApply;
    dialog.showModal();
    input.focus();
    input.setSelectionRange(0, 0);
    refresh();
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
