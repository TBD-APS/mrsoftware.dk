import { apiJson, ApiError } from './api.mjs';
import { prepareEditorialAction } from './editorial-publication.mjs';

const root = document.querySelector('[data-editorial]');
const scope = JSON.parse(root.dataset.scope);
const byId = name => document.getElementById('preview-' + name);
const frame = byId('frame');
const entry = byId('entry');
const locale = byId('locale');
const status = byId('status');
const publish = byId('publish');
const dialog = byId('dialog');
const error = byId('error');
const confirm = byId('confirm');
const cancel = byId('cancel');
const publicationError = byId('publish-error');

const entryFromUrl = new URL(location.href).searchParams.get('entry');
if (Array.from(entry.options).some(option => option.value === entryFromUrl)) entry.value = entryFromUrl;
let selection = { entry: entry.value, locale: locale.value };
let loadingFrame;
let reviewed;
let intent;
let reading = false;
let publishing = false;

publish.hidden = root.dataset.canPublish !== 'true';
const call = (entry, action, args = {}) => apiJson('/api/cms/v1/' + action, {
  method: 'POST', body: { document: { scope, entry }, ...args },
});

function showError(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

function updatePublishButton() {
  const record = reviewed?.record;
  const draft = record?.draft;
  publish.disabled = publishing || !draft?.content.da || !draft.content.en || draft.info.id === record.publishedRevision;
}

function openFrame(target, record) {
  const previous = loadingFrame;
  const version = record.version ?? '';
  if (previous?.target === target && previous.version === version) return;
  const scrollY = previous?.target.entry === target.entry ? frame.contentWindow?.scrollY : null;
  loadingFrame = { target, record, version, scrollY };
  reviewed = undefined;
  updatePublishButton();
  status.textContent = 'Henter forhåndsvisning…';
  const path = new URL(root.dataset.framePath, location.origin);
  path.search = new URLSearchParams({ ...target, version });
  frame.hidden = false;
  frame.src = path.href;
}

async function refresh() {
  if (document.hidden || reading || publishing || dialog.open) return;
  const target = selection;
  reading = true;
  try {
    const record = await call(target.entry, 'read');
    if (target === selection) openFrame(target, record);
  } catch (failure) {
    if (target !== selection) return;
    reviewed = undefined;
    loadingFrame = undefined;
    updatePublishButton();
    status.textContent = '';
    showError(error, [401, 403].includes(failure.status) ? 'Log ind igen for at se kladden.' : 'Forhåndsvisningen kunne ikke opdateres. Vi prøver igen.');
  } finally {
    reading = false;
  }
}

frame.addEventListener('load', () => {
  const current = loadingFrame;
  if (!current || current.target !== selection) return;
  const doc = frame.contentDocument;
  const markers = doc?.documentElement.dataset;
  const revision = current.record.draft?.info.id ?? '';
  if (markers?.previewVersion !== current.version || markers.previewRevision !== revision ||
      markers.previewEntry !== selection.entry || markers.previewLocale !== selection.locale) {
    loadingFrame = undefined;
    status.textContent = '';
    showError(error, 'Forhåndsvisningen kunne ikke hentes. Vi prøver igen.');
    return;
  }
  doc.addEventListener('click', event => {
    if (event.target.closest?.('a')) event.preventDefault();
  });
  if (typeof current.scrollY === 'number') frame.contentWindow.scrollTo(0, current.scrollY);
  else if (selection.entry === 'workslip-case') doc.getElementById('results')?.scrollIntoView();
  reviewed = current;
  showError(error);
  const draft = current.record.draft;
  const unpublished = draft && draft.info.id !== current.record.publishedRevision;
  status.textContent = unpublished
    ? draft.content.da && draft.content.en ? 'Kladde' : 'Kladde · ét sprog mangler'
    : 'Udgivet version';
  updatePublishButton();
});

function changeSelection() {
  selection = { entry: entry.value, locale: locale.value };
  reviewed = undefined;
  updatePublishButton();
  refresh();
}
entry.addEventListener('change', changeSelection);
locale.addEventListener('change', changeSelection);

publish.addEventListener('click', () => {
  if (publish.disabled) return;
  const { record, target } = reviewed;
  const revision = record.draft.info.id;
  intent = {
    entry: target.entry, revision, version: record.version,
    action: record.approvedRevision === revision ? 'publish' : 'approve',
  };
  byId('confirmation').replaceChildren(...['da', 'en'].map(language => {
    const paragraph = document.createElement('p');
    paragraph.lang = language;
    paragraph.textContent = record.draft.content[language].heading;
    return paragraph;
  }));
  showError(publicationError);
  dialog.showModal();
});

async function commitStep() {
  const execute = (action, args) => call(intent.entry, action, args);
  intent.body ??= (await prepareEditorialAction(execute, intent.action, {
    revision: intent.revision, expectedVersion: intent.version,
  })).body;
  const result = await execute(intent.action, intent.body);
  if (result.revision !== intent.revision || typeof result.version !== 'string') throw new ApiError('', 409, 'stale_version');
  return result;
}

confirm.addEventListener('click', async () => {
  if (!intent || publishing) return;
  publishing = confirm.disabled = cancel.disabled = true;
  updatePublishButton();
  showError(publicationError);
  try {
    // The operator confirms the displayed draft once. Both audited transitions
    // keep the same revision and the next step uses the returned document version.
    if (intent.action === 'approve') {
      const approval = await commitStep();
      Object.assign(intent, { action: 'publish', version: approval.version, body: undefined });
    }
    await commitStep();
    reviewed = undefined;
    dialog.close();
    status.textContent = 'Kladden er udgivet.';
  } catch (failure) {
    if (!failure.status || failure.status >= 500) {
      // Reuse the exact request after a lost response to an already committed write.
      showError(publicationError, 'Udgivelsen kunne ikke bekræftes. Prøv igen.');
    } else {
      reviewed = undefined;
      dialog.close();
      showError(error, failure.status === 409 ? 'Kladden har ændret sig. Gennemgå den nye forhåndsvisning.' : 'Kladden kunne ikke udgives.');
    }
  } finally {
    publishing = confirm.disabled = cancel.disabled = false;
    updatePublishButton();
    if (!dialog.open) refresh();
  }
});
cancel.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (publishing) event.preventDefault(); });
dialog.addEventListener('close', () => { intent = undefined; });
document.addEventListener('visibilitychange', refresh);
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
setInterval(refresh, 2_500);
refresh();
