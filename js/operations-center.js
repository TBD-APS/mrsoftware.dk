// Operations command center model on /demo/operations/. The screen already
// works without this module: every gateway link points at its card's address
// (#ops-<gateway>) and CSS shows the card that is the target. This module
// adds:
//   - a tooltip when a pointer rests on, or the keyboard focuses, a gateway;
//   - opening and closing cards without the page jumping, with Back and
//     reload still landing on the same card;
//   - a ticking network clock and numbers in the page's own language;
//   - motion only while the screen is on screen, with a pause button, and
//     none at all when the visitor asks for less motion.
import { formatters, placeTooltip } from './world-map.js';

const VIEW_WIDTH = 1000;

export function cardIdFromHash(hash) {
  const match = /^#ops-([a-z0-9-]+)$/.exec(hash || '');
  return match ? match[1] : null;
}

export function enhanceOperationsCenter(section) {
  const language = document.documentElement.lang || 'en';
  const format = formatters(language);
  const canvas = section.querySelector('.ops-canvas');
  const tooltip = section.querySelector('.ops-tooltip');
  const motionButton = section.querySelector('.ops-motion');
  const clock = section.querySelector('[data-ops-clock]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const card = id => section.querySelector(`.ops-card[data-node="${id}"]`);
  // From here on the open card follows .is-open, not :target, which pushState does not move.
  section.classList.add('is-enhanced');

  for (const element of section.querySelectorAll('[data-number]')) element.textContent = format.number(Number(element.dataset.number));
  for (const element of section.querySelectorAll('[data-percent]')) element.textContent = format.percent(Number(element.dataset.percent));
  for (const element of section.querySelectorAll('[data-trend]')) element.textContent = format.trend(Number(element.dataset.trend));

  // The network clock ticks in the page's language while the model is open.
  if (clock) {
    const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
    const tick = () => {
      const now = new Date();
      clock.textContent = time.format(now);
      clock.dateTime = now.toISOString();
    };
    tick();
    const minute = setInterval(tick, 30000);
    addEventListener('pagehide', () => clearInterval(minute), { once: true });
  }

  // Opening and closing cards.
  function show(id, { focus = false } = {}) {
    const target = id ? card(id) : null;
    for (const item of section.querySelectorAll('.ops-card.is-open')) if (item !== target) item.classList.remove('is-open');
    for (const node of section.querySelectorAll('.ops-node')) node.classList.toggle('is-selected', node.dataset.node === id);
    if (!target) return;
    target.classList.add('is-open');
    if (focus) {
      target.focus({ preventScroll: true });
      const box = target.getBoundingClientRect();
      if (box.top < 0 || box.bottom > innerHeight) target.scrollIntoView({ block: box.height > innerHeight ? 'start' : 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }

  section.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#ops-"], a.ops-card-close');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    hideTooltip();
    if (link.classList.contains('ops-card-close')) {
      const open = section.querySelector('.ops-card.is-open, .ops-card:target');
      history.pushState(null, '', '#operations-screen');
      show(null);
      if (open) open.classList.remove('is-open');
      return;
    }
    const id = cardIdFromHash(link.getAttribute('href'));
    if (!id || !card(id)) return;
    if (location.hash !== `#ops-${id}`) history.pushState(null, '', `#ops-${id}`);
    show(id, { focus: true });
  });

  // pushState does not move :target, so the open card follows the address here.
  const follow = () => {
    const id = cardIdFromHash(location.hash);
    show(id && card(id) ? id : null);
  };
  addEventListener('popstate', follow);
  addEventListener('hashchange', follow);
  follow();

  // Tooltip.
  function tooltipContent(id) {
    const source = card(id);
    if (!source) return null;
    const fragment = document.createDocumentFragment();
    const name = document.createElement('strong');
    name.textContent = source.querySelector('h4').textContent;
    const role = document.createElement('span');
    role.className = 'ops-tooltip-role';
    role.textContent = source.querySelector('.ops-card-role').textContent;
    const status = source.querySelector('.ops-card-status').cloneNode(true);
    status.classList.add('ops-tooltip-status');
    const facts = document.createElement('dl');
    for (const row of [...source.querySelectorAll('.ops-card-facts > div')].slice(0, 2)) facts.append(...[...row.children].map(child => child.cloneNode(true)));
    fragment.append(name, role, status, facts);
    return fragment;
  }

  let tooltipFor = null;
  function showTooltip(node, point) {
    if (tooltipFor !== node.dataset.node) {
      const content = tooltipContent(node.dataset.node);
      if (!content) return;
      tooltip.replaceChildren(content);
      tooltipFor = node.dataset.node;
    }
    tooltip.hidden = false;
    node.setAttribute('aria-describedby', tooltip.id);
    const area = canvas.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const place = placeTooltip({ x: point.x - area.left, y: point.y - area.top }, box, area);
    tooltip.style.left = `${place.left}px`;
    tooltip.style.top = `${place.top}px`;
  }
  function hideTooltip() {
    tooltip.hidden = true;
    tooltipFor = null;
    for (const node of section.querySelectorAll('.ops-node[aria-describedby]')) node.removeAttribute('aria-describedby');
  }
  const centre = node => {
    const box = node.querySelector('.ops-dot').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };

  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const node = event.target.closest('.ops-node');
    if (node) showTooltip(node, { x: event.clientX, y: event.clientY });
    else if (!tooltip.hidden && !canvas.contains(document.activeElement)) hideTooltip();
  });
  canvas.addEventListener('pointerleave', () => { if (!canvas.contains(document.activeElement)) hideTooltip(); });
  canvas.addEventListener('focusin', event => {
    const node = event.target.closest('.ops-node');
    if (node) showTooltip(node, centre(node));
  });
  canvas.addEventListener('focusout', event => { if (!canvas.contains(event.relatedTarget)) hideTooltip(); });
  section.addEventListener('keydown', event => { if (event.key === 'Escape' && !tooltip.hidden) hideTooltip(); });

  // Gateways and labels keep the same size on screen however wide the map is
  // drawn: the SVG scales with its box, so the marks scale back by the inverse.
  if ('ResizeObserver' in window) {
    new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width) section.style.setProperty('--node-scale', Math.min(2.6, Math.max(1, VIEW_WIDTH / width)).toFixed(3));
    }).observe(canvas);
  }

  // Motion.
  let visible = false;
  let paused = false;
  function updateMotion() {
    const allowed = !reducedMotion.matches;
    if (motionButton) {
      motionButton.hidden = !allowed;
      motionButton.textContent = paused ? motionButton.dataset.labelPlay : motionButton.dataset.labelPause;
    }
    section.classList.toggle('is-animated', allowed && visible && !paused);
  }
  if (motionButton) motionButton.addEventListener('click', () => { paused = !paused; updateMotion(); });
  reducedMotion.addEventListener('change', updateMotion);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      updateMotion();
    }, { rootMargin: '80px 0px' }).observe(canvas);
  } else {
    visible = true;
  }
  updateMotion();
}

const section = typeof document === 'undefined' ? null : document.querySelector('[data-ops-center]');
if (section) enhanceOperationsCenter(section);
