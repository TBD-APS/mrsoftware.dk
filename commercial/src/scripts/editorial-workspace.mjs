import { apiJson, ApiError, sessionFetch } from './api.mjs';
import { el } from './sales/dom.mjs';
import { inlineField, inlineInput } from './inline-field.mjs';

// The CMS page: every editable text of the public pages, shown on a picture of the
// part of the page it belongs to. Changes are saved as drafts of the CMS entries.
const config = JSON.parse(document.querySelector('#cms-config').textContent);
const main = document.querySelector('main');
const status = document.querySelector('#cms-status');
const errorBox = document.querySelector('#cms-error');
const sectionView = document.querySelector('#cms-section');
const sectionTitle = document.querySelector('#cms-section-title');
const back = document.querySelector('#cms-back');
const live = document.querySelector('#cms-live');
const shot = document.querySelector('.cms-shot');
const shotImage = document.querySelector('#cms-shot-image');
const marks = document.querySelector('#cms-marks');
const form = document.querySelector('#cms-draft');
const fields = document.querySelector('#cms-fields');
const formError = document.querySelector('#cms-form-error');
const save = document.querySelector('#cms-save');
const review = document.querySelector('#cms-review');

const locales = { da: 'Danish', en: 'English' };
const structuredKeys = { hero: ['heading', 'emphasis', 'cta.label', 'cta.path'], story: ['heading', 'body', 'link.label', 'link.path'] };
const kinds = { 'home-hero': 'hero', 'workslip-case': 'story' };
const mediaTypes = { image: ['image/jpeg', 'image/png', 'image/webp'], video: ['video/mp4'] };
const mediaLimits = { image: 10, video: 64 };
const pathPattern = /^\/(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?:\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)*\/?)?(?:#[a-zA-Z0-9_-]+)?$/u;
const plain = value => String(value ?? '').replace(/\s+/gu, ' ').trim();
const getPath = (object, key) => key.split('.').reduce((value, part) => value?.[part], object);

const entries = new Map();
const loads = new Map();
let canEdit = false;
let canUpload = false;
let available = false;
let busy = false;
// A part opened while another load or save runs loads once that one ends.
let reopen = false;
let current = { page: null, section: null };
let notice = null;
// The text being edited stays marked on the picture. Pointing at a text or a number
// marks it too, on screens with a mouse.
let focused = null;
let hovered = null;
const canHover = matchMedia('(hover: hover)').matches;

const cms = (operation, body) => apiJson('/api/cms/v1/' + operation, { method: 'POST', body });
const isAccessError = error => error.status === 401 || error.status === 403 && error.code === 'forbidden';

function showError(error) {
  const reason = {
    feature_disabled: 'Draft editing is off. Check Feature flags for the current setting.',
    invalid_content: 'A text could not be saved. Texts cannot be empty or contain < or >, and links must go to a page on this website.',
    stale_version: 'Someone saved a newer draft. Your changes are still here. Reload the page before saving again.',
    write_conflict: 'The content changed while saving. Reload the page before trying again.',
    media_unavailable: 'Picture storage is not set up yet.',
    media_unsupported: 'Choose a JPG, PNG or WebP picture, or an MP4 film.',
    media_too_large: 'The file is too large. Pictures can be up to 10 MB and films up to 64 MB.',
  }[error.code];
  errorBox.hidden = false;
  errorBox.textContent = reason ?? (isAccessError(error) ? 'Your current account cannot open this CMS.' : error.message);
}

// One CMS entry. Page entries keep only the texts that differ from the website.
function entryRecord(entry, record) {
  const kind = kinds[entry] ?? 'fields';
  const values = {}, defaults = {};
  for (const locale of Object.keys(locales)) {
    if (kind === 'fields') {
      defaults[locale] = new Map(record.page.fields[locale].map(({ id, text }) => [id, text]));
      values[locale] = new Map((record.content?.[locale]?.fields ?? []).map(({ id, text }) => [id, text]));
    } else {
      const base = config.baseline[locale][entry];
      const block = record.content?.[locale] ?? base;
      defaults[locale] = new Map(structuredKeys[kind].map(key => [key, getPath(base, key) ?? '']));
      values[locale] = new Map(structuredKeys[kind].map(key => [key, getPath(block, key) ?? '']));
    }
  }
  const result = {
    entry, kind, document: { scope: config.scope, entry }, version: record.version, draft: record.draft?.info.id ?? null,
    published: record.publishedRevision ?? null, values, defaults, media: structuredClone(record.draft?.media ?? {}), mediaChanges: {},
  };
  markSaved(result);
  return result;
}

function content(record) {
  return Object.fromEntries(Object.keys(locales).map(locale => {
    const values = record.values[locale];
    // The CMS stores each text on one line, as the page shows it.
    if (record.kind === 'fields') return [locale, { kind: 'fields', fields: Array.from(values, ([id, text]) => ({ id, text: plain(text) })) }];
    const text = key => plain(values.get(key));
    if (record.kind === 'hero') return [locale, { kind: 'hero', heading: text('heading'), emphasis: text('emphasis'), cta: { label: text('cta.label'), path: text('cta.path') } }];
    const link = text('link.label') || text('link.path') ? { link: { label: text('link.label'), path: text('link.path') } } : {};
    return [locale, { kind: 'story', heading: text('heading'), body: text('body'), ...link }];
  }));
}

const signature = record => JSON.stringify([content(record), record.mediaChanges]);
// What was sent counts as saved. A text changed while the draft was saving stays unsaved.
function markSaved(record, saved = signature(record)) {
  record.saved = saved;
  record.savedContent = JSON.parse(saved)[0];
}
const isDirty = record => signature(record) !== record.saved;
const valueOf = (record, locale, field) => record.values[locale].get(field) ?? record.defaults[locale].get(field) ?? '';
const savedValueOf = (record, locale, field) => record.kind === 'fields'
  ? record.savedContent[locale].fields.find(item => item.id === field)?.text
  : getPath(record.savedContent[locale], field);
const isChanged = (record, locale, field) => record.kind === 'fields'
  ? record.values[locale].has(field)
  : plain(record.values[locale].get(field)) !== plain(record.defaults[locale].get(field));

function setValue(record, locale, field, text) {
  if (record.kind !== 'fields') { record.values[locale].set(field, text); return; }
  if (!plain(text) || plain(text) === plain(record.defaults[locale].get(field))) record.values[locale].delete(field);
  else record.values[locale].set(field, text);
}

async function loadEntry(entry) {
  const document = { scope: config.scope, entry };
  const record = await cms('read', { document });
  let blocks = record.draft?.content;
  if (!blocks && record.publishedRevision) {
    const published = await cms('preview', { document, revision: record.publishedRevision });
    blocks = Object.fromEntries(published.locales.map(locale => [locale.locale, locale.proposed]));
  }
  entries.set(entry, entryRecord(entry, { ...record, content: blocks }));
}

function loadPage(page) {
  if (!loads.has(page.id)) {
    const loading = Promise.all(page.entries.map(loadEntry));
    loads.set(page.id, loading);
    loading.catch(() => loads.delete(page.id));
  }
  return loads.get(page.id);
}

const pageEntries = page => page.entries.map(entry => entries.get(entry)).filter(Boolean);

function describePage(page) {
  const records = pageEntries(page);
  if (records.some(isDirty)) return 'You have changes that are not saved yet.';
  if (records.some(record => record.draft && record.draft !== record.published)) return 'This page has a saved draft that is not published yet.';
  if (records.some(record => record.published)) return 'These are the published texts.';
  return 'These are the texts on the website now. Changes are saved as a draft first.';
}

function itemChanges(item) {
  const record = entries.get(item.entry);
  if (!record) return { changed: false, unsaved: false };
  if (item.kind === 'image' || item.kind === 'video') {
    const media = item.field.split('.')[1];
    return { changed: Boolean(record.media[media] || record.mediaChanges[media]), unsaved: Boolean(record.mediaChanges[media]) };
  }
  return {
    changed: Object.keys(locales).some(locale => isChanged(record, locale, item.field)),
    unsaved: Object.keys(locales).some(locale => plain(record.values[locale].get(item.field)) !== plain(savedValueOf(record, locale, item.field))),
  };
}

function updateStates() {
  for (const page of config.pages) {
    for (const section of page.sections) {
      const card = document.querySelector(`[data-section-card="${page.id}/${section.id}"] [data-card-state]`);
      const states = section.items.map(itemChanges);
      const changed = states.filter(state => state.changed).length;
      card.textContent = states.some(state => state.unsaved) ? 'Not saved yet'
        : changed ? (changed === 1 ? '1 change from the website' : `${changed} changes from the website`) : '';
    }
  }
  const page = config.pages.find(item => item.id === current.page);
  if (page && pageEntries(page).length) status.textContent = notice ?? describePage(page);
  const dirty = page ? pageEntries(page).some(isDirty) : false;
  save.disabled = busy || !dirty;
  for (const box of fields.querySelectorAll('[data-item]')) {
    const item = current.section?.items[Number(box.dataset.item)];
    const state = item && itemChanges(item);
    box.querySelector('.cms-field-state').textContent = state?.unsaved ? 'Not saved' : state?.changed ? 'Changed' : '';
    const record = item && entries.get(item.entry);
    for (const input of box.querySelectorAll('.inline-field .inline-input')) {
      if (!record) continue;
      const locale = input.name;
      input.dispatchEvent(new CustomEvent('inline:saved', {
        detail: savedValueOf(record, locale, item.field) ?? record.defaults[locale].get(item.field) ?? '',
      }));
    }
    for (const button of box.querySelectorAll('.inline-save')) button.disabled = save.disabled;
  }
}

function setActive(index) {
  if (index === undefined) index = focused ?? hovered;
  shot.classList.toggle('has-active', index !== null);
  for (const node of marks.querySelectorAll('[data-items]')) {
    node.classList.toggle('is-active', index !== null && node.dataset.items.split(' ').includes(String(index)));
  }
  for (const node of fields.querySelectorAll('[data-item]')) node.classList.toggle('is-active', node.dataset.item === String(index));
}

function renderMarks(section) {
  const groups = new Map();
  section.items.forEach((item, index) => {
    if (!item.box) return;
    const key = item.box.join(',');
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  const percent = (value, total) => (100 * value / total).toFixed(3) + '%';
  marks.replaceChildren(...Array.from(groups.values()).flatMap(indexes => {
    const [x, y, w, h] = section.items[indexes[0]].box;
    const numbers = indexes.map(index => index + 1);
    const box = el('span', { className: 'cms-mark-box', 'data-items': indexes.join(' '), 'data-numbers': numbers.join('·'), 'aria-hidden': 'true' });
    Object.assign(box.style, { left: percent(x, section.width), top: percent(y, section.height), width: percent(w, section.width), height: percent(h, section.height) });
    const label = indexes.map(index => section.items[index].label).join(', ');
    const badge = el('button', { type: 'button', className: 'cms-mark', 'data-items': indexes.join(' '), 'aria-label': `Go to text ${numbers.join(' and ')}: ${label}` }, numbers.join('·'));
    Object.assign(badge.style, { left: percent(x, section.width), top: percent(y, section.height) });
    badge.addEventListener('click', () => {
      const target = fields.querySelector(`[data-item="${indexes[0]}"]`);
      target.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      // Focus the first visible control in reading order: a text's value, or a picture's
      // choose button. Skip the info button beside a label and fields that are hidden.
      const controls = target.querySelectorAll('input:not([type="file"]), textarea, button:not(.inline-info)');
      [...controls].find(node => node.checkVisibility?.() ?? node.offsetParent !== null)?.focus({ preventScroll: true });
    });
    if (canHover) {
      badge.addEventListener('mouseenter', () => { hovered = indexes[0]; setActive(); });
      badge.addEventListener('mouseleave', () => { hovered = null; setActive(); });
    }
    return [box, badge];
  }));
}

function textField(record, item, locale, number) {
  const multiline = item.multiline || item.limit > 200 && valueOf(record, locale, item.field).length > 70;
  const { field, input, cancel, save } = inlineField({
    id: `cms-text-${number}-${locale}`,
    name: locale,
    label: locales[locale],
    value: valueOf(record, locale, item.field),
    maxLength: item.limit,
    multiline,
    lang: locale,
    hint: `${item.label} · up to ${item.limit} characters`,
    normalizeValue: plain,
  });
  if (item.kind === 'path') {
    input.inputMode = 'url';
    input.autocapitalize = 'off';
    input.spellcheck = false;
  }
  input.readOnly = !canEdit;
  cancel.hidden = save.hidden = !canEdit;
  const original = el('p', { className: 'cms-original' });
  const showOriginal = () => {
    const changed = isChanged(record, locale, item.field);
    original.replaceChildren(...(changed ? [
      el('span', {}, `Website text: “${record.defaults[locale].get(item.field) ?? ''}”`),
      canEdit ? el('button', { type: 'button', onClick: () => {
        input.value = record.defaults[locale].get(item.field) ?? '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      } }, 'Use website text') : null,
    ] : []));
  };
  input.addEventListener('input', () => {
    notice = null;
    setValue(record, locale, item.field, input.value);
    showOriginal();
    updateStates();
  });
  // An emptied page text means "use the website text"; show that text once the editor leaves the field.
  input.addEventListener('change', () => {
    if (record.kind === 'fields' && !plain(input.value)) {
      input.value = valueOf(record, locale, item.field);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  showOriginal();
  field.append(original);
  return field;
}

async function uploadMedia(entry, kind, file) {
  if (!mediaTypes[kind].includes(file.type)) throw new ApiError('', 415, 'media_unsupported');
  if (file.size > mediaLimits[kind] * 1024 ** 2) throw new ApiError('', 413, 'media_too_large');
  let response;
  try {
    response = await sessionFetch('/api/cms/v1/media/' + entry + '/' + kind, {
      method: 'POST', body: file, signal: AbortSignal.timeout(120_000),
      headers: { 'Content-Type': file.type, 'X-Requested-With': 'MRSoftware', 'X-Upload-Length': String(file.size) },
    });
  } catch { throw new ApiError('The upload stopped. Choose the file again.'); }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.key !== 'string') throw new ApiError('The file could not be uploaded.', response.status, result?.error?.code);
  return result.key;
}

function mediaField(record, item) {
  const kind = item.field.split('.')[1];
  const parts = [];
  const pending = () => record.mediaChanges[kind];
  const describe = el('p', { className: 'field-help' });
  const sync = () => {
    describe.textContent = pending() ? `New ${kind === 'image' ? 'picture' : 'film'} chosen: ${pending().name}. Save the draft to keep it.`
      : record.media[kind] ? `The saved draft has its own ${kind === 'image' ? 'picture' : 'film'}.`
        : `The ${kind === 'image' ? 'picture' : 'film'} on the website now.`;
    altFields.hidden = kind !== 'image' || !pending();
  };
  const altFields = el('div', { className: 'cms-alt', hidden: true }, ...Object.entries(locales).map(([locale, name]) => {
    const input = inlineInput(el('input', { name: 'alt-' + locale, maxlength: 180, lang: locale }));
    input.value = pending()?.value.alt?.[locale] ?? '';
    input.addEventListener('input', () => {
      notice = null;
      if (pending()) pending().value.alt[locale] = plain(input.value);
      updateStates();
    });
    return el('label', { className: 'field' }, el('span', {}, `Describe the picture in ${name}`), input);
  }));
  parts.push(describe);
  if (canUpload) {
    const input = el('input', { type: 'file', accept: mediaTypes[kind].join(','), hidden: true });
    const choose = el('button', { type: 'button', className: 'button secondary' }, kind === 'image' ? 'Choose a new picture' : 'Choose a new film');
    choose.addEventListener('click', () => { if (!busy) input.click(); });
    input.addEventListener('change', async () => {
      const [file] = input.files;
      input.value = '';
      if (!file || busy) return;
      choose.disabled = true;
      choose.setAttribute('aria-busy', 'true');
      errorBox.hidden = true;
      try {
        const key = await uploadMedia(record.entry, kind, file);
        notice = null;
        record.mediaChanges[kind] = { name: file.name, value: kind === 'image' ? { key, alt: { da: '', en: '' } } : { key } };
        for (const alt of altFields.querySelectorAll('input')) alt.value = '';
        sync();
        updateStates();
      } catch (error) { showError(error); }
      finally { choose.disabled = false; choose.removeAttribute('aria-busy'); }
    });
    parts.push(el('div', { className: 'cms-media-actions' }, choose, input), altFields);
  } else {
    parts.push(el('p', { className: 'field-help' }, canEdit ? 'Changing pictures is not set up yet. Live preview shows when it is.' : 'You can look at this part, but not change it.'));
  }
  sync();
  return parts;
}

function renderSection(page, section) {
  sectionTitle.textContent = section.title;
  back.href = '/backoffice/?page=' + encodeURIComponent(page.id);
  back.textContent = '← All parts of the ' + page.title.toLowerCase();
  live.href = '/backoffice/cms/live/?entry=' + encodeURIComponent(section.items[0].entry);
  const card = document.querySelector(`[data-section-card="${page.id}/${section.id}"] img`);
  shot.hidden = !card;
  if (card) {
    shotImage.src = card.getAttribute('src');
    shotImage.width = section.width;
    shotImage.height = section.height;
    shotImage.alt = `Picture of “${section.title}” on the ${page.title.toLowerCase()}`;
    renderMarks(section);
  }
  focused = hovered = null;
  fields.replaceChildren(...section.items.map((item, index) => {
    const record = entries.get(item.entry);
    const media = item.kind === 'image' || item.kind === 'video';
    const box = el('fieldset', { className: 'cms-field', id: `cms-field-${index + 1}`, 'data-item': index },
      el('legend', {}, el('span', { className: 'cms-field-number' }, index + 1), ' ', el('span', {}, item.label)),
      el('p', { className: 'cms-field-state', 'aria-live': 'polite' }),
      item.box ? null : el('p', { className: 'field-help' }, 'Not in the picture: it is further along a moving band or a slider.'),
      item.kind === 'path' ? el('p', { className: 'field-help' }, 'A page on this website, such as /contact/ or /da/contact/.') : null,
      ...(media ? mediaField(record, item) : Object.keys(locales).map(locale => textField(record, item, locale, index + 1))));
    box.addEventListener('focusin', () => { focused = index; setActive(); });
    box.addEventListener('focusout', event => { if (!box.contains(event.relatedTarget)) { focused = null; setActive(); } });
    if (canHover) {
      box.addEventListener('mouseenter', () => { hovered = index; setActive(); });
      box.addEventListener('mouseleave', () => { hovered = null; setActive(); });
    }
    return box;
  }));
  formError.hidden = true;
  updateStates();
}

function render({ scroll = false } = {}) {
  const query = new URLSearchParams(location.search);
  const page = config.pages.find(item => item.id === query.get('page')) ?? config.pages[0];
  const section = page.sections.find(item => item.id === query.get('section')) ?? null;
  if (current.page !== page.id || current.section !== section) notice = null;
  current = { page: page.id, section };
  for (const link of document.querySelectorAll('[data-page-link]')) {
    if (link.dataset.pageLink === page.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const ready = pageEntries(page).length === page.entries.length;
  for (const node of document.querySelectorAll('[data-page]')) node.hidden = Boolean(section) || node.dataset.page !== page.id;
  sectionView.hidden = !section || !ready;
  if (section && ready) renderSection(page, section);
  else updateStates();
  if (scroll) (section ? sectionView : main).scrollIntoView({ block: 'start' });
  return page;
}

function validate(record) {
  const problems = [];
  const section = current.section;
  for (const locale of Object.keys(locales)) {
    for (const [field, text] of record.values[locale]) {
      const item = section?.items.find(candidate => candidate.entry === record.entry && candidate.field === field);
      const name = item ? `Text ${section.items.indexOf(item) + 1} (${item.label}, ${locales[locale]})` : `A text in ${locales[locale]}`;
      const value = plain(text);
      if (/[<>]/u.test(value)) problems.push(`${name} cannot contain < or >.`);
      else if (record.kind !== 'fields' && field.endsWith('path') && value && !pathPattern.test(value)) problems.push(`${name} must be a page on this website, such as /contact/.`);
      else if (record.kind !== 'fields' && !value && !field.startsWith('link.')) problems.push(`${name} cannot be empty.`);
    }
    if (record.kind === 'story' && Boolean(plain(record.values[locale].get('link.label'))) !== Boolean(plain(record.values[locale].get('link.path')))) {
      problems.push(`The link in ${locales[locale]} needs both a text and a page.`);
    }
  }
  for (const [kind, change] of Object.entries(record.mediaChanges)) {
    if (kind === 'image' && Object.keys(locales).some(locale => !change.value.alt[locale])) problems.push('Describe the new picture in Danish and English.');
  }
  return problems;
}

async function run(operation) {
  if (busy) return;
  busy = true;
  main.setAttribute('aria-busy', 'true');
  errorBox.hidden = true;
  save.disabled = true;
  save.setAttribute('aria-busy', 'true');
  try { await operation(); } catch (error) { showError(error); }
  finally {
    busy = false;
    main.removeAttribute('aria-busy');
    main.dataset.ready = 'true';
    save.removeAttribute('aria-busy');
    updateStates();
    if (reopen) { reopen = false; void open(); }
  }
}

async function open({ scroll = false } = {}) {
  const page = render({ scroll });
  if (!available || pageEntries(page).length === page.entries.length) return;
  if (busy) { reopen = true; return; }
  await run(async () => {
    status.textContent = 'Loading website content…';
    await loadPage(page);
    render({ scroll });
  });
}

function navigate(href) {
  const url = new URL(href, location.href);
  if (url.pathname !== '/backoffice/' || url.search === location.search) return false;
  history.pushState(null, '', url.pathname + url.search);
  void open({ scroll: true });
  return true;
}

document.addEventListener('click', event => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (link && main.contains(link)) {
    if (navigate(link.href)) event.preventDefault();
    return;
  }
  const card = event.target.closest('[data-href]');
  if (card && !event.target.closest('a,button,input,select,textarea,label')) navigate(card.dataset.href);
});
addEventListener('popstate', () => { void open(); });
addEventListener('beforeunload', event => {
  if (Array.from(entries.values()).some(isDirty)) event.preventDefault();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!canEdit) return;
  const page = config.pages.find(item => item.id === current.page);
  const changed = pageEntries(page).filter(isDirty);
  const problems = changed.flatMap(validate);
  formError.hidden = !problems.length;
  formError.replaceChildren(...problems.map(problem => el('span', { className: 'form-problem' }, problem, el('br'))));
  if (problems.length) { formError.scrollIntoView({ block: 'nearest' }); return; }
  if (!changed.length) { notice = 'There are no changes to save.'; updateStates(); return; }
  const section = current.section;
  void run(async () => {
    for (const record of changed) {
      const sent = { content: content(record), changes: structuredClone(record.mediaChanges) };
      const next = JSON.stringify([sent.content, sent.changes]);
      if (record.pendingContent !== next) Object.assign(record, { pendingContent: next, pendingKey: crypto.randomUUID() });
      const media = Object.fromEntries(Object.entries(sent.changes).map(([kind, change]) => [kind, change.value]));
      const result = await cms('draft', {
        document: record.document, expectedVersion: record.version, idempotencyKey: record.pendingKey, content: sent.content,
        ...(Object.keys(media).length ? { media } : {}),
      });
      Object.assign(record.media, media);
      for (const [kind, change] of Object.entries(sent.changes)) {
        if (JSON.stringify(record.mediaChanges[kind]) === JSON.stringify(change)) delete record.mediaChanges[kind];
      }
      Object.assign(record, { version: result.version, draft: result.revision, published: result.publishedRevision, pendingContent: undefined });
      markSaved(record, JSON.stringify([sent.content, {}]));
    }
    const stillEditing = section && current.page === page.id && current.section === section;
    if (stillEditing) renderSection(page, section);
    review.href = '/backoffice/cms/live/?entry=' + encodeURIComponent(changed[0].entry);
    review.hidden = false;
    notice = pageEntries(page).some(isDirty)
      ? 'Draft saved. Newer changes are still unsaved.'
      : 'Draft saved. Readers see the change after it is published.';
    if (stillEditing) status.scrollIntoView({ block: 'nearest' });
  });
});

await run(async () => {
  render();
  const [session, { editorial }] = await Promise.all([
    apiJson('/api/backoffice/session'),
    apiJson('/api/backoffice/feature-flags'),
  ]);
  document.querySelector('#session-email').textContent = session.email;
  if (!editorial.backoffice) { status.textContent = 'CMS access is off. Check Feature flags for the current setting.'; return; }
  if (!editorial.permissions.includes('read')) { status.textContent = 'Your account does not have a CMS role.'; return; }
  canEdit = editorial.authoring && editorial.permissions.includes('edit');
  canUpload = canEdit && editorial.media === true;
  save.hidden = !canEdit;
  available = true;
  const page = config.pages.find(item => item.id === current.page);
  status.textContent = 'Loading website content…';
  await loadPage(page);
  render({ scroll: Boolean(current.section) });
});
