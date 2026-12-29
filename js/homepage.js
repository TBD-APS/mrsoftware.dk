import { shipmentHero } from './shipment-hero.js';
import { landscape } from './shipment-route.js';

// Keep the order local to this page. No browser storage, customer requests or analytics.
export function exampleOrder(copy) {
  return {
    total: 24, received: 22, first: 16, stock: 36,
    status() {
      const missing = this.total - this.received;
      return missing ? copy.missing + ' · ' + missing : copy.done;
    },
    count(delta) {
      this.received = Math.min(this.total, Math.max(0, this.received + delta));
    },
  };
}

function button(text, label = text) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.mrButton = 'plain';
  b.textContent = text;
  b.ariaLabel = label;
  return b;
}

function element(tag, text, name) {
  const node = document.createElement(tag);
  if (name) node.className = name;
  if (text) node.textContent = text;
  return node;
}

function sample(copy, order, index, mode) {
  const [values, margin, bay, stock, boxes] = copy.stats;
  const price = mode ? [74, 11, 100] : [76, 6, 100];
  return [
    [[values, price.join(' / ')], [margin, 100 - price[0] - price[1] + ' %']],
    [[bay, 'B-04'], [stock, order.stock - mode * order.total]],
    [[boxes, mode ? order.total - order.first : order.first], [copy.ordered, order.total]],
    [[copy.received, order.received + ' / ' + order.total], [copy.missing, order.total - order.received]],
  ][index];
}

function picker(copy, order) {
  const wrapper = document.querySelector('.journey-picker');
  const menu = wrapper.firstElementChild;
  const list = wrapper.querySelector('.journey-cards');
  const cards = [...list.children];
  const options = element('div', '', 'shipment-choices');
  const trial = element('div', '', 'shipment-trial');
  const modes = cards.map(() => 0);
  const buttons = cards.map((card, i) => {
    const b = button(card.querySelector('.minimum-card-title').textContent);
    b.setAttribute('aria-controls', card.id);
    b.onclick = () => select(i);
    options.append(b);
    return b;
  });
  const count = element('a', copy.count + ' ↓', 'count-link');
  count.href = '#demo';
  menu.append(options, count);
  list.after(trial);
  let current = 0;

  function update() {
    const metrics = element('dl');
    for (const [name, value] of sample(copy, order, current, modes[current])) {
      const pair = element('div');
      pair.append(element('dt', name), element('dd', String(value)));
      metrics.append(pair);
    }
    trial.querySelector('[role="status"]').replaceChildren(metrics);
    trial.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(modes[current] === i)));
  }

  function select(index) {
    current = index;
    cards.forEach((card, i) => {
      card.hidden = i !== index;
      buttons[i].setAttribute('aria-pressed', String(i === index));
    });
    wrapper.dataset.product = cards[index].id;
    const tabs = element('div', '', 'shipment-tabs');
    for (const [mode, label] of copy.choices.slice(index * 2, index * 2 + 2).entries()) {
      const b = button(label);
      b.onclick = () => { modes[index] = mode; update(); };
      tabs.append(b);
    }
    const result = element('div');
    result.setAttribute('role', 'status');
    trial.replaceChildren(element('small', copy.demo + ' · #4082'), tabs, result);
    update();
  }

  function navigate(hash) {
    const i = cards.findIndex(card => hash === '#' + card.id);
    if (i < 0) return false;
    select(i);
    return true;
  }
  select(0);
  if (navigate(location.hash)) cards[current].scrollIntoView();
  addEventListener('hashchange', () => {
    if (navigate(location.hash)) cards[current].scrollIntoView();
  });
  document.addEventListener('click', event => {
    const a = event.target.closest('a');
    if (!a || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (a.pathname === location.pathname && a.hash) {
      navigate(a.hash);
      for (const menu of document.querySelectorAll('.minimum-bar details[open]')) menu.open = false;
    }
  });
  return update;
}

function receipt(copy, order, update) {
  const demo = document.querySelector('#demo');
  const ticket = element('div', '', 'shipment-receipt');
  const image = element('img', '', 'journey-parcel');
  image.loading = 'lazy';
  image.alt = '';
  image.width = image.height = 640;
  image.src = '/assets/images/stories/shipment/parcel.webp';
  const line = element('div', '', 'shipment-stepper');
  const title = element('strong');
  const number = element('b');
  const minus = button('−', copy.less), plus = button('+', copy.more);
  line.append(element('span', copy.received), minus, number, plus);
  const bar = element('div', '', 'shipment-meter');
  bar.setAttribute('aria-hidden', 'true');
  bar.append(...Array.from({ length: order.total }, () => element('i')));
  const result = element('span', '', 'shipment-result');
  result.setAttribute('role', 'status');
  ticket.append(element('small', copy.demo + ' · #4082'), title, line, bar, result);
  const scene = element('div', '', 'shipment-box');
  scene.append(image, ticket);
  demo.append(scene);
  function paint(delta) {
    order.count(delta);
    number.textContent = order.received;
    title.textContent = copy.ordered + ' · ' + order.total;
    minus.disabled = order.received === 0;
    plus.disabled = order.received === order.total;
    [...bar.children].forEach((mark, i) => mark.classList.toggle('filled', i < order.received));
    ticket.classList.toggle('complete', plus.disabled);
    result.textContent = copy.received + ' ' + order.received + '/' + order.total + ' · ' + order.status();
    update();
  }
  plus.onclick = () => paint(1);
  minus.onclick = () => paint(-1);
  paint(0);
}

function deliveryRoute(motion) {
  const root = element('div', '', 'shipment-route');
  document.querySelector('#demo').before(root);
  const phone = matchMedia('(max-width: 760px)');
  let distance, van, wheels, trail, mark, queued = false;
  function paint() {
    queued = false;
    const rect = root.getBoundingClientRect();
    const progress = motion() ? Math.max(0, Math.min(1, (innerHeight - rect.top) / (innerHeight + rect.height))) : .56;
    const x = 155 + progress * distance;
    van.setAttribute('transform', 'translate(' + x + ' 162)');
    trail.setAttribute('stroke-dashoffset', 1 - x / (distance + 322));
    mark.setAttribute('transform', 'scale(' + Math.min(1, Math.max(0, (progress - .87) / .1)) + ')');
    for (const rim of wheels) rim.setAttribute('transform', 'rotate(' + x * 7.16 + ')');
  }
  function draw() {
    root.innerHTML = landscape(phone.matches);
    distance = root.querySelector('svg').viewBox.baseVal.width - 322;
    van = root.querySelector('#van');
    trail = root.querySelector('#travelled');
    wheels = root.querySelectorAll('.rim');
    mark = root.querySelector('#deliveryMark');
    paint();
  }
  function scroll() {
    if (!queued && motion()) {
      queued = true;
      requestAnimationFrame(paint);
    }
  }
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) addEventListener('scroll', scroll, { passive: true });
    else removeEventListener('scroll', scroll);
    paint();
  }).observe(root);
  phone.addEventListener('change', draw);
  addEventListener('resize', scroll);
  draw();
  return paint;
}

// The headline writes itself, one letter after another. This module holds the first paint, so the finished headline
// never flashes first. css/homepage.css moves the letters, and the page gets its own headline back after the last one.
function letterReveal(title) {
  const whole = [...title.childNodes];
  const copy = title.cloneNode(true);
  const texts = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  const lines = [];
  while (texts.nextNode()) lines.push(texts.currentNode);
  let last, count = 0;
  for (const line of lines) {
    line.replaceWith(...[...line.data].map(character => {
      if (!character.trim()) return character;
      last = element('span', character, 'journey-letter');
      last.style.setProperty('--letter', count++);
      return last;
    }));
  }
  if (!last) return;
  // A screen reader hears the sentence, not the letters.
  title.ariaLabel = title.textContent;
  title.replaceChildren(...copy.childNodes);
  const finish = () => {
    title.replaceChildren(...whole);
    title.ariaLabel = null;
  };
  last.addEventListener('animationend', finish, { once: true });
  return finish;
}

function installShipment(hero) {
  // Sticky scenes overlap. Native lazy loading can skip the clipped photos
  // until the scroll reveal has already begun. Fetch them as the story nears.
  const story = document.querySelector('.minimum-follow');
  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    for (const image of story.querySelectorAll('img')) image.loading = 'eager';
  }, { rootMargin: '100% 0px' });
  preload.observe(story);
  const copy = JSON.parse(hero.dataset.example);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = document.querySelector('.minimum-motion-toggle');
  const motion = () => !reduce.matches && !toggle.checked;
  const order = exampleOrder(copy);
  const updateProduct = picker(copy, order);
  receipt(copy, order, updateProduct);
  const refreshHero = shipmentHero(hero, copy, motion, order);
  const draw = deliveryRoute(motion);
  const showTitle = motion() ? letterReveal(hero.querySelector('h1')) : null;
  const refresh = () => {
    if (!motion()) showTitle?.();
    refreshHero();
    draw();
  };
  toggle.addEventListener('change', refresh);
  reduce.addEventListener('change', refresh);
}

// A deferred module finishes laying out the product section before the browser
// restores the scroll position or follows a link into the story below it.
const hero = document.querySelector('#hero[data-example]');
if (hero) installShipment(hero);
