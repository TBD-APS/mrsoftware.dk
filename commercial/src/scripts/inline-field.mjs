// Click-to-edit fields for every backoffice. A field is a quiet label over its
// value, written as plain text: the value is the input, so there is no box to
// type into. Hovering tints the value, editing underlines it, and an empty value
// shows "-". Cancel and Save appear under the value only while it differs from
// what is saved. Escape cancels a change; Enter (or Cmd/Ctrl+Enter in longer text) saves
// by submitting the surrounding form, so every caller keeps its own save flow.
// Dispatch `inline:saved` on the input after a successful save to make the
// current value (or `event.detail`) the point Cancel returns to.
// A host that saves on its own passes `onSave`: Save and a plain Enter then call it
// instead of submitting a form. While it runs the field is busy, a rejection shows
// `failureLabel` and keeps the typed value, and focus returns to the field.

const growsByItself = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');
const placeholderTypes = new Set(['text', 'email', 'url', 'tel', 'number', 'password']);

/** Lets a textarea grow with its text in browsers without `field-sizing: content`. */
export function autoGrow(textarea) {
  if (growsByItself || textarea.dataset.autoGrow) return textarea;
  textarea.dataset.autoGrow = 'true';
  const fit = () => {
    if (!textarea.isConnected) return;
    textarea.style.height = 'auto';
    textarea.style.height = textarea.scrollHeight + 'px';
  };
  textarea.addEventListener('input', fit);
  textarea.addEventListener('focus', fit);
  requestAnimationFrame(fit);
  // Refit when the textarea is attached, shown or given a new width: a field
  // drawn while detached or hidden would otherwise keep a one-row height.
  if (typeof ResizeObserver !== 'undefined') {
    let width = -1;
    new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      fit();
    }).observe(textarea);
  }
  return textarea;
}

/** Gives an existing input, textarea or select the click-to-edit behaviour. */
export function inlineInput(input, { placeholder = '-' } = {}) {
  input.classList.add('inline-input');
  const type = input.tagName === 'INPUT' ? (input.getAttribute('type') ?? 'text') : input.tagName.toLowerCase();
  if (!input.placeholder && (type === 'textarea' || placeholderTypes.has(type))) input.placeholder = placeholder;
  if (type === 'textarea') autoGrow(input);
  return input;
}

const svgNode = (doc, tag, attributes) => {
  const node = doc.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};
const infoIcon = doc => {
  const svg = svgNode(doc, 'svg', { viewBox: '0 0 16 16', width: '16', height: '16', 'aria-hidden': 'true' });
  svg.append(
    svgNode(doc, 'circle', { cx: '8', cy: '8', r: '7', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2' }),
    svgNode(doc, 'path', { d: 'M8 7v4.5M8 4.6v.1', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' }),
  );
  return svg;
};

export function inlineField({
  doc = document, id, name, label, value = '', savedValue = value, maxLength, multiline = false, lang, hint, placeholder, ariaLabel,
  infoLabel, cancelLabel, saveLabel, onSave, failureLabel, normalizeValue = text => text,
}) {
  const field = doc.createElement('div');
  field.className = 'inline-field';

  const head = doc.createElement('div');
  head.className = 'inline-label';
  const labelEl = doc.createElement('label');
  labelEl.htmlFor = id;
  labelEl.textContent = label;
  head.append(labelEl);

  const input = doc.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = 'text';
  input.id = id;
  input.name = name ?? id;
  if (lang) input.lang = lang;
  if (maxLength) input.maxLength = maxLength;
  if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
  input.value = value ?? '';
  input.dataset.savedValue = savedValue ?? '';
  if (multiline) input.rows = 1;
  inlineInput(input, { placeholder });

  const hintEl = doc.createElement('p');
  hintEl.className = 'inline-hint';
  hintEl.id = id + '-hint';
  hintEl.textContent = hint ?? label;
  hintEl.hidden = true;
  input.setAttribute('aria-describedby', hintEl.id);

  const info = doc.createElement('button');
  info.type = 'button';
  info.className = 'inline-info';
  info.append(infoIcon(doc));
  info.setAttribute('aria-label', infoLabel ?? 'Show field info');
  info.setAttribute('aria-expanded', 'false');
  info.setAttribute('aria-controls', hintEl.id);
  info.addEventListener('click', () => {
    hintEl.hidden = !hintEl.hidden;
    info.setAttribute('aria-expanded', String(!hintEl.hidden));
  });
  head.append(info);

  const actions = doc.createElement('div');
  actions.className = 'inline-actions';

  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.className = 'inline-cancel';
  cancel.textContent = cancelLabel ?? 'Cancel';

  const save = doc.createElement('button');
  save.type = onSave ? 'button' : 'submit';
  save.className = 'inline-save';
  save.textContent = saveLabel ?? 'Save';
  if (onSave) {
    const error = doc.createElement('p');
    error.className = 'inline-error';
    error.setAttribute('role', 'alert');
    error.textContent = failureLabel ?? 'Could not save. Try again.';
    input.addEventListener('input', () => error.remove());
    save.addEventListener('click', async () => {
      if (save.disabled) return;
      const restoreFocus = field.contains(doc.activeElement);
      error.remove();
      input.readOnly = cancel.disabled = save.disabled = true;
      field.setAttribute('aria-busy', 'true');
      try { await onSave(input.value); }
      catch { actions.after(error); }
      finally {
        input.readOnly = cancel.disabled = save.disabled = false;
        field.removeAttribute('aria-busy');
        // A button that was pressed leaves focus on the page body once it is disabled.
        if (restoreFocus && input.isConnected && doc.activeElement === doc.body) input.focus({ preventScroll: true });
      }
    });
  }

  const sync = () => { field.dataset.dirty = String(normalizeValue(input.value) !== normalizeValue(input.dataset.savedValue)); };
  input.addEventListener('input', sync);
  input.addEventListener('inline:saved', event => {
    input.dataset.savedValue = event.detail ?? input.value;
    sync();
  });
  cancel.addEventListener('click', () => {
    input.value = input.dataset.savedValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
  input.addEventListener('keydown', event => {
    // An unchanged field leaves Escape to the page, such as a dialog that closes on it.
    if (event.key === 'Escape' && !event.isComposing && field.dataset.dirty === 'true') { event.preventDefault(); cancel.click(); }
    if (event.key === 'Enter' && (multiline ? event.metaKey || event.ctrlKey : onSave) && !event.isComposing) {
      event.preventDefault();
      save.click();
    }
  });

  for (const button of [info, cancel, save]) button.dataset.mrButton = 'plain';
  actions.append(cancel, save);
  field.append(head, input, actions, hintEl);
  sync();
  return { field, input, cancel, save };
}
