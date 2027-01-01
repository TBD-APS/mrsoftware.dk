import { inlineField } from './inline-field.mjs';
import { corporateEditorOrigin, corporatePreviewOrigin, corporatePreviewCatalogue, corporatePreviewUrl, corporatePreviewPeer, corporatePreviewSignal, corporateDraftMessage } from '../../../cms/corporate-home-preview.mjs';
import { homepageFields, homepageModuleTitles } from '../../../cms/azure-homepage-fields.mjs';
import { applyWebsiteTranslation, translationWaitMs, websiteTranslationRequest } from './platform-cms-translation.mjs';

const byId = id => document.getElementById(id);
const form = byId('cms-draft'), fields = byId('cms-fields'), button = byId('cms-save');
const status = byId('cms-status'), failure = byId('cms-error'), contextLabel = byId('cms-site');
const preview = byId('cms-preview'), previewValues = byId('cms-preview-value');
const pagePicker = byId('cms-page');
const translateButton = byId('cms-translate');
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
let active, currentRecord, activeInputs = [], pending, reviewed, publication, publishedSignature;
let documentKey = new URL(location.href).searchParams.get('document') || 'home-page';
let openSerial = 0;
const publishPanel = byId('cms-publish-controls'), publishButton = byId('cms-publish'), publishStatus = byId('cms-publish-status');

const visual = byId('cms-visual'), visualToggle = byId('cms-visual-toggle');
const visualLang = byId('cms-visual-lang'), visualField = byId('cms-visual-field');
const hero = byId('cms-visual-hero');
const legacyVisual = [...hero.children];
let heroButtons = [...hero.querySelectorAll('[data-hero-field]')];
let selected;

const layout = byId('cms-layout'), layoutFrame = byId('cms-layout-frame');
const layoutToggle = byId('cms-layout-toggle'), layoutWidth = byId('cms-layout-width');
layoutWidth.value = matchMedia('(max-width:600px)').matches ? 'mobile' : 'desktop';
layoutFrame.dataset.width = layoutWidth.value;
let layoutOpen = false;
let layoutLocale, remoteSession, remoteTimeout, remoteUnavailable=false;
const layoutNotice = byId('cms-layout-status');
const corporateLayout = () => location.origin === corporateEditorOrigin && documentKey === 'home-page' &&
  active?.organizationId === '6d8403bf-21cb-41bd-aa31-e92a9a035235' && active?.applicationId === 'website' &&
  active?.installationId === '4b8cf329-ed78-4bbc-93ef-c678899f85a6' && active?.catalogueVersion === corporatePreviewCatalogue;
function clearRemote() {
  clearTimeout(remoteTimeout); remoteSession = undefined;
  layoutFrame.removeAttribute('src'); layoutFrame.removeAttribute('srcdoc');
  layoutFrame.setAttribute('sandbox','allow-same-origin');
}
function startRemote(locale) {
  clearRemote();
  remoteSession = {nonce:crypto.randomUUID(),locale,version:currentRecord.version ?? null,sequence:0,ready:false};
  layoutFrame.setAttribute('sandbox','allow-same-origin allow-scripts');
  layoutFrame.src = corporatePreviewUrl(locale, remoteSession.nonce);
  layoutNotice.textContent='Henter den aktuelle hjemmeside…';
  layoutNotice.hidden=false;
  armRemoteTimeout(remoteSession,15000);
}
function armRemoteTimeout(session, timeout) {
  clearTimeout(remoteTimeout);
  remoteTimeout=setTimeout(()=>{if(remoteSession===session){
    clearRemote(); layoutLocale=undefined; remoteUnavailable=true;
    layoutNotice.textContent='Den aktuelle hjemmeside svarer ikke. Viser det indbyggede layout i stedet.';
    layoutNotice.hidden=false; layoutFrame.hidden=false; hero.hidden=false; updateLayout();
  }},timeout);
}
function sendRemote() {
  if(!remoteSession?.ready || !active || !layoutOpen || visual.hidden) return;
  remoteSession.version=currentRecord.version ?? null;
  const values=Object.fromEntries(activeInputs.filter(row=>row.locale===remoteSession.locale).map(row=>[row.id,row.input.value]));
  const message=corporateDraftMessage({...remoteSession,sequence:remoteSession.sequence+1},values,
    selected?.locale===remoteSession.locale?selected.id:null);
  if(!message) {layoutNotice.textContent='Et tekstfelt skal passe til feltversionen, før preview kan vises.';layoutNotice.hidden=false;return;}
  remoteSession.sequence=message.sequence;
  layoutFrame.contentWindow?.postMessage(message,corporatePreviewOrigin);
  armRemoteTimeout(remoteSession,5000);
}
window.addEventListener('message', event=>{
  const session=remoteSession;
  if(!session || !corporateLayout() || !layoutOpen || visual.hidden || !corporatePreviewPeer(event,layoutFrame.contentWindow) ||
    !corporatePreviewSignal(event.data,session,['mr-preview-ready','mr-preview-rendered','mr-preview-select']))return;
  if(event.data.type==='mr-preview-ready'&&!session.ready){session.ready=true;session.source=event.data.source;sendRemote();return;}
  if(event.data.type==='mr-preview-rendered'){
    clearTimeout(remoteTimeout);
    layoutNotice.textContent=({
      published:'Grundlag: publiceret CMS-version. Dine ændringer er kun kladde.',
      bundled:'Grundlag: indbyggede tekster. Der er ingen publiceret CMS-version.',
      stale:'Grundlag: sidst bekræftede CMS-version. Den nyeste version kan ikke bekræftes lige nu.',
      unavailable:'Grundlag: indbyggede tekster. CMS svarer ikke lige nu.',
    })[session.source];
    layoutNotice.hidden=false;return;
  }
  if(event.data.type==='mr-preview-select' && session.ready && session.version===(currentRecord.version??null)){
    const row=activeInputs.find(row=>row.locale===session.locale && row.id===event.data.id);
    if(row)selectVisualRow(row,true);
  }
});
function updateLayout() {
  if (!layoutOpen || visual.hidden || layout.hidden) return;
  const locale = visualLang.value;
  if (corporateLayout() && !remoteUnavailable) {
    if (!remoteSession || remoteSession.locale !== locale) {
      layoutLocale=locale; layoutFrame.hidden=false; hero.hidden=true; startRemote(locale);
    } else sendRemote();
    return;
  }
  if (locale !== layoutLocale) {
    layoutLocale = locale;
    layoutFrame.srcdoc = layout.getAttribute('data-layout-' + locale);
    return;
  }
  const doc = layoutFrame.contentDocument;
  if (doc?.documentElement.lang !== locale) return;
  for (const control of doc.querySelectorAll('[data-cms-id]')) {
    const row = activeInputs.find(item => item.locale === locale && item.id === control.dataset.cmsId);
    if (!row) continue;
    control.textContent = row.input.value;
    control.setAttribute('role', 'button');
    control.tabIndex = 0;
    control.style.cursor = 'pointer';
    control.setAttribute('aria-label', row.label + ': ' + (row.input.value || 'Tom tekst'));
  }
}
function selectVisualRow(row, fromLayout = false) {
  closeVisualField();
  selected = row;
  if (fromLayout) {
    byId('cms-layout-field').append(row.field); byId('cms-layout-selection').hidden=false;
  } else {
    visualField.append(row.field);
  }
  renderVisual();
  row.input.focus();
}
layoutFrame.addEventListener('load', () => {
  if (corporateLayout() && !remoteUnavailable) return;
  const doc = layoutFrame.contentDocument;
  if (!layoutOpen || doc?.documentElement.lang !== layoutLocale) return;
  const select = event => {
    const control = event.target.closest('[data-cms-id]');
    if (!control || !layoutOpen || visual.hidden) return;
    const row = activeInputs.find(item => item.locale === layoutLocale && item.id === control.dataset.cmsId);
    if (!row) return;
    event.preventDefault();
    selectVisualRow(row, true);
  };
  doc.addEventListener('click', select);
  doc.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) select(event); });
  updateLayout();
});
function setLayoutOpen(open) {
  layoutOpen = open;
  layoutToggle.setAttribute('aria-expanded', String(open));
  layoutToggle.textContent = open ? 'Skjul sitets layout' : 'Vis i sitets layout';
  layoutFrame.hidden = !open;
  byId('cms-layout-width-label').hidden = !open;
  byId('cms-layout-hint').hidden = !open;
  if (!open) {
    layoutLocale = undefined; clearRemote(); remoteUnavailable=false;
    layoutNotice.hidden=true; hero.hidden=false;
  } else {hero.hidden=corporateLayout(); updateLayout();}
}
layoutToggle.addEventListener('click', () => { closeVisualField(); setLayoutOpen(!layoutOpen); });
layoutWidth.addEventListener('change', () => { layoutFrame.dataset.width = layoutWidth.value; });


byId('cms-layout-close').addEventListener('click',()=>{closeVisualField();renderVisual();layoutFrame.focus();});
function closeVisualField() {
  byId('cms-layout-selection').hidden=true;
  if (!selected) return;
  selected.anchor.after(selected.field);
  selected = undefined;
}

function renderVisual() {
  const locale = visualLang.value;
  hero.lang = locale;
  updateLayout();
  for (const control of heroButtons) {
    const row = activeInputs.find(item => item.locale === locale && item.id === control.dataset.heroField);
    control.textContent = row?.input.value || '–';
    control.setAttribute('aria-label', row ? row.label + ': ' + (row.input.value || 'Tom tekst') : 'Felt ikke tilgængeligt');
    control.setAttribute('aria-pressed', String(row === selected));
  }
}

hero.addEventListener('click', event => {
  const control = event.target.closest('button[data-hero-field]');
  if (!control || visual.hidden || !active) return;
  const row = activeInputs.find(item => item.locale === visualLang.value && item.id === control.dataset.heroField);
  if (!row) return;
  selectVisualRow(row);
});

function buildModularVisual(enabled) {
  byId('cms-visual-title').textContent = enabled ? 'Forsidens sektioner' : 'Forsidens top';
  hero.replaceChildren();
  if (!enabled) hero.append(...legacyVisual);
  else for (const [module, title] of Object.entries(homepageModuleTitles)) {
    const section = document.createElement('section');
    section.className = 'cms-home-module';
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    for (const spec of homepageFields.filter(field => field.module === module)) {
      const row = document.createElement('p');
      const control = document.createElement('button');
      control.type = 'button';
      control.dataset.heroField = spec.id;
      if (spec.key === 'cta') control.className = 'editorial-cta';
      row.append(control);
      section.append(row);
    }
    hero.append(section);
  }
  heroButtons = [...hero.querySelectorAll('[data-hero-field]')];
}
visualLang.addEventListener('change', () => { closeVisualField(); renderVisual(); });
visualToggle.addEventListener('click', () => {
  if (!active) return;
  closeVisualField();
  const opening = visual.hidden;
  fields.hidden = opening;
  visual.hidden = !opening;
  setLayoutOpen(opening && !layout.hidden);
  visualToggle.setAttribute('aria-expanded', String(opening));
  visualToggle.textContent = opening ? 'Vis alle felter' : 'Redigér i preview';
  if (opening) renderVisual();
});

const suggestionPanel = byId('cms-suggestion');
const suggestionModule = byId('cms-suggestion-module');
const suggestionText = byId('cms-suggestion-description');
const suggestionButton = byId('cms-suggestion-run');
const suggestionStatus = byId('cms-suggestion-status');
for (const [module, label] of Object.entries(homepageModuleTitles)) {
  const option = document.createElement('option');
  option.value = module;
  option.textContent = label;
  suggestionModule.append(option);
}
suggestionButton.addEventListener('click', async () => {
  if (!active || suggestionPanel.hidden || suggestionButton.disabled) return;
  const description = suggestionText.value.trim();
  if (!description) {
    suggestionStatus.textContent = 'Beskriv først, hvad der skal ændres.';
    suggestionText.focus();
    return;
  }
  const context = active;
  const name = documentKey;
  const expectedVersion = currentRecord.version;
  const locale = visualLang.value;
  const module = suggestionModule.value;
  const scope = (row) => row.locale === locale && homepageFields.some(field => field.id === row.id && field.module === module);
  const candidates = activeInputs.filter(scope);
  if (candidates.some(({input}) => input.value !== input.dataset.savedValue)) {
    suggestionStatus.textContent = 'Gem eller fortryd først dine ændringer i sektionen.';
    return;
  }
  const baseline = new Map(candidates.map(({input, id}) => [id, input.value]));
  suggestionButton.disabled = true;
  suggestionStatus.textContent = 'Laver forslag…';
  try {
    const result = await request('suggest', { context, document: name, expectedVersion, locale, module, description });
    if (active !== context || name !== documentKey || currentRecord.version !== expectedVersion || result.version !== expectedVersion ||
        result.locale !== locale || visual.hidden || visualLang.value !== locale || suggestionModule.value !== module ||
        candidates.some(({id, input}) => input.value !== baseline.get(id))) {
      suggestionStatus.textContent = 'Preview er ændret. Bed om et nyt forslag.';
      return;
    }
    const applied = result.changes.map(change => ({change, row: candidates.find(item => item.id === change.id)}));
    if (applied.some(({row}) => !row)) throw new Error('invalid_suggestion');
    for (const {row, change} of applied) {
      row.input.value = change.text;
      row.input.dispatchEvent(new Event('input', {bubbles: true}));
    }
    suggestionStatus.textContent = applied.length ? 'Forslaget vises i preview. Det er ikke gemt.' : 'Der kom ingen ændringer til sektionen.';
  } catch (issue) {
    if (['stale_installation', 'stale_version', 'stale_catalogue', 'sign_in_required', 'forbidden'].includes(issue.message)) notify(issue);
    suggestionStatus.textContent = 'Kunne ikke lave et forslag. Intet er ændret.';
  } finally { suggestionButton.disabled = false; }
});

const transientOpenStatuses = new Set([502, 503, 504, 520, 521, 522, 523, 524, 530]);

// A timeout covers the answer and its body, so a request that never settles still ends with timeoutCode.
async function request(operation, input, { timeout, timeoutCode = 'platform_unavailable' } = {}) {
  const limit = timeout ? new AbortController() : null;
  const timer = limit && setTimeout(() => limit.abort(), timeout);
  let response;
  let result;
  try {
    try {
      response = await fetch('/api/cms/platform/' + operation, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
        body: JSON.stringify(input), signal: limit?.signal,
      });
    } catch (issue) {
      if (limit?.signal.aborted) throw new Error(timeoutCode);
      if (operation === 'open' && issue instanceof TypeError) {
        throw Object.assign(new Error('platform_unavailable'), { retryOpen: true });
      }
      throw issue;
    }
    try { result = await response.json(); }
    catch (issue) {
      if (limit?.signal.aborted) throw new Error(timeoutCode);
      if (operation !== 'open' || !transientOpenStatuses.has(response.status)) throw issue;
    }
  } finally { clearTimeout(timer); }
  if (!response.ok) {
    const code = result?.error?.code || 'platform_unavailable';
    const starting = operation === 'open' && code === 'platform_unavailable' && transientOpenStatuses.has(response.status);
    throw Object.assign(new Error(code), { retryOpen: starting, starting });
  }
  return result;
}

function setDocument(next) {
  documentKey = next;
  const url = new URL(location.href);
  url.searchParams.set('document', next);
  history.replaceState(null, '', url);
}

function notify(error, fallback = 'Kunne ikke hente eller gemme kladden. Prøv igen om lidt.') {
  const code = error.message;
  if (['stale_installation', 'stale_version', 'stale_catalogue', 'stale_revision', 'sign_in_required', 'forbidden'].includes(code)) {
    button.disabled = true;
    translateButton.disabled = true;
    active = null;
    closeVisualField();
    setLayoutOpen(false);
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
  })[code] ?? fallback;
  failure.hidden = false;
  status.textContent = '';
}

function localeFields(record, locale) {
  const content = record.draft?.content;
  return content?.catalogueVersion === record.catalogueVersion ? (content?.[locale]?.fields ?? {}) : {};
}

function showForm(info, { keepLayout = false } = {}) {
  active = info.context;
  currentRecord = info.record;
  if (info.document) {
    setDocument(info.document);
    if ([...pagePicker.options].some(option => option.value === info.document)) pagePicker.value = info.document;
  }
  const pageName = pages.find(([id]) => id === documentKey)?.[1] || documentKey;
  contextLabel.textContent = info.domain + ' · ' + pageName + ' · Installation ' + active.installationId + ' · Feltversion ' + active.catalogueVersion.slice(0, 12);
  contextLabel.hidden = false;
  const specs = (currentRecord.fields || []).filter(field => field.kind === 'plain' && /^cms_[2-9a-hjkmnp-tv-z]{8}$/.test(field.id));
  closeVisualField();
  fields.replaceChildren();
  activeInputs = [];
  const modular = specs.length === homepageFields.length && homepageFields.every(field =>
    specs.some(spec => spec.id === field.id && spec.maxLength === field.maxLength));
  layout.hidden = !modular || documentKey !== 'home-page' || !info.canEdit || layout.dataset.layoutPreview !== 'bundled';
  if (!keepLayout || layout.hidden) setLayoutOpen(false);
  buildModularVisual(modular);
  suggestionPanel.hidden = !modular || !info.canSuggest;
  publishPanel.hidden = !modular || !info.canPublish;
  translateButton.hidden = !info.canEdit || !specs.length;
  if (!info.canEdit || !specs.length) {
    status.textContent = info.canEdit ? 'Der er endnu ingen tekstfelter for denne side i denne version.' : 'Du har kun læseadgang til denne installation.';
    form.hidden = true;
    preview.hidden = true;
    visualToggle.hidden = true;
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
  if (corporateLayout() && !layout.hidden && !keepLayout) {
    visual.hidden=false; fields.hidden=true; visualToggle.setAttribute('aria-expanded','true');
    visualToggle.textContent='Vis alle felter'; setLayoutOpen(true);
  }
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
    context: active, document: documentKey, content, expectedVersion: currentRecord.version, idempotencyKey: pending.id,
  });
  const mutation = pending.result;
  currentRecord = { ...currentRecord, version: mutation.version, draft: { content } };
  if (!visual.hidden) renderVisual();
  // The draft is stored, so its text is the saved point even if the preview below fails.
  // Text typed while it saved stays unsaved.
  for (const { locale, id, input } of activeInputs) {
    input.dispatchEvent(new CustomEvent('inline:saved', { detail: content[locale].fields[id].text }));
  }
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
  translateButton.disabled = value;
}

const translationMessages = {
  unknown_operation: 'Oversættelse er ikke slået til endnu.',
  translation_timeout: 'Oversættelsen tog for lang tid. Prøv igen.',
  translation_unavailable: 'Oversættelsen svarer ikke lige nu. Prøv igen om lidt.',
};

translateButton.addEventListener('click', async () => {
  if (!active || translateButton.hidden || translateButton.disabled || button.disabled || suggestionButton.disabled) return;
  failure.hidden = true;
  const rows = () => activeInputs.map(({ locale, id, input }) => ({ locale, id, value: input.value }));
  const asked = websiteTranslationRequest(rows());
  if (!asked.ids.length) {
    notify(new Error('empty_danish'), 'Skriv den danske tekst først.');
    return;
  }
  const context = active;
  const name = documentKey;
  const inputs = activeInputs;
  busy(true);
  suggestionButton.disabled = true;
  pagePicker.disabled = true;
  form.setAttribute('aria-busy', 'true');
  // The text and the page stay as they were asked for until the answer is in.
  for (const { input } of inputs) input.disabled = true;
  status.textContent = 'Oversætter til engelsk… Første gang kan det tage op til et minut.';
  status.scrollIntoView({ block: 'nearest' });
  try {
    const answer = await request('translate', { context, document: name, ...asked.body },
      { timeout: translationWaitMs, timeoutCode: 'translation_timeout' });
    // Another page or a reloaded editor has its own fields; this answer is not for them.
    if (active !== context || name !== documentKey || activeInputs !== inputs) return;
    const english = applyWebsiteTranslation(asked, rows(), answer);
    if (!english) throw new Error('translation_unavailable');
    const tooLong = [];
    for (const row of inputs) {
      if (row.locale !== 'en' || !english.has(row.id)) continue;
      row.input.value = english.get(row.id);
      // The changed field shows Annullér and Gem, so the person saves the draft as usual.
      row.input.dispatchEvent(new Event('input', { bubbles: true }));
      if (row.input.maxLength > 0 && row.input.value.length > row.input.maxLength) tooLong.push(row.label);
    }
    closeVisualField();
    visualLang.value = 'en';
    renderVisual();
    status.textContent = tooLong.length
      ? 'Oversat, men den engelske tekst i “' + tooLong[0] + '” er længere end feltet tillader. Gør den kortere, før du gemmer.'
      : 'Oversat. Læs den engelske tekst igennem, og gem kladden.';
    status.scrollIntoView({ block: 'nearest' });
  } catch (issue) {
    if (active === context && name === documentKey)
      notify(issue, translationMessages[issue.message] ?? translationMessages.translation_unavailable);
  } finally {
    for (const { input } of inputs) input.disabled = false;
    form.removeAttribute('aria-busy');
    suggestionButton.disabled = false;
    pagePicker.disabled = false;
    if (active) busy(false);
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!active || button.disabled) return;
  busy(true);
  failure.hidden = true;
  status.textContent = 'Gemmer kladden…';
  try {
    await saveAndPreview(snapshotDraft());
    suggestionStatus.textContent = '';
    status.textContent = 'Kladden er gemt. Intet er udgivet.';
  } catch (issue) { notify(issue); }
  finally { if (active) busy(false); }
});

publishButton.addEventListener('click', async () => {
  if (!active || publishPanel.hidden || visual.hidden || button.disabled || suggestionButton.disabled) return;
  const content = snapshotDraft();
  const signature = JSON.stringify(content);
  if (signature === publishedSignature) {
    publishStatus.textContent = 'Denne tekst er allerede udgivet i CMS.';
    return;
  }
  if (!window.confirm('Udgiv alle viste tekstfelter offentligt på dansk og engelsk? Det erstatter de redigerbare tekster på forsiden, også felter du ikke selv har ændret. Bekræft, at du har sammenlignet begge sprog med den aktuelle offentlige side.')) return;
  const context = active;
  const name = documentKey;
  busy(true);
  failure.hidden = true;
  publishStatus.textContent = 'Udgiver den viste version…';
  try {
    const exact = reviewed?.signature === signature && reviewed.version === currentRecord.version
      ? reviewed : await saveAndPreview(content);
    if (active !== context || name !== documentKey || JSON.stringify(snapshotDraft()) !== signature ||
        exact.catalogueVersion !== context.catalogueVersion || exact.version !== currentRecord.version || !exact.exactCopy) {
      publishStatus.textContent = 'Kladden ændrede sig. Tjek preview og prøv igen. Intet er udgivet.';
      return;
    }
    if (publication?.revision !== exact.revision || publication?.version !== exact.version) {
      publication = {revision: exact.revision, version: exact.version, key: crypto.randomUUID()};
    }
    const result = await request('publish-preview', {
      context, document: name, revision: exact.revision, expectedVersion: exact.version, idempotencyKey: publication.key, confirmed: true,
    });
    currentRecord = {...currentRecord, version: result.version};
    if (!visual.hidden) renderVisual();
    publishedSignature = signature;
    status.textContent = '';
    publishStatus.textContent = 'CMS har udgivet. Tjekker den offentlige forside…';
    for (let attempt = 0; attempt < 6; attempt++) {
      const confirmation = await request('publish-status', {context, document: name, revision: result.revision});
      if (confirmation.revision === result.revision && confirmation.live === true) {
        publishStatus.textContent = 'Udgivet og verificeret på mrsoftware.dk på begge sprog.';
        return;
      }
      if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 1800));
    }
    publishStatus.textContent = 'Udgivet i CMS. Forsiden er ikke bekræftet endnu.';
  } catch (issue) {
    notify(issue);
    publishStatus.textContent = currentRecord.version !== reviewed?.version && publication
      ? 'CMS har svaret, men vi kunne ikke bekræfte den offentlige forside.'
      : 'Udgivelsen er ikke bekræftet. Genindlæs og tjek den nyeste kladde.';
  } finally { if (active) busy(false); }
});

// Keep the private preview in sync with a confirmed MCP draft. Never replace local unsaved edits.
let refreshingPreview = false;
function cleanPreview() {
  return active && !visual.hidden && !document.hidden && !button.disabled && !suggestionButton.disabled &&
    !pending && !activeInputs.some(({input}) => input.value !== input.dataset.savedValue);
}
async function refreshPreview() {
  const checkSession = corporateLayout() && layoutOpen && !visual.hidden && !document.hidden && !button.disabled && !suggestionButton.disabled;
  if ((!cleanPreview() && !checkSession) || refreshingPreview) return;
  const before = currentRecord.version;
  const context = active;
  const name = documentKey;
  const serial = openSerial;
  refreshingPreview = true;
  try {
    const next = await request('open', { document: name });
    if (serial !== openSerial || name !== documentKey || active !== context || currentRecord.version !== before) return;
    if ((next.document && next.document !== name) || next.context.catalogueVersion !== context.catalogueVersion ||
        next.context.organizationId !== context.organizationId ||
        next.context.applicationId !== context.applicationId ||
        next.context.installationId !== context.installationId) throw new Error('stale_catalogue');
    if (!next.canEdit) throw new Error('forbidden');
    if (next.record.version !== before && !cleanPreview()) {
      if(checkSession) throw new Error('stale_version');
      return;
    }
    if (next.record.version !== before && cleanPreview()) {
      publishedSignature = undefined;
      showForm(next, { keepLayout: true });
      status.textContent = 'Preview viser den nyeste gemte kladde. Intet er udgivet.';
    }
  } catch (issue) {
    if (serial === openSerial && active === context && ['stale_installation', 'stale_version', 'stale_catalogue', 'sign_in_required', 'forbidden'].includes(issue.message)) notify(issue);
  } finally { refreshingPreview = false; }
}
window.setInterval(refreshPreview, 6000);
document.addEventListener('visibilitychange', refreshPreview);

// Platform CMS stops when nobody edits and answers again after about half a minute. Until then the
// origin answers 503 after its own six seconds, so the editor starts new tries for up to 90 seconds.
// A failed connection, which is also how a blocked redirect ends, gets one quick retry only.
const openWaitMs = 90_000;
const openPauses = [400, 1000, 2000, 3000, 5000];
const main = byId('main');

async function openPage(name) {
  const serial = ++openSerial;
  main.setAttribute('aria-busy', 'true');
  failure.hidden = true;
  preview.hidden = true;
  form.hidden = true;
  closeVisualField();
  setLayoutOpen(false);
  visual.hidden = true;
  fields.hidden = false;
  visualToggle.setAttribute('aria-expanded', 'false');
  visualToggle.textContent = 'Redigér i preview';
  status.textContent = 'Henter sidens felter…';
  button.disabled = false;
  translateButton.disabled = false;
  pending = null;
  reviewed = undefined;
  publication = undefined;
  publishedSignature = undefined;
  const started = Date.now();
  try {
    let info;
    for (let attempt = 0; !info; attempt += 1) {
      try {
        info = await request('open', { document: name });
      } catch (issue) {
        const pause = openPauses[Math.min(attempt, openPauses.length - 1)];
        const waiting = issue.starting && Date.now() - started + pause < openWaitMs;
        if (!issue.retryOpen || serial !== openSerial || !(waiting || attempt === 0)) throw issue;
        // Opening only reads the draft. Never replay a save, publication, or an older selection.
        if (issue.starting) status.textContent = 'Editoren starter op. Det tager som regel under et minut.';
        await new Promise(resolve => setTimeout(resolve, pause));
        if (serial !== openSerial) return;
      }
    }
    if (serial !== openSerial) return;
    showForm(info);
  } catch (issue) {
    if (serial !== openSerial) return;
    notify(issue, 'Kunne ikke hente kladden. Genindlæs siden for at prøve igen.');
  } finally {
    if (serial === openSerial) main.setAttribute('aria-busy', 'false');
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
pagePicker.closest('.cms-page-picker').hidden = false;
pagePicker.addEventListener('change', () => {
  setDocument(pagePicker.value);
  openPage(documentKey);
});

openPage(documentKey);
