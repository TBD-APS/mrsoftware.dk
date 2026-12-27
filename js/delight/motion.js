// Opt-in marquee, carousel, moving media, Ken Burns and hover-swap primitives.
// CSS owns the motion; this module only prepares markup, wires controls and
// honours reduced motion plus data-mr-delight~="off". No network, no product copy.

const OFF_SELECTOR = '[data-mr-delight~="off"]';
const MARQUEE = 'data-mr-marquee';
const CAROUSEL = 'data-mr-carousel';
const MEDIA = 'data-mr-media';
const CLONE = 'data-mr-marquee-clone';
const MOVER = 'data-mr-marquee-mover';
const STILL = 'data-mr-media-still';
const PAUSED = 'data-mr-paused';

const viewOf = root => (root?.matchMedia ? root : root?.defaultView ?? root?.ownerDocument?.defaultView ?? globalThis);

const optedOut = element => Boolean(element?.closest?.(OFF_SELECTOR));

const list = (root, attribute) => {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  const found = [...root.querySelectorAll(`[${attribute}]`)];
  if (root.getAttribute?.(attribute) != null) found.unshift(root);
  return found.filter(element => element?.getAttribute?.(attribute) != null && !optedOut(element));
};

function motionAllowed(root, override) {
  if (typeof override === 'boolean') return override;
  const view = viewOf(root);
  return Boolean(view?.matchMedia?.('(prefers-reduced-motion: no-preference)')?.matches);
}

function listen(target, type, handler, options, cleanups) {
  if (!target?.addEventListener) return;
  target.addEventListener(type, handler, options);
  cleanups.push(() => target.removeEventListener(type, handler, options));
}

function prepareMarquee(marquee, cleanups) {
  if (typeof marquee.querySelector !== 'function') return;
  let mover = marquee.querySelector(`[${MOVER}]`);
  const tracks = [...(marquee.querySelectorAll?.('[data-mr-marquee-track]') ?? [])];
  if (!tracks.length) return;
  if (!mover && marquee.ownerDocument?.createElement) {
    mover = marquee.ownerDocument.createElement('div');
    mover.setAttribute(MOVER, '');
    const first = tracks[0];
    first.parentNode?.insertBefore(mover, first);
    for (const track of tracks) mover.appendChild(track);
    cleanups.push(() => {
      if (!mover?.parentNode) return;
      while (mover.firstChild) mover.parentNode.insertBefore(mover.firstChild, mover);
      mover.remove();
    });
  }
  if (!mover) return;
  if (mover.querySelector(`[${CLONE}]`)) return;
  const source = mover.querySelector('[data-mr-marquee-track]');
  if (!source?.cloneNode) return;
  const clone = source.cloneNode(true);
  clone.setAttribute(CLONE, '');
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('inert', '');
  clone.removeAttribute?.('data-mr-marquee-track');
  mover.appendChild(clone);
  cleanups.push(() => clone.remove());
}

function slidesOf(carousel) {
  return [...(carousel.querySelectorAll?.('[data-mr-carousel-slide]') ?? [])];
}

function viewportOf(carousel) {
  return carousel.querySelector?.('[data-mr-carousel-viewport]') ?? carousel;
}

function slideOffset(viewport, slide) {
  if (typeof slide.getBoundingClientRect === 'function' && typeof viewport.getBoundingClientRect === 'function') {
    return slide.getBoundingClientRect().left - viewport.getBoundingClientRect().left + (viewport.scrollLeft ?? 0);
  }
  return slide.offsetLeft ?? 0;
}

function currentIndex(carousel, slides) {
  const viewport = viewportOf(carousel);
  const left = viewport.scrollLeft ?? 0;
  let best = 0;
  let distance = Infinity;
  slides.forEach((slide, index) => {
    const gap = Math.abs(slideOffset(viewport, slide) - left);
    if (gap < distance) { distance = gap; best = index; }
  });
  return best;
}

function pickersOf(carousel) {
  const thumbs = [...(carousel.querySelectorAll?.('[data-mr-carousel-thumb]') ?? [])];
  if (thumbs.length) return thumbs;
  return [...(carousel.querySelectorAll?.('[data-mr-carousel-dot]') ?? [])];
}

function markPickers(carousel, index) {
  for (const picker of [...(carousel.querySelectorAll?.('[data-mr-carousel-dot], [data-mr-carousel-thumb]') ?? [])]) {
    const group = picker.hasAttribute?.('data-mr-carousel-thumb')
      ? [...(carousel.querySelectorAll?.('[data-mr-carousel-thumb]') ?? [])]
      : [...(carousel.querySelectorAll?.('[data-mr-carousel-dot]') ?? [])];
    if (group.indexOf(picker) === index) picker.setAttribute('aria-current', 'true');
    else picker.removeAttribute('aria-current');
  }
}

function slideVideo(slide) {
  return slide.querySelector?.('video') ?? null;
}

function slidePoster(slide) {
  return slide.querySelector?.('[data-mr-media-poster], img') ?? null;
}

function flag(element, name, fallback) {
  const value = element?.getAttribute?.(name);
  if (value == null || value === '') return fallback;
  if (value === 'false' || value === 'off' || value === '0') return false;
  return true;
}

function prepareSlideMedia(slide, { motion, cleanups }) {
  const video = slideVideo(slide);
  if (!video) {
    slide.setAttribute('data-mr-slide', slide.getAttribute('data-mr-slide') || 'image');
    return null;
  }
  slide.setAttribute('data-mr-slide', 'video');
  const muted = flag(slide, 'data-mr-video-muted', video.getAttribute?.('muted') !== 'false');
  const controls = flag(slide, 'data-mr-video-controls', video.hasAttribute?.('controls') || video.controls === true);
  const autoplay = flag(slide, 'data-mr-video-autoplay', video.hasAttribute?.('autoplay') || video.autoplay === true);
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.muted = muted;
  video.defaultMuted = muted;
  if (muted) video.setAttribute('muted', '');
  else video.removeAttribute('muted');
  video.controls = controls;
  if (controls) video.setAttribute('controls', '');
  else video.removeAttribute('controls');
  const poster = slidePoster(slide);
  const showStill = () => {
    slide.setAttribute(STILL, '');
    video.pause?.();
    video.removeAttribute('autoplay');
    if (poster) poster.hidden = false;
  };
  const showMotion = () => {
    if (!motion) { showStill(); return; }
    slide.removeAttribute(STILL);
    if (autoplay && muted) {
      video.setAttribute('autoplay', '');
      const play = video.play?.();
      if (play?.catch) play.catch(() => showStill());
    }
  };
  if (!motion) showStill();
  cleanups.push(() => {
    video.pause?.();
    slide.removeAttribute(STILL);
  });
  return { video, showStill, showMotion, autoplay, muted };
}

function prepareThumbs(carousel, slides) {
  const thumbs = [...(carousel.querySelectorAll?.('[data-mr-carousel-thumb]') ?? [])];
  thumbs.forEach((thumb, index) => {
    const slide = slides[index];
    const video = slide ? slideVideo(slide) : null;
    if (!video) {
      if (!thumb.getAttribute('data-mr-thumb')) thumb.setAttribute('data-mr-thumb', 'image');
      return;
    }
    thumb.setAttribute('data-mr-thumb', 'video');
    if (!thumb.querySelector?.('[data-mr-play-indicator]') && thumb.ownerDocument?.createElement) {
      const mark = thumb.ownerDocument.createElement('span');
      mark.setAttribute('data-mr-play-indicator', '');
      mark.setAttribute('aria-hidden', 'true');
      thumb.appendChild(mark);
    }
    if (!thumb.getAttribute('aria-label')) thumb.setAttribute('aria-label', `Play video ${index + 1}`);
  });
}

function syncSlideMedia(slides, index, prepared, motion) {
  slides.forEach((slide, itemIndex) => {
    const media = prepared[itemIndex];
    if (!media) return;
    if (itemIndex === index && motion) media.showMotion();
    else {
      media.video.pause?.();
      if (!motion) media.showStill();
    }
  });
}

function markSlide(carousel, slides, index) {
  slides.forEach((item, itemIndex) => {
    const current = itemIndex === index;
    item.setAttribute('aria-hidden', current ? 'false' : 'true');
    if (current) item.removeAttribute('inert');
    else item.setAttribute('inert', '');
  });
  markPickers(carousel, index);
  carousel.setAttribute('data-mr-carousel-index', String(index));
}

function goTo(carousel, slides, index, motion) {
  if (!slides.length) return 0;
  const next = ((index % slides.length) + slides.length) % slides.length;
  const viewport = viewportOf(carousel);
  const left = slideOffset(viewport, slides[next]);
  if (typeof viewport.scrollTo === 'function') {
    viewport.scrollTo({ left, behavior: motion ? 'smooth' : 'auto' });
  } else {
    viewport.scrollLeft = left;
  }
  markSlide(carousel, slides, next);
  return next;
}

function ensureCarouselChrome(carousel, slides) {
  if (!carousel.getAttribute('role')) carousel.setAttribute('role', 'region');
  if (!carousel.getAttribute('aria-roledescription')) carousel.setAttribute('aria-roledescription', 'carousel');
  if (!carousel.hasAttribute('tabindex')) carousel.setAttribute('tabindex', '0');
  slides.forEach((slide, index) => {
    if (!slide.getAttribute('role')) slide.setAttribute('role', 'group');
    if (!slide.getAttribute('aria-roledescription')) slide.setAttribute('aria-roledescription', 'slide');
    if (!slide.getAttribute('aria-label')) slide.setAttribute('aria-label', `${index + 1} of ${slides.length}`);
  });
}

function installCarousel(carousel, { motion, cleanups }) {
  const slides = slidesOf(carousel);
  if (!slides.length) return;
  ensureCarouselChrome(carousel, slides);
  prepareThumbs(carousel, slides);
  const prepared = slides.map(slide => prepareSlideMedia(slide, { motion, cleanups }));
  let index = currentIndex(carousel, slides);
  goTo(carousel, slides, index, false);
  syncSlideMedia(slides, index, prepared, motion);

  const viewport = viewportOf(carousel);
  let settling = null;
  const clearSettling = () => {
    if (settling !== null) clearTimeout(settling);
    settling = null;
  };
  const observeSlide = () => {
    const nextIndex = currentIndex(carousel, slides);
    if (nextIndex === index) return;
    index = nextIndex;
    markSlide(carousel, slides, index);
    syncSlideMedia(slides, index, prepared, motion);
  };
  const waitForSettledScroll = () => {
    clearSettling();
    settling = setTimeout(() => {
      settling = null;
      observeSlide();
    }, 180);
  };
  // Smooth programmatic scrolling passes intermediate slides. Keep the requested
  // index for rapid button/key presses and reconcile once scrolling settles.
  const select = target => {
    if (motion) waitForSettledScroll();
    index = goTo(carousel, slides, target, motion);
    syncSlideMedia(slides, index, prepared, motion);
  };
  const move = delta => select(index + delta);
  const prev = carousel.querySelector?.('[data-mr-carousel-prev]');
  const next = carousel.querySelector?.('[data-mr-carousel-next]');
  if (prev) listen(prev, 'click', event => { event.preventDefault?.(); move(-1); pause(); }, undefined, cleanups);
  if (next) listen(next, 'click', event => { event.preventDefault?.(); move(1); pause(); }, undefined, cleanups);

  for (const [pickerIndex, picker] of pickersOf(carousel).entries()) {
    listen(picker, 'click', event => { event.preventDefault?.(); select(pickerIndex); pause(); }, undefined, cleanups);
  }

  listen(carousel, 'keydown', event => {
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); pause(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); pause(); }
    else if (event.key === 'Home') { event.preventDefault(); select(0); pause(); }
    else if (event.key === 'End') { event.preventDefault(); select(slides.length - 1); pause(); }
  }, undefined, cleanups);

  listen(viewport, 'scroll', () => {
    if (settling !== null) waitForSettledScroll();
    else observeSlide();
  }, { passive: true }, cleanups);
  listen(viewport, 'wheel', clearSettling, { passive: true }, cleanups);
  cleanups.push(clearSettling);

  const autoplay = carousel.getAttribute('data-mr-carousel-autoplay');
  const interval = Number(autoplay);
  const canAutoplay = motion && Number.isFinite(interval) && interval >= 2500;
  let timer = 0;
  let locked = false;
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
  const pause = ({ lock = false } = {}) => {
    if (lock) locked = true;
    carousel.setAttribute(PAUSED, '');
    stopTimer();
  };
  const resume = () => {
    if (!canAutoplay || locked) return;
    if (carousel.matches?.(':hover, :focus-within')) return;
    carousel.removeAttribute(PAUSED);
    if (!timer) timer = setInterval(() => {
      move(1);
    }, interval);
  };
  listen(viewport, 'pointerdown', () => { clearSettling(); pause({ lock: true }); }, { passive: true }, cleanups);
  const pauseButton = carousel.querySelector?.('[data-mr-carousel-pause]');
  if (pauseButton) {
    pauseButton.setAttribute('aria-pressed', canAutoplay ? 'false' : 'true');
    listen(pauseButton, 'click', event => {
      event.preventDefault?.();
      if (timer) { pause({ lock: true }); pauseButton.setAttribute('aria-pressed', 'true'); }
      else { locked = false; resume(); pauseButton.setAttribute('aria-pressed', timer ? 'false' : 'true'); }
    }, undefined, cleanups);
  }
  if (canAutoplay) {
    listen(carousel, 'pointerenter', () => pause(), undefined, cleanups);
    listen(carousel, 'pointerleave', () => resume(), undefined, cleanups);
    listen(carousel, 'focusin', () => pause(), undefined, cleanups);
    listen(carousel, 'focusout', event => {
      if (!carousel.contains?.(event.relatedTarget)) resume();
    }, undefined, cleanups);
    resume();
    cleanups.push(() => { stopTimer(); carousel.removeAttribute(PAUSED); });
  } else {
    carousel.setAttribute(PAUSED, '');
  }
}

function installMedia(figure, { motion, cleanups }) {
  const video = figure.querySelector?.('video');
  const poster = figure.querySelector?.('[data-mr-media-poster], img');
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('loop', '');
  const showStill = () => {
    figure.setAttribute(STILL, '');
    video.pause?.();
    video.removeAttribute('autoplay');
    if (poster) poster.hidden = false;
  };
  const showMotion = () => {
    if (!motion) { showStill(); return; }
    figure.removeAttribute(STILL);
    video.setAttribute('autoplay', '');
    const play = video.play?.();
    if (play?.catch) play.catch(() => showStill());
  };
  if (motion) showMotion();
  else showStill();
  cleanups.push(() => {
    video.pause?.();
    figure.removeAttribute(STILL);
  });
}

function remaining(end, now) {
  const ms = Date.parse(end) - now;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function installCountdown(node, cleanups) {
  const end = node.getAttribute?.('datetime');
  if (!end) return;
  const paint = () => { node.textContent = remaining(end, Date.now()); };
  paint();
  const timer = setInterval(paint, 1000);
  cleanups.push(() => clearInterval(timer));
}

function installPopup(dialog, cleanups) {
  if (typeof dialog.showModal !== 'function') return;
  const close = () => { if (dialog.open) dialog.close(); };
  const button = dialog.querySelector?.('[data-mr-popup-close]');
  listen(button, 'click', event => { event.preventDefault?.(); close(); }, undefined, cleanups);
  listen(dialog, 'cancel', event => { event.preventDefault?.(); close(); }, undefined, cleanups);
  if (dialog.hasAttribute?.('data-mr-popup-open') && !dialog.open) dialog.showModal();
  cleanups.push(close);
}

function installFaq(section) {
  if (!section.getAttribute?.('role')) section.setAttribute('role', 'region');
  if (!section.getAttribute?.('aria-label')) section.setAttribute('aria-label', 'FAQ');
}

/**
 * Install marquee cloning, carousel controls, moving-media playback and
 * storefront announcement, popup, FAQ and countdown primitives under `root`.
 * Safe to call on a page with none of those primitives. Returns a cleanup.
 */
export function installMotion({ root = globalThis.document, motion } = {}) {
  const none = () => {};
  if (!root || typeof root.querySelectorAll !== 'function') return none;
  if (/(?:^|\s)off(?:\s|$)/.test(root.getAttribute?.('data-mr-delight') ?? '')) return none;
  const allowed = motionAllowed(root, motion);
  const cleanups = [];

  for (const marquee of list(root, MARQUEE)) prepareMarquee(marquee, cleanups);
  for (const carousel of list(root, CAROUSEL)) installCarousel(carousel, { motion: allowed, cleanups });
  for (const media of list(root, MEDIA)) {
    if (media.closest?.('[data-mr-carousel-slide]')) continue;
    installMedia(media, { motion: allowed, cleanups });
  }
  for (const node of list(root, 'data-mr-countdown')) installCountdown(node, cleanups);
  for (const dialog of list(root, 'data-mr-popup')) installPopup(dialog, cleanups);
  for (const faq of list(root, 'data-mr-faq')) installFaq(faq);

  return () => { for (const cleanup of cleanups.reverse()) cleanup(); };
}
