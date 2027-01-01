import { incoming, pageShop, roomGroupText, roomLabelKeys, shopLanguages, validRoomGroups, validRoomLabel } from './room-contract.js';

// The address selects a private view only. Neither text nor a permission lives in the URL.
export function mountVisualView(change, resizeSections) {
  const entry = document.getElementById('room-enter');
  const bar = document.getElementById('room-view');
  const page = bar.querySelector('[data-shop-page]');
  const locale = bar.querySelector('[data-shop-language]');
  const width = bar.querySelector('[data-shop-width]');
  entry.hidden = false;
  // A page made for a computer is unreadable on a phone. Staff can still choose it.
  if (window.innerWidth < 700) width.value = 'phone';
  function resize() {
    document.body.dataset.width = width.value;
    resizeSections(width.value);
  }
  function show() {
    const match = /^#butik\/([a-z]+)\/(da|en)$/.exec(location.hash);
    const route = match && Array.from(page.options).some(option => option.value === match[1] && !option.hidden) &&
      shopLanguages.some(([code]) => code === match[2]) ? match : null;
    bar.hidden = !route;
    entry.hidden = Boolean(route);
    if (!route) {
      delete document.body.dataset.shop;
      delete document.body.dataset.language;
      delete document.body.dataset.width;
      change(null);
      return;
    }
    page.value = route[1];
    locale.value = route[2];
    document.body.dataset.shop = page.value;
    document.body.dataset.language = locale.value;
    resize();
    entry.hash = location.hash;
    change({page: page.value, locale: locale.value});
    window.scrollTo(0, 0);
  }
  const go = () => { location.hash = 'butik/' + page.value + '/' + locale.value; };
  page.addEventListener('profile-ready', show);
  page.addEventListener('change', go);
  locale.addEventListener('change', go);
  width.addEventListener('change', resize);
  window.addEventListener('hashchange', show);
  if (location.hash.startsWith('#butik/')) show();
}

// Use the existing field as the single source of draft values, length limits and validation.
// A native textarea accepts plain text only, wraps long headings and preserves the caret while typing.
export function visualText(target, source, label) {
  const input = document.createElement('textarea');
  input.className = 'shop-text';
  input.rows = 1;
  input.lang = source.lang;
  input.disabled = source.disabled;
  if (source.maxLength >= 0) input.maxLength = source.maxLength;
  input.value = source.value;
  input.placeholder = label;
  input.setAttribute('aria-label', label);
  const singleLine = source.tagName === 'INPUT' || source.dataset.control === 'text';
  let initial;
  input.addEventListener('focus', () => { initial = input.value; });
  input.addEventListener('input', () => {
    if (singleLine && input.value.includes('\n')) {
      const { selectionStart, selectionEnd, selectionDirection } = input;
      input.value = input.value.replace(/\n/g, ' ');
      input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    }
    source.value = input.value;
    source.dispatchEvent(new Event('input'));
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      input.value = initial;
      input.dispatchEvent(new Event('input'));
      input.blur();
    } else if (event.key === 'Enter' && (singleLine || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      input.blur();
    }
  });
  target.replaceChildren(input);
  return input;
}

// The view's own bar covers the top of the window while the page scrolls.
const topEdge = () => Math.max(0, document.getElementById('room-view').getBoundingClientRect().bottom);

// Follows the pointer and marks where the section will land. Escape, a cancelled touch or a repaint leaves the order alone.
function dragSection(slot, name, start, drop) {
  const slots = [...slot.parentElement.querySelectorAll('.shop-section')];
  const others = slots.filter(other => other !== slot);
  const from = slots.indexOf(slot);
  // The line can be outside the window beside a tall section, so the place also follows the pointer in words.
  const note = document.createElement('div');
  note.className = 'shop-drop-note';
  note.lang = 'da';
  note.setAttribute('aria-hidden', 'true');
  let to = from, y = start.clientY, dragging = false, frame;
  const mark = () => {
    to = others.filter(other => {
      const box = other.getBoundingClientRect();
      return box.top + box.height / 2 < y;
    }).length;
    others.forEach((other, index) => {
      other.toggleAttribute('data-drop-before', to !== from && index === to);
      other.toggleAttribute('data-drop-after', to !== from && to === others.length && index === to - 1);
    });
    note.textContent = name + ' · plads ' + (to + 1) + ' af ' + slots.length;
    note.style.left = Math.max(8, Math.min(start.clientX + 24, innerWidth - note.offsetWidth - 8)) + 'px';
    note.style.top = Math.max(topEdge() + 8, y - 60) + 'px';
  };
  // Sections can be taller than the screen, so the page scrolls while the pointer is near an edge.
  const follow = () => {
    if (!slot.isConnected) return end();
    const above = Math.max(0, topEdge() + 60 - y), below = Math.max(0, y - innerHeight + 90);
    if (above || below) window.scrollBy(0, Math.min(18, below / 5) - Math.min(18, above / 5));
    mark();
    frame = requestAnimationFrame(follow);
  };
  const move = event => {
    if (event.pointerId !== start.pointerId) return;
    y = event.clientY;
    if (dragging || Math.abs(y - start.clientY) < 5) return;
    dragging = true;
    slot.dataset.dragging = 'true';
    document.body.append(note);
    follow();
  };
  const release = event => {
    if (event.pointerId !== start.pointerId) return;
    y = event.clientY;
    if (dragging) mark();
    const moved = dragging && to !== from && slot.isConnected;
    end();
    if (moved) drop(to, y);
  };
  // A second finger can be cancelled on its own, for example when it scrolls the page.
  const cancel = event => { if (event.type === 'pointercancel' ? event.pointerId === start.pointerId : event.key === 'Escape') end(); };
  const listeners = {pointermove: move, pointerup: release, pointercancel: cancel, keydown: cancel};
  function end() {
    cancelAnimationFrame(frame);
    for (const [name, run] of Object.entries(listeners)) window.removeEventListener(name, run);
    delete slot.dataset.dragging;
    note.remove();
    for (const other of others) {
      other.removeAttribute('data-drop-before');
      other.removeAttribute('data-drop-after');
    }
  }
  for (const [name, run] of Object.entries(listeners)) window.addEventListener(name, run);
}

// Scrolls so the bar of a moved section stands at the height where its owner left it, and always in view.
export function showSectionBar(bar, top) {
  const wanted = Math.max(topEdge() + 8, Math.min(top, innerHeight - 160));
  window.scrollBy(0, bar.getBoundingClientRect().top - wanted);
}

// Puts a bar above a section in the private shop view, so its owner can move it where they see it.
// A mouse drags the whole bar. A finger drags the grip only, so the page still scrolls from the rest of the bar.
export function visualSection(section, {index, count, name, allowed, move}) {
  const slot = document.createElement('div');
  slot.className = 'shop-section';
  slot.setAttribute('role', 'group');
  const place = document.createElement('span');
  place.textContent = (index + 1) + ' af ' + count + ' · ' + name;
  slot.setAttribute('aria-label', place.textContent);
  const bar = document.createElement('div');
  bar.className = 'shop-move';
  bar.lang = 'da';
  bar.title = 'Træk for at flytte sektionen';
  const grip = document.createElement('span');
  grip.className = 'shop-grip';
  grip.setAttribute('aria-hidden', 'true');
  bar.append(grip, place);
  for (const [text, step] of [['Op', -1], ['Ned', 1]]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.textContent = text;
    button.dataset.step = step;
    button.dataset.edge = String(index + step < 0 || index + step >= count);
    button.setAttribute('aria-label', 'Flyt sektion ' + (index + 1) + ' ' + text.toLowerCase());
    button.addEventListener('click', () => { if (allowed()) move(index + step, bar.getBoundingClientRect().top, step); });
    bar.append(button);
  }
  bar.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !allowed() || event.target.closest('button') ||
        event.pointerType !== 'mouse' && event.target !== grip) return;
    event.preventDefault();
    bar.setPointerCapture(event.pointerId);
    dragSection(slot, name, event, (to, y) => { if (allowed()) move(to, y - bar.offsetHeight / 2); });
  });
  slot.append(bar, section);
  return slot;
}

// These are the storefront's existing five editable labels, in display order.
// The links themselves stay in Shoppy. Saving an unrelated section must not pin the defaults.
const defaults = pageShop.labels;
const names = {menuProducts:'Menu · Produkter', menuUniverse:'Menu · Univers', footerProducts:'Sidefod · Produkter',
  footerArticles:'Sidefod · Artikler', footerContact:'Sidefod · Kontakt'};

export function mountLinkLabels(root, saved, change, save) {
  const menu = document.getElementById('shop-menu');
  const footer = root.querySelector('#shop-footer');
  const fields = root.querySelector('[data-link-fields]');
  const quickSave = menu.querySelector('[data-links-save]');
  quickSave.addEventListener('click', save);
  document.querySelector('[data-shop-page] option[value="links"]').hidden = false;
  fields.hidden = false;
  const inputs = [];
  for (const [locale, language] of shopLanguages) {
    const group = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = language;
    group.append(legend);
    for (const key of roomLabelKeys) {
      const label = document.createElement('label');
      label.textContent = names[key];
      const input = document.createElement('input');
      input.lang = locale;
      input.maxLength = 32;
      input.value = (saved ?? defaults)[locale][key];
      input.addEventListener('input', change);
      inputs.push({input, key, locale, language});
      label.append(input);
      group.append(label);
    }
    fields.append(group);
  }

  return {
    // The same inputs hold the labels when they are written on the shop's own page.
    fields: locale => inputs.filter(field => field.locale === locale).map(({input, key}) => ({input, key, label: names[key]})),
    show(view, clean = false) {
      menu.hidden = footer.hidden = !view;
      quickSave.hidden = clean;
      const top = menu.querySelector('[data-link-row]');
      const bottom = footer.querySelector('[data-link-row]');
      top.replaceChildren();
      bottom.replaceChildren();
      if (!view) return;
      for (const {input, key, locale} of inputs) {
        if (locale !== view.locale) continue;
        const slot = document.createElement('div');
        if (clean) slot.textContent = input.value;
        else visualText(slot, input, names[key]);
        (key.startsWith('menu') ? top : bottom).append(slot);
      }
    },
    controls(busy, disabled) {
      quickSave.disabled = disabled;
      for (const {input} of inputs) input.disabled = busy;
      for (const input of document.querySelectorAll('.shop-links .shop-text')) input.disabled = busy;
    },
    values() {
      const labels = Object.fromEntries(shopLanguages.map(([locale]) => [locale, {}]));
      for (const {input, key, locale} of inputs) labels[locale][key] = input.value.trim();
      return incoming(labels);
    },
    invalid() {
      const bad = inputs.find(({input}) => !validRoomLabel(input.value.trim()));
      return bad && inLanguage(names[bad.key], bad.language);
    },
    review(container, labels) {
      for (const {key, locale, language} of inputs) {
        const row = document.createElement('p');
        row.textContent = pageShop.danishOnly ? names[key] : language + ' · ' + names[key];
        const value = document.createElement('strong');
        value.lang = locale;
        value.textContent = labels[locale][key];
        row.append(value);
        container.append(row);
      }
    },
  };
}

// A shop that writes only Danish does not need to be told which language a field is in.
export const inLanguage = (text, language) => pageShop.danishOnly ? text : text + ' · ' + language;

// The product groups in the menu and on the front page, in the order customers meet them. The CMS says which groups
// the shop has, so all of them stay on the list, also those that are shown nowhere.
export function mountGroups(root, keys, saved, change) {
  const area = root.querySelector('#shop-groups');
  const list = area.querySelector('[data-group-list]');
  const summary = area.querySelector('[data-group-summary]');
  const own = (key, shown) => incoming({key, inMenu:shown, onHome:shown, ...Object.fromEntries(shopLanguages.map(([locale]) =>
    [locale, {name:pageShop.groups?.[key]?.[locale] ?? key, text:''}]))});
  // Until somebody saves, the shop shows its own groups. A group that joins later waits for somebody to choose it.
  const known = structuredClone(saved ?? []).filter(group => keys.includes(group.key));
  const groups = [...known, ...keys.filter(key => !known.some(group => group.key === key)).map(key => own(key, !known.length))];
  let locked = false;
  const nameOf = group => group.da.name.trim() || group.key;
  const values = () => incoming(groups.map(group => ({...group, ...Object.fromEntries(shopLanguages.map(([locale]) =>
    [locale, {name:group[locale].name.trim(), text:group[locale].text.replace(/\s+/g, ' ').trim()}]))})));
  const shown = place => values().filter(group => group[place]).map(nameOf).join(', ') || 'ingen grupper';
  const lines = () => ['I menuen: ' + shown('inMenu') + '.', 'På forsiden: ' + shown('onHome') + '.'];
  const make = (tag, text) => Object.assign(document.createElement(tag), {textContent:text ?? ''});
  const tell = message => { summary.textContent = lines().join(' '); change(message); };

  function draw(focus) {
    list.replaceChildren(...groups.map((group, index) => {
      const row = make('fieldset');
      const title = make('legend');
      const tools = make('div');
      tools.className = 'actions';
      for (const [text, step] of [['Op', -1], ['Ned', 1]]) {
        const button = make('button', text);
        button.type = 'button';
        button.className = 'quiet';
        button.dataset.edge = String(!groups[index + step]);
        button.addEventListener('click', () => {
          groups.splice(index, 1);
          groups.splice(index + step, 0, group);
          draw({at:index + step, text});
          tell(nameOf(group) + ' er flyttet til plads ' + (index + step + 1) + ' af ' + groups.length + '.');
        });
        tools.append(button);
      }
      const rename = () => {
        title.textContent = (index + 1) + '. ' + nameOf(group);
        for (const button of tools.children) button.setAttribute('aria-label', 'Flyt ' + nameOf(group) + ' ' + button.textContent.toLowerCase());
      };
      rename();
      const places = make('div');
      places.className = 'shop-group-places';
      for (const [place, text] of [['inMenu', 'Vis i menuen'], ['onHome', 'Vis på forsiden']]) {
        const label = make('label');
        const input = Object.assign(make('input'), {type:'checkbox', checked:group[place]});
        input.addEventListener('change', () => { group[place] = input.checked; tell(); });
        label.append(input, text);
        places.append(label);
      }
      row.append(title, tools, places);
      for (const [locale, language] of shopLanguages) for (const [key, text, limit] of
        [['name', 'Navn', 32], ['text', 'Kort tekst (kan være tom)', roomGroupText]]) {
        const label = make('label', inLanguage(text, language));
        const input = Object.assign(make(key === 'name' ? 'input' : 'textarea'), {lang:locale, maxLength:limit, value:group[locale][key]});
        input.addEventListener('input', () => {
          group[locale][key] = input.value;
          rename();
          tell();
        });
        label.append(input);
        row.append(label);
      }
      return row;
    }));
    controls();
    if (!focus) return;
    // The button that was pressed keeps the focus, or the other one when the group has reached an end.
    const buttons = [...list.children[focus.at].querySelectorAll('button')];
    (buttons.find(button => button.textContent === focus.text && !button.disabled) ?? buttons.find(button => !button.disabled))?.focus();
  }
  function controls(busy = locked) {
    locked = busy;
    for (const input of list.querySelectorAll('input, textarea, button')) input.disabled = busy || input.dataset.edge === 'true';
  }

  area.hidden = false;
  document.querySelector('[data-shop-page] option[value="links"]').textContent = 'Menu, grupper og sidefod';
  draw();
  summary.textContent = lines().join(' ');
  return {
    values, controls,
    invalid() {
      const bad = values().find(group => !validRoomGroups([group]));
      return bad && 'Produktgruppen ' + nameOf(bad);
    },
    review: container => container.append(...lines().map(line => make('p', line))),
  };
}

export const sameLabels = (left, right = defaults) => ['da', 'en'].every(locale =>
  roomLabelKeys.every(key => left[locale][key] === right[locale][key]));
