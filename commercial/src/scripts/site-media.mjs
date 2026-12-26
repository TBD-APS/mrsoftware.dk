// "Billeder og film": every place for a picture or a film, what it must show, and where it sits on the page.
// The packaged preview says which places are filled, so the list and the page cannot disagree.
import { mediaFormat, mediaPages, mediaSlots } from '../../../cms/site-media-slots.mjs';

const byId = id => document.getElementById(id);
const panel = byId('cms-media'), pageButtons = byId('cms-media-pages'), list = byId('cms-media-list'), frame = byId('cms-media-frame');
const pageHtml = page => (page === 'home' ? byId('cms-layout').getAttribute('data-layout-da') : panel.getAttribute('data-page-' + page));
const hashPrefix = '#media-';
const phone = matchMedia('(max-width: 55rem)');

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function start() {
  const filled = new Set();
  for (const page of Object.keys(mediaPages)) {
    const doc = new DOMParser().parseFromString(pageHtml(page), 'text/html');
    for (const place of doc.querySelectorAll('[data-media-slot]:not([data-media-empty])')) filled.add(place.dataset.mediaSlot);
  }
  const count = slots => `${slots.filter(slot => filled.has(slot.id)).length} af ${slots.length}`;
  byId('cms-media-count').textContent = count(mediaSlots) + ' på plads';
  let shownPage, selected;

  // The picture itself is the answer to a click, so it comes into view inside the page and, on a phone, on the screen.
  function mark() {
    const doc = frame.contentDocument;
    for (const place of doc?.querySelectorAll('[data-media-shown]') ?? []) place.removeAttribute('data-media-shown');
    for (const row of list.querySelectorAll('button')) {
      row.setAttribute('aria-pressed', String(row.dataset.slot === selected));
      // Beside the page the list scrolls on its own, so the chosen row follows without moving the window.
      if (row.dataset.slot === selected) {
        const box = row.getBoundingClientRect(), view = list.getBoundingClientRect();
        if (box.top < view.top || box.bottom > view.bottom) list.scrollTop += box.top - view.top;
      }
    }
    const place = selected && doc?.querySelector(`[data-media-slot="${selected}"]`);
    if (!place) return;
    place.setAttribute('data-media-shown', '');
    // Leave room above it for the heading it belongs to.
    const view = doc.documentElement;
    view.scrollTo(0, view.scrollTop + place.getBoundingClientRect().top - 96);
  }
  function select(id, { reveal = false } = {}) {
    selected = id;
    history.replaceState(null, '', hashPrefix + id);
    mark();
    if (reveal && phone.matches) frame.scrollIntoView({ block: 'start' });
  }
  function showPage(page) {
    if (page === shownPage) return;
    shownPage = page;
    for (const button of pageButtons.children) button.setAttribute('aria-pressed', String(button.dataset.page === page));
    list.replaceChildren(...mediaSlots.filter(slot => slot.page === page).map(slot => {
      const row = element('button');
      row.type = 'button';
      row.dataset.slot = slot.id;
      const present = filled.has(slot.id);
      const state = element('span', present ? 'På plads' : 'Mangler', 'cms-media-state');
      state.dataset.state = present ? 'filled' : 'missing';
      row.append(element('strong', slot.title), state, element('span', slot.show, 'cms-media-show'),
        element('span', 'Skal sige: ' + slot.why, 'cms-media-why'), element('small', mediaFormat(slot)));
      row.addEventListener('click', () => select(slot.id, { reveal: true }));
      const item = element('li');
      item.append(row);
      return item;
    }));
    frame.title = 'Pladserne på siden ' + mediaPages[page];
    frame.srcdoc = pageHtml(page);
  }
  function open(id) {
    const slot = mediaSlots.find(item => item.id === id);
    if (!slot) return;
    panel.open = true;
    showPage(slot.page);
    select(slot.id);
  }

  pageButtons.append(...Object.entries(mediaPages).map(([page, name]) => {
    const button = element('button', `${name} ${count(mediaSlots.filter(slot => slot.page === page))}`, 'button secondary');
    button.type = 'button';
    button.dataset.page = page;
    button.addEventListener('click', () => { selected = undefined; showPage(page); });
    return button;
  }));
  frame.addEventListener('load', () => {
    frame.contentDocument.addEventListener('click', event => {
      const place = event.target.closest('[data-media-slot]');
      if (place) select(place.dataset.mediaSlot);
    });
    mark();
  });
  // The page is only drawn when somebody looks at it.
  panel.addEventListener('toggle', () => { if (panel.open && !shownPage) showPage('home'); });
  addEventListener('hashchange', () => open(location.hash.slice(hashPrefix.length)));
  panel.hidden = false;
  if (location.hash.startsWith(hashPrefix)) {
    open(location.hash.slice(hashPrefix.length));
    if (selected) panel.scrollIntoView();
  }
}

if (panel.dataset.mediaPreview === 'bundled') start();
