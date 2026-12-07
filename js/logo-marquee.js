// Logo strip: copies the row once so it can drift in a seamless loop, at the same speed however many logos it holds.
// The copy is hidden from screen readers and the keyboard. Visitors who ask for less motion keep the still, wrapped row,
// and the pause button stops the strip for anyone who finds it distracting.
(() => {
  const pixelsPerSecond = 40;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function enhance(strip) {
    const group = strip.querySelector('.logo-marquee-group');
    if (!group || !group.children.length) return;
    const toggle = strip.id ? document.querySelector(`.logo-marquee-toggle[aria-controls="${strip.id}"]`) : null;
    let copy = null;
    let paused = false;

    function pace() {
      const seconds = Math.max(group.getBoundingClientRect().width / pixelsPerSecond, 10);
      strip.style.setProperty('--logo-marquee-duration', `${seconds.toFixed(2)}s`);
    }

    function start() {
      if (copy) return;
      copy = group.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.querySelectorAll('img').forEach(image => { image.alt = ''; });
      copy.querySelectorAll('a, button').forEach(control => { control.tabIndex = -1; });
      strip.append(copy);
      strip.classList.add('is-moving');
      pace();
      if (toggle) toggle.hidden = false;
    }

    function stop() {
      if (!copy) return;
      copy.remove();
      copy = null;
      strip.classList.remove('is-moving');
      if (toggle) toggle.hidden = true;
    }

    function follow() {
      if (motion.matches) stop();
      else start();
    }

    if (toggle) {
      toggle.addEventListener('click', () => {
        paused = !paused;
        strip.classList.toggle('is-paused', paused);
        toggle.textContent = toggle.getAttribute(paused ? 'data-label-play' : 'data-label-pause');
      });
    }
    motion.addEventListener('change', follow);
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (copy) pace(); }).observe(group);
    follow();
  }

  // The logo files wait until the page has loaded: on a slow phone they would otherwise share the line with the
  // first screen. Each logo sits in a <picture> whose blank source applies only while scripting is on, so a visitor
  // without JavaScript gets the logos at once. Removing that source loads the real file.
  function ready() {
    document.querySelectorAll('[data-logo-marquee]').forEach(strip => {
      strip.querySelectorAll('picture > source[media="(scripting: enabled)"]').forEach(source => source.remove());
      enhance(strip);
    });
  }

  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready, { once: true });
})();
