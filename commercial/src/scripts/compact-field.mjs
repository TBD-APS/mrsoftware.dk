// Compact inline field editor: a dark, content-sized pill with a blue focus
// glow and its actions (hint, cancel, save) right underneath — instead of a
// wide box that spans the form. Cancel reverts to the last saved value, and
// Save submits the surrounding form unless the host supplies an onSave callback.
// Dispatch `compact:saved` on the input after a successful save to
// make the current value the point Cancel returns to.
export function compactField({
  doc = document, id, name, label, value = '', savedValue = value, maxLength, multiline = false,
  lang, hint, infoLabel, ariaLabel, placeholder, cancelLabel, saveLabel, onSave, normalizeValue = text => text,
}) {
  const field = doc.createElement('div');
  field.className = 'compact-field';

  const labelEl = doc.createElement('label');
  labelEl.htmlFor = id;
  labelEl.textContent = label;

  const editor = doc.createElement('span');
  editor.className = 'compact-editor';

  const input = doc.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = 'text';
  input.id = id;
  input.name = name ?? id;
  if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
  if (placeholder) input.placeholder = placeholder;
  if (lang) input.lang = lang;
  if (maxLength) input.maxLength = maxLength;
  input.value = value;
  input.dataset.savedValue = savedValue;

  const actions = doc.createElement('span');
  actions.className = 'compact-actions';

  const info = doc.createElement('button');
  info.type = 'button';
  info.className = 'compact-info';
  info.textContent = 'i';
  info.setAttribute('aria-expanded', 'false');

  const hintEl = doc.createElement('span');
  hintEl.className = 'compact-hint';
  hintEl.id = id + '-hint';
  hintEl.textContent = hint ?? label;
  hintEl.hidden = true;
  info.setAttribute('aria-label', infoLabel ?? 'Show field info');
  info.setAttribute('aria-controls', hintEl.id);
  input.setAttribute('aria-describedby', hintEl.id);
  info.addEventListener('click', () => {
    hintEl.hidden = !hintEl.hidden;
    info.setAttribute('aria-expanded', String(!hintEl.hidden));
  });

  const cancel = doc.createElement('button');
  cancel.type = 'button';
  cancel.className = 'compact-cancel';
  cancel.textContent = cancelLabel ?? 'Cancel';

  const save = doc.createElement('button');
  save.type = onSave ? 'button' : 'submit';
  save.className = 'compact-save';
  save.textContent = saveLabel ?? 'Save';
  if (onSave) {
    save.addEventListener('click', async () => {
      if (save.disabled) return;
      input.disabled = cancel.disabled = save.disabled = true;
      field.setAttribute('aria-busy', 'true');
      try { await onSave(input.value); }
      finally {
        input.disabled = cancel.disabled = save.disabled = false;
        field.removeAttribute('aria-busy');
      }
    });
  }

  const sync = () => { field.dataset.dirty = String(normalizeValue(input.value) !== normalizeValue(input.dataset.savedValue)); };
  input.addEventListener('input', sync);
  input.addEventListener('compact:saved', event => {
    input.dataset.savedValue = event.detail ?? input.value;
    sync();
  });
  cancel.addEventListener('click', () => {
    input.value = input.dataset.savedValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); cancel.click(); }
    if (event.key === 'Enter' && !event.isComposing && (multiline ? event.metaKey || event.ctrlKey : onSave)) {
      event.preventDefault();
      save.click();
    }
  });

  for (const button of [info, cancel, save]) button.dataset.mrButton = 'plain';
  actions.append(info, cancel, save);
  editor.append(input, actions, hintEl);
  field.append(labelEl, editor);
  sync();
  return { field, input, cancel, save };
}
