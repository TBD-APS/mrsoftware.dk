import { roomLabelKeys, validRoomLabel } from './room-contract.js';

// The address selects a private view only. Neither text nor a permission lives in the URL.
export function mountVisualView(change, resizeSections) {
  const entry = document.getElementById('room-enter');
  const bar = document.getElementById('room-view');
  const page = bar.querySelector('[data-shop-page]');
  const locale = bar.querySelector('[data-shop-language]');
  const width = bar.querySelector('[data-shop-width]');
  entry.hidden = false;
  function resize() {
    document.body.dataset.width = width.value;
    resizeSections(width.value);
  }
  function show() {
    const route = /^#butik\/(home|product|links)\/(da|en)$/.exec(location.hash);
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

// These are the storefront's existing five editable labels, in display order.
// The links themselves stay in Shoppy. Saving an unrelated section must not pin the defaults.
const defaults = {
  da: {menuProducts:'Produkter', menuUniverse:'Univers', footerProducts:'Blenderen',
    footerArticles:'Artikler og gode idéer', footerContact:'Kontakt'},
  en: {menuProducts:'Products', menuUniverse:'Universe', footerProducts:'Blender',
    footerArticles:'Articles and ideas', footerContact:'Contact'},
};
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
  for (const [locale, language] of [['da', 'Dansk'], ['en', 'English']]) {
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
    show(view) {
      menu.hidden = footer.hidden = !view;
      const top = menu.querySelector('[data-link-row]');
      const bottom = footer.querySelector('[data-link-row]');
      top.replaceChildren();
      bottom.replaceChildren();
      if (!view) return;
      for (const {input, key, locale} of inputs) {
        if (locale !== view.locale) continue;
        const slot = document.createElement('div');
        visualText(slot, input, names[key]);
        (key.startsWith('menu') ? top : bottom).append(slot);
      }
    },
    controls(busy, disabled) {
      quickSave.disabled = disabled;
      for (const {input} of inputs) input.disabled = busy;
      for (const input of document.querySelectorAll('.shop-links .shop-text')) input.disabled = busy;
    },
    values() {
      const labels = {da:{}, en:{}};
      for (const {input, key, locale} of inputs) labels[locale][key] = input.value.trim();
      return labels;
    },
    invalid() {
      const bad = inputs.find(({input}) => !validRoomLabel(input.value.trim()));
      return bad && names[bad.key] + ' · ' + bad.language;
    },
    review(container, labels) {
      for (const {key, locale, language} of inputs) {
        const row = document.createElement('p');
        row.textContent = language + ' · ' + names[key];
        const value = document.createElement('strong');
        value.lang = locale;
        value.textContent = labels[locale][key];
        row.append(value);
        container.append(row);
      }
    },
  };
}

export const sameLabels = (left, right = defaults) => ['da', 'en'].every(locale =>
  roomLabelKeys.every(key => left[locale][key] === right[locale][key]));
