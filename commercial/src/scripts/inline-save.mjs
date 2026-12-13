import { inlineField } from './inline-field.mjs';

// The preview and link editor save one field without submitting a surrounding form.
export function inlineSaveField({ savedValue, ariaLabel, onSave, failureLabel, ...options }) {
  const controls = inlineField(options);
  const { field, input, cancel, save } = controls;
  field.classList.add('inline-save-field');
  if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
  if (savedValue !== undefined) input.dispatchEvent(new CustomEvent('inline:saved', { detail: savedValue }));
  for (const button of field.querySelectorAll('button')) button.dataset.mrButton = 'plain';
  const error = document.createElement('p');
  error.setAttribute('role', 'alert');
  error.textContent = failureLabel ?? 'Could not save. Try again.';
  input.addEventListener('input', () => error.remove());
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || options.multiline) return;
    event.preventDefault();
    if (field.dataset.dirty === 'true') save.click();
  });
  save.type = 'button';
  save.addEventListener('click', async () => {
    if (save.disabled || field.dataset.dirty !== 'true') return;
    const doc = input.ownerDocument;
    const restoreFocus = field.contains(doc.activeElement);
    error.remove();
    input.disabled = cancel.disabled = save.disabled = true;
    field.setAttribute('aria-busy', 'true');
    try {
      const value = await onSave(input.value);
      if (typeof value === 'string') {
        input.value = value;
        input.dispatchEvent(new Event('inline:saved'));
      }
    } catch {
      field.append(error);
    } finally {
      input.disabled = cancel.disabled = save.disabled = false;
      field.removeAttribute('aria-busy');
      if (restoreFocus && input.isConnected && (doc.activeElement === doc.body || doc.activeElement === save)) {
        input.focus({ preventScroll: true });
      }
    }
  });
  return controls;
}
