// What a button is for, and the extra line shown above it on hover.
//
// Buttons are coloured by what they do: red does something, blue goes somewhere, green buys,
// yellow shows information. A button says so with `data-kind`; without one, links, tabs and menu
// openers count as "goes somewhere" and everything else as "does something". buttons.css follows
// the same rules, so the colour and the hover label always agree.

export const BUTTON_KINDS = Object.freeze(['action', 'nav', 'buy', 'info']);

export const BUTTON_KIND_LABEL = Object.freeze({
  action: 'Action',
  nav: 'Navigation',
  buy: 'Buy',
  info: 'Info',
});

/** The languages the hover line speaks. English is the fallback for every other language. */
export const HINT_LOCALES = Object.freeze(['en', 'da']);

/** The kind labels per language; `en` is BUTTON_KIND_LABEL itself. */
export const BUTTON_KIND_LABELS = Object.freeze({
  en: BUTTON_KIND_LABEL,
  da: Object.freeze({
    action: 'Handling',
    nav: 'Navigation',
    buy: 'Køb',
    info: 'Info',
  }),
});

// The words the package writes itself. Everything else on the line is the product's own text.
const WORDS = Object.freeze({
  en: Object.freeze({
    home: 'Home',
    goesTo: page => `Goes to ${page}`,
    opens: (host, newTab) => `Opens ${host}${newTab ? ' in a new tab' : ''}`,
  }),
  da: Object.freeze({
    home: 'Forside',
    goesTo: page => `Går til ${page}`,
    opens: (host, newTab) => `Åbner ${host}${newTab ? ' i en ny fane' : ''}`,
  }),
});

/** Refuses a language the package does not speak, so a typo does not silently fall back to English. */
export function checkHintLocale(locale) {
  if (!HINT_LOCALES.includes(locale)) {
    throw new TypeError(`Unknown hint language "${locale}"; use ${HINT_LOCALES.join(' or ')}`);
  }
  return locale;
}

/**
 * The language of the hover line for an element: the nearest `lang` attribute, `<html lang>`
 * included. Danish (`da`, `da-DK`) gives `da`; any other or missing language gives `en`.
 */
export function hintLocale(element) {
  const lang = element.closest('[lang]')?.getAttribute('lang') ?? '';
  return lang.trim().toLowerCase().split('-')[0] === 'da' ? 'da' : 'en';
}

/** The elements that get a hover line. */
export const BUTTON_SELECTOR = 'button, a.button, .button, [data-mr-button], [data-hint]';

/** Elements that go somewhere unless they say otherwise; buttons.css lists the same ones. */
export const NAVIGATION_SELECTOR = 'a, summary, [role="tab"], button[aria-haspopup], button[aria-expanded]';

function isButtonKind(value) {
  return typeof value === 'string' && BUTTON_KINDS.includes(value);
}

/** Same order as the CSS: the element's own data-kind, then a navigation element, then a parent's data-kind. */
export function buttonKind(element) {
  const own = element.getAttribute('data-kind');
  if (isButtonKind(own)) return own;
  if (element.matches(NAVIGATION_SELECTOR)) return 'nav';
  const inherited = element.parentElement?.closest('[data-kind]')?.getAttribute('data-kind');
  if (isButtonKind(inherited)) return inherited;
  return 'action';
}

function visibleText(element) {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function sameWords(a, b) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function decoded(part) {
  try {
    return decodeURIComponent(part);
  } catch { /* fail-loud: a malformed escape is shown as written */
    return part;
  }
}

/**
 * "/agent-access/123" -> "Agent access"; "/" -> "Home". In Danish "/" is "Forside". A first address
 * part equal to the language ("/da/contact/" on a Danish page) is skipped, so a site that keeps each
 * language under its own folder names the page, not the language. `pageNames` lets a product name a
 * page in its own words, keyed by that address part: `{ contact: 'Kontakt' }`.
 */
export function pageName(pathname, { locale = 'en', pageNames } = {}) {
  const words = WORDS[checkHintLocale(locale)];
  const parts = String(pathname).split('/').filter(Boolean).map(decoded);
  if (parts[0]?.toLowerCase() === locale) parts.shift();
  const first = parts[0];
  if (!first) return words.home;
  if (pageNames && Object.hasOwn(pageNames, first)) return pageNames[first];
  const spaced = first.replace(/[-_]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function linkHint(anchor, text, locale, pageNames) {
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#')) return null;
  const here = anchor.ownerDocument?.defaultView?.location ?? globalThis.location;
  let url;
  try {
    url = new URL(href, here.href);
  } catch { /* fail-loud: a malformed href simply gets no hover line */
    return null;
  }
  // Only web links get a line; mailto:, javascript:, data: and the like say nothing useful here.
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const words = WORDS[locale];
  if (url.origin !== here.origin) return words.opens(url.host, anchor.target === '_blank');
  const page = pageName(url.pathname, { locale, pageNames });
  return text.toLowerCase().includes(page.toLowerCase()) ? null : words.goesTo(page);
}

/**
 * The extra line for a button: its `data-hint`, else its title or aria-label when they say more
 * than the visible text, else where a link goes. `title` is passed separately because the hover
 * line takes it off the element while it shows, so the browser does not show it a second time.
 * Only the link line is the package's own words; `locale` picks their language (default English;
 * installButtonHints passes the button's own language) and `pageNames` names the pages.
 */
export function buttonHint(element, title = element.getAttribute('title'), { locale = 'en', pageNames } = {}) {
  checkHintLocale(locale);
  const hint = element.getAttribute('data-hint')?.trim();
  if (hint) return hint;
  const text = visibleText(element);
  const titleText = title?.trim();
  if (titleText && !sameWords(titleText, text)) return titleText;
  const label = element.getAttribute('aria-label')?.trim();
  if (label && !sameWords(label, text)) return label;
  if (element.localName === 'a') return linkHint(element, text, locale, pageNames);
  return null;
}
