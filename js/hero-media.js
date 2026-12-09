for (const hero of document.querySelectorAll('[data-hero-video]')) {
  const play = hero.querySelector('.hero-media-play');
  const video = hero.querySelector('video');
  const error = hero.querySelector('.hero-media-error');
  if (!video.canPlayType('video/mp4')) continue;

  function showPoster() {
    if (!video.hasAttribute('src')) return;
    const hadFocus = document.activeElement === video;
    video.hidden = true;
    video.removeAttribute('src');
    video.load();
    play.hidden = false;
    play.removeAttribute('aria-disabled');
    error.textContent = error.dataset.labelVideoError;
    if (hadFocus) play.focus({ preventScroll: true });
  }

  video.addEventListener('error', showPoster);
  play.addEventListener('click', async () => {
    if (video.hasAttribute('src')) return;
    error.textContent = '';
    play.setAttribute('aria-disabled', 'true');
    video.src = hero.dataset.heroVideo;
    try {
      await video.play();
      if (!video.hasAttribute('src')) return;
      const hadFocus = document.activeElement === play;
      video.hidden = false;
      play.hidden = true;
      play.removeAttribute('aria-disabled');
      if (hadFocus) video.focus({ preventScroll: true });
    } catch {
      showPoster();
    }
  });
  play.hidden = false;
}

// The homepage hero film: a short silent loop over its own first frame. It plays
// only on wide screens, after the page has loaded, while it is on screen, and
// never when the visitor asks for less motion or to save data. Phones and those
// visitors keep the still poster. The button pauses it (WCAG 2.2.2).
for (const hero of document.querySelectorAll('[data-hero-loop]')) {
  const video = hero.querySelector('video');
  const toggle = hero.querySelector('.hero-loop-toggle');
  const label = toggle.querySelector('.hero-loop-label');
  const wide = matchMedia('(min-width: 761px)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  if (navigator.connection?.saveData || !video.canPlayType('video/mp4')) continue;
  let paused = false;
  let visible = true;
  let failed = false;

  const allowed = () => !failed && wide.matches && !still.matches;

  function update() {
    toggle.hidden = !allowed();
    if (!allowed()) {
      video.pause();
      video.hidden = true;
      return;
    }
    toggle.dataset.state = paused ? 'paused' : 'playing';
    label.textContent = paused ? toggle.dataset.labelPlay : toggle.dataset.labelPause;
    if (!video.hasAttribute('src')) video.src = hero.dataset.heroLoop;
    if (paused || !visible || document.hidden) video.pause();
    else video.play().catch(() => {});
  }

  function start() {
    video.addEventListener('playing', () => { video.hidden = false; });
    video.addEventListener('error', () => {
      failed = true;
      video.removeAttribute('src');
      video.load();
      update();
    });
    toggle.addEventListener('click', () => {
      paused = !paused;
      update();
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(hero);
    wide.addEventListener('change', update);
    still.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    update();
  }

  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
}
