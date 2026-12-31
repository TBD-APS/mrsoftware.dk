import { apiJson, ApiError, sessionFetch } from './api.mjs';
import { prepareEditorialAction } from './editorial-publication.mjs';
import { mountInlineEditor, readInlineContent, uploadInlineMedia } from './editorial-inline.mjs';
import { richTextDialog } from './editorial-rich-text.mjs';
import { mountChangeBriefs } from './editorial-change-briefs.mjs';
import { blockChanges, isWithdrawnDraft, mountEarlierVersions } from './editorial-history.mjs';
import { cmsSnapshotPages, sectionTitles } from '../../../cms/editorial-config.mjs';
import { applyEditorialTranslations, editorialTranslationPlan } from '../../../vendor/boney/cms-v1/translation.js';

const root = document.querySelector('[data-editorial]');
const scope = JSON.parse(root.dataset.scope);
const byId = name => document.getElementById('preview-' + name);
const frame = byId('frame');
const entry = byId('entry');
const locale = byId('locale');
const status = byId('status');
const publish = byId('publish');
const earlier = byId('history');
const historyDialog = byId('history-dialog');
const dialog = byId('dialog');
const error = byId('error');
const confirm = byId('confirm');
const cancel = byId('cancel');
const publicationError = byId('publish-error');
const edit = byId('edit');
const richButton = byId('rich-text');
const save = byId('save');
const translate = byId('translate');
const discard = byId('discard');
const editActions = byId('edit-actions');
const editNote = byId('edit-note');
const languageDraftOptions = byId('language-drafts');
const languageSettings = byId('languages');
const languageSelection = byId('language-selection');
const languageSearch = byId('language-search');
const languageTargets = byId('language-targets');
const languageProgress = byId('translation-progress');
const canEdit = root.dataset.canEdit === 'true';
const canUpload = root.dataset.canUpload === 'true';
const canPublish = root.dataset.canPublish === 'true';
const canTranslate = root.dataset.canTranslate === 'true';
const canQueueTranslation = root.dataset.canQueueTranslation === 'true';

const entryFromUrl = new URL(location.href).searchParams.get('entry');
if (Array.from(entry.options).some(option => option.value === entryFromUrl)) entry.value = entryFromUrl;
// The language overview links to a finished translation draft of one entry.
const draftFromUrl = new URL(location.href).searchParams.get('draft');
let draftToOpen = draftFromUrl && entry.value === entryFromUrl ? 'draft:' + draftFromUrl : undefined;
let selection = { entry: entry.value, locale: locale.value };
let loadingFrame;
let reviewed;
let intent;
let readingTarget;
let publishing = false;
let opening = false;
let editor;
let activeRich;
let activeSection;

const call = (entry, action, args = {}) => apiJson('/api/cms/v1/' + action, {
  method: 'POST', body: { document: { scope, entry }, ...args },
  ...(action === 'translate' && { timeoutMs: 30_000 }),
});
const openRichText = richTextDialog(document.querySelector('#cms-rich-dialog'));
const briefDialog = document.querySelector('#cms-brief-dialog');
const previewPage = () => cmsSnapshotPages.find(page => page.entries.includes(selection.entry));
const showChangeBriefs = mountChangeBriefs((action, body) => apiJson('/api/cms/v1/' + action, { method: 'POST', body }), () => {
  const page = previewPage();
  if (!page) return null;
  const titles = sectionTitles[page.id];
  const section = activeSection ?? ({ 'home-hero': 'hero', 'workslip-case': 'results' }[selection.entry] ?? null);
  return { page: page.id, pageTitle: page.title, section, sectionTitle: titles[section],
    sections: Object.entries(titles).map(([id, title]) => ({ id, title })) };
});
showChangeBriefs(canEdit);

function selectField(node, open) {
  const page = previewPage();
  const sections = page ? sectionTitles[page.id] : {};
  activeSection = null;
  for (let section = node; section; section = section.parentElement) {
    if (Object.hasOwn(sections, section.id)) { activeSection = section.id; break; }
  }
  activeRich = open;
  updateControls();
}

richButton.addEventListener('click', () => activeRich?.());

function showError(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

function updateControls() {
  const record = reviewed?.record;
  const draft = record?.draft;
  publish.hidden = !canPublish || Boolean(editor) || Boolean(selection.translation);
  publish.disabled = publishing || opening || !draft?.content.da || !draft.content.en || draft.info.id === record.publishedRevision ||
    isWithdrawnDraft(record);
  earlier.hidden = publish.hidden;
  earlier.disabled = publishing || opening || !record?.publishedRevision;
  edit.hidden = !canEdit || Boolean(editor) || Boolean(selection.translation);
  edit.disabled = !reviewed || publishing || opening;
  editActions.hidden = editNote.hidden = !editor;
  entry.disabled = Boolean(editor) || opening;
  locale.disabled = Boolean(editor?.busy) || opening;
  languageDraftOptions.disabled = Boolean(editor);
  frame.inert = !reviewed || Boolean(editor?.busy);
  save.disabled = !reviewed || !editor?.dirty || Boolean(editor.busy);
  richButton.disabled = !editor || Boolean(editor.busy) || !activeRich;
  const selectedTargets = Boolean(editor?.targets.length);
  const readyToTranslate = canTranslate && !selectedTargets && editorialPlan();
  translate.hidden = !canTranslate || !editor || selectedTargets;
  translate.disabled = !readyToTranslate || save.disabled;
  save.classList.toggle('primary', !readyToTranslate);
  save.classList.toggle('secondary', Boolean(readyToTranslate));
  discard.disabled = Boolean(editor?.busy);
  languageSettings.hidden = !editor?.record.translationDrafts;
  for (const input of languageSettings.querySelectorAll('button, input')) input.disabled = Boolean(editor?.busy);
}

function frameUrl(target, version) {
  const path = new URL(root.dataset.framePath, location.origin);
  path.search = new URLSearchParams({ entry: target.entry, locale: target.locale, version,
    ...(target.translation && { translation: '1' }) });
  return path.href;
}

function renderLanguageDrafts(record) {
  const value = locale.value;
  const { targets = [], selected = [], drafts = [] } = record.translationDrafts ?? {};
  const statuses = new Map(drafts.map(draft => [draft.locale, draft.status]));
  const ready = targets.filter(target => statuses.get(target.locale) === 'ready');
  if ([...languageDraftOptions.children].map(option => option.value).join() !== ready.map(target => 'draft:' + target.locale).join()) {
    languageDraftOptions.replaceChildren(...ready.map(target => new Option(target.label, 'draft:' + target.locale)));
  }
  languageDraftOptions.hidden = !ready.length;
  if (draftToOpen && entry.value === entryFromUrl && [...languageDraftOptions.children].some(option => option.value === draftToOpen)) {
    locale.value = draftToOpen;
    selection = { entry: entry.value, locale: draftToOpen.slice(6), translation: true };
  } else if ([...locale.options].some(option => option.value === value)) locale.value = value;
  else {
    locale.value = 'da';
    selection = { entry: entry.value, locale: 'da' };
  }
  draftToOpen = undefined;
  const pending = drafts.filter(draft => draft.status === 'pending').length;
  const failed = drafts.filter(draft => draft.status === 'failed').length;
  languageProgress.hidden = !selected.length;
  const text = `${selected.length} valgte sprog · ${ready.length} kladder klar` +
    (pending ? ` · ${pending} under oversættelse` : '') + (failed ? ` · ${failed} mislykkedes` : '');
  if (languageProgress.textContent !== text) languageProgress.textContent = text;
}

function renderLanguageSelection() {
  const targets = editor.record.translationDrafts?.targets ?? [];
  const selected = new Set(editor.targets);
  const search = languageSearch.value.trim().toLocaleLowerCase('da');
  languageSelection.textContent = `Sprog til denne side · ${selected.size} valgt`;
  languageTargets.replaceChildren(...targets.filter(target => target.label.toLocaleLowerCase('da').includes(search)).map(target => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = target.locale;
    input.checked = selected.has(target.locale);
    label.append(input, target.label);
    return label;
  }));
}

languageSearch.addEventListener('input', () => { if (editor) renderLanguageSelection(); });
languageTargets.addEventListener('change', event => {
  if (!editor || editor.busy || event.target.type !== 'checkbox') return;
  const targets = new Set(editor.targets);
  if (event.target.checked) targets.add(event.target.value);
  else targets.delete(event.target.value);
  editor.targets = [...targets].sort();
  languageSelection.textContent = `Sprog til denne side · ${targets.size} valgt`;
  editChanged();
});
for (const [button, all] of [['language-all', true], ['language-none', false]]) {
  byId(button).addEventListener('click', () => {
    if (!editor || editor.busy) return;
    editor.targets = all ? editor.record.translationDrafts.targets.map(target => target.locale).sort() : [];
    renderLanguageSelection();
    editChanged();
  });
}

function openFrame(target, record) {
  const previous = loadingFrame;
  const version = record.version ?? '';
  if (previous?.target === target && previous.version === version) return;
  const scrollY = previous?.target.entry === target.entry ? frame.contentWindow?.scrollY : null;
  loadingFrame = { target, record, version, scrollY };
  reviewed = undefined;
  updateControls();
  status.textContent = 'Henter forhåndsvisning…';
  frame.hidden = false;
  frame.src = frameUrl(target, version);
}

async function refresh() {
  if (document.hidden || readingTarget === selection || publishing || dialog.open || historyDialog.open || briefDialog.open || editor || opening) return;
  const target = selection;
  readingTarget = target;
  try {
    const record = await call(target.entry, 'read');
    if (target === selection && !editor && !opening) {
      renderLanguageDrafts(record);
      openFrame(selection, record);
    }
  } catch (failure) {
    if (target !== selection || editor || opening) return;
    reviewed = undefined;
    loadingFrame = undefined;
    updateControls();
    status.textContent = '';
    showError(error, [401, 403].includes(failure.status) ? 'Log ind igen for at se kladden.' : 'Forhåndsvisningen kunne ikke opdateres. Vi prøver igen.');
  } finally {
    if (readingTarget === target) readingTarget = undefined;
  }
}

frame.addEventListener('load', () => {
  const current = loadingFrame;
  if (!current || current.target !== selection) return;
  const doc = frame.contentDocument;
  const markers = doc?.documentElement.dataset;
  const revision = current.record.draft?.info.id ?? '';
  if (markers?.previewVersion !== current.version || markers.previewRevision !== revision ||
      markers.previewEntry !== selection.entry || markers.previewLocale !== selection.locale ||
      (markers.previewTranslation === 'true') !== Boolean(selection.translation)) {
    loadingFrame = undefined;
    status.textContent = '';
    showError(error, 'Forhåndsvisningen kunne ikke hentes. Vi prøver igen.');
    return;
  }
  doc.addEventListener('click', event => {
    if (event.target.closest?.('a')) event.preventDefault();
    if (!editor) selectField(event.target);
  });
  if (typeof current.scrollY === 'number') frame.contentWindow.scrollTo(0, current.scrollY);
  else if (selection.entry === 'workslip-case') doc.getElementById('results')?.scrollIntoView();
  reviewed = current;
  showError(error);
  if (editor) { mountEditing(); return; }
  const draft = current.record.draft;
  const unpublished = draft && draft.info.id !== current.record.publishedRevision;
  status.textContent = selection.translation ? 'Oversættelseskladde' : unpublished
    ? isWithdrawnDraft(current.record) ? 'Taget af siden' : draft.content.da && draft.content.en ? 'Kladde' : 'Kladde · ét sprog mangler'
    : 'Udgivet version';
  updateControls();
});

function changeSelection() {
  const translation = locale.value.startsWith('draft:');
  selection = { entry: entry.value, locale: translation ? locale.value.slice(6) : locale.value,
    ...(translation && { translation: true }) };
  reviewed = undefined;
  activeRich = activeSection = undefined;
  updateControls();
  if (editor) openFrame(selection, editor.record);
  else refresh();
}
entry.addEventListener('change', changeSelection);
locale.addEventListener('change', changeSelection);

function editChanged() {
  editor.dirty = JSON.stringify([editor.content, editor.media, editor.targets, editor.formatting]) !== editor.original;
  status.textContent = editor.dirty ? 'Ændringer' : 'Redigering';
  updateControls();
}

function editorialPlan() {
  return editor && editorialTranslationPlan(editor.content, editor.originalContent, editor.record.page?.fields);
}

function mountEditing() {
  activeRich = undefined;
  mountInlineEditor(frame.contentDocument, selection.entry, selection.locale, editor, {
    canUpload, changed: editChanged, selectField, save: saveDraft,
    openRich(options) { if (editor && !editor.busy) openRichText(options); },
    async upload(kind, file) {
      editor.busy = true;
      updateControls();
      showError(error);
      status.textContent = 'Uploader…';
      try { return await uploadInlineMedia(selection.entry, kind, file); }
      catch (failure) {
        const message = failure.code === 'media_too_large' ? 'Filen er for stor. Vælg et billede på op til 10 MB eller en video på op til 64 MB.'
          : failure.code === 'media_unsupported' ? 'Vælg et JPG-, PNG- eller WebP-billede eller en MP4-video.'
            : 'Filen kunne ikke uploades. Prøv igen.';
        showError(error, message);
      } finally { editor.busy = false; editChanged(); }
    },
  });
  editChanged();
}

edit.addEventListener('click', async () => {
  if (!reviewed || opening || publishing || selection.translation) return;
  opening = true;
  const { record, target, version } = reviewed;
  showError(error);
  updateControls();
  try {
    const other = target.locale === 'da' ? 'en' : 'da';
    const content = structuredClone(record.draft?.content ?? {});
    content[target.locale] ??= readInlineContent(frame.contentDocument, target.entry, record.page);
    if (!content[other]) {
      const response = await sessionFetch(frameUrl({ entry: target.entry, locale: other }, version), {
        credentials: 'same-origin', signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new ApiError('', response.status);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const { previewVersion, previewEntry, previewLocale } = doc.documentElement.dataset;
      if (previewVersion !== version || previewEntry !== target.entry || previewLocale !== other) throw new ApiError('', 409);
      content[other] = readInlineContent(doc, target.entry, record.page);
    }
    if (record.page) {
      for (const language of ['da', 'en']) {
        const known = new Set(record.page.fields[language].map(field => field.id));
        content[language].fields = content[language].fields.filter(field => known.has(field.id));
      }
    }
    const media = structuredClone(record.draft?.media ?? {});
    const targets = [...(record.translationDrafts?.selected ?? [])].sort();
    const published = !record.draft && record.publishedRevision ? await call(target.entry, 'preview', { revision: record.publishedRevision }) : null;
    if (published && published.version !== record.version) throw new ApiError('', 409);
    const formatting = { da: {}, en: {}, ...structuredClone(record.draft?.formatting ?? published?.formatting ?? {}) };
    editor = { record, content, media, originalContent: structuredClone(content),
      formatting, originalFormatting: JSON.stringify(formatting),
      originalMedia: structuredClone(media), original: JSON.stringify([content, media, targets, formatting]),
      originalTargets: JSON.stringify(targets), targets, busy: false };
    languageSettings.open = false;
    languageSearch.value = '';
    renderLanguageSelection();
    mountEditing();
  } catch { showError(error, 'Redigeringen kunne ikke åbnes. Hent previewet igen.'); }
  finally { opening = false; updateControls(); }
});

discard.addEventListener('click', () => {
  if (!editor || editor.busy) return;
  editor = undefined;
  activeRich = undefined;
  loadingFrame = undefined;
  reviewed = undefined;
  updateControls();
  refresh();
});

async function queueTranslation(args) {
  const payload = JSON.stringify([selection.entry, args]);
  if (!editor.translationJob || editor.translationPayload !== payload) {
    editor.translationPayload = payload;
    editor.translationJob = crypto.randomUUID();
  }
  const jobId = editor.translationJob;
  let result = await call(selection.entry, 'translation-start', { ...args, jobId });
  const deadline = Date.now() + 75_000;
  while (result.status !== 'ready' && result.status !== 'failed' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 3_000));
    result = await apiJson('/api/cms/v1/translation-collect', { method: 'POST', body: { jobId }, timeoutMs: 16_000 });
  }
  if (result.status === 'failed') editor.translationJob = undefined;
  if (result.status !== 'ready') throw new ApiError('', 503, result.error ?? 'translation_unavailable');
  return result;
}

async function saveDraft(plan) {
  if (save.disabled) return;
  const { record, content, media, originalMedia } = editor;
  const changes = Object.fromEntries(Object.entries(media).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(originalMedia[name])));
  editor.busy = true;
  updateControls();
  let translating = Boolean(plan);
  status.textContent = translating ? 'Oversætter…' : 'Gemmer kladde…';
  showError(error);
  try {
    if (plan) {
      const { sourceLocale, targetLocale, fields } = plan;
      const args = { expectedVersion: record.version, sourceLocale, fields };
      const proposed = canQueueTranslation ? await queueTranslation(args) : await call(selection.entry, 'translate', args);
      if (proposed.version !== record.version || proposed.locale !== targetLocale ||
          proposed.fields?.length !== fields.length || !proposed.fields.every(({ id }, index) => id === fields[index].id)) {
        throw new ApiError('', 503, 'translation_unavailable');
      }
      applyEditorialTranslations(content[targetLocale], proposed.fields, record.page?.fields[targetLocale]);
      for (const { id } of proposed.fields) delete editor.formatting[targetLocale][id];
      translating = false;
      status.textContent = 'Gemmer kladde…';
    }
    const translationLocales = JSON.stringify(editor.targets) !== editor.originalTargets ? editor.targets : undefined;
    const formatting = JSON.stringify(editor.formatting) === editor.originalFormatting ? undefined : editor.formatting;
    const payload = JSON.stringify({ content, changes, translationLocales, formatting });
    if (payload !== editor.savePayload) {
      editor.savePayload = payload;
      editor.idempotencyKey = crypto.randomUUID();
    }
    await call(selection.entry, 'draft', { expectedVersion: record.version, content, idempotencyKey: editor.idempotencyKey,
      ...(Object.keys(changes).length && { media: changes }), ...(translationLocales && { translationLocales }), ...(formatting && { formatting }) });
    editor = undefined;
    if (plan) locale.value = plan.targetLocale;
    // A poll started before editing must neither block nor replace the saved preview.
    changeSelection();
    return true;
  } catch (failure) {
    editor.busy = false;
    editChanged();
    const message = failure.status === 409 ? 'En nyere kladde er gemt. Dine ændringer vises stadig her.'
      : failure.code === 'invalid_translation' ? 'Oversættelsen passer ikke i feltet. Du kan rette teksten og gemme kladden.'
      : translating ? 'Oversættelsen kunne ikke gennemføres. Du kan stadig gemme kladden.'
      : failure.code === 'invalid_content' ? 'Kontrollér de markerede tekster, og prøv igen.' : 'Kladden kunne ikke gemmes. Prøv igen.';
    showError(error, message);
  }
}

save.addEventListener('click', () => saveDraft());
translate.addEventListener('click', () => { if (!translate.disabled) saveDraft(editorialPlan()); });

const differentFormatting = (preview, locale, id) => JSON.stringify(preview.publishedFormatting?.[locale]?.[id] ?? []) !==
  JSON.stringify(preview.formatting?.[locale]?.[id] ?? []);

function publicationChanges(page, preview) {
  const changes = preview.locales.flatMap(({ locale, published, proposed }) => {
    const fields = block => new Map(block?.fields.map(({ id, text }) => [id, text]));
    const before = fields(published);
    const after = fields(proposed);
    return page.fields[locale].flatMap(({ id, text }) => {
      const oldText = before.get(id) ?? text;
      const newText = after.get(id) ?? text;
      const formatted = differentFormatting(preview, locale, id);
      if (oldText === newText && !formatted) return [];
      const item = document.createElement('li');
      item.lang = locale;
      item.textContent = oldText === newText ? `Formateringen er ændret i “${newText}”.` :
        oldText + ' → ' + newText + (formatted ? ' (formatering ændret)' : '');
      return [item];
    });
  });
  if (!changes.length) return 'Ingen ændringer i tekst eller formatering.';
  const list = document.createElement('ul');
  list.append(...changes);
  return list;
}

// What putting an earlier version back, or taking the entry away, changes on the site.
function historyChanges(record, preview, withdrawing) {
  const compared = withdrawing
    ? { ...preview, formatting: {}, locales: preview.locales.map(item => ({ ...item, proposed: null })) }
    : preview;
  if (record.page) return publicationChanges(record.page, compared);
  const changes = compared.locales.flatMap(({ locale, published, proposed }) => {
    const lines = withdrawing ? [`“${published.heading}” tages af siden.`]
      : blockChanges(published, proposed).map(([label, before, after]) => `${label}: ${before || 'ingen'} → ${after || 'ingen'}`);
    if (!withdrawing && differentFormatting(compared, locale, 'body')) lines.push('Formateringen i brødteksten er ændret.');
    return lines.map(line => {
      const item = document.createElement('li');
      item.lang = locale;
      item.textContent = line;
      return item;
    });
  });
  if (!changes.length) return 'Ingen ændringer i tekst eller formatering.';
  const list = document.createElement('ul');
  list.append(...changes);
  return list;
}

const openHistory = mountEarlierVersions(historyDialog, {
  call, changes: historyChanges,
  done(action) {
    reviewed = undefined;
    status.textContent = action === 'withdraw' ? 'Denne del er taget af siden.' : 'Den tidligere version er udgivet igen.';
  },
  failed(message) {
    reviewed = undefined;
    loadingFrame = undefined;
    showError(error, message);
  },
});
earlier.addEventListener('click', () => {
  if (earlier.disabled || earlier.hidden) return;
  showError(error);
  openHistory(reviewed.target.entry, reviewed.record);
});
historyDialog.addEventListener('close', () => { updateControls(); refresh(); });

publish.addEventListener('click', async () => {
  if (publish.disabled) return;
  const { record, target } = reviewed;
  const revision = record.draft.info.id;
  opening = true;
  updateControls();
  try {
    const confirmation = byId('confirmation');
    if (record.page || target.entry === 'workslip-case') {
      const preview = await call(target.entry, 'preview', { revision });
      if (preview.version !== record.version || preview.revision !== revision) throw new ApiError('', 409, 'stale_version');
      if (record.page) confirmation.replaceChildren(publicationChanges(record.page, preview));
      else confirmation.replaceChildren(...preview.locales.map(({ locale, proposed }) => {
        const paragraph = document.createElement('p');
        paragraph.lang = locale;
        paragraph.textContent = proposed.heading + (differentFormatting(preview, locale, 'body') ? ' (formatering i brødtekst ændret)' : '');
        return paragraph;
      }));
    } else {
      confirmation.replaceChildren(...['da', 'en'].map(language => {
        const paragraph = document.createElement('p');
        paragraph.lang = language;
        paragraph.textContent = record.draft.content[language].heading;
        return paragraph;
      }));
    }
    intent = {
      entry: target.entry, revision, version: record.version,
      action: record.approvedRevision === revision ? 'publish' : 'approve',
    };
    showError(publicationError);
    dialog.showModal();
    confirmation.scrollTop = 0;
  } catch (failure) {
    reviewed = undefined;
    loadingFrame = undefined;
    showError(error, failure.status === 409 ? 'Kladden har ændret sig. Gennemgå den nye forhåndsvisning.' : 'Kladden kunne ikke hentes til udgivelse.');
  } finally {
    opening = false;
    updateControls();
  }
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
  updateControls();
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
    updateControls();
    if (!dialog.open) refresh();
  }
});
cancel.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (publishing) event.preventDefault(); });
dialog.addEventListener('close', () => { intent = undefined; });
document.addEventListener('visibilitychange', refresh);
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
setInterval(refresh, 2_500);
updateControls();
refresh();
