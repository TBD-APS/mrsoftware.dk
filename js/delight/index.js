// Small, accessible motion and nudges. No data, no network, no layout measurement at import time.
// A product opts an element in with data-mr-delight="spotlight press confirm step"; `off` opts out.
const MODE_ATTRIBUTE = 'data-mr-delight';
const PRESSED_ATTRIBUTE = 'data-mr-pressed';
const CONFIRMED_ATTRIBUTE = 'data-mr-confirmed';
const CURRENT_ATTRIBUTE = 'data-mr-current';
const MODES = new Set(['spotlight', 'press', 'confirm', 'step']);
const confirmTimers = new WeakMap();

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

/**
 * Install the opted-in effects under `root`. Idempotent per call: the returned function
 * removes every listener, frame, observer, timer and attribute this call added.
 */
export function installDelight({ root = globalThis.document, selector = `[${MODE_ATTRIBUTE}]`, ...override } = {}) {
  const off = () => {};
  if (!root || typeof root.querySelectorAll !== 'function' || /(?:^|\s)off(?:\s|$)/.test(root.getAttribute?.(MODE_ATTRIBUTE) ?? '')) return off;
  const host = globalThis.window?.addEventListener ? globalThis.window : root;

  const { motion, hover } = support(root.matchMedia ? root : root.ownerDocument ?? globalThis, override);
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

  return () => { for (const cleanup of cleanups.reverse()) cleanup(); };
}
