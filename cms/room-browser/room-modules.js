import { inLanguage, mountGroups, mountLinkLabels, sameLabels, showSectionBar, visualSection, visualText } from './room-visual.js';
import { sectionStarter, sectionLimits } from './section-templates.js';
import { productContext } from './room-product.js';
import { openShopPage } from './shop-frame.js';
import { mountSite, templateState, fingerprint, roomPreviewTextFields, roomPreviewHandshake, roomSectionPreviewUrl } from './site-preview.js';
import { incoming, isRoomImage, outgoing, pageShop, pictureId, roomBlockLimit, roomDraftPreviewOrigin, roomModulesVersion, roomSectionHasPreview, shopLanguages, siteBlockLimit, validRoomBlock,
  validRoomBlocks, validRoomGroups, validRoomLabels } from './room-contract.js';
import { paintRoomRichText, readRoomRichEditor, roomHasRichText, roomRichField, roomRichPlain } from './room-rich-text.js';

// The editor owns the order and translations; the public shop only receives a published revision.
const types = Object.freeze({ imageText: 'Billede og tekst', gallery: 'Billedgalleri', announcement: 'Kampagnebar', hero: 'Stort banner', trust: 'Tryghedsrække',
  pictureGrid: 'Billedfelter', comparison: 'Sammenligning', included: 'Det følger med', story: 'Tekstsektion', faq: 'Spørgsmål og svar',
  callout: 'Fremhævet boks', benefits: 'Produktfordele', steps: 'Trin for trin', cta: 'Kompakt knap' });
const needsPicture = kind => ['hero', 'included', 'imageText', 'gallery'].includes(kind);
const languages = Object.fromEntries(shopLanguages);
const [onBoth, inBoth] = pageShop.danishOnly ? ['', ''] : [' på begge sprog', ' på både dansk og engelsk'];
const node = (tag, text) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text });
const button = (text, run, label) => {
  const b = node('button', text);
  b.type = 'button';
  b.className = 'quiet';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', run);
  return b;
};
const paired = (kind) => kind === 'benefits' || kind === 'steps';
const starter = (kind, locale) => paired(kind) || kind === 'cta'
  ? sectionStarter(kind, locale) : {heading: kind === 'included' ? {da: 'Det følger med', en: 'What is included'}[locale] : '', body: ''};
const picture = () => ({assetId: '', alt: {da: '', en: ''}});
const words = () => ({da: {heading: '', body: ''}, en: {heading: '', body: ''}});
const pair = () => ({da: {ours: '', theirs: ''}, en: {ours: '', theirs: ''}});
// The lists that belong to a block beside its two texts. A new block starts with the fewest it may have.
const lists = {
  pictureGrid: {key: 'items', name: 'Billedfelt', min: 0, max: 12, make: () => ({...words(), image: picture()})},
  trust: {key: 'items', name: 'Løfte', min: 2, max: 4, make: () => ({...words(), icon: 'guarantee'})},
  included: {key: 'items', name: 'Del', min: 2, max: 12, make: () => ({...words(), image: picture()})},
  comparison: {key: 'rows', name: 'Række', min: 2, max: 8, make: pair},
};
const create = (kind, brand = pageShop.brand) => {
  const block = {id: crypto.randomUUID(), kind, da: starter(kind, 'da'), en: starter(kind, 'en')};
  const list = lists[kind];
  if (list) block[list.key] = Array.from({length: list.min}, list.make);
  if (kind === 'pictureGrid') block.items.push(list.make());
  if (kind === 'gallery') block.images = [picture(), picture()];
  if (kind === 'hero' || kind === 'imageText') block.images = [picture()];
  if (kind === 'comparison') block.columns = {da: {ours: brand, theirs: ''}, en: {ours: brand, theirs: ''}};
  // What comes in the box belongs beside the product.
  if (kind === 'included') block.page = 'product';
  return block;
};
const targets = {
  product: {label: 'Produktsiden', da: 'Se produktet', en: 'See the product'},
  collection: {label: 'Produktlisten', da: 'Se udvalget', en: 'See the range'},
};
const cta = pageShop.blender?.link ?? targets.product;
// Lucide drawings, the same six the shop shows (ISC licence).
const icons = {
  guarantee: ['Garanti', 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z M9 12l2 2 4-4'],
  shipping: ['Levering', 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2 M15 18H9 M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14 M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M5 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
  returns: ['Returret', 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'],
  support: ['Kundeservice', 'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719'],
  payment: ['Betaling', 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M2 10h20'],
  donation: ['Donation', 'M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762'],
};
function drawing(name) {
  const space = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(space, 'svg');
  for (const [key, value] of Object.entries({viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'})) svg.setAttribute(key, value);
  const path = document.createElementNS(space, 'path');
  path.setAttribute('d', icons[name][1]);
  svg.append(path);
  return svg;
}
// The same words as the countdown in the shop.
export function countdown(milliseconds, locale) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const days = Math.floor(seconds / 86400), hours = Math.floor(seconds / 3600) % 24, minutes = Math.floor(seconds / 60) % 60;
  const da = locale === 'da';
  if (days > 0) return days + ' ' + (da ? (days === 1 ? 'dag' : 'dage') : days === 1 ? 'day' : 'days') + ' ' + hours + (da ? ' t.' : ' hr');
  if (hours > 0) return hours + (da ? ' t. ' : ' hr ') + minutes + ' min.';
  return minutes + ' min. ' + seconds % 60 + (da ? ' sek.' : ' sec.');
}
const localTime = iso => {
  const time = new Date(iso);
  return new Date(time - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const trimmed = value => typeof value === 'string' ? value.trim() : Array.isArray(value) ? value.map(trimmed)
  : value && typeof value === 'object' && value.type === 'doc' ? value
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, trimmed(inner)])) : value;
// One spelling per layout, so an unchanged draft never looks changed: the front page is the default and is left out.
export const canonical = blocks => incoming(blocks).map(({id, kind, da, en, page, endsAt, ...rest}) => ({id, kind, da: trimmed(da), en: trimmed(en),
  ...(page && page !== 'home' ? {page} : {}), ...(endsAt ? {endsAt: new Date(endsAt).toISOString()} : {}),
  ...Object.fromEntries(Object.keys(rest).sort().filter(key => rest[key] !== undefined).map(key => [key, trimmed(rest[key])]))}));
const ended = block => block.endsAt !== undefined && Date.parse(block.endsAt) <= Date.now();
const pictures = block => [...(block.images ?? []), ...(block.items ?? []).flatMap(item => item.image ? [item.image] : [])];

// Every text a visitor can read in a section, under the name the shop's page gives it, with the object that holds it.
function texts(block, locale) {
  const own = (path, copy) => Object.keys(copy).filter(key => typeof copy[key] === 'string' || copy[key]?.type === 'doc').map(key => [path + key, copy, key]);
  const items = paired(block.kind) ? block[locale].items : (block.items ?? []).map(item => item[locale]);
  return [...own('', block[locale]), ...items.flatMap((item, i) => own('items.' + i + '.', item)),
    ...(block.columns ? own('columns.', block.columns[locale]) : []),
    ...(block.rows ?? []).flatMap((row, i) => own('rows.' + i + '.', row[locale])),
    ...(block.action ? [['action', block.action, locale]] : [])];
}

export function mountRoomModules(root, { context, canEdit, canPublish, call, loadMedia, shop }) {
  const list = root.querySelector('[data-module-list]');
  const choices = root.querySelector('[data-module-choices]');
  const canvas = root.querySelector('[data-module-preview]');
  const status = root.querySelector('[data-module-status]');
  const save = root.querySelector('[data-module-save]');
  const publish = root.querySelector('[data-module-publish]');
  const rollback = root.querySelector('[data-module-rollback]');
  const localeInput = root.querySelector('[data-module-language]');
  const widthInput = root.querySelector('[data-module-width]');
  const mediaNote = root.querySelector('[data-module-media-note]');
  const dialog = root.querySelector('dialog');
  const dialogCopy = dialog.querySelector('p');
  const picker = root.querySelector('#shop-picture');
  const chooser = root.querySelector('#shop-add');
  const toolbar = root.querySelector('.shop-tools');
  const insert = toolbar.querySelector('[data-insert]');
  const jump = toolbar.querySelector('[data-jump]');
  const toggle = toolbar.querySelector('[data-clean]');
  const product = productContext(context, call, loadMedia);
  const menu = document.getElementById('shop-menu');
  const menuHome = document.createComment('shop menu');
  menu.before(menuHome);
  const repeatTools = new WeakMap();
  const settings = new WeakMap();
  let fixed, clean = false;
  // `live`: the shop's own page shows the draft, and `opened` is the section whose fields are in the panel beside it.
  // `inline`: this file draws the page itself, with the text boxes in it.
  let live = false, opened;
  const inline = () => view && !live;
  const editing = () => view && !clean;
  const sources = new WeakMap();
  let view, links, groups, savedGroups, action = null;
  let readOnlyReason = '';
  let state, blocks = [], baseline = '[]', busy = false;
  let approved = [], presets = [], site, profile, template;
  const pageChoices = () => profile ? profile.pages.map(page => [page.id, page.title]) :
    [['home', 'Forsiden'], ['product', 'Produktsiden']];
  const savedBlocks = () => template?.saved() ?? blocks;
  const blockLimit = () => profile ? siteBlockLimit : roomBlockLimit;
  const available = kind => roomSectionHasPreview(kind) && (kind !== 'pictureGrid' || Boolean(profile)) &&
    !(view?.page === 'product' && kind === 'cta') && !(fixed?.standalone && kind === 'announcement');
  const previewShop = () => pageShop.brand === 'HE NORDIC' ? 'he-nordic' : 'her-nordic';
  const previewGround = () => previewShop() === 'he-nordic' ? 'white' : 'ivory';
  const previewLocale = () => document.querySelector('[data-shop-language]')?.value === 'en' ||
    document.querySelector('[data-module-language]')?.value === 'en' ? 'en' : 'da';
  function paintChoicePreviews() {
    for (const add of choices.children) {
      const frame = add.querySelector('iframe');
      if (!frame) continue;
      const url = chooser.open && !add.hidden
        ? roomSectionPreviewUrl(roomDraftPreviewOrigin, add.dataset.kind, previewLocale(), previewShop(), previewGround())
        : null;
      if (url) frame.src = url.href;
      else frame.removeAttribute('src');
    }
  }
  function filterChoices() {
    for (const add of choices.children) add.hidden = !available(add.dataset.kind);
    paintChoicePreviews();
  }
  const preset = id => presets.some(p => p.assetId === id);
  const chooseImage = (image, id) => {
    delete image.assetId;
    delete image.preset;
    if (preset(id)) image.preset = id;
    else image.assetId = id;
  };
  // Asset names are content hashes, so what one holds never changes while the page is open.
  const media = new Map();
  const players = new Map();
  const dirty = () => baseline !== JSON.stringify(canonical(savedBlocks())) ||
    Boolean(links && !sameLabels(links.values(), state.draft?.labels)) || Boolean(groups && savedGroups !== JSON.stringify(groups.values()));
  const editable = () => canEdit && !busy && !readOnlyReason;
  const changed = () => { status.textContent = dirty() ? 'Sektionerne er ikke gemt endnu.' : ''; };
  const closeAdd = chooser.querySelector('[data-close-add]');
  closeAdd.onclick = () => chooser.close();
  insert.onclick = () => {
    if (!editing() || !editable()) return;
    chooser.insertBefore(choices, closeAdd);
    chooser.insertBefore(mediaNote, closeAdd);
    chooser.showModal();
    paintChoicePreviews();
    choices.querySelector('button:not([hidden])')?.focus();
  };
  chooser.addEventListener('keydown', event => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const cards = [...choices.querySelectorAll('button:not([hidden])')];
    const index = cards.indexOf(document.activeElement);
    if (index < 0 || !cards.length) return;
    event.preventDefault();
    const columns = window.matchMedia('(max-width: 640px)').matches ? 1 : 2;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1
      : event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1
      : event.key === 'ArrowDown' ? index + columns : index - columns;
    cards[(next + cards.length) % cards.length]?.focus();
  });
  function restoreChoices() {
    root.querySelector('.module-toolbar').before(choices, mediaNote);
    paintChoicePreviews();
  }
  chooser.addEventListener('close', restoreChoices);
  toggle.onclick = () => {
    clean = !clean;
    if (live) shut();
    else links?.show(view, clean);
    paint();
  };
  jump.onchange = () => {
    if (live) {
      const block = blocks.find(item => item.id === jump.value);
      jump.selectedIndex = 0;
      // The shop hides a campaign that has ended or gives way to its own, so its fields are the way to it.
      if (block?.kind === 'announcement') openPanel(block);
      if (block) shop.show(block.id);
      return;
    }
    const target = canvas.querySelector('[data-preview-of="' + jump.value + '"]');
    target?.scrollIntoView({block: 'start'});
    jump.selectedIndex = 0;
  };

  const confirm = (kind) => {
    action = kind;
    dialogCopy.textContent = kind === 'publish' ? 'Den gemte kladde bliver synlig i butikken.'
      : 'Den forrige udgivelse gendannes. Hvis dette er den første, fjernes modulerne fra butikken. Kladden bevares.';
    const review = dialog.querySelector('[data-link-review]');
    review.replaceChildren();
    if (state.draft?.labels) {
      dialogCopy.textContent = kind === 'publish'
        ? 'Udgiv linkteksterne' + onBoth + ' sammen med alle gemte sektioner (' + state.draft.blocks.length + ')? Linkmålene er uændrede.'
        : 'Gendan den forrige udgivelse af sektioner, menu og sidefod' + onBoth + '? Kladden bevares.';
      if (kind === 'publish') links.review(review, state.draft.labels);
    }
    if (groups) {
      dialogCopy.textContent = kind === 'publish' ? 'Udgiv menu og produktgrupper sammen med alle gemte sektioner (' + state.draft.blocks.length + ')?'
        : 'Gendan den forrige udgivelse af sektioner, menu og produktgrupper? Kladden bevares.';
      if (kind === 'publish') groups.review(review);
    }
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
  dialog.addEventListener('close', () => {
    const next = action;
    action = null;
    if (dialog.returnValue === 'confirm' && next) void update(next);
  });

  const library = () => [...approved, ...presets];
  const known = id => library().find(asset => asset.assetId === id)?.type;
  const isVideo = id => known(id) === 'video/mp4';

  function load(id) {
    if (!media.has(id)) media.set(id, loadMedia({context, document: pageShop.document, ...(preset(id) ? {preset:id} : {assetId:id})})
      .then(blob => ({url: URL.createObjectURL(blob), blob}))
      // A failed file is tried again later, but not on every key press.
      .catch(() => { setTimeout(() => media.delete(id), 5000); return {}; }));
    return media.get(id);
  }
  // The element is in place at once and gets its content when the file arrives, so nothing jumps while typing.
  function showFile(id, alt) {
    const shown = node(isVideo(id) ? 'video' : 'img');
    if (isVideo(id)) Object.assign(shown, {muted: true, playsInline: true, preload: 'metadata'}).setAttribute('aria-label', alt);
    else shown.alt = alt;
    void load(id).then(({url}) => {
      // A clip shows its first picture instead of an empty box.
      if (url) shown.src = isVideo(id) ? url + '#t=0.1' : url;
      else shown.replaceWith(missing('Filen kunne ikke hentes'));
    });
    return shown;
  }
  function missing(text) {
    const empty = node('p', text);
    empty.className = 'room-module-missing';
    empty.lang = 'da';
    return empty;
  }
  // One button per approved file, so the owner chooses what they see and not a code.
  function pick(parent, labelText, wanted, current, change, none, repaint = true) {
    const group = node('div');
    group.className = 'room-module-files';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', labelText);
    const files = library().filter(asset => wanted(asset.assetId)).map(asset => asset.assetId);
    const add = (id, shown, label) => {
      const choice = button('', () => {
        change(id);
        for (const other of group.children) other.setAttribute('aria-pressed', String(other === choice));
        if (repaint) paint();
      }, label);
      choice.append(shown);
      if (isVideo(id)) choice.append(node('span', label));
      choice.setAttribute('aria-pressed', String(id === (current ?? '')));
      group.append(choice);
    };
    if (none) add('', node('span', none), none);
    files.forEach((id, position) => add(id, showFile(id, ''), labelText + ' ' + (position + 1)));
    const label = node('p', labelText);
    label.className = 'room-module-files-label';
    parent.append(label, group);
    if (current && !files.includes(current)) parent.append(node('p', 'Den valgte fil er ikke længere godkendt. Vælg en anden.'));
  }

  function editPhoto(image, trigger) {
    if (!editing() || !editable()) return;
    const options = picker.querySelector('[data-picture-options]');
    const use = picker.querySelector('[data-picture-use]');
    const descriptions = picker.querySelectorAll('input');
    const next = structuredClone(image);
    const refresh = () => {
      use.disabled = !known(pictureId(next)) || isVideo(pictureId(next)) || !isRoomImage(next);
    };
    options.replaceChildren();
    pick(options, 'Billede', id => !isVideo(id), pictureId(image), id => {
      chooseImage(next, id);
      refresh();
    }, null, false);
    for (const input of descriptions) {
      input.value = image.alt[input.lang];
      input.oninput = () => { next.alt[input.lang] = input.value; refresh(); };
    }
    refresh();
    picker.querySelector('[data-picture-cancel]').onclick = () => picker.close();
    use.onclick = () => {
      if (!editing() || !editable() || use.disabled) return;
      const index = [...canvas.querySelectorAll('.shop-picture')].indexOf(trigger);
      chooseImage(image, pictureId(next));
      image.alt = next.alt;
      status.textContent = dirty() ? 'Sektionerne er ikke gemt endnu.' : '';
      picker.close();
      fields();
      paint();
      canvas.querySelectorAll('.shop-picture')[index]?.focus();
    };
    picker.showModal();
  }
  function showPicture(image, locale) {
    const photo = pictureId(image) ? showFile(pictureId(image), image.alt[locale]) : missing('Vælg et billede');
    if (!editing()) return photo;
    const edit = button('', () => editPhoto(image, edit), 'Skift billede · ' + (image.alt[locale] || 'Vælg et billede'));
    edit.className = 'shop-picture';
    edit.append(photo, node('span', 'Skift billede'));
    return edit;
  }

  // The field list binds each piece of copy by object identity, including repeated rows and their translations.
  function showText(tag, copy, key, fallback = '…') {
    const shown = node(tag);
    const field = roomRichField(key);
    if (field && copy[key]?.type === 'doc') paintRoomRichText(shown, copy[key], field);
    else shown.textContent = roomRichPlain(copy[key]) || fallback;
    const source = editing() && sources.get(copy)?.get(key);
    if (source && typeof copy[key] === 'string') visualText(shown, source.input, source.label);
    return shown;
  }
  // The shop leaves out a button to the page the customer is already on.
  const opens = (block, target) => !(target === 'product' && block.page === 'product' ||
    target === 'collection' && block.page === 'products');
  function showLink(action, locale) {
    const link = showText('span', action, locale);
    link.className = 'room-module-cta';
    return link;
  }
  function showSection(block, locale) {
    const copy = block[locale];
    const section = node('section');
    section.className = 'room-content-' + block.kind;
    section.dataset.kind = block.kind;
    if (block.kind === 'announcement') {
      const line = node('p');
      line.append(showText('strong', copy, 'heading'));
      if (copy.body || editing()) line.append(showText('span', copy, 'body', ''));
      if (block.endsAt) line.append(node('span', ended(block) ? (locale === 'da' ? 'Slut' : 'Ended')
        : (locale === 'da' ? 'Slutter om ' : 'Ends in ') + countdown(Date.parse(block.endsAt) - Date.now(), locale)));
      if (block.action && opens({page:view?.page}, block.action.target)) line.append(showText('u', block.action, locale));
      section.append(line);
      return section;
    }
    const text = node('div');
    text.append(showText('h3', copy, 'heading'));
    if (copy.body || editing()) text.append(showText('p', copy, 'body', ''));
    if (block.kind === 'hero') {
      const frame = node('div');
      frame.className = 'room-hero-media';
      if (isVideo(block.videoAssetId)) {
        // Kept between repaints, so typing does not restart the clip.
        let player = players.get(block.videoAssetId);
        if (!player) players.set(block.videoAssetId, player = Object.assign(showFile(block.videoAssetId, ''), {loop: true, controls: true}));
        player.setAttribute('aria-label', block.images[0].alt[locale]);
        if (pictureId(block.images[0])) void load(pictureId(block.images[0])).then(({url}) => { player.poster = url ?? ''; });
        void load(block.videoAssetId).then(({url}) => { if (!url) players.delete(block.videoAssetId); });
        frame.append(player);
        if (editing()) {
          const poster = button('Skift forsidebillede', () => editPhoto(block.images[0], poster));
          poster.className = 'shop-picture shop-poster';
          frame.append(poster);
        }
      } else frame.append(showPicture(block.images[0], locale));
      text.className = 'room-hero-copy';
      if (block.action && opens(block, block.action.target)) text.append(showLink(block.action, locale));
      section.append(frame, text);
      return section;
    }
    if (block.kind !== 'pictureGrid' || !block.slot && editing() || copy.heading || copy.body) section.append(text);
    if (block.kind === 'pictureGrid' && !copy.heading && !editing()) text.firstChild.remove();
    if (block.kind === 'comparison') {
      const table = node('table');
      const line = (tag, value, index) => {
        const row = node('tr');
        row.append(showText(tag, value, 'ours'), showText(tag, value, 'theirs'));
        if (editing() && tag === 'td') row.lastChild.append(repeatTools.get(block).rows[index]);
        return row;
      };
      table.append(line('th', block.columns[locale]), ...block.rows.map((row, i) => line('td', row[locale], i)));
      section.append(table);
    } else if (block.images) {
      const frame = node('div');
      frame.className = 'room-module-pictures';
      block.images.forEach((image, index) => {
        const shown = showPicture(image, locale);
        if (!editing() || block.kind !== 'gallery') return frame.append(shown);
        const cell = node('div');
        cell.append(shown, repeatTools.get(block).rows[index]);
        frame.append(cell);
      });
      section.append(frame);
    } else {
      const items = node('ul');
      for (const [index, item] of block.items.entries()) {
        const row = node('li');
        const itemText = node('div');
        itemText.append(showText('h4', item[locale], 'heading'));
        if (item[locale].body || editing()) itemText.append(showText('p', item[locale], 'body', ''));
        if (['shipping', 'returns'].includes(item.icon))
          itemText.append(node('u', locale === 'da' ? 'Læs om levering og retur' : 'Read about delivery and returns'));
        if (editing()) itemText.append(repeatTools.get(block).rows[index]);
        row.append(item.image ? showPicture(item.image, locale) : drawing(item.icon), itemText);
        items.append(row);
      }
      section.append(items);
    }
    return section;
  }

  const pictureCount = () => library().filter(asset => asset.type !== 'video/mp4').length;
  function controls() {
    const editable = canEdit && !readOnlyReason;
    if (readOnlyReason) status.textContent = readOnlyReason;
    if (live) send();
    save.disabled = busy || !editable || !dirty();
    links?.controls(busy || !editable, save.disabled);
    groups?.controls(busy || !editable);
    publish.hidden = !canPublish || !editable || (view?.page === 'links' && !links);
    publish.disabled = busy || publish.hidden || dirty() || !state?.draft || state.draft.revision === state.publishedRevision;
    rollback.hidden = publish.hidden || !state?.publishedRevision || state.canRollback !== true;
    rollback.disabled = busy || rollback.hidden;
    const full = savedBlocks().length >= blockLimit();
    insert.disabled = busy || !editable || full;
    toggle.disabled = busy;
    for (const add of choices.querySelectorAll('button')) add.disabled = busy || !editable || full || !available(add.dataset.kind) ||
      needsPicture(add.dataset.kind) && pictureCount() < (add.dataset.kind === 'gallery' ? 2 : 1) ||
      add.dataset.kind === 'announcement' && blocks.some(block => block.kind === 'announcement');
    for (const input of canvas.querySelectorAll('.shop-text, .shop-picture'))
      input.disabled = busy || !editable || input.matches('.shop-picture') && !pictureCount();
    for (const step of canvas.querySelectorAll('.shop-move button, .shop-edit :is(button, input, select), button.shop-edit'))
      step.disabled = busy || !editable || step.dataset.edge === 'true';
    for (const element of list.querySelectorAll('input, textarea, select, button')) {
      element.disabled = busy || !editable || element.dataset.edge === 'true';
    }
  }

  // The shop shows the campaign bar above everything else, so only the sections under it can change places.
  const movable = () => view ? blocks.filter(block => !block.slot && block.kind !== 'announcement' &&
    (block.page ?? 'home') === view.page && !(block.kind === 'cta' && view.page === 'product')) : [];
  // Reorder only editable peers on this page. Other pages and fixed slots stay put.
  function moveSection(block, to, top, step) {
    const peers = movable();
    const places = peers.map(peer => blocks.indexOf(peer));
    const next = peers.filter(peer => peer !== block).toSpliced(to, 0, block);
    places.forEach((place, index) => { blocks[place] = next[index]; });
    fields();
    paint();
    if (live) shop.show(block.id);
    status.textContent = types[block.kind] + ' er flyttet til plads ' + (to + 1) + ' af ' + peers.length + '.' +
      (dirty() ? ' Sektionerne er ikke gemt endnu.' : '');
    if (live) return;
    const bar = canvas.querySelectorAll('.shop-move')[to];
    // The bar stays under the pointer, so a second press moves the same section again.
    showSectionBar(bar, top);
    if (step) (bar.querySelector('[data-step="' + step + '"]:enabled') ?? bar.querySelector('button:enabled')).focus({preventScroll: true});
  }

  function removeSection(block) {
    if (!editable() || !window.confirm('Fjern ' + types[block.kind].toLowerCase() + onBoth + '?')) return false;
    blocks.splice(blocks.indexOf(block), 1);
    if (opened === block) shut();
    fields();
    paint();
    changed();
    return true;
  }

  // What the shop's own page needs to show the draft, and to know where staff may write.
  const files = new Map();
  const onPage = block => block.kind === 'announcement' || (block.page ?? 'home') === view.page;
  function send() {
    if (!live || !state) return;
    const locale = localeInput.value, open = editable(), peers = movable(), copy = {}, media = {}, sections = {};
    const shown = blocks.filter(onPage);
    for (const block of shown) {
      for (const id of [...pictures(block).map(image => image.preset ? '' : image.assetId), block.videoAssetId]) {
        if (!id) continue;
        if (files.has(id)) media[id] = files.get(id);
        else void load(id).then(({blob}) => {
          if (blob && files.get(id) !== blob) { files.set(id, blob); send(); }
        });
      }
      // On the menu and footer page the campaign bar is only shown. The five link texts are all staff can write there.
      if (!open || view.page === 'links') continue;
      const place = peers.indexOf(block);
      sections[block.id] = {name: types[block.kind], ...(place < 0 ? {} : {place: place + 1, count: peers.length})};
      for (const [path, holder, key] of texts(block, locale)) {
        const source = sources.get(holder)?.get(key);
        if (source) copy[block.id + ' ' + path] = {value: holder[key], label: source.label, max: source.input.maxLength,
          line: source.input.tagName === 'INPUT'};
      }
    }
    if (open) for (const {input, key, label} of links?.fields(locale) ?? [])
      copy['labels ' + key] = {value: input.value, label, max: input.maxLength, line: true};
    const labels = links?.values();
    shop.update('modules', {origin:profile?.shopOrigin, blocks: outgoing(canonical(savedBlocks().filter(onPage))),
      slots: outgoing(canonical(shown.filter(block => block.slot))), media, sections, fields: copy, tools: !clean,
      ...(labels && (state.draft?.labels || !sameLabels(labels)) ? {labels:outgoing(labels)} : {}),
      ...(groups ? {groups:outgoing(groups.values())} : {})});
  }
  function shut() {
    opened = undefined;
    shop?.panel();
  }
  function openPanel(block) {
    if (!live || !editable()) return;
    opened = block;
    fields();
    list.scrollTop = 0;
  }
  const byId = id => blocks.find(block => block.id === id && onPage(block));
  let closePreview;
  function showShop(url, locale) {
    const failed = 'Visningen kunne ikke åbnes. Gå tilbage til redigering og prøv igen.';
    const progress = node('p', 'Henter butikken…');
    progress.setAttribute('role', 'status');
    const field = id => document.querySelector('[data-field="' + id + '"][data-locale="' + locale + '"]')?.value;
    const handshake = roomPreviewHandshake({
      send() {
        const labels = links?.values();
        page.post(outgoing({type:'room-draft', blocks:canonical(savedBlocks()), ...(labels === undefined ? {} : {labels}),
          ...(groups ? {groups:groups.values()} : {}), ...roomPreviewTextFields(field)}));
      },
      rendered() { page.quiet(); progress.remove(); },
      failed() { page.remove(); progress.textContent = failed; },
    });
    const page = openShopPage(url, 'Butik med kladde', message => handshake.receive(message));
    // The local article selector owns the draft view. Mirror it outside the inert shop frame.
    if (fixed.articlePicker) {
      const source = fixed.articlePicker;
      const picker = source.cloneNode(true);
      picker.dataset.previewArticle = '';
      picker.value = source.value;
      picker.onchange = () => {
        const focused = document.activeElement === picker;
        source.value = picker.value;
        source.dispatchEvent(new Event('change'));
        paint();
        if (focused) canvas.querySelector('[data-preview-article]')?.focus({preventScroll:true});
      };
      canvas.append(picker);
    }
    canvas.append(progress);
    if (!page) { progress.textContent = failed; return; }
    closePreview = () => { handshake.close(); page.quiet(); };
    canvas.append(page.frame);
    handshake.start();
  }

  function paint() {
    closePreview?.();
    const shop = clean && fixed?.preview?.();
    root.toggleAttribute('data-shop-frame', Boolean(shop));
    const locale = localeInput.value;
    const peers = movable();
    const page = site?.pageFor(view?.page);
    site?.outline(page, blocks, locale);
    site?.restore();
    root.toggleAttribute('data-clean-view', clean);
    for (const input of document.querySelectorAll('#cms-preview textarea')) input.readOnly = clean;
    toolbar.hidden = !view || view.page === 'links';
    toggle.textContent = clean ? 'Redigér sektioner' : 'Vis uden værktøjer';
    toggle.setAttribute('aria-pressed', String(clean));
    insert.hidden = clean;
    const campaigns = live ? blocks.filter(block => block.kind === 'announcement') : [];
    jump.hidden = !peers.length && !campaigns.length;
    jump.replaceChildren(new Option('Gå til sektion', ''), ...campaigns.map(block => new Option(types[block.kind], block.id)),
      ...peers.map((block, index) => new Option((index + 1) + '. ' + types[block.kind], block.id)));
    toolbar.querySelector('[data-count]').textContent = peers.length + ' frie på siden · ' + savedBlocks().length + ' af ' + blockLimit() + ' i alt';
    const show = (block, shown) => {
      if (!editing()) return canvas.append(shown);
      const index = peers.indexOf(block);
      const moving = index >= 0 && peers.length > 1;
      const slot = moving ? visualSection(shown, {
        index, count: peers.length, name: types[block.kind], allowed: editable,
        move: (to, top, step) => moveSection(block, to, top, step),
      }) : node('div');
      const bar = moving ? slot.firstChild : node('div');
      if (!moving) {
        bar.className = 'shop-single';
        bar.append(node('span', types[block.kind]));
        slot.append(bar, shown);
      }
      bar.lang = 'da';
      const remove = button('Fjern', () => {
        if (!removeSection(block)) return;
        const next = movable()[Math.max(0, Math.min(index, movable().length - 1))];
        if (next) focusBlock(next);
        else insert.focus();
      }, 'Fjern ' + types[block.kind].toLowerCase() + (index < 0 ? '' : ' ' + (index + 1)));
      remove.classList.add('shop-edit');
      bar.append(remove);
      const tools = repeatTools.get(block);
      if (tools) slot.append(tools.add);
      const options = settings.get(block);
      if (options) slot.append(options);
      canvas.append(slot);
    };
    if (!links) {
      const unavailable = 'Menu og sidefod er ikke tilgængelige for denne butik.';
      if (view?.page === 'links') status.textContent = unavailable;
      else if (status.textContent === unavailable) status.textContent = '';
    }
    if (live) {
      menuHome.after(menu);
      canvas.replaceChildren();
      return controls();
    }
    canvas.lang = locale;
    canvas.dataset.width = widthInput.value;
    menuHome.after(menu);
    canvas.replaceChildren();
    if (shop) {
      menu.hidden = root.querySelector('#shop-footer').hidden = jump.hidden = true;
      showShop(shop, locale);
      return;
    }
    if (view) {
      const campaign = blocks.find(block => block.kind === 'announcement');
      menu.hidden = root.querySelector('#shop-footer').hidden = !links || Boolean(fixed?.standalone);
      if (!fixed?.standalone) {
        if (fixed?.campaign) canvas.append(fixed.campaign);
        if (campaign && (!clean || !ended(campaign) && !fixed?.campaign)) {
          if (fixed?.campaign) canvas.append(node('p', 'Kampagnebaren nedenfor vises først, når butikkens kampagne er slut.'));
          show(campaign, showSection(campaign, locale));
        }
        if (fixed) canvas.append(menu);
      }
      if (fixed?.daOnly && locale !== 'da') canvas.append(node('p', 'Kun den danske side er offentlig. Den engelske tekst gemmes sammen med den danske.'));
      function renderSlot(key) {
        const block = blocks.find(b => b.slot === key && (b.page ?? 'home') === view.page);
        if (!block) return document.createDocumentFragment();
        const section = node('section');
        section.dataset.previewOf = block.id;
        section.className = 'site-slot';
        if (block.kind === 'pictureGrid') {
          if (block.items.length || editing()) section.append(showSection(block, locale));
          if (editing()) section.append(repeatTools.get(block).add);
        } else {
          section.append(showText('h2', block[locale], 'heading'), showText('p', block[locale], 'body'));
        }
        return section;
      }
      for (const part of fixed?.before ?? []) canvas.append(typeof part === 'function' ? part(renderSlot) : part);
    }
    const visible = view ? peers : blocks.filter(block => !block.slot);
    if (!visible.length && !clean) {
      const empty = node('p', view ? 'Vælg Tilføj sektion for at indsætte tekst, billeder eller andre moduler her.'
        : 'Tilføj et modul for at se, hvordan det ser ud i butikken.');
      empty.lang = 'da';
      canvas.append(empty);
    }
    const pages = pageChoices();
    const place = block => block.kind === 'announcement' ? 0 : pages.findIndex(([id]) => id === (block.page ?? 'home')) + 1;
    const labelled = !view && visible.some(block => place(block) > 1);
    let group = 0;
    for (const block of visible.toSorted((a, b) => place(a) - place(b))) {
      if (labelled && place(block) !== group) {
        group = place(block);
        const label = node('p', pages[group - 1]?.[1] ?? block.page);
        label.className = 'room-module-page';
        label.lang = 'da';
        canvas.append(label);
      }
      if (block.images || lists[block.kind] || block.kind === 'announcement') {
        const shown = showSection(block, locale);
        shown.dataset.previewOf = block.id;
        show(block, shown);
        continue;
      }
      const copy = block[locale];
      const section = node('section');
      section.className = 'room-content-block room-content-' + block.kind;
      section.dataset.kind = block.kind;
      section.dataset.previewOf = block.id;
      if (paired(block.kind)) {
        const items = node(block.kind === 'steps' ? 'ol' : 'ul');
        items.className = 'room-content-' + block.kind;
        items.dataset.kind = block.kind;
        items.dataset.previewOf = block.id;
        for (const [index, item] of copy.items.entries()) {
          const row = node('li');
          row.className = 'room-content-block';
          row.append(showText('h3', item, 'heading'), showText('p', item, 'text', ''));
          if (editing()) row.append(repeatTools.get(block).rows[index]);
          items.append(row);
        }
        show(block, items);
        continue;
      }
      if (block.kind === 'faq') {
        const details = node('details');
        if (editing()) details.open = true;
        details.append(showText('summary', copy, 'heading'), showText('p', copy, 'body', ''));
        section.append(details);
      } else {
        section.append(showText('h3', copy, 'heading'));
        if (block.kind !== 'cta') section.append(showText('p', copy, 'body', ''));
        if (block.kind === 'callout' && block.page === 'product')
          section.append(node('u', locale === 'da' ? 'Levering og retur' : 'Delivery and returns'));
        if (block.kind === 'cta' || block.kind === 'callout' && opens(block, 'product')) {
          const previewLink = block.kind === 'cta' ? showText('span', copy, 'label', '') : node('span', cta[locale]);
          previewLink.className = 'room-module-cta';
          section.append(previewLink);
        }
      }
      show(block, section);
    }
    if (fixed) canvas.append(...fixed.after);
    controls();
  }

  function focusBlock(block, position) {
    const shown = canvas.querySelector('[data-preview-of="' + block.id + '"]');
    const item = position === undefined ? shown : shown?.querySelectorAll('li, tr:has(td), .room-module-pictures > div')[position];
    const field = item?.querySelector('textarea, .shop-picture');
    field?.focus({preventScroll: true});
    item?.scrollIntoView({block: 'center'});
  }

  // Beside a long list the preview scrolls on its own, so bring the module being edited into it.
  function follow(id) {
    const shown = canvas.querySelector('[data-preview-of="' + id + '"]');
    const frame = canvas.parentElement;
    if (shown) frame.scrollTop += shown.getBoundingClientRect().top - frame.getBoundingClientRect().top - 12;
  }
  list.addEventListener('focusin', event => {
    const id = event.target.closest('[data-module-id]')?.dataset.moduleId;
    if (id) follow(id);
  });

  function mountRichField(label, input, copy, key, field, max) {
    const shell = node('div');
    shell.className = 'shop-rich';
    shell.hidden = true;
    const toolbar = node('div');
    toolbar.className = 'shop-rich-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'Tekstformatering');
    const surface = node('div');
    surface.className = 'shop-rich-surface';
    surface.contentEditable = 'true';
    surface.setAttribute('role', 'textbox');
    surface.lang = input.lang;
    const fieldName = label.childNodes[0]?.textContent ?? '';
    input.setAttribute('aria-label', fieldName);
    const showSurface = () => {
      paintRoomRichText(surface, copy[key], field);
      input.hidden = true;
      input.setAttribute('aria-hidden', 'true');
      surface.hidden = false;
      surface.setAttribute('aria-label', fieldName);
      surface.focus();
    };
    const commit = () => {
      const next = readRoomRichEditor(surface, field, max);
      if (next == null) return;
      copy[key] = next;
      input.dataset.rich = typeof next === 'string' ? '' : 'doc';
      input.value = roomRichPlain(next);
      input.dispatchEvent(new Event('input'));
    };
    const command = name => {
      if (input.hidden !== true) showSurface();
      else surface.focus();
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !surface.contains(selection.anchorNode)) {
        const range = document.createRange();
        range.selectNodeContents(surface);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      if (name === 'link') {
        const path = window.prompt('Intern sti, der starter med /');
        if (path?.startsWith('/') && !path.startsWith('//')) document.execCommand('createLink', false, path);
      } else document.execCommand(name);
      commit();
    };
    for (const [name, text] of field === 'heading' ? [['italic', 'Kursiv']] : [['bold', 'Fed'], ['italic', 'Kursiv'], ['link', 'Link'], ['insertUnorderedList', 'Liste']]) {
      const control = button(text, () => command(name), text);
      control.type = 'button';
      toolbar.append(control);
    }
    surface.addEventListener('input', commit);
    let closing = 0;
    const close = event => {
      if (shell.contains(event.relatedTarget) || event.relatedTarget === input) return;
      // Hide after the next click lands. Collapsing the toolbar on blur moves the control under the pointer.
      clearTimeout(closing);
      closing = setTimeout(() => {
        if (shell.contains(document.activeElement) || document.activeElement === input) return;
        shell.hidden = true;
        surface.hidden = true;
        surface.removeAttribute('aria-label');
        input.hidden = false;
        input.removeAttribute('aria-hidden');
      }, 200);
    };
    surface.addEventListener('focusout', close);
    input.addEventListener('focusout', close);
    input.addEventListener('focus', () => {
      clearTimeout(closing);
      shell.hidden = false;
      if (copy[key]?.type === 'doc') showSurface();
      else surface.hidden = true;
    });
    surface.hidden = true;
    shell.append(toolbar, surface);
    label.append(shell);
  }

  function fields(focusId, focusControl) {
    list.replaceChildren();
    const locale = localeInput.value;
    if (live && opened && !(blocks.includes(opened) && onPage(opened))) shut();
    const rows = blocks.filter(b => !b.slot || view && (b.page ?? 'home') === view.page);
    for (const [index, block] of rows.entries()) {
      const field = node('fieldset');
      const options = node('details');
      options.lang = 'da';
      options.className = 'shop-edit shop-options';
      options.append(node('summary', 'Indstillinger'));
      const settingsParent = inline() ? options : field;
      settings.delete(block);
      field.dataset.moduleId = block.id;
      // Beside the shop's page a section changes places among those a visitor can see change places.
      const peers = live ? movable() : [], place = peers.indexOf(block);
      const [first, last] = live ? [place <= 0, place === peers.length - 1] : [index === 0, index === rows.length - 1];
      const title = node('legend', live ? place < 0 ? types[block.kind] : (place + 1) + ' af ' + peers.length + ' · ' + types[block.kind]
        : (index + 1) + '. ' + types[block.kind]);
      const move = (offset, control) => {
        if (live) {
          if (editable() && peers[place + offset]) moveSection(block, place + offset);
          return (list.querySelector('[data-control="' + control + '"]:enabled') ?? list.querySelector('[data-control]:enabled'))?.focus();
        }
        const to = index + offset;
        if (to < 0 || to >= rows.length) return;
        const here = blocks.indexOf(block), there = blocks.indexOf(rows[to]);
        [blocks[here], blocks[there]] = [blocks[there], blocks[here]];
        fields(block.id, to === 0 && control === 'up' ? 'down' : to === rows.length - 1 && control === 'down' ? 'up' : control);
        paint();
      };
      const tools = node('div'); tools.className = 'actions';
      const up = button('Flyt op', () => move(-1, 'up'), 'Flyt modul ' + (index + 1) + ' op');
      const down = button('Flyt ned', () => move(1, 'down'), 'Flyt modul ' + (index + 1) + ' ned');
      up.dataset.edge = String(first); down.dataset.edge = String(last);
      up.dataset.control = 'up'; down.dataset.control = 'down';
      if (!live || peers.length > 1 && place >= 0) tools.append(up, down);
      if (!block.slot || !live) tools.append(button('Fjern', () => {
        if (live) return void removeSection(block);
        blocks.splice(blocks.indexOf(block), 1);
        const adjacent = rows[index + 1] ?? rows[index - 1];
        fields(adjacent?.id, paired(adjacent?.kind) ? 'item-0' : 'heading'); paint();
        if (!adjacent) choices.querySelector('button')?.focus();
      }, 'Fjern modul ' + (index + 1)));
      field.append(title, tools);
      function edit(parent, copy, key, labelText, max, control = key) {
        const label = node('label', inLanguage(labelText, languages[locale]));
        const rich = roomRichField(key);
        const input = node(key === 'body' || key === 'text' ? 'textarea' : 'input');
        input.dataset.control = control;
        input.value = roomRichPlain(copy[key]);
        input.maxLength = max;
        input.lang = locale;
        if (!sources.has(copy)) sources.set(copy, new Map());
        sources.get(copy).set(key, {input, label: label.textContent});
        input.addEventListener('input', () => {
          if (input.dataset.rich !== 'doc') copy[key] = input.value;
          if (view) {
            changed();
            controls();
          } else paint();
        });
        label.append(input);
        if (rich) mountRichField(label, input, copy, key, rich, max);
        parent.append(label);
      }
      function choose(parent, labelText, options, value, change) {
        const label = node('label', labelText);
        const input = node('select');
        for (const [key, text] of options) input.append(Object.assign(node('option', text), {value: key}));
        input.value = value;
        input.addEventListener('change', () => { change(input.value); paint(); if (view) changed(); });
        label.append(input);
        parent.append(label);
      }
      function editPicture(parent, image, control = 'alt') {
        if (live) parent.append(button(pictureId(image) ? 'Skift billede' : 'Vælg et billede', () => editPhoto(image)));
        else if (!view) pick(parent, 'Billede', id => !isVideo(id), pictureId(image), value => chooseImage(image, value));
        edit(parent, image.alt, locale, 'Beskriv billedet for blinde', 240, control);
      }
      function editAction() {
        const visibleTargets = Object.entries(targets).filter(([key]) => opens(block, key) || key === block.action?.target);
        choose(settingsParent, 'Knap', [['', 'Ingen knap'], ...visibleTargets.map(([key, target]) => [key, target.label])],
          block.action?.target ?? '', value => {
            const {label, ...copy} = targets[value] ?? {};
            if (value) block.action = {target: value, ...copy};
            else delete block.action;
            fields(block.id, 'action');
            if (inline()) settings.get(block).open = true;
          });
        settingsParent.lastChild.querySelector('select').dataset.control = 'action';
        if (block.action) edit(field, block.action, locale, 'Knaptekst', 80, 'action-text');
      }
      // Each source is one list; the paired kinds keep one per language and change them together.
      function repeat(name, sources, {min, max, make}, draw) {
        const count = sources[0].length;
        const rows = [];
        const change = (position, apply) => {
          if (!editable()) return;
          sources.forEach(apply);
          fields(block.id, 'item-' + position);
          paint();
          if (view) changed();
          if (inline()) focusBlock(block, position);
        };
        for (let position = 0; position < count; position += 1) {
          const row = node('fieldset');
          row.append(node('legend', name + ' ' + (position + 1)));
          const itemTools = node('div');
          itemTools.className = 'actions';
          const itemName = name.toLowerCase() + ' ' + (position + 1);
          const reorder = offset => change(position + offset, items => {
            const [moved] = items.splice(position, 1);
            items.splice(position + offset, 0, moved);
          });
          const earlier = button('Op', () => reorder(-1), 'Flyt ' + itemName + ' op');
          const later = button('Ned', () => reorder(1), 'Flyt ' + itemName + ' ned');
          const remove = button('Fjern', () => change(Math.min(position, count - 2),
            items => items.splice(position, 1)), 'Fjern ' + itemName);
          earlier.dataset.edge = String(position === 0);
          later.dataset.edge = String(position === count - 1);
          remove.dataset.edge = String(count <= min);
          itemTools.append(earlier, later, remove);
          if (inline()) {
            itemTools.lang = 'da';
            itemTools.classList.add('shop-edit', 'shop-row');
            rows.push(itemTools);
          }
          row.append(itemTools);
          draw(row, position);
          if (inline() && block.kind === 'trust') itemTools.prepend(row.querySelector('select').parentElement);
          field.append(row);
        }
        const add = button('Tilføj ' + name.toLowerCase(), () => change(count, (items, source) => items.push(make(source))));
        add.dataset.edge = String(count >= max);
        if (inline()) {
          add.lang = 'da';
          add.classList.add('shop-edit', 'shop-more');
          repeatTools.set(block, {rows, add});
        }
        field.append(add);
      }
      const copy = block[locale];
      // The compact button opens the product page, so it would do nothing there. The campaign bar is on every page.
      if (block.kind !== 'announcement' && !block.slot && (profile || block.kind !== 'cta'))
        choose(field, 'Vises på', pageChoices().filter(([id]) => block.kind !== 'cta' || id !== 'product'),
          block.page ?? 'home', value => {
            block.page = value;
            if (!live) return;
            fields();
            shop.say(types[block.kind] + ' vises nu på siden ' + pageChoices().find(([id]) => id === value)?.[1] + '.', 5000);
          });
      if (paired(block.kind)) {
        field.append(node('p', 'Tilføj, flyt og fjern punkter' + (onBoth && onBoth + ' samtidig') + '.'));
        const locales = Object.keys(languages);
        repeat(block.kind === 'steps' ? 'Trin' : 'Fordel', locales.map(language => block[language].items),
          {min: 1, max: sectionLimits.items, make: source => starter(block.kind, locales[source]).items[0]}, (row, position) => {
            edit(row, copy.items[position], 'heading', 'Overskrift', sectionLimits.heading, 'item-' + position);
            edit(row, copy.items[position], 'text', 'Tekst', sectionLimits.text);
          });
      } else if (block.kind === 'cta') {
        edit(field, copy, 'heading', 'Overskrift', sectionLimits.heading);
        edit(field, copy, 'label', 'Knaptekst', sectionLimits.label);
        field.append(node('p', 'Knappen åbner produktsiden' + (pageShop.blender ? ' for Mint-blenderen.' : '.')));
      } else if (lists[block.kind] || block.kind === 'hero' || block.kind === 'announcement') {
        edit(field, copy, 'heading', 'Overskrift', 100);
        edit(field, copy, 'body', 'Tekst (kan være tom)', 500);
        if (block.kind === 'announcement') {
          field.append(node('p', 'Baren vises øverst på sider med fælles menu. Butikkens aktive kampagne har forrang.'));
          const label = node('label', 'Kampagnen slutter (kan være tom)');
          const input = Object.assign(node('input'), {type: 'datetime-local', value: block.endsAt ? localTime(block.endsAt) : ''});
          input.addEventListener('input', () => {
            if (input.value) block.endsAt = new Date(input.value).toISOString();
            else delete block.endsAt;
            paint();
          });
          label.append(input);
          settingsParent.append(label, node('p', 'Butikken tæller ned og fjerner baren på det tidspunkt. Skriv kun en rigtig slutdato.'));
          editAction();
        } else if (block.kind === 'hero') {
          editPicture(field, block.images[0]);
          pick(settingsParent, 'Video', isVideo, block.videoAssetId,
            value => { if (value) block.videoAssetId = value; else delete block.videoAssetId; }, 'Ingen video');
          settingsParent.append(node('p', 'Billedet vises, indtil videoen er klar, og når kunden har slået bevægelse fra.'));
          editAction();
        } else {
          const list = lists[block.kind];
          if (block.kind === 'comparison') {
            edit(field, block.columns[locale], 'ours', 'Navn på vores side', 100);
            edit(field, block.columns[locale], 'theirs', 'Navn på den anden side', 100);
            field.append(node('p', 'Skriv kun det, vi kan dokumentere, og nævn ikke en konkurrent ved navn.'));
          }
          repeat(list.name, [block[list.key]], list, (row, position) => {
            const item = block[list.key][position];
            if (block.kind === 'comparison') {
              edit(row, item[locale], 'ours', 'Vores', 100, 'item-' + position);
              edit(row, item[locale], 'theirs', 'Den anden', 100);
              return;
            }
            edit(row, item[locale], 'heading', 'Overskrift', 100, 'item-' + position);
            edit(row, item[locale], 'body', 'Tekst (kan være tom)', block.kind === 'trust' ? 160 : 240);
            if (item.image) editPicture(row, item.image);
            else choose(row, 'Ikon', Object.entries(icons).map(([key, [label]]) => [key, label]), item.icon, value => { item.icon = value; });
          });
        }
      } else {
        edit(field, copy, 'heading', block.kind === 'faq' ? 'Spørgsmål' : 'Overskrift', 100);
        edit(field, copy, 'body', block.kind === 'faq' ? 'Svar' : 'Tekst', 500);
        if (block.kind === 'imageText') editPicture(field, block.images[0]);
        if (block.kind === 'gallery') {
          field.append(node('p', 'Vælg to til seks forskellige billeder.' + (onBoth && ' Rækkefølgen gælder begge sprog.')));
          repeat('Billede', [block.images], {min: 2, max: Math.min(6, pictureCount()), make: picture},
            (row, position) => editPicture(row, block.images[position], 'item-' + position));
        }
      }
      if (options.childElementCount > 1) settings.set(block, options);
      if (live && block === opened) shop.panel(title.textContent, list);
      if (live ? block === opened : !block.slot) list.append(field);
    }
    controls();
    if (!inline() && focusId) list.querySelector('[data-module-id="' + focusId + '"] [data-control="' + focusControl + '"]')?.focus();
  }

  function report(message) {
    status.textContent = message;
    if (view) status.scrollIntoView({block: 'nearest'});
  }
  async function update(kind) {
    if (busy || readOnlyReason) return;
    if (kind === 'draft' && save.disabled || kind === 'publish' && publish.disabled || kind === 'rollback' && rollback.disabled) return;
    const input = { context, document: pageShop.document, expectedVersion: state.version };
    if (profile) input.includesV5 = true;
    if (state?.supportsV7 === true) input.includesV7 = true;
    if (kind === 'draft') {
      if (links) {
        const invalid = links.invalid();
        if (invalid) return report(invalid + ' · Brug en kort tekst med bogstaver eller tal og uden kode.');
        const labels = links.values();
        if (state.draft?.labels || !sameLabels(labels)) input.labels = labels;
      }
      if (groups) {
        const invalid = groups.invalid();
        if (invalid) return report(invalid + ' · Skriv et kort navn med bogstaver eller tal, og brug almindelig tekst uden kode.');
        input.groups = groups.values();
      }
      input.blocks = canonical(savedBlocks());
      if (input.blocks.some(roomHasRichText) && state?.supportsV7 !== true)
        return report('Formateret tekst kan gemmes, når butikkens CMS kan tage imod den.');
      if (input.blocks.length > blockLimit()) return report('Der er for mange sektioner. Fjern en sektion, før du gemmer.');
      const duplicate = input.blocks.findIndex(block => block.kind === 'gallery' &&
        block.images.some((image, i) => pictureId(image) && block.images.findIndex(other => pictureId(other) === pictureId(image)) !== i));
      if (duplicate !== -1) return report('Vælg forskellige billeder i modul ' + (duplicate + 1) + '.');
      const invalid = input.blocks.findIndex(block => !validRoomBlock(block));
      if (invalid !== -1) {
        const block = input.blocks[invalid];
        const page = block.kind === 'announcement' ? 'Fælles' : pageChoices().find(([id]) => id === (block.page ?? 'home'))?.[1];
        const where = view ? page + ' · ' + types[block.kind] + ' · ' : '';
        return report(where + (pictures(input.blocks[invalid]).every(isRoomImage)
          ? 'Udfyld alle felter' + inBoth + ' i modul ' + (invalid + 1) + '. Brug almindelig tekst.'
          : 'Vælg billeder i modul ' + (invalid + 1) + ', og beskriv dem' + inBoth + '.'));
      }
    } else {
      input.revision = kind === 'publish' ? state.draft.revision : state.publishedRevision;
      input.confirmed = true;
      if (state.draft?.labels) input.includesLabels = true;
    }
    busy = true;
    controls();
    try {
      const next = await call('room-modules-' + kind, input);
      if (input.labels && (!validRoomLabels(next?.draft?.labels) || !sameLabels(input.labels, next.draft.labels)) ||
          input.groups && (!validRoomGroups(next?.draft?.groups) || fingerprint(input.groups) !== fingerprint(next.draft.groups)) ||
          kind === 'draft' && profile && (!validRoomBlocks(next?.draft?.blocks) ||
            fingerprint(input.blocks) !== fingerprint(canonical(next.draft.blocks)))) {
        // The write may have succeeded. Neither the old version nor this response is safe to use again.
        readOnlyReason = 'Din kladde kan være gemt. Kopiér dine ændringer, og genindlæs siden for at tjekke dem.';
        return report(readOnlyReason);
      }
      state = next;
      if (kind === 'draft') {
        baseline = JSON.stringify(input.blocks);
        savedGroups = JSON.stringify(input.groups);
      }
      const together = groups ? 'Sektioner og menu' : 'Sektioner og links';
      if (groups || state.draft?.labels) return report(kind === 'draft' ? together + ' er gemt. Butikken er uændret.'
        : kind === 'publish' ? together + ' er udgivet.' : 'Forrige visning er gendannet. Din kladde er uændret.');
      report(kind === 'draft' ? 'Modulkladden er gemt. Butikken er uændret.'
        : kind === 'publish' ? 'Modulerne er udgivet i butikken.' : 'Forrige visning er gendannet. Din kladde er uændret.');
    } catch (issue) {
      report(issue.message === 'stale_version' || issue.message === 'stale_revision'
        ? 'Der findes en nyere version. Kopiér evt. dine ændringer, og genindlæs siden.'
        : issue.message === 'campaign_ended' ? 'Kampagnens sluttidspunkt er passeret. Ret det i kampagnebaren, og gem igen.'
        : issue.message === 'unavailable_image' ? 'En valgt fil kan ikke bruges. Vælg en billedfil som billede og en MP4-fil som video.'
        : 'Ændringen kunne ikke gennemføres. Din kladde står stadig på skærmen.');
    } finally { busy = false; controls(); }
  }

  for (const [kind, label] of Object.entries(types)) {
    if (!roomSectionHasPreview(kind)) continue;
    const add = button('', () => {
      if (!editable() || add.disabled || add.hidden) return;
      const block = create(kind, profile?.brand);
      if (view) {
        if (!chooser.open) return;
        chooser.close();
        if (kind !== 'announcement') block.page = view.page;
      }
      blocks.push(block);
      if (live) {
        // On a phone the panel would cover the section, and its words are written on the page.
        if (window.innerWidth >= 900 || kind === 'announcement') openPanel(block);
        else fields();
        paint();
        changed();
        return shop.show(block.id);
      }
      fields(block.id, paired(kind) ? 'item-0' : 'heading');
      paint();
      if (view) {
        changed();
        if (kind === 'announcement') canvas.querySelector('.room-content-announcement textarea')?.focus();
        else focusBlock(block);
      }
    }, 'Tilføj ' + label.toLocaleLowerCase('da-DK'));
    add.dataset.kind = kind;
    add.className = 'quiet shop-add-card';
    add.hidden = !available(kind);
    const frame = document.createElement('iframe');
    frame.title = '';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('inert', '');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    const preview = node('div');
    preview.className = 'shop-add-preview';
    preview.append(frame);
    add.append(preview, node('span', label));
    choices.append(add);
  }
  localeInput.addEventListener('change', () => { fields(); paint(); paintChoicePreviews(); });
  widthInput.addEventListener('change', paint);
  save.addEventListener('click', () => { void update('draft'); });
  publish.addEventListener('click', () => confirm('publish'));
  rollback.addEventListener('click', () => confirm('rollback'));

  call('room-modules-read', {context, document: pageShop.document}).then(async result => {
    const saved = result.draft?.labels;
    if (saved !== undefined && !validRoomLabels(saved)) throw new Error('invalid_content');
    if (saved !== undefined && result.supportsLabels !== true) {
      // A section-only write could discard the saved captions on an older server.
      readOnlyReason = 'Sektionerne kan kun læses, fordi de gemte linktekster ikke kan redigeres her. Genindlæs siden senere.';
    }
    const stored = result.draft?.blocks ?? [];
    if (!validRoomBlocks(stored) || result.draft?.groups && !validRoomGroups(result.draft.groups)) throw new Error('invalid_content');
    if (canEdit && result.supportsV5 === true) {
      const base = {context, document:pageShop.document};
      const data = await call('room-site-preview', base).catch(() => null);
      if (data) {
        site = mountSite(data, document.body.dataset.site, {
          call:(operation, input) => call(operation, {...base, ...input}),
          request:({source, key}) => loadMedia({...base, source, key}), photo:showFile, product, groups:() => groups?.values(),
        });
        profile = data.profile;
        template = templateState(profile, stored, canonical);
        presets = Object.keys(profile.presets).map(assetId => ({assetId, type:'image/webp'}));
        filterChoices();
      } else if (roomModulesVersion(stored) === 5) {
        readOnlyReason = 'Sidernes opsætning kunne ikke hentes. Genindlæs siden, før du redigerer.';
      }
    }
    state = result;
    if (canEdit && result.supportsLabels === true) {
      const together = result.groupKeys ? 'sektioner og menu' : 'sektioner og links';
      const change = message => {
        status.textContent = [message, dirty() ? 'S' + together.slice(1) + ' er ikke gemt endnu.' : ''].filter(Boolean).join(' ');
        controls();
      };
      if (result.groupKeys) {
        groups = mountGroups(root, result.groupKeys, result.draft?.groups, change);
        savedGroups = JSON.stringify(groups.values());
      }
      links = mountLinkLabels(root, saved, () => change(), () => void update('draft'));
      document.querySelector('[data-links-save]').textContent = save.textContent = 'Gem ' + together;
      publish.textContent = 'Udgiv ' + together;
      rollback.textContent = 'Fortryd udgivelsen af ' + together;
      root.querySelector('.shop-note').textContent = 'Sektioner, menu og sidefod gemmes samlet' + onBoth + '.';
      links.show(live ? null : view);
    }
    blocks = template?.blocks ?? structuredClone(stored);
    baseline = JSON.stringify(canonical(savedBlocks()));
    root.hidden = false;
    if (site) document.querySelector('[data-shop-page]').dispatchEvent(new Event('profile-ready'));
    if (!site || !view) { fields(); paint(); }
    void call('room-media-list', {context, document: pageShop.document}).then(({assets}) => {
      approved = assets;
      mediaNote.textContent = pictureCount() >= 2 ? '' : pictureCount() === 1
        ? 'Billedgalleriet kræver to forskellige godkendte billeder.'
        : 'Billedsektioner kan tilføjes, når der er godkendte billeder.';
      if (!blocks.some(block => pictures(block).length)) return controls();
      // A slow file list must not take the caret from a page editor. Photos already use the media cache.
      if (live && list.contains(document.activeElement)) return controls();
      if (view && !live && !blocks.some(block => block.videoAssetId)) {
        for (const block of blocks) {
          const add = block.kind === 'gallery' && repeatTools.get(block)?.add;
          if (add) add.dataset.edge = String(block.images.length >= Math.min(6, pictureCount()));
        }
        return controls();
      }
      fields();
      paint();
    }).catch(() => { mediaNote.textContent = 'Billederne kunne ikke hentes. Genindlæs for at tilføje billedsektioner.'; });
  }).catch(issue => {
    if (issue.message === 'unknown_operation') {
      document.getElementById('shop-modules-wait').textContent = 'Sektioner er ikke slået til for denne butik.';
      return;
    }
    report('Indholdsmoduler kunne ikke hentes. Genindlæs for at prøve igen.');
    root.querySelector('[data-module-controls]').hidden = true;
    root.hidden = false;
  });

  return {
    // What staff do on the shop's own page.
    live: {
      text(field, value) {
        const [id, path] = String(field).split(' ');
        if (!live || !editable() || typeof value !== 'string' && value?.type !== 'doc') return;
        if (id === 'labels' && typeof value !== 'string') return;
        const locale = localeInput.value;
        let input;
        if (id === 'labels') input = links?.fields(locale).find(item => item.key === path)?.input;
        else {
          const block = byId(id);
          const found = block && texts(block, locale).find(([name]) => name === path);
          input = found && sources.get(found[1])?.get(found[2])?.input;
        }
        if (!input || input.disabled) return;
        if (typeof value === 'string') input.value = value.slice(0, input.maxLength);
        else {
          const holder = texts(byId(String(field).split(' ')[0]), localeInput.value).find(([name]) => name === String(field).split(' ')[1]);
          if (holder) holder[1][holder[2]] = value;
          input.dataset.rich = 'doc';
          input.value = roomRichPlain(value).slice(0, input.maxLength);
        }
        input.dispatchEvent(new Event('input'));
      },
      picture({block, path}) {
        if (!live || !editable()) return;
        const [group, index] = String(path).split('.');
        const found = byId(block)?.[group]?.[index];
        const image = group === 'items' ? found?.image : group === 'images' ? found : undefined;
        if (image) editPhoto(image);
      },
      section({block: id, action}) {
        const block = byId(id);
        if (!live || !block || !editable()) return;
        const peers = movable(), place = peers.indexOf(block);
        if (action === 'settings') return openPanel(block);
        const next = place + (action === 'up' ? -1 : 1);
        if (place >= 0 && peers[next]) moveSection(block, next);
      },
      close: shut,
    },
    setWidth(width) {
      widthInput.value = width;
      canvas.dataset.width = width;
    },
    setView(next, framed = false) {
      if (picker.open) picker.close();
      if (chooser.open) chooser.close();
      clean = false;
      view = canEdit ? next : null;
      live = Boolean(view) && framed;
      shut();
      if (!live) root.querySelector('.module-workspace').prepend(list);
      fixed = live ? null : site ? site.viewFor(view) : view?.page === 'product' ? product(view.locale) : null;
      filterChoices();
      if (view) localeInput.value = view.locale;
      links?.show(live ? null : view);
      if (state) { fields(); paint(); }
    },
  };
}
