function addStoryPosters(cards, template) {
  const posters = new Map(
    [...template.content.querySelectorAll('[data-story-slug]')].map(picture => [picture.dataset.storySlug, picture]),
  );
  const pictures = cards.map(card => posters.get(new URL(card.href).pathname.split('/').filter(Boolean).at(-1)));
  if (pictures.some(picture => !picture)) return false;

  cards.forEach((card, index) => {
    const caption = document.createElement('span');
    caption.className = 'home-story-caption';
    const title = document.createElement('span');
    title.className = 'home-story-title';
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    title.append(...card.childNodes);
    caption.append(title, arrow);
    card.append(pictures[index].cloneNode(true), caption);
  });
  return true;
}

function loadHomeStoryStyles() {
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = '/css/home-story-carousel.css';
  return new Promise(resolve => {
    sheet.addEventListener('load', () => resolve(true), { once: true });
    sheet.addEventListener('error', () => resolve(false), { once: true });
    document.head.append(sheet);
  });
}

async function enhanceStoryCarousel(carousel) {
  const track = carousel.querySelector('[data-story-track]');
  const previous = carousel.querySelector('[data-story-previous]');
  const next = carousel.querySelector('[data-story-next]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cards = [...track.children];
  const posters = carousel.querySelector('[data-story-posters]');
  // The homepage holds the gallery's size while this loads. Give it back if the plain links stay.
  const keepLinks = () => { carousel.dataset.carouselStatic = ''; };
  if (cards.length < 2) return keepLinks();
  if (posters && (!(await loadHomeStoryStyles()) || !addStoryPosters(cards, posters))) return keepLinks();
  const status = carousel.querySelector('[data-story-status]');
  let current = cards[0];
  if (status) current.dataset.storyCurrent = '';

  carousel.dataset.carouselReady = '';
  previous.parentElement.hidden = false;

  function updateCarousel() {
    previous.setAttribute('aria-disabled', String(track.scrollLeft < 2));
    next.setAttribute('aria-disabled', String(track.scrollWidth - track.clientWidth - track.scrollLeft < 2));
    if (!status) return;

    const left = track.getBoundingClientRect().left + track.clientLeft;
    const nearest = cards.reduce((best, card) => {
      const gap = Math.abs(card.getBoundingClientRect().left - left);
      return gap < best.gap ? { card, gap } : best;
    }, { gap: Infinity }).card;
    if (nearest === current) return;
    delete current.dataset.storyCurrent;
    current = nearest;
    current.dataset.storyCurrent = '';
    status.textContent = current.querySelector('.home-story-title').textContent;
  }

  function move(direction) {
    const position = track.scrollLeft;
    const start = cards[0].getBoundingClientRect().left;
    const end = track.scrollWidth - track.clientWidth;
    const stops = cards.map(card => Math.min(card.getBoundingClientRect().left - start, end));
    const target = direction === 1
      ? stops.find(offset => offset > position + 2)
      : stops.findLast(offset => offset < position - 2);
    if (target === undefined) return;
    track.scrollTo({ left: target, behavior: motion.matches ? 'instant' : 'smooth' });
  }

  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  track.addEventListener('scroll', updateCarousel, { passive: true });
  window.addEventListener('resize', updateCarousel);
  updateCarousel();
}

document.querySelectorAll('[data-story-carousel]').forEach(enhanceStoryCarousel);
