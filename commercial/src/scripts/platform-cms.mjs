import { inlineField } from './inline-field.mjs';
import { homepageFields, homepageModuleTitles } from '../../../cms/azure-homepage-fields.mjs';

const byId = id => document.getElementById(id);
const form = byId('cms-draft'), fields = byId('cms-fields'), button = byId('cms-save');
const status = byId('cms-status'), failure = byId('cms-error'), contextLabel = byId('cms-site');
const preview = byId('cms-preview'), previewValues = byId('cms-preview-value');
const pagePicker = byId('cms-page');
const languages = { da: 'Dansk', en: 'English' };
const pages = [
  ['home-page', 'Forside'],
  ['contact-page', 'Kontakt'],
  ['pricing-page', 'Priser'],
  ['integrations-page', 'Integrationer'],
  ['stories-page', 'Kundehistorier'],
  ['story-job-page', 'Historie: Jobbet'],
  ['story-shipment-page', 'Historie: Forsendelsen'],
  ['story-offer-page', 'Historie: Tilbuddet'],
  ['story-choices-page', 'Historie: Valgene'],
  ['product-shippy-page', 'Produkt: Shippy'],
  ['product-roady-page', 'Produkt: Roady'],
  ['product-tradey-page', 'Produkt: Tradey'],
  ['product-producey-page', 'Produkt: Producey'],
  ['demo-page', 'Demo'],
  ['demo-shippy-page', 'Demo: Shippy'],
  ['demo-roady-page', 'Demo: Roady'],
  ['demo-tradey-page', 'Demo: Tradey'],
  ['demo-operations-page', 'Demo: Drift'],
  ['demo-mobility-page', 'Demo: Mobilitet'],
  ['demo-roady-live-page', 'Demo: Roady live'],
  ['research-page', 'Research'],
  ['roadmap-page', 'Roadmap'],
  ['roadmap-report-page', 'Roadmap-rapport'],
  ['status-page', 'Status'],
  ['privacy-page', 'Privatlivspolitik'],
  ['terms-page', 'Vilkår'],
  ['data-deletion-page', 'Datasletning'],
  ['security-page', 'Sikkerhed og dataprivatliv'],
  ['security-validation-page', 'Sådan validerer vi os selv'],
  ['case-dansk-auto-logik-page', 'Case: Dansk Auto Logik'],
  ['foodtrader-page', 'Foodtrader'],
];
let active, currentRecord, activeInputs = [], pending, documentKey = new URL(location.href).searchParams.get('document') || 'home-page';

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

function setDocument(next) {
  documentKey = next;
  const url = new URL(location.href);
  url.searchParams.set('document', next);
  history.replaceState(null, '', url);
}

function notify(error) {
  const code = error.message;
  if (['stale_installation', 'stale_version', 'stale_catalogue', 'stale_revision', 'sign_in_required', 'forbidden'].includes(code)) {
    button.disabled = true;
    active = null;
    closeVisualField();
    fields.hidden = false;
    visual.hidden = true;
    visualToggle.hidden = true;
    publishPanel.hidden = true;
  }
  byId('cms-signin').hidden = code !== 'sign_in_required';
  failure.textContent = ({
    stale_installation: 'Webstedet er skiftet. Genindlæs siden, før du gemmer på ny.',
    stale_version: 'Der er en nyere kladde. Genindlæs siden for at se den.',
    stale_revision: 'En anden version er nu aktiv. Genindlæs og tjek kladden.',
    stale_catalogue: 'Webstedets felter har ændret sig. Genindlæs siden, før du gemmer.',
    forbidden: 'Din konto kan ikke redigere denne installation.',
    sign_in_required: 'Din session til Platform CMS er udløbet.',
    request_too_large: 'Kladden fylder for meget. Forkort teksten, før du gemmer igen.',
  })[code] ?? 'Kunne ikke hente eller gemme kladden. Prøv igen om lidt.';
  failure.hidden = false;
  status.textContent = '';
}

function localeFields(record, locale) {
  const content = record.draft?.content;
  return content?.catalogueVersion === record.catalogueVersion ? (content?.[locale]?.fields ?? {}) : {};
}

function showForm(info) {
  active = info.context;
  currentRecord = info.record;
  if (info.document) setDocument(info.document);
  contextLabel.textContent = info.domain + ' · ' + (pages.find(([id]) => id === documentKey)?.[1] || documentKey) + ' · Installation ' + active.installationId + ' · Feltversion ' + active.catalogueVersion.slice(0, 12);
  contextLabel.hidden = false;
  const specs = (currentRecord.fields || []).filter(field => field.kind === 'plain' && /^cms_[2-9a-hjkmnp-tv-z]{8}$/.test(field.id));
  fields.replaceChildren();
  activeInputs = [];
  const modular = specs.length === homepageFields.length && homepageFields.every(field =>
    specs.some(spec => spec.id === field.id && spec.maxLength === field.maxLength));
  buildModularVisual(modular);
  suggestionPanel.hidden = !modular || !info.canSuggest;
  publishPanel.hidden = !modular || !info.canPublish;
  if (!info.canEdit || !specs.length) {
    status.textContent = info.canEdit ? 'Der er endnu ingen tekstfelter for denne side i denne version.' : 'Du har kun læseadgang til denne installation.';
    form.hidden = true;
    preview.hidden = true;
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
      const anchor = document.createComment('field ' + spec.id);
      group.append(anchor, field);
      activeInputs.push({ input, field, anchor, locale, id: spec.id, label: spec.label || spec.id });
      input.addEventListener('input', () => { if (!visual.hidden) renderVisual(); });
    }
    fields.append(group);
  }
  status.textContent = '';
  form.hidden = false;
  visualToggle.hidden = !Object.keys(languages).every(locale => heroButtons.every(control =>
    activeInputs.some(row => row.locale === locale && row.id === control.dataset.heroField)));
  renderVisual();
}

function snapshotDraft() {
  const content = { schemaVersion: 'v2', catalogueVersion: active.catalogueVersion };
  for (const locale of Object.keys(languages)) content[locale] = { fields: { ...localeFields(currentRecord, locale) } };
  for (const { locale, id, input } of activeInputs) content[locale].fields[id] = { kind: 'plain', text: input.value };
  return content;
}

async function saveAndPreview(content) {
  // Retry a lost receipt with the exact key and content. Changed input is a distinct draft.
  const signature = JSON.stringify(content);
  if (pending?.signature !== signature) pending = { signature, id: crypto.randomUUID() };
  pending.result ??= await request('draft', {
    context: active, content, expectedVersion: currentRecord.version, idempotencyKey: pending.id,
  });
  const mutation = pending.result;
  currentRecord = { ...currentRecord, version: mutation.version, draft: { content } };
  for (const { locale, id, input } of activeInputs) {
    input.dispatchEvent(new CustomEvent('inline:saved', { detail: content[locale].fields[id].text }));
  }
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
  const exactCopy = Object.keys(languages).every(locale => {
    const matches = (result.locales ?? []).filter(diff => diff.locale === locale);
    const proposed = matches[0]?.proposed;
    const expected = content[locale].fields;
    return matches.length === 1 && proposed && Object.keys(proposed).length === Object.keys(expected).length &&
      Object.entries(expected).every(([id, field]) => proposed[id]?.kind === field.kind && proposed[id]?.text === field.text);
  });
  reviewed = {signature, revision: result.revision, version: result.version, catalogueVersion: result.catalogueVersion,
    exactCopy: result.revision === mutation.revision && exactCopy};
  return reviewed;
}

function busy(value) {
  button.disabled = value;
  publishButton.disabled = value;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!active || button.disabled) return;
  busy(true);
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
      context: active, document: documentKey, content, expectedVersion: currentRecord.version, idempotencyKey: pending.id,
    });
    const mutation = pending.result;
    currentRecord = { ...currentRecord, version: mutation.version, draft: { content } };
    // The draft is stored, so its text is the saved point even if the preview below fails.
    // Text typed while it saved stays unsaved.
    for (const { locale, id, input } of activeInputs) input.dispatchEvent(new CustomEvent('inline:saved', { detail: content[locale].fields[id].text }));
    const result = await request('preview', { context: active, document: documentKey, revision: mutation.revision });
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
  finally { if (active) busy(false); }
});

async function openPage(document) {
  failure.hidden = true;
  preview.hidden = true;
  form.hidden = true;
  status.textContent = 'Henter sidens felter…';
  button.disabled = false;
  pending = null;
  try {
    showForm(await request('open', { document }));
  } catch (issue) {
    notify(issue);
  }
}

for (const [id, label] of pages) {
  const option = document.createElement('option');
  option.value = id;
  option.textContent = label;
  pagePicker.append(option);
}
if (!pages.some(([id]) => id === documentKey)) documentKey = 'home-page';
pagePicker.value = documentKey;
pagePicker.addEventListener('change', () => {
  setDocument(pagePicker.value);
  openPage(documentKey);
});

openPage(documentKey);
