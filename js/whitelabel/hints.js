import { BUTTON_KIND_LABELS, BUTTON_SELECTOR, buttonHint, buttonKind, checkHintLocale, hintLocale } from './kinds.js';

const EDGE_GAP = 8;
const ROOM_ABOVE = 72;

/**
 * The line that slides in above a button on hover or keyboard focus: what kind of button it is and
 * what it will do. One element for the whole page, handled at document level, so every button gets
 * it without each page wiring anything up. Returns a function that removes it again.
 *
 * It is drawn for sighted pointer users only (`aria-hidden`): the same words already reach screen
 * readers through the button's own title or aria-label. Touch screens get nothing, and a button or
 * area marked `data-mr-hint="off"` is skipped.
 *
 * The line speaks the button's own language: the nearest `lang` attribute, so `<html lang="da">`
 * gives Danish kind labels and link words. `locale` fixes one language for the whole page instead.
 * `labels` replaces the kind labels in every language, and `hintFor` gets the language as its third
 * argument, together with `pageNames`.
 */
export function installButtonHints({
  document: doc = globalThis.document,
  selector = BUTTON_SELECTOR,
  delay = 160,
  locale,
  labels,
  pageNames,
  hintFor = buttonHint,
} = {}) {
  if (locale !== undefined) checkHintLocale(locale);
  const view = doc?.defaultView;
  if (!view || typeof view.matchMedia !== 'function' || !view.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    return () => {};
  }

  let tip = null;
  let target = null;
  let savedTitle = null;
  let timer;

  const removeTip = () => {
    tip?.remove();
    tip = null;
  };

  const hide = () => {
    view.clearTimeout(timer);
    if (target && savedTitle !== null && !target.hasAttribute('title')) target.setAttribute('title', savedTitle);
    target = null;
    savedTitle = null;
    removeTip();
  };

  const draw = (element, text, language) => {
    const rect = element.getBoundingClientRect();
    const below = rect.top < ROOM_ABOVE;
    const kind = buttonKind(element);
    removeTip();
    tip = doc.createElement('div');
    tip.className = `mr-hint mr-hint--${kind}${below ? ' mr-hint--below' : ''}`;
    tip.setAttribute('aria-hidden', 'true');
    tip.setAttribute('data-mr-hint', kind);
    const label = doc.createElement('span');
    label.className = 'mr-hint-kind';
    label.textContent = (labels ?? BUTTON_KIND_LABELS[language])[kind] ?? kind;
    const body = doc.createElement('span');
    body.className = 'mr-hint-text';
    body.textContent = text;
    tip.append(label, body);
    tip.style.visibility = 'hidden';
    tip.style.top = `${below ? rect.bottom : rect.top}px`;
    doc.body.append(tip);
    // Centre it on the button, then nudge it in from the window's edges.
    const width = tip.offsetWidth;
    const min = EDGE_GAP + width / 2;
    const max = view.innerWidth - EDGE_GAP - width / 2;
    tip.style.left = `${Math.min(Math.max(rect.left + rect.width / 2, min), Math.max(min, max))}px`;
    tip.style.visibility = '';
  };

  const show = element => {
    if (element === target) return;
    hide();
    const title = element.getAttribute('title');
    const language = locale ?? hintLocale(element);
    const text = hintFor(element, title, { locale: language, pageNames });
    if (!text) return;
    target = element;
    // The line replaces the browser's own tooltip while it shows; the title comes back on leave.
    if (title !== null) {
      savedTitle = title;
      element.removeAttribute('title');
    }
    timer = view.setTimeout(() => {
      if (target === element && element.isConnected) draw(element, text, language);
    }, delay);
  };

  const elementFrom = node => {
    if (!node || typeof node.closest !== 'function') return null;
    const element = node.closest(selector);
    if (!element || element.closest('.mr-hint') || element.closest('[data-mr-hint="off"]')) return null;
    return element;
  };

  const onPointerOver = event => {
    if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    const element = elementFrom(event.target);
    if (element) show(element);
    else if (target) hide();
  };
  const onPointerOut = event => {
    if (target && !(event.relatedTarget && target.contains(event.relatedTarget))) hide();
  };
  const onFocusIn = event => {
    const element = elementFrom(event.target);
    if (element && element.matches(':focus-visible')) show(element);
  };
  const onKeyDown = event => {
    if (event.key === 'Escape') hide();
  };

  doc.addEventListener('pointerover', onPointerOver);
  doc.addEventListener('pointerout', onPointerOut);
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('focusout', hide);
  doc.addEventListener('pointerdown', hide, true);
  doc.addEventListener('keydown', onKeyDown);
  view.addEventListener('scroll', hide, true);
  view.addEventListener('resize', hide);
  return () => {
    hide();
    doc.removeEventListener('pointerover', onPointerOver);
    doc.removeEventListener('pointerout', onPointerOut);
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('focusout', hide);
    doc.removeEventListener('pointerdown', hide, true);
    doc.removeEventListener('keydown', onKeyDown);
    view.removeEventListener('scroll', hide, true);
    view.removeEventListener('resize', hide);
  };
}
