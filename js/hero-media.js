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
