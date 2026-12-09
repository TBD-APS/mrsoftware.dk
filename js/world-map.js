// Homepage shipment map. The section already works without this module: every
// port link points at its card's address (#map-<port>) and CSS shows the card
// that is the target. This module adds:
//   - a tooltip when a pointer rests on, or the keyboard focuses, a port;
//   - opening and closing cards without the page jumping, with Back and reload
//     still landing on the same card;
//   - numbers in the page's own language;
//   - motion only while the map is on screen, with a pause button, and none at
//     all when the visitor asks for less motion.
const VIEW_WIDTH = 1000;

export function formatters(language) {
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 });
  const trend = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' });
  return {
    number: value => number.format(value),
    percent: value => percent.format(value / 100),
    trend: value => trend.format(value / 100),
  };
}

export function cardIdFromHash(hash) {
  const match = /^#map-([a-z0-9-]+)$/.exec(hash || '');
  return match ? match[1] : null;
}

// Keeps a box of the given size inside the area, preferring a spot to the
// right of and above the point, as in the brief (20 px from the pointer).
export function placeTooltip(point, box, area, offset = 20) {
  let left = point.x + offset;
  let top = point.y - offset - box.height;
  if (left + box.width > area.width - 8) left = point.x - offset - box.width;
  if (top < 8) top = point.y + offset;
  left = Math.min(Math.max(left, 8), Math.max(8, area.width - box.width - 8));
  top = Math.min(Math.max(top, 8), Math.max(8, area.height - box.height - 8));
  return { left: Math.round(left), top: Math.round(top) };
}

export function enhanceWorldMap(section) {
  const language = document.documentElement.lang || 'en';
  const format = formatters(language);
  const canvas = section.querySelector('.world-map-canvas');
  const tooltip = section.querySelector('.world-map-tooltip');
  const motionButton = section.querySelector('.world-map-motion');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const card = id => section.querySelector(`.world-map-card[data-node="${id}"]`);
  // From here on the open card follows .is-open, not :target, which pushState does not move.
  section.classList.add('is-enhanced');

  for (const element of section.querySelectorAll('[data-number]')) element.textContent = format.number(Number(element.dataset.number));
  for (const element of section.querySelectorAll('[data-percent]')) element.textContent = format.percent(Number(element.dataset.percent));
  for (const element of section.querySelectorAll('[data-trend]')) element.textContent = format.trend(Number(element.dataset.trend));

  // Opening and closing cards.
  function show(id, { focus = false } = {}) {
    const target = id ? card(id) : null;
    for (const item of section.querySelectorAll('.world-map-card.is-open')) if (item !== target) item.classList.remove('is-open');
    for (const node of section.querySelectorAll('.world-map-node')) node.classList.toggle('is-selected', node.dataset.node === id);
    for (const link of section.querySelectorAll('.world-map-ports a')) {
      if (link.dataset.node === id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    if (!target) return;
    target.classList.add('is-open');
    if (focus) {
      target.focus({ preventScroll: true });
      const box = target.getBoundingClientRect();
      if (box.top < 0 || box.bottom > innerHeight) target.scrollIntoView({ block: box.height > innerHeight ? 'start' : 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }

  section.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#map-"], a.world-map-close');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    hideTooltip();
    if (link.classList.contains('world-map-close')) {
      const open = section.querySelector('.world-map-card.is-open, .world-map-card:target');
      history.pushState(null, '', '#world-map');
      show(null);
      if (open) open.classList.remove('is-open');
      const port = open && section.querySelector(`.world-map-ports a[data-node="${open.dataset.node}"]`);
      if (port) port.focus({ preventScroll: true });
      return;
    }
    const id = cardIdFromHash(link.getAttribute('href'));
    if (!id || !card(id)) return;
    if (location.hash !== `#map-${id}`) history.pushState(null, '', `#map-${id}`);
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
    name.textContent = source.querySelector('h3').textContent;
    const country = document.createElement('span');
    country.className = 'world-map-tooltip-country';
    country.textContent = source.querySelector('.world-map-country').textContent;
    const status = source.querySelector('.world-map-status').cloneNode(true);
    const facts = document.createElement('dl');
    for (const row of [...source.querySelectorAll('.world-map-facts > div')].slice(0, 2)) facts.append(...[...row.children].map(child => child.cloneNode(true)));
    fragment.append(name, country, status, facts);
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
    for (const node of section.querySelectorAll('.world-map-node[aria-describedby]')) node.removeAttribute('aria-describedby');
  }
  const centre = node => {
    const box = node.querySelector('.world-map-dot').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };

  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const node = event.target.closest('.world-map-node');
    if (node) showTooltip(node, { x: event.clientX, y: event.clientY });
    else if (!tooltip.hidden && !canvas.contains(document.activeElement)) hideTooltip();
  });
  canvas.addEventListener('pointerleave', () => { if (!canvas.contains(document.activeElement)) hideTooltip(); });
  canvas.addEventListener('focusin', event => {
    const node = event.target.closest('.world-map-node');
    if (node) showTooltip(node, centre(node));
  });
  canvas.addEventListener('focusout', event => { if (!canvas.contains(event.relatedTarget)) hideTooltip(); });
  section.addEventListener('keydown', event => { if (event.key === 'Escape' && !tooltip.hidden) hideTooltip(); });

  // Ports and labels keep the same size on screen however wide the map is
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

const section = typeof document === 'undefined' ? null : document.querySelector('[data-world-map]');
if (section) enhanceWorldMap(section);
