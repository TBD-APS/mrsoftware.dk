// Compact inline field editor: a dark, content-sized pill with a blue focus
// glow and its actions (hint, cancel, save) right underneath — instead of a
// wide box that spans the form. Cancel reverts to the last saved value, and
// Save submits the surrounding form, so every field keeps the document-level
// draft flow. Dispatch `compact:saved` on the input after a successful save to
// make the current value the point Cancel returns to.
export function compactField({ id, name, label, value = '', maxLength, multiline = false, lang, hint, infoLabel, cancelLabel, saveLabel, normalizeValue = text => text }) {
  const field = document.createElement('div');
  field.className = 'compact-field';

  const labelEl = document.createElement('label');
  labelEl.htmlFor = id;
  labelEl.textContent = label;

  const editor = document.createElement('span');
  editor.className = 'compact-editor';

  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = 'text';
  input.id = id;
  input.name = name ?? id;
  if (lang) input.lang = lang;
  if (maxLength) input.maxLength = maxLength;
  input.value = value;
  input.dataset.savedValue = value;

  const actions = document.createElement('span');
  actions.className = 'compact-actions';

  const info = document.createElement('button');
  info.type = 'button';
  info.className = 'compact-info';
  info.textContent = 'i';
  info.setAttribute('aria-expanded', 'false');

  const hintEl = document.createElement('span');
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

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'compact-cancel';
  cancel.textContent = cancelLabel ?? 'Cancel';

  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'compact-save';
  save.textContent = saveLabel ?? 'Save';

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
    if (event.key === 'Enter' && multiline && (event.metaKey || event.ctrlKey) && !event.isComposing) {
      event.preventDefault();
      save.click();
    }
  });

  actions.append(info, cancel, save);
  editor.append(input, actions, hintEl);
  field.append(labelEl, editor);
  sync();
  return { field, input, cancel, save };
}
