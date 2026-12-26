// Small, accessible motion and nudges. No data, no network, no layout measurement at import time.
// A product opts an element in with data-mr-delight="spotlight press confirm step reveal stagger count"; `off` opts out.
import { installMotion } from './motion.js';
export { installMotion } from './motion.js';
const MODE_ATTRIBUTE = 'data-mr-delight';
const PRESSED_ATTRIBUTE = 'data-mr-pressed';
const CONFIRMED_ATTRIBUTE = 'data-mr-confirmed';
const CURRENT_ATTRIBUTE = 'data-mr-current';
const MODES = new Set(['spotlight', 'press', 'confirm', 'step', 'reveal', 'stagger', 'count']);
const REVEAL_ATTRIBUTE = 'data-mr-reveal';
const DELAY_PROPERTY = '--mr-delight-delay';
const OFF_SELECTOR = '[' + MODE_ATTRIBUTE + '~="off"]';
const REVEAL_SELECTOR = '[' + MODE_ATTRIBUTE + '~="reveal"]';
const confirmTimers = new WeakMap();

/**
 * Stagger timing in milliseconds. Neighbours that reveal together start 50-90 ms apart
 * (70 by default) and the delay stops growing at "cap", so a wave of 300 ms entrances
 * ends in about 600 ms however many cards it holds.
 */
export const staggerLimits = Object.freeze({ min: 50, max: 90, step: 70, cap: 280 });
const clampStep = value => typeof value === 'number' && Number.isFinite(value)
  ? Math.min(staggerLimits.max, Math.max(staggerLimits.min, value)) : staggerLimits.step;

/** The named modes on one element. `off` and unknown words never turn anything on. */
export function modes(value) {
  if (typeof value !== 'string') return [];
  const names = value.split(/\s+/).filter(Boolean);
  if (names.includes('off')) return [];
  return names.filter(name => MODES.has(name));
}

/** True only when the host asks for motion and has a fine pointer for the spotlight. */
export function support(root, override = {}) {
  const matches = query => Boolean(root?.matchMedia?.(query)?.matches);
  return {
    motion: typeof override.motion === 'boolean'
      ? override.motion
      : matches('(prefers-reduced-motion: no-preference)'),
    hover: typeof override.hover === 'boolean'
      ? override.hover
      : matches('(hover: hover) and (pointer: fine)'),
  };
}

/**
 * Show a short confirmation on an element opted in with the `confirm` mode.
 * The attribute is removed on a timer and by installDelight's cleanup. Calling
 * again while a confirmation is showing restarts it, so a second success is visible.
 */
export function confirm(element, { duration = 900 } = {}) {
  if (!element?.setAttribute || /(?:^|\s)off(?:\s|$)/.test(element.getAttribute(MODE_ATTRIBUTE) ?? '')) return () => {};
  const previous = confirmTimers.get(element);
  if (previous) clearTimeout(previous);
  element.setAttribute(CONFIRMED_ATTRIBUTE, '');
  const timer = setTimeout(() => {
    element.removeAttribute(CONFIRMED_ATTRIBUTE);
    confirmTimers.delete(element);
  }, duration);
  confirmTimers.set(element, timer);
  return () => {
    clearTimeout(timer);
    if (confirmTimers.get(element) === timer) confirmTimers.delete(element);
    element.removeAttribute(CONFIRMED_ATTRIBUTE);
  };
}

// --- count: a smooth number for cart badges and subtotals ------------------------------------
const NUMBER_TOKEN = /[-\u2212]?\d[\d\s\u00a0\u202f,.']*\d|[-\u2212]?\d/u;
const SPACES = /[\s\u00a0\u202f]/gu;
const escapeRegExp = value => value.replace(/[.*+?^$|(){}[\]\\]/g, '\\$&');

function separators(locale) {
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(11111.1);
    return { group: parts.find(part => part.type === 'group')?.value ?? ',', decimal: parts.find(part => part.type === 'decimal')?.value ?? '.' };
  } catch {
    return { group: ',', decimal: '.' };
  }
}

function localeOf(element) {
  return element.closest?.('[lang]')?.getAttribute?.('lang') || element.ownerDocument?.documentElement?.lang || 'en';
}

/**
 * Read the first number in a text the way the page's locale writes it. Returns the value, the
 * text around it and how it was written, or null when the number is ambiguous (a group
 * separator in the wrong place, for example), so the caller snaps instead of guessing.
 */
export function parseCount(text, locale = 'en') {
  if (typeof text !== 'string') return null;
  const match = NUMBER_TOKEN.exec(text);
  if (!match) return null;
  const { group, decimal } = separators(locale);
  const spaced = group.replace(SPACES, ' ') === ' ';
  const separator = spaced ? ' ' : group;
  const token = match[0].replace(SPACES, ' ');
  const negative = /^[-\u2212]/u.test(token);
  const digits = token.replace(/^[-\u2212]/u, '');
  const valid = new RegExp('^(?:\\d{1,3}(?:' + escapeRegExp(separator) + '\\d{3})+|\\d+)(?:' + escapeRegExp(decimal) + '\\d+)?$', 'u');
  if (!valid.test(digits)) return null;
  const [whole, fraction = ''] = digits.split(decimal);
  const value = Number((negative ? '-' : '') + whole.split(separator).join('') + (fraction ? '.' + fraction : ''));
  if (!Number.isFinite(value)) return null;
  return {
    value, locale, decimals: fraction.length, grouped: whole.includes(separator),
    prefix: text.slice(0, match.index), suffix: text.slice(match.index + match[0].length),
  };
}

const easeOut = progress => 1 - (1 - progress) ** 3;
const decimalsOf = number => {
  const text = String(number);
  return /e/i.test(text) || !text.includes('.') ? 0 : Math.min(6, text.split('.')[1].length);
};

// One animation. "write" receives every text and the last call is always "finalText".
function runCount(from, to, { duration, format, finalText, write }) {
  let frame = 0;
  let start = null;
  let value = from;
  let done = false;
  const finish = snap => {
    done = true;
    if (frame) globalThis.cancelAnimationFrame(frame);
    frame = 0;
    if (snap) write(finalText);
  };
  const tick = timestamp => {
    frame = 0;
    if (done) return;
    start ??= timestamp;
    const progress = duration > 0 ? Math.min(1, Math.max(0, (timestamp - start) / duration)) : 1;
    if (progress >= 1) { value = to; finish(true); return; }
    value = from + (to - from) * easeOut(progress);
    write(format(value));
    frame = globalThis.requestAnimationFrame(tick);
  };
  write(format(from));
  frame = globalThis.requestAnimationFrame(tick);
  return { value: () => value, cancel: (snap = true) => { if (!done) finish(snap); } };
}

const canFrame = () => typeof globalThis.requestAnimationFrame === 'function' && typeof globalThis.cancelAnimationFrame === 'function';

/**
 * Count a number up or down inside an element, for a cart badge or a subtotal. Every frame
 * writes the element's text and the last frame writes the exact final text. Under
 * prefers-reduced-motion: reduce, or without requestAnimationFrame, it writes the final text at
 * once. Returns a cleanup that stops the animation and leaves the final text in place.
 * Do not put aria-live on the counted element: announce the final value from a separate region.
 */
export function animateCount(element, from, to, { duration = 450, format, motion } = {}) {
  const none = () => {};
  if (!element || !Number.isFinite(to)) return none;
  const decimals = Math.max(decimalsOf(from), decimalsOf(to));
  const render = typeof format === 'function' ? format : value => value.toFixed(decimals);
  const finalText = render(to);
  const view = element.ownerDocument?.defaultView ?? globalThis;
  const animated = support(view, { motion }).motion && canFrame() && Number.isFinite(from) && from !== to && duration > 0;
  if (!animated) { element.textContent = finalText; return none; }
  const handle = runCount(from, to, { duration, format: render, finalText, write: text => { element.textContent = text; } });
  return () => handle.cancel(true);
}

/** The window behind a root: a window itself, a document's view, or the view of the document an element lives in. */
const viewOf = root => (root?.matchMedia ? root : root?.defaultView ?? root?.ownerDocument?.defaultView ?? globalThis);

/**
 * Install the opted-in effects under `root`. Idempotent per call: the returned function
 * removes every listener, frame, observer, timer and attribute this call added.
 */
export function installDelight({ root = globalThis.document, selector = `[${MODE_ATTRIBUTE}]`, ...override } = {}) {
  const off = () => {};
  if (!root || typeof root.querySelectorAll !== 'function' || /(?:^|\s)off(?:\s|$)/.test(root.getAttribute?.(MODE_ATTRIBUTE) ?? '')) return off;
  const view = viewOf(root);
  const host = view?.addEventListener ? view : root;

  const { motion, hover } = support(view, override);
  const elements = [...root.querySelectorAll(selector)].filter(element => !element.closest(`[${MODE_ATTRIBUTE}~="off"]`));
  const byMode = mode => elements.filter(element => modes(element.getAttribute(MODE_ATTRIBUTE)).includes(mode));
  const spotlights = hover && motion ? byMode('spotlight') : [];
  const buttons = motion ? byMode('press') : [];
  const confirmations = byMode('confirm');
  const steps = byMode('step');
  const cleanups = [];
  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  };

  for (const element of spotlights) {
    let frame = 0;
    let position = null;
    const paint = () => {
      frame = 0;
      if (!position) return;
      const box = element.getBoundingClientRect();
      element.style.setProperty('--mr-delight-x', `${Math.round(position.x - box.left)}px`);
      element.style.setProperty('--mr-delight-y', `${Math.round(position.y - box.top)}px`);
      position = null;
    };
    listen(element, 'pointermove', event => {
      if (event.pointerType === 'touch') return;
      position = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });
    listen(element, 'pointerleave', () => {
      position = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    });
    cleanups.push(() => {
      if (frame) cancelAnimationFrame(frame);
      element.style.removeProperty('--mr-delight-x');
      element.style.removeProperty('--mr-delight-y');
    });
  }

  let pressedButton;
  let pressedPointer;
  const clearPress = event => {
    if (!pressedButton || (event && 'pointerId' in event && event.pointerId !== pressedPointer)) return;
    pressedButton.removeAttribute(PRESSED_ATTRIBUTE);
    pressedButton = null;
  };
  if (buttons.length) {
    listen(root, 'pointerdown', event => {
      if (!event.isPrimary || event.target.closest?.('[data-mr-delight~="off"]')) return;
      const button = event.target.closest?.(selector);
      clearPress();
      if (!buttons.includes(button) || button.matches(':disabled, [aria-disabled="true"]')) return;
      pressedButton = button;
      pressedPointer = event.pointerId;
      button.setAttribute(PRESSED_ATTRIBUTE, '');
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel']) listen(root, type, clearPress, { capture: true, passive: true });
    listen(host, 'blur', clearPress);
    listen(host, 'pagehide', clearPress);
    cleanups.push(clearPress);
  }

  for (const element of confirmations) {
    cleanups.push(() => confirm(element)());
  }

  const observers = [];
  if (steps.length) {
    const marked = () => steps.filter(element => element.getAttribute('aria-current') === 'step');
    const syncAria = () => {
      const current = marked();
      for (const element of steps) {
        if (current.includes(element)) element.setAttribute(CURRENT_ATTRIBUTE, '');
        else element.removeAttribute(CURRENT_ATTRIBUTE);
      }
    };
    syncAria();
    if (typeof MutationObserver === 'function') {
      const observer = new MutationObserver(syncAria);
      for (const element of steps) observer.observe(element, { attributes: true, attributeFilter: ['aria-current'] });
      observers.push(observer);
    }
    if (typeof IntersectionObserver === 'function' && !marked().length) {
      const observer = new IntersectionObserver(entries => {
        if (marked().length) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          for (const other of steps) if (other !== entry.target) other.removeAttribute(CURRENT_ATTRIBUTE);
          entry.target.setAttribute(CURRENT_ATTRIBUTE, '');
        }
      }, { threshold: 0.55 });
      for (const element of steps) observer.observe(element);
      observers.push(observer);
    }
    cleanups.push(() => {
      for (const element of steps) element.removeAttribute(CURRENT_ATTRIBUTE);
    });
  }
  for (const observer of observers) cleanups.push(() => observer.disconnect());

  // --- reveal and stagger: below-the-fold content lands once, as it scrolls in -----------------
  // Nothing is hidden before this code runs, and nothing that is already in view (or above it)
  // is ever hidden: only elements fully below the viewport wait, with transform and opacity only.
  const reveals = new Map();
  if (motion && typeof IntersectionObserver === 'function') {
    for (const element of elements) {
      const own = modes(element.getAttribute(MODE_ATTRIBUTE));
      if (own.includes('stagger')) {
        const marked = [...element.querySelectorAll(REVEAL_SELECTOR)];
        for (const child of marked.length ? marked : [...(element.children ?? [])]) {
          if (!child.closest?.(OFF_SELECTOR)) reveals.set(child, element);
        }
      }
      if (own.includes('reveal') && !reveals.has(element)) reveals.set(element, null);
    }
  }
  if (reveals.size) {
    const viewport = typeof override.viewportHeight === 'number' ? override.viewportHeight
      : view?.innerHeight || host.innerHeight || root.documentElement?.clientHeight || root.ownerDocument?.documentElement?.clientHeight || 0;
    const step = clampStep(override.staggerStep);
    const order = new Map([...reveals.keys()].map((element, index) => [element, index]));
    // Read every position first, then write, so installing never forces layout twice.
    const waiting = [...reveals.keys()].filter(element => {
      const box = element.getBoundingClientRect?.();
      return Boolean(box) && viewport > 0 && box.top >= viewport;
    });
    if (waiting.length) {
      const observer = new IntersectionObserver(entries => {
        const arrived = entries.filter(entry => entry.isIntersecting).map(entry => entry.target)
          .sort((left, right) => order.get(left) - order.get(right));
        const ranks = new Map();
        for (const element of arrived) {
          observer.unobserve(element);
          const group = reveals.get(element);
          if (group) {
            const rank = ranks.get(group) ?? 0;
            ranks.set(group, rank + 1);
            element.style.setProperty(DELAY_PROPERTY, Math.min(rank * step, staggerLimits.cap) + 'ms');
          }
          element.setAttribute(REVEAL_ATTRIBUTE, 'shown');
        }
      }, { rootMargin: '0px', threshold: 0 });
      for (const element of waiting) {
        element.setAttribute(REVEAL_ATTRIBUTE, 'pending');
        observer.observe(element);
      }
      cleanups.push(() => {
        observer.disconnect();
        for (const element of waiting) {
          element.removeAttribute(REVEAL_ATTRIBUTE);
          element.style.removeProperty(DELAY_PROPERTY);
        }
      });
    }
  }

  // --- count: a number that changes text eases to its new value --------------------------------
  if (motion && canFrame() && typeof MutationObserver === 'function') {
    for (const element of byMode('count')) {
      const locale = localeOf(element);
      let current = parseCount(element.textContent, locale);
      let running = null;
      const watcher = new MutationObserver(() => {
        const next = parseCount(element.textContent, locale);
        const from = running ? running.value() : current?.value;
        running?.cancel(false);
        running = null;
        current = next;
        if (!next || from === undefined || from === next.value) return;
        const numbers = new Intl.NumberFormat(next.locale, { useGrouping: next.grouped, minimumFractionDigits: next.decimals, maximumFractionDigits: next.decimals });
        running = runCount(from, next.value, {
          duration: 450,
          format: value => next.prefix + numbers.format(value) + next.suffix,
          finalText: element.textContent,
          // Our own writes are not changes to react to.
          write: text => { element.textContent = text; watcher.takeRecords(); },
        });
      });
      watcher.observe(element, { childList: true, characterData: true, subtree: true });
      cleanups.push(() => {
        watcher.disconnect();
        running?.cancel(true);
        running = null;
      });
    }
  }


  const stopMotion = installMotion({ root, motion });
  return () => { stopMotion(); for (const cleanup of cleanups.reverse()) cleanup(); };
}
