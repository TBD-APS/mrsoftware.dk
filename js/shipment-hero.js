// Coordinates refer to the uncut desktop and phone photos, followed by time and product.
const frames = [
  ['ready', [.50, .51, .48, .505, '07:45', 'producey'], [.657, .606, .805, .57, '07:30', 'tradey']],
  ['ramp', [.493, .568, .485, .56, '08:10', 'producey'], [.586, .285, .623, .268, '08:15', 'shippy']],
  ['transit', [.46, .438, .331, .418, '10:20', 'shippy'], [.642, .53, .823, .546, '11:50', 'shippy']],
  ['received', [.649, .538, .777, .508, '14:32', 'roady'], [.523, .436, .54, .432, '13:05', 'shippy']],
];
const clamp = (lo, x, hi) => Math.min(hi, Math.max(x, lo));

export function shipmentHero(hero, copy, motion, order) {
  const picture = hero.querySelector('picture');
  const img = picture.querySelector('img');
  const mobile = matchMedia('(max-width: 47.5rem)');
  // The owner can publish other pictures in the CMS. The first scene is the picture at the top, and the other three are
  // the ones in the story below, so both places always show the same.
  const story = [...document.querySelectorAll('.minimum-follow .minimum-journey-image')];
  const taken = image => {
    const wide = image.getAttribute('src');
    return { wide, narrow: image.parentElement.querySelector('source')?.srcset ?? wide, alt: image.alt, lang: image.lang };
  };
  const shots = { received: taken(img), ready: taken(story[0]), transit: taken(story[1]), ramp: taken(story[2]) };
  // The points are measured on our own photos. Another picture stands without them.
  const measured = name => shots[name].wide.endsWith(`/${name}.webp`);
  // A small picture from the owner has no file of its own for a phone.
  const source = picture.querySelector('source') ?? document.createElement('source');
  source.media = mobile.media;
  source.srcset = shots.received.narrow;
  picture.prepend(source);
  const controls = document.createElement('div');
  controls.className = 'shipment-controls';
  controls.innerHTML = `
    <div class="shipment-switch">
      <span><b></b> <small></small></span>
      <button type="button" data-mr-button="plain">←</button>
      <button type="button" data-mr-button="plain">→</button>
    </div>
    <div class="shipment-points">
      <button type="button" data-mr-button="plain" aria-controls="shipment-card" aria-expanded="false">+</button>
      <button type="button" data-mr-button="plain" aria-controls="shipment-card" aria-expanded="false">+</button>
    </div>
    <aside id="shipment-card" aria-labelledby="sample-name" hidden>
      <button type="button" data-mr-button="plain">×</button>
      <small></small><strong id="sample-name"></strong>
      <p></p><span data-tally></span><a href="#products"></a>
    </aside>`;
  picture.after(controls);
  const one = selector => controls.querySelector(selector);
  const [prev, next] = controls.querySelectorAll('.shipment-switch button');
  const points = [...controls.querySelectorAll('.shipment-points button')];
  const card = one('aside');
  const close = one('aside button');
  const link = one('aside a');
  prev.ariaLabel = copy.previous;
  next.ariaLabel = copy.next;
  close.ariaLabel = copy.close;

  let current = 3, wanted = 3, changeId = 0;
  let active, pinned = false, inView = false, timer, leaveTimer, restoring = false;
  const viewport = new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .4;
    schedule();
  }, { threshold: [.4] });
  viewport.observe(hero);

  function schedule() {
    clearTimeout(timer);
    if (!inView || document.hidden || !motion() || active || hero.matches(':focus-within')) return;
    timer = setTimeout(() => change(1), 6700);
  }

  function placeCard() {
    if (!active) return;
    const x = active.offsetLeft, y = active.offsetTop;
    const w = card.offsetWidth, h = card.offsetHeight, available = controls.clientWidth;
    const right = x + w + 42 < available;
    let left = right ? x + 32 : x - w / 2;
    let top = right ? y - h / 2 : y - h - 32;
    if (mobile.matches) {
      left = (available - w) / 2;
      top = Math.max(...points.map(point => point.offsetTop)) + 27;
    } else if (top < 10) {
      top = y + 32;
    }
    const maxY = controls.clientHeight - h - 12;
    card.style.left = clamp(12, Math.max(left, mobile.matches ? 0 : available * .49), available - w - 12) + 'px';
    card.style.top = clamp(8, top, maxY) + 'px';
  }

  function layout() {
    if (!img.naturalWidth || !img.clientHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    const w = Math.max(img.clientWidth, img.clientHeight * ratio);
    const h = w / ratio;
    const [px, py] = getComputedStyle(img).objectPosition.split(' ').map(value => parseFloat(value) / 100);
    const left = (img.clientWidth - w) * px;
    const top = (img.clientHeight - h) * py;
    const phone = mobile.matches;
    const width = controls.clientWidth;
    const maxY = phone ? hero.querySelector('.journey-kicker').getBoundingClientRect().top - hero.getBoundingClientRect().top - 28 : controls.clientHeight - 108;
    points.forEach((point, index) => {
      const [x, y, mx, my] = frames[current][index + 1];
      point.style.left = clamp(phone ? 26 : width * .54, left + w * (phone ? mx : x), width - 27) + 'px';
      point.style.top = clamp(phone ? 78 : 32, top + h * (phone ? my : y), maxY) + 'px';
    });
    placeCard();
  }

  function hide(restore = false) {
    clearTimeout(leaveTimer);
    if (!active) return;
    const was = active;
    active = null;
    pinned = false;
    was.setAttribute('aria-expanded', 'false');
    card.hidden = true;
    if (restore) {
      restoring = true;
      was.focus({ preventScroll: true });
      restoring = false;
    }
    schedule();
  }

  function show(point, pin = false) {
    if (restoring || (!pin && pinned && point !== active)) return;
    clearTimeout(leaveTimer);
    if (point === active && pinned && pin) return hide();
    if (active && point !== active) hide();
    active = point;
    pinned ||= pin;
    clearTimeout(timer);
    const index = points.indexOf(point);
    const key = current * 2 + index;
    const [, , , , time, product] = frames[current][index + 1];
    point.setAttribute('aria-expanded', 'true');
    one('aside small').textContent = `${copy.demo} · #4082 · ${time}`;
    one('aside strong').textContent = key === 6 ? order.status() : copy.objects[key];
    one('aside p').textContent = copy.notes[key];
    one('aside [data-tally]').textContent = key === 6 ? `${copy.received}  ${order.received} / ${order.total}` : '';
    link.href = product === 'roady' ? '#demo' : '#' + product;
    link.textContent = (product === 'roady' ? copy.count : document.querySelector('#' + product + ' h3').textContent.trim()) + ' →';
    card.hidden = false;
    placeCard();
    if (motion()) card.animate([{ transform: 'translateY(6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 210);
  }

  function leave() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      if (!pinned && !card.matches(':hover,:focus-within') && !active?.matches(':hover,:focus-visible')) hide();
    }, 280);
  }

  function caption() {
    const name = frames[current][0];
    hero.dataset.frame = name;
    img.classList.toggle('minimum-own', !measured(name));
    one('.shipment-points').hidden = !measured(name);
    one('.shipment-switch b').textContent = copy.scenes[current];
    one('.shipment-switch small').textContent = `0${current + 1} / 04`;
    points.forEach((point, i) => { point.ariaLabel = copy.objects[current * 2 + i]; });
    layout();
  }

  async function change(step) {
    hide();
    clearTimeout(timer);
    const token = ++changeId;
    wanted = (wanted + step + frames.length) % frames.length;
    const shot = shots[frames[wanted][0]];
    const preload = new Image();
    preload.src = mobile.matches ? shot.narrow : shot.wide;
    try { await preload.decode(); } catch {
      if (token === changeId) schedule();
      return;
    }
    if (token !== changeId || active) return;
    for (const swap of picture.getAnimations()) swap.cancel();
    const old = document.createElement('div');
    if (motion()) {
      old.className = 'shipment-outgoing';
      old.style.backgroundImage = `url("${img.currentSrc}")`;
      old.style.backgroundPosition = getComputedStyle(img).objectPosition;
      old.style.width = img.clientWidth + 'px';
      picture.before(old);
    }
    current = wanted;
    source.srcset = shot.narrow;
    img.src = shot.wide;
    img.alt = shot.alt;
    img.lang = shot.lang;
    caption();
    if (old.isConnected) {
      const from = step > 0 ? '0 100% 0 0' : '0 0 0 100%';
      const options = { duration: 840, easing: 'cubic-bezier(.68,.02,.22,1)' };
      const wipe = picture.animate([{ clipPath: `inset(${from})` }, { clipPath: 'inset(0)' }], options);
      const strip = document.createElement('span');
      strip.className = 'shipment-strap';
      picture.after(strip);
      const across = [{ left: '-1%' }, { left: '101%' }];
      strip.animate(step > 0 ? across : across.reverse(), options);
      one('.shipment-points').animate([{ visibility: 'hidden' }, { visibility: 'hidden' }], 750);
      const clean = () => { old.remove(); strip.remove(); };
      wipe.finished.then(clean, clean);
    }
    schedule();
  }

  prev.onclick = () => change(-1);
  next.onclick = () => change(1);
  close.onclick = () => hide(true);
  link.onclick = () => hide();
  points.forEach(point => {
    point.onpointerenter = e => { if (e.pointerType === 'mouse') show(point); };
    point.onpointerleave = leave;
    point.onfocus = () => { if (point.matches(':focus-visible')) show(point); };
    point.onclick = () => show(point, true);
  });
  card.onpointerenter = () => clearTimeout(leaveTimer);
  card.onpointerleave = leave;
  document.addEventListener('pointerdown', e => {
    if (!card.contains(e.target) && !points.includes(e.target)) hide();
  });
  document.addEventListener('focusin', e => {
    if (!card.contains(e.target) && !points.includes(e.target)) hide();
  });
  document.addEventListener('keydown', e => {
    if (!active) return;
    if (e.key === 'Escape') hide(card.contains(document.activeElement));
    if (e.key === 'Tab' && !e.shiftKey && document.activeElement === active) {
      e.preventDefault();
      close.focus();
    } else if (e.key === 'Tab' && e.shiftKey && document.activeElement === close) {
      e.preventDefault();
      active.focus();
    } else if (e.key === 'Tab' && !e.shiftKey && document.activeElement === link && active === points[0]) {
      e.preventDefault();
      hide();
      points[1].focus();
    }
  });
  hero.addEventListener('focusin', schedule);
  hero.addEventListener('focusout', () => requestAnimationFrame(schedule));
  document.addEventListener('visibilitychange', schedule);
  new ResizeObserver(layout).observe(picture);
  img.addEventListener('load', layout);
  caption();
  return () => {
    if (!motion()) {
      changeId++;
      wanted = current;
      for (const animation of hero.getAnimations({ subtree: true })) {
        if (!animation.animationName && animation.effect?.getTiming().iterations !== Infinity) animation.cancel();
      }
    }
    schedule();
  };
}
