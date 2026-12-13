import inlineStyles from '../../../css/inline-save.css?inline';
import { ApiError, sessionFetch } from './api.mjs';
import { inlineSaveField } from './inline-save.mjs';
import { bindRichTextShortcut, renderRichText } from './editorial-rich-text.mjs';
import { editorialFieldFormat, hasEditorialFormatting } from '../../../cms/editorial-formatting.mjs';

const storyBody = '#results .copy > :is(p.lead, [data-cms-rich-body], [data-cms-story-body])';

const textFields = {
  'home-hero': [
    ['#hero-heading > span', 'Overskrift', ['heading']],
    ['#hero-heading > em', 'Fremhævet tekst', ['emphasis']],
    ['.workflow-hero .hero-actions > a.button-primary', 'Knaptekst', ['cta', 'label']],
  ],
  'workslip-case': [
    ['#results-heading', 'Overskrift', ['heading']],
    [storyBody, 'Brødtekst', ['body']],
    ['#results .text-link > a', 'Linktekst', ['link', 'label']],
  ],
};
const previewMediaPath = '/api/cms/v1/media/';
const accept = { image: 'image/jpeg,image/png,image/webp', video: 'video/mp4' };
const limit = { image: 10, video: 64 };
const plain = value => value.replace(/\s+/gu, ' ').trim();
const text = (doc, selector) => plain(doc.querySelector(selector)?.textContent ?? '');

export function readInlineContent(doc, entry, page) {
  if (page) {
    const overrides = new Map(Array.from(doc.querySelectorAll('[data-cms-field][data-cms-override]'), node =>
      [node.dataset.cmsField, node.dataset.cmsOverride]));
    return { kind: 'fields', fields: Array.from(overrides, ([id, text]) => ({ id, text })) };
  }
  const link = selector => {
    const node = doc.querySelector(selector);
    return node ? { label: plain(node.textContent), path: node.getAttribute('href') } : null;
  };
  if (entry === 'home-hero') return {
    kind: 'hero', heading: text(doc, '#hero-heading > span'), emphasis: text(doc, '#hero-heading > em'),
    cta: link('.workflow-hero .hero-actions > a.button-primary'),
  };
  return {
    kind: 'story', heading: text(doc, '#results-heading'),
    body: doc.querySelector('[data-cms-story-body]')?.dataset.cmsStoryBody ?? Array.from(doc.querySelectorAll(storyBody), node => plain(node.textContent)).join(' '),
    link: link('#results .text-link > a'),
  };
}

export async function uploadInlineMedia(entry, kind, file) {
  if (!accept[kind].split(',').includes(file.type)) throw new ApiError('', 415, 'media_unsupported');
  if (file.size > limit[kind] * 1024 ** 2) throw new ApiError('', 413, 'media_too_large');
  let response;
  try {
    response = await sessionFetch(previewMediaPath + entry + '/' + kind, {
      method: 'POST', credentials: 'same-origin', body: file, signal: AbortSignal.timeout(120_000),
      headers: { 'Content-Type': file.type, 'X-Requested-With': 'MRSoftware', 'X-Upload-Length': String(file.size) },
    });
  } catch { throw new ApiError('Uploaden blev afbrudt. Vælg filen igen.'); }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.key !== 'string') throw new ApiError('', response.status, result?.error?.code);
  return result.key;
}

function displayMedia(doc, entry, locale, media) {
  const hero = entry === 'home-hero';
  const image = doc.querySelector(hero ? '.hero-media picture > img' : '#results .workslip-frame img');
  if (image && media.image) {
    for (const source of image.parentElement.querySelectorAll('source')) source.remove();
    image.removeAttribute('srcset');
    image.src = new URL(previewMediaPath + media.image.key, doc.location.origin).href;
    image.alt = media.image.alt[locale];
    if (!hero) doc.querySelector('#results .story-label')?.remove();
  }
  if (hero && media.video) {
    const figure = doc.querySelector('.hero-media');
    const video = figure.querySelector('video');
    figure.dataset.heroVideo = new URL(previewMediaPath + media.video.key, doc.location.origin).href;
    video.hidden = true;
    video.removeAttribute('src');
    video.removeAttribute('aria-describedby');
    video.setAttribute('aria-label', locale === 'da' ? 'Forsidevideo' : 'Homepage video');
    figure.querySelector('.hero-media-caption')?.remove();
  }
}

function addMediaControls(doc, entry, locale, editor, { upload, changed, save }) {
  const hero = entry === 'home-hero';
  const target = doc.querySelector(hero ? '.hero-media-frame' : '#results .workslip-frame');
  if (!target) return;
  const controls = doc.createElement('div');
  controls.className = 'cms-inline-media';
  target.appendChild(controls);
  const button = (label, action) => {
    const result = doc.createElement('button');
    result.type = 'button';
    result.textContent = label;
    result.addEventListener('click', action);
    controls.appendChild(result);
    return result;
  };
  // Changing locale remounts the iframe. Keep unsaved alt text separate from the cancel value.
  const image = editor.media.image;
  const original = editor.originalMedia.image;
  const { field, input: alt } = inlineSaveField({
    id: `cms-alt-${locale}`, label: 'Alt-tekst', lang: locale,
    value: image?.alt[locale] ?? '',
    savedValue: image && image.key === original?.key ? original.alt[locale] : '',
    hint: 'Beskriv billedets indhold for skærmlæsere.', infoLabel: 'Vis feltinfo',
    cancelLabel: 'Annullér', saveLabel: 'Gem', failureLabel: 'Kunne ikke gemme. Prøv igen.',
    async onSave(value) {
      if (!editor.dirty || await save()) return plain(value);
    },
  });
  const altField = doc.createElement('div');
  altField.className = 'cms-inline-alt';
  alt.before(altField);
  alt.maxLength = 180;
  alt.placeholder = '-';
  altField.appendChild(alt);
  field.hidden = !image;
  target.after(field);
  alt.addEventListener('input', () => {
    editor.media.image.alt[locale] = plain(alt.value);
    target.querySelector('img').alt = editor.media.image.alt[locale];
    changed();
  });
  for (const kind of hero ? ['image', 'video'] : ['image']) {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = accept[kind];
    input.hidden = true;
    controls.appendChild(input);
    const choose = button(kind === 'image' ? 'Skift billede' : 'Skift video', () => {
      if (!editor.busy) input.click();
    });
    input.addEventListener('change', async () => {
      const [file] = input.files;
      input.value = '';
      if (!file || editor.busy) return;
      choose.disabled = true;
      try {
        const key = await upload(kind, file);
        if (!key) return;
        editor.media[kind] = kind === 'image' ? { key, alt: { da: '', en: '' } } : { key };
        displayMedia(doc, entry, locale, editor.media);
        if (kind === 'image') {
          field.hidden = false;
          alt.value = '';
          alt.dispatchEvent(new Event('inline:saved'));
        }
        changed();
      } finally { choose.disabled = false; }
    });
  }
  if (hero) button('Se video', () => {
    const figure = target.closest('.hero-media');
    const video = figure.querySelector('video');
    const uploaded = /^home-hero\/video\/[a-f0-9-]{36}$/.exec(editor.media.video?.key ?? '');
    // The homepage keeps its bundled film in data-hero-loop; product heroes in data-hero-video.
    const bundled = /^\/assets\/hero\/editorial\/[a-z0-9.-]+\.mp4$/.exec(figure.dataset.heroVideo ?? figure.dataset.heroLoop ?? '');
    const source = uploaded ? new URL(previewMediaPath + uploaded[0], doc.location.origin).href
      : bundled ? 'https://mrsoftware.dk' + bundled[0] : null;
    if (!source) return;
    video.src = source;
    video.hidden = false;
    video.play().catch(() => { /* Keep the browser's controls available. */ });
  });
}

function editText(node, label, update) {
  node.contentEditable = 'plaintext-only';
  node.dataset.inlineField = '';
  node.setAttribute('role', 'textbox');
  node.setAttribute('aria-label', label);
  node.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); node.blur(); }
  });
  node.addEventListener('input', () => update(plain(node.textContent)));
}

function richContainer(node) {
  if (node.tagName !== 'P') return node;
  const container = node.ownerDocument.createElement('div');
  for (const { name, value } of node.attributes) container.setAttribute(name, value);
  container.append(...node.childNodes);
  node.replaceWith(container);
  return container;
}

function editRich(node, { label, locale, definition, read, write, openRich, selectField }) {
  node.dataset.inlineField = '';
  node.dataset.inlineRich = '';
  node.tabIndex = 0;
  node.setAttribute('role', 'button');
  node.setAttribute('aria-label', label + ' · Rich text');
  node.setAttribute('aria-haspopup', 'dialog');
  const open = () => openRich({ ...read(), label, limit: 1200, locale, definition, source: node, onApply: write });
  const select = () => selectField(node, open);
  node.addEventListener('focus', select);
  bindRichTextShortcut(node, event => { event.preventDefault(); select(); open(); });
  node.addEventListener('keydown', event => {
    if (event.target !== node || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    node.click();
  });
}

function setFormat(editor, locale, id, formatting) {
  if (hasEditorialFormatting(formatting)) editor.formatting[locale][id] = formatting;
  else delete editor.formatting[locale][id];
}

function mountPageFields(doc, entry, locale, editor, options) {
  const { changed, selectField } = options;
  const draft = editor.content[locale];
  const defaults = new Map(editor.record.page.fields[locale].map(({ id, text }) => [id, text]));
  const values = new Map(draft.fields.map(({ id, text }) => [id, text]));
  const copies = Map.groupBy(doc.querySelectorAll('[data-cms-field]'), node => node.dataset.cmsField);
  for (const [id, nodes] of copies) {
    const bundled = defaults.get(id);
    if (bundled === undefined) continue;
    const definition = editorialFieldFormat(entry, id, editor.record.page.fields[locale]);
    if (definition) {
      const containers = nodes.map(richContainer);
      const read = () => ({ value: values.get(id) ?? bundled, ranges: editor.formatting[locale][id] ?? [] });
      const render = () => {
        const { value, ranges } = read();
        for (const node of containers) renderRichText(node, value, ranges, definition);
      };
      const write = ({ text, ranges }) => {
        setFormat(editor, locale, id, ranges);
        if (text === bundled && !hasEditorialFormatting(ranges)) values.delete(id);
        else values.set(id, text);
        draft.fields = Array.from(values, ([id, text]) => ({ id, text }));
        render();
        changed();
      };
      render();
      for (const node of containers) if (!node.closest('[aria-hidden="true"]')) {
        editRich(node, { ...options, label: bundled.slice(0, 100), locale, definition, read, write });
      }
      continue;
    }
    for (const node of nodes) {
      const current = values.get(id) ?? bundled;
      if (plain(node.textContent) !== plain(current)) node.textContent = current;
      if (node.closest('[aria-hidden="true"]')) continue;
      node.addEventListener('focus', () => selectField(node));
      editText(node, bundled.slice(0, 100), value => {
        if (value === bundled) values.delete(id);
        else values.set(id, value);
        draft.fields = Array.from(values, ([id, text]) => ({ id, text }));
        for (const copy of nodes) if (copy !== node) copy.textContent = value;
        changed();
      });
    }
  }
}

export function mountInlineEditor(doc, entry, locale, editor, options) {
  const { canUpload, changed, upload, selectField, save } = options;
  const css = doc.createElement('style');
  css.textContent = `
    /* Click a text to edit it in place. No box: a dotted underline marks what can change, hovering tints it, and editing underlines it. */
    [data-inline-field] { cursor: text; border-radius: 4px; text-decoration: underline dotted 1px color-mix(in srgb, currentColor 55%, transparent); text-underline-offset: .2em; -webkit-box-decoration-break: clone; box-decoration-break: clone; transition: background-color .12s ease; }
    [data-inline-field]:hover:not(:focus) { background-color: rgb(156 61 77 / 8%); }
    [data-inline-field]:focus { outline: none; background-color: rgb(156 61 77 / 8%); text-decoration: underline solid 2px #9c3d4d; }
    [data-inline-rich] { cursor: pointer; }
    .cms-inline-media { position: absolute; z-index: 3; inset: 10px 10px auto auto; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
    .hero-media-frame:has(.cms-inline-media), .workslip-frame:has(.cms-inline-media) { position: relative; }
    .cms-inline-media button { border: 1px solid #d5ccc8; border-radius: 6px; min-height: 44px; padding: 6px 12px; background: #fffaf5; color: #281e1c; font: 600 .85rem/1.2 system-ui; cursor: pointer; }
    .cms-inline-alt { display: flex; align-items: center; gap: 8px; padding: 8px 0; font: .85rem/1.4 system-ui; }
    .cms-inline-alt[hidden] { display: none; }
    .cms-inline-alt input { min-width: 0; flex: 1; min-height: 44px; padding: 8px 0; border: 0; border-radius: 4px; background: transparent; color: #281e1c; font: inherit; cursor: text; }
    .cms-inline-alt input::placeholder { color: #6b6560; opacity: 1; }
    .cms-inline-alt input:hover:not(:focus) { background-color: rgb(156 61 77 / 8%); box-shadow: 0 0 0 6px rgb(156 61 77 / 8%); }
    .cms-inline-alt input:focus { outline: none; box-shadow: inset 0 -2px 0 #9c3d4d; }
  `;
  doc.head.appendChild(css);
  if (editor.record.page) {
    mountPageFields(doc, entry, locale, editor, options);
    return;
  }
  const draft = editor.content[locale];
  if (entry === 'workslip-case') Array.from(doc.querySelectorAll(storyBody)).slice(1).forEach(node => { node.hidden = true; });
  for (const [selector, label, [field, child]] of textFields[entry]) {
    const node = doc.querySelector(selector);
    if (!node || draft[field] == null) continue;
    const definition = editorialFieldFormat(entry, field);
    if (definition) {
      const container = richContainer(node);
      const read = () => ({ value: draft[field], ranges: editor.formatting[locale][field] ?? [] });
      const render = () => renderRichText(container, draft[field], editor.formatting[locale][field], definition);
      editRich(container, { ...options, label, locale, definition, read, write({ text, ranges }) {
        draft[field] = text;
        setFormat(editor, locale, field, ranges);
        render();
        changed();
      } });
      render();
      continue;
    }
    const current = child ? draft[field][child] : draft[field];
    if (plain(node.textContent) !== current) node.textContent = current;
    node.addEventListener('focus', () => selectField(node));
    editText(node, label, value => {
      if (child) draft[field][child] = value;
      else draft[field] = value;
      changed();
    });
  }
  if (canUpload) {
    css.append(inlineStyles);
    displayMedia(doc, entry, locale, editor.media);
    addMediaControls(doc, entry, locale, editor, { upload, changed, save });
  }
}
