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
    const route = /^#butik\/(home|product)\/(da|en)$/.exec(location.hash);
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
