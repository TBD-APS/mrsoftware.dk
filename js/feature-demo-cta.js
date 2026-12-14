const sessionKey = 'mr-software-feature-demo-shown';
const readingTime = 45_000;
const overlays = '.tag-choice, dialog[open], [aria-modal="true"]';
const protectedContent = 'form, [data-supply-builder]';

function loadStyle() {
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = '/css/feature-demo-cta.css';
  return new Promise((resolve, reject) => {
    sheet.addEventListener('load', resolve, { once: true });
    sheet.addEventListener('error', reject, { once: true });
    document.head.append(sheet);
  });
}

export async function installFeatureDemo(features, product, translate) {
  let storage;
  try {
    storage = window.sessionStorage;
    if (storage.getItem(sessionKey)) return;
  } catch {
    return;
  }

  const danish = document.documentElement.lang === 'da';
  const [{ graph }] = await Promise.all([
    import(danish ? './site-links.da.js' : './site-links.js'),
    loadStyle(),
  ]);
  const contact = graph.places.find(place => place.id === `contact-${product}`)
    ?? graph.places.find(place => place.id === 'contact');
  if (!contact) return;
  const address = new URL(contact.href, location.href);
  if (!address.hash) address.hash = 'book-demo';

  const listeners = new AbortController();
  const listen = { signal: listeners.signal };
  const passive = { ...listen, passive: true };
  const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  let interacted = false;
  let usingTouch = false;
  let leaving = false;
  let timer;
  let prompt;

  function canShow() {
    if (leaving || document.hidden || !document.hasFocus() || document.fullscreenElement || features.closest('[inert]')) return false;
    if (document.activeElement?.closest(protectedContent)) return false;
    const middle = document.documentElement.clientHeight / 2;
    const featureBox = features.getBoundingClientRect();
    const onScreen = featureBox.bottom > 0 && featureBox.top < middle * 2;
    const acrossMiddle = featureBox.top < middle && featureBox.bottom > middle;
    // A product section must be the thing being read. Any other page is the whole main.
    if (!(features.matches('main') ? onScreen : acrossMiddle)) return false;
    if ([...document.querySelectorAll(overlays)].some(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')) return false;
    return ![...document.querySelectorAll(protectedContent)].some(node => {
      const box = node.getBoundingClientRect();
      return box.height > 0 && box.bottom > 0 && box.top < middle * 2;
    });
  }

  function suspend() {
    clearTimeout(timer);
    timer = undefined;
    if (prompt && !prompt.hidden) {
      prompt.hidden = true;
      prompt.removeAttribute('data-signal');
    }
  }

  function update() {
    if (!interacted) return;
    if (!canShow()) suspend();
    else if (prompt?.hidden) prompt.hidden = false;
    else if (!prompt) timer ??= setTimeout(show, readingTime);
  }

  function engage(event) {
    if (!event.isTrusted) return;
    usingTouch = event.pointerType === 'touch';
    interacted = true;
    update();
  }

  function dismiss() {
    suspend();
    prompt?.remove();
    listeners.abort();
    observer.disconnect();
    layout.disconnect();
  }

  function show() {
    timer = undefined;
    if (!canShow()) return;
    try {
      if (storage.getItem(sessionKey)) return dismiss();
      storage.setItem(sessionKey, '1');
    } catch {
      return dismiss();
    }

    prompt = document.createElement('div');
    prompt.className = 'feature-demo-cta';
    prompt.innerHTML = `
      <a class="feature-demo-open" data-kind="action" data-mr-hint="off">
        <span class="feature-demo-face" aria-hidden="true">
          <svg viewBox="0 0 160 160" aria-hidden="true" focusable="false">
            <defs>
              <clipPath id="feature-demo-head"><circle cx="80" cy="80" r="72"/></clipPath>
            </defs>
            <circle cx="80" cy="80" r="74" fill="var(--rose)"/>
            <g clip-path="url(#feature-demo-head)">
              <ellipse cx="26" cy="96" rx="12" ry="16" fill="var(--paper)"/>
              <ellipse cx="134" cy="96" rx="12" ry="16" fill="var(--paper)"/>
              <path d="M54 46c6-22 46-24 58-4-8-8-18-10-30-8-8 1-16 4-28 12z" fill="var(--accent)"/>
              <path d="M96 28c10 2 16 10 16 10-8 1-14-2-16-10z" fill="var(--accent)"/>
              <ellipse cx="80" cy="94" rx="50" ry="44" fill="var(--paper)"/>
              <ellipse cx="48" cy="108" rx="9" ry="5" fill="var(--accent)" opacity=".16"/>
              <ellipse cx="116" cy="110" rx="8" ry="4.5" fill="var(--accent)" opacity=".16"/>
              <path d="M42 74c10-16 24-16 32-2" fill="none" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"/>
              <path d="M90 78c8-10 22-10 30 1" fill="none" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"/>
              <ellipse cx="60" cy="94" rx="15" ry="17" fill="var(--paper)" stroke="var(--ink)" stroke-width="2.25"/>
              <ellipse cx="104" cy="94" rx="15" ry="17" fill="var(--paper)" stroke="var(--ink)" stroke-width="2.25"/>
              <g class="feature-demo-pupils">
                <circle cx="60" cy="96" r="7.5" fill="var(--accent)"/>
                <circle cx="104" cy="96" r="7.5" fill="var(--accent)"/>
                <circle cx="60" cy="96" r="3.4" fill="var(--ink)"/>
                <circle cx="104" cy="96" r="3.4" fill="var(--ink)"/>
                <circle cx="62.6" cy="93.2" r="1.7" fill="var(--paper)"/>
                <circle cx="106.6" cy="93.2" r="1.7" fill="var(--paper)"/>
              </g>
              <path d="M58 118c10 12 34 13 46 1" fill="none" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"/>
            </g>
            <circle cx="80" cy="80" r="72.25" fill="none" stroke="var(--accent)" stroke-width="3"/>
          </svg>
        </span>
        <span class="button button-primary feature-demo-label"></span>
      </a>
      <button class="feature-demo-close" type="button" data-mr-button="plain">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>`;
    const link = prompt.querySelector('a');
    link.href = address.href;
    link.querySelector('.feature-demo-label').textContent = translate('Book a demo');
    const close = prompt.querySelector('button');
    close.setAttribute('aria-label', translate('Dismiss demo prompt'));
    close.addEventListener('click', dismiss, listen);

    const face = prompt.querySelector('.feature-demo-face');
    const clearSignal = () => prompt.removeAttribute('data-signal');
    const resetEyes = () => {
      face.style.removeProperty('--look-x');
      face.style.removeProperty('--look-y');
    };
    if (motion.matches && !usingTouch) prompt.setAttribute('data-signal', '');
    face.addEventListener('animationend', clearSignal, listen);
    motion.addEventListener('change', () => { clearSignal(); resetEyes(); }, listen);
    window.addEventListener('blur', resetEyes, listen);
    document.documentElement.addEventListener('pointerleave', resetEyes, listen);
    document.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') { clearSignal(); resetEyes(); }
    }, passive);
    document.addEventListener('pointermove', event => {
      if (!motion.matches || prompt.hidden || event.pointerType !== 'mouse') return;
      const box = face.getBoundingClientRect();
      const x = event.clientX - box.left - box.width / 2;
      const y = event.clientY - box.top - box.height / 2;
      const distance = Math.max(24, Math.hypot(x, y));
      face.style.setProperty('--look-x', `${2 * x / distance}px`);
      face.style.setProperty('--look-y', `${2 * y / distance}px`);
    }, passive);
    document.body.append(prompt);
  }

  // Take a full reading interval after returning to the content or closing an overlay.
  for (const type of ['pointerdown', 'wheel', 'keydown']) document.addEventListener(type, engage, passive);
  for (const type of ['scroll', 'resize', 'focus']) window.addEventListener(type, update, passive);
  window.addEventListener('blur', suspend, listen);
  window.addEventListener('pagehide', () => { leaving = true; suspend(); }, listen);
  window.addEventListener('pageshow', () => { leaving = false; update(); }, listen);
  for (const type of ['visibilitychange', 'fullscreenchange', 'focusin']) document.addEventListener(type, update, listen);
  document.addEventListener('focusout', () => queueMicrotask(update), listen);
  const observer = new MutationObserver(update);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'hidden', 'class', 'inert', 'aria-modal'] });
  const layout = new ResizeObserver(update);
  layout.observe(features.closest('main'));
}
