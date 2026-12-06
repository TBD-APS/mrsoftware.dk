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

/** "/agent-access/123" -> "Agent access"; "/" -> "Home". */
export function pageName(pathname) {
  const first = String(pathname).split('/').filter(Boolean)[0];
  if (!first) return 'Home';
  let words;
  try {
    words = decodeURIComponent(first);
  } catch { /* fail-loud: a malformed escape is shown as written */
    words = first;
  }
  words = words.replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function linkHint(anchor, text) {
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
  if (url.origin !== here.origin) {
    return `Opens ${url.host}${anchor.target === '_blank' ? ' in a new tab' : ''}`;
  }
  const page = pageName(url.pathname);
  return text.toLowerCase().includes(page.toLowerCase()) ? null : `Goes to ${page}`;
}

/**
 * The extra line for a button: its `data-hint`, else its title or aria-label when they say more
 * than the visible text, else where a link goes. `title` is passed separately because the hover
 * line takes it off the element while it shows, so the browser does not show it a second time.
 */
export function buttonHint(element, title = element.getAttribute('title')) {
  const hint = element.getAttribute('data-hint')?.trim();
  if (hint) return hint;
  const text = visibleText(element);
  const titleText = title?.trim();
  if (titleText && !sameWords(titleText, text)) return titleText;
  const label = element.getAttribute('aria-label')?.trim();
  if (label && !sameWords(label, text)) return label;
  if (element.localName === 'a') return linkHint(element, text);
  return null;
}
