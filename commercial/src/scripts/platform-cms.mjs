import { inlineField } from './inline-field.mjs';

const byId = id => document.getElementById(id);
const form = byId('cms-draft'), fields = byId('cms-fields'), button = byId('cms-save');
const status = byId('cms-status'), failure = byId('cms-error'), contextLabel = byId('cms-site');
const preview = byId('cms-preview'), previewValues = byId('cms-preview-value');
const languages = { da: 'Dansk', en: 'English' };
let active, currentRecord, activeInputs = [], pending;

async function request(operation, input) {
  const response = await fetch('/api/cms/platform/' + operation, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.code || 'platform_unavailable');
  return result;
}

function notify(error) {
  const code = error.message;
  if (['stale_installation', 'stale_version', 'stale_catalogue', 'sign_in_required', 'forbidden'].includes(code)) {
    button.disabled = true;
    active = null;
  }
  byId('cms-signin').hidden = code !== 'sign_in_required';
  failure.textContent = ({
    stale_installation: 'Webstedet er skiftet. Genindlæs siden, før du gemmer på ny.',
    stale_version: 'Der er en nyere kladde. Genindlæs siden for at se den.',
    stale_catalogue: 'Webstedets felter har ændret sig. Genindlæs siden, før du gemmer.',
    forbidden: 'Din konto kan ikke redigere denne installation.',
    sign_in_required: 'Din session til Platform CMS er udløbet.',
    request_too_large: 'Kladden fylder for meget. Forkort teksten, før du gemmer igen.',
  })[code] ?? 'Kunne ikke hente eller gemme kladden. Prøv igen om lidt.';
  failure.hidden = false;
  status.textContent = '';
}

function localeFields(record, locale) {
  return record.draft?.content?.[locale]?.fields ?? {};
}

function showForm(info) {
  active = info.context;
  currentRecord = info.record;
  contextLabel.textContent = info.domain + ' · Installation ' + active.installationId + ' · Feltversion ' + active.catalogueVersion.slice(0, 12);
  contextLabel.hidden = false;
  const specs = currentRecord.fields.filter(field => field.kind === 'plain' && /^cms_[2-9a-hjkmnp-tv-z]{8}$/.test(field.id));
  fields.replaceChildren();
  activeInputs = [];
  if (!info.canEdit || !specs.length) {
    status.textContent = info.canEdit ? 'Der er endnu ingen tekstfelter i denne version.' : 'Du har kun læseadgang til denne installation.';
    return;
  }
  for (const [locale, language] of Object.entries(languages)) {
    const group = document.createElement('fieldset');
    group.className = 'inline-group';
    const legend = document.createElement('legend');
    legend.textContent = language;
    group.append(legend);
    for (const spec of specs) {
      const { field, input } = inlineField({
        id: locale + '-' + spec.id,
        label: spec.label || spec.id,
        lang: locale,
        maxLength: spec.maxLength ?? 500,
        multiline: true,
        hint: `${spec.label || spec.id} · højst ${spec.maxLength ?? 500} tegn`,
        infoLabel: 'Vis feltinfo',
        cancelLabel: 'Annullér',
        saveLabel: 'Gem',
        value: localeFields(currentRecord, locale)[spec.id]?.text ?? spec.defaults?.[locale]?.text ?? '',
      });
      group.append(field);
      activeInputs.push({ input, locale, id: spec.id });
    }
    fields.append(group);
  }
  status.textContent = '';
  form.hidden = false;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!active || button.disabled) return;
  button.disabled = true;
  failure.hidden = true;
  status.textContent = 'Gemmer kladden…';
  try {
    const content = { schemaVersion: 'v2', catalogueVersion: active.catalogueVersion };
    for (const locale of Object.keys(languages)) content[locale] = { fields: { ...localeFields(currentRecord, locale) } };
    for (const { locale, id, input } of activeInputs) content[locale].fields[id] = { kind: 'plain', text: input.value };
    // Retry a lost receipt with the exact key and content. A changed input is a distinct draft.
    const signature = JSON.stringify(content);
    if (pending?.signature !== signature) pending = { signature, id: crypto.randomUUID() };
    pending.result ??= await request('draft', {
      context: active, content, expectedVersion: currentRecord.version, idempotencyKey: pending.id,
    });
    const mutation = pending.result;
    currentRecord = { ...currentRecord, version: mutation.version, draft: { content } };
    // The draft is stored, so its text is the saved point even if the preview below fails.
    // Text typed while it saved stays unsaved.
    for (const { locale, id, input } of activeInputs) input.dispatchEvent(new CustomEvent('inline:saved', { detail: content[locale].fields[id].text }));
    const result = await request('preview', { context: active, revision: mutation.revision });
    previewValues.replaceChildren();
    for (const diff of result.locales ?? []) {
      if (!Object.hasOwn(languages, diff.locale)) continue;
      const title = document.createElement('h3');
      title.textContent = languages[diff.locale];
      previewValues.append(title);
      for (const field of Object.values(diff.proposed ?? {})) {
        if (field.kind !== 'plain') continue;
        const line = document.createElement('p');
        line.textContent = field.text;
        previewValues.append(line);
      }
    }
    pending = null;
    preview.hidden = false;
    status.textContent = 'Kladden er gemt. Intet er udgivet.';
  } catch (issue) { notify(issue); }
  finally { if (active) button.disabled = false; }
});

status.textContent = 'Henter webstedets felter…';
request('open', {}).then(showForm).catch(notify);
