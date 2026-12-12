import { editorialEntries, editorialScope } from '../../../cms/editorial-home.mjs';
import { apiJson } from './api.mjs';
import { el } from './sales/dom.mjs';
import { compactField } from './compact-field.mjs';

const main = document.querySelector('main');
const status = document.querySelector('#cms-status');
const errorBox = document.querySelector('#cms-error');
const section = document.querySelector('#cms-document');
const entrySelector = document.querySelector('#cms-entry');
const reload = document.querySelector('#cms-reload');
const form = document.querySelector('#cms-draft');
const fields = document.querySelector('#cms-fields');
const save = document.querySelector('#cms-save');
const preview = document.querySelector('#cms-preview');
const comparison = document.querySelector('#cms-comparison');
const diff = document.querySelector('#cms-diff');

const locales = { da: 'Danish', en: 'English' };
const definitions = {
  hero: [
    { key: 'heading', label: 'Heading', limit: 120 },
    { key: 'emphasis', label: 'Emphasized words', limit: 100 },
    { key: 'cta.label', label: 'Button label', limit: 80 },
    { key: 'cta.path', label: 'Button path', limit: 200 },
  ],
  story: [
    { key: 'heading', label: 'Heading', limit: 120 },
    { key: 'body', label: 'Text', limit: 1200 },
    { key: 'link.label', label: 'Link label', limit: 80 },
    { key: 'link.path', label: 'Link path', limit: 200 },
  ],
};

let editor;
let canEdit = false;
let busy = false;
let activeFields = [];
const cms = (operation, body) => apiJson('/api/cms/v1/' + operation, { method: 'POST', body });
const getValue = (block, field) => field.split('.').reduce((value, part) => value?.[part], block) ?? '';
const isAccessError = error => error.status === 401 || error.status === 403 && error.code === 'forbidden';

function showError(error) {
  const reason = {
    feature_disabled: 'Draft editing is off. Check Feature flags for the current setting.',
    invalid_content: 'Complete the fields for each language you use. Links need a label and a path on this website.',
    stale_version: 'Someone saved a newer revision. Your entries are still here. Reload the content before saving again.',
    write_conflict: 'The content changed while saving. Reload the latest revision before trying again.',
  }[error.code];
  if (isAccessError(error)) {
    fields.replaceChildren();
    diff.replaceChildren();
    section.hidden = true;
    editor = null;
  }
  errorBox.hidden = false;
  errorBox.textContent = reason ?? (isAccessError(error) ? 'Your current account cannot open this CMS.' : error.message);
}

function draftContent() {
  const values = new FormData(form);
  const content = {};
  for (const locale of Object.keys(locales)) {
    const text = field => String(values.get(locale + '.' + field) ?? '').trim();
    if (!definitions[editor.kind].some(field => text(field.key))) continue;
    const heading = text('heading');
    if (editor.kind === 'hero') {
      content[locale] = { kind: 'hero', heading, emphasis: text('emphasis'), cta: { label: text('cta.label'), path: text('cta.path') } };
    } else {
      const label = text('link.label'), path = text('link.path');
      content[locale] = { kind: 'story', heading, body: text('body').replace(/\r?\n/g, ' '), ...(label || path ? { link: { label, path } } : {}) };
    }
  }
  return content;
}

function renderFields(content) {
  activeFields = [];
  fields.replaceChildren(...Object.entries(locales).map(([locale, name]) =>
    el('fieldset', {}, el('legend', {}, name), ...definitions[editor.kind].map(({ key, label, limit }) => {
      const { field, input } = compactField({
        id: locale + '-' + key,
        name: locale + '.' + key,
        label,
        maxLength: limit,
        multiline: key === 'body',
        lang: locale,
        hint: `${label} · up to ${limit} characters`,
        infoLabel: 'Show field info',
        cancelLabel: 'Cancel',
        saveLabel: 'Save',
        value: getValue(content?.[locale], key),
      });
      input.readOnly = !canEdit;
      activeFields.push(input);
      return field;
    })),
  ));
  editor.saved = JSON.stringify(draftContent());
}

function describeRevision() {
  const draft = editor.draft;
  const published = editor.published;
  status.textContent = draft && draft !== published
    ? 'A saved draft is available.'
    : published ? 'The published revision is loaded.' : 'This entry uses the website defaults. A draft can be started here.';
}

async function load() {
  const document = { scope: editorialScope, entry: entrySelector.value };
  const record = await cms('read', { document });
  let content = record.draft?.content;
  if (!content && record.publishedRevision) {
    const current = await cms('preview', { document, revision: record.publishedRevision });
    content = Object.fromEntries(current.locales.map(locale => [locale.locale, locale.proposed]));
  }
  editor = { document, kind: editorialEntries[document.entry], version: record.version,
    draft: record.draft?.info.id, published: record.publishedRevision };
  renderFields(content);
  describeRevision();
  section.hidden = false;
  comparison.hidden = true;
}

async function run(operation) {
  if (busy) return;
  busy = true;
  main.setAttribute('aria-busy', 'true');
  errorBox.hidden = true;
  for (const control of [entrySelector, reload, save, preview]) control.disabled = true;
  try { await operation(); } catch (error) { showError(error); }
  finally {
    busy = false;
    main.removeAttribute('aria-busy');
    main.dataset.ready = 'true';
    entrySelector.disabled = reload.disabled = false;
    save.disabled = !editor || !canEdit;
    preview.disabled = !editor?.draft;
  }
}

function discardConfirmed() {
  return !editor || JSON.stringify(draftContent()) === editor.saved || window.confirm('Discard the changes you have not saved?');
}

entrySelector.addEventListener('change', async () => {
  const previous = editor?.document.entry;
  if (!discardConfirmed()) { entrySelector.value = previous; return; }
  await run(load);
  if (editor?.document.entry === previous) entrySelector.value = previous;
});
reload.addEventListener('click', () => { if (discardConfirmed()) void run(load); });

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!canEdit || !editor) return;
  void run(async () => {
    const content = draftContent();
    const signature = JSON.stringify(content);
    if (signature === editor.saved) { status.textContent = 'There are no draft changes to save.'; return; }
    if (editor.pendingContent !== signature) {
      editor.pendingContent = signature;
      editor.pendingKey = crypto.randomUUID();
    }
    const result = await cms('draft', {
      document: editor.document, expectedVersion: editor.version, idempotencyKey: editor.pendingKey, content,
    });
    Object.assign(editor, { version: result.version, draft: result.revision, published: result.publishedRevision, saved: signature, pendingContent: undefined });
    for (const input of activeFields) input.dispatchEvent(new Event('compact:saved'));
    comparison.hidden = true;
    status.textContent = 'Draft saved.';
  });
});

preview.addEventListener('click', () => {
  void run(async () => {
    const result = await cms('preview', { document: editor.document, revision: editor.draft });
    diff.replaceChildren(...result.locales.map(locale => el('article', {}, el('h3', {}, locales[locale.locale]),
      ...[['Published', locale.published], ['Saved draft', locale.proposed]].flatMap(([label, block]) => [
        el('h4', {}, label),
        block ? el('dl', {}, ...definitions[editor.kind].flatMap(field => {
          const value = getValue(block, field.key);
          return value ? [el('dt', {}, field.label), el('dd', {}, value)] : [];
        })) : el('p', { className: 'muted' }, label === 'Published' ? 'Website default copy' : 'No copy in this language'),
      ]),
    )));
    comparison.hidden = false;
  });
});

await run(async () => {
  const [session, { editorial }] = await Promise.all([
    apiJson('/api/backoffice/session'),
    apiJson('/api/backoffice/feature-flags'),
  ]);
  document.querySelector('#session-email').textContent = session.email;
  if (!editorial.backoffice) { status.textContent = 'CMS access is off. Check Feature flags for the current setting.'; return; }
  if (!editorial.permissions.includes('read')) { status.textContent = 'Your account does not have a CMS role.'; return; }
  canEdit = editorial.authoring && editorial.permissions.includes('edit');
  save.hidden = !canEdit;
  await load();
});
