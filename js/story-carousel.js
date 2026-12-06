for (const carousel of document.querySelectorAll('[data-story-carousel]')) {
  const track = carousel.querySelector('[data-story-track]');
  const previous = carousel.querySelector('[data-story-previous]');
  const next = carousel.querySelector('[data-story-next]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cards = [...track.children];
  if (cards.length < 2) continue;

  carousel.dataset.carouselReady = '';
  previous.parentElement.hidden = false;

  function updateButtons() {
    previous.setAttribute('aria-disabled', String(track.scrollLeft < 2));
    next.setAttribute('aria-disabled', String(track.scrollWidth - track.clientWidth - track.scrollLeft < 2));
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
  track.addEventListener('scroll', updateButtons, { passive: true });
  window.addEventListener('resize', updateButtons);
  updateButtons();
}
