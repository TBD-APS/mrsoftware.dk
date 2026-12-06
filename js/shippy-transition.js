(() => {
  const sheet = document.querySelector('[data-shippy-transition]');
  if (!sheet) return;
  if (!('onpagereveal' in window)) {
    sheet.media = 'not all';
    return;
  }
  const prefix = document.documentElement.lang === 'da' ? '/da' : '';
  const demo = prefix + '/demo/';
  const shippy = prefix + '/products/shippy/';
  const disable = () => { sheet.media = 'not all'; };

  if (location.pathname === demo) {
    // Opt in before this link's native navigation. Other walkthrough links keep
    // regular navigation and never start a transition to a page that opts out.
    const link = document.querySelector('#demo-shippy-card .demo-product-link a');
    const image = document.querySelector('#demo-shippy-card .shippy-transition-image');
    if (!image || !link || link.origin !== location.origin || link.pathname !== shippy) return;
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      sheet.media = 'all';
      // Resolve the new styles before the browser starts following the link.
      if (getComputedStyle(image).viewTransitionName !== 'shippy-image') disable();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) disable(); });
    return;
  }

  if (location.pathname !== shippy) return;
  // The receiving page opts in at first paint, then opts out after the
  // incoming transition so unrelated links out of Shippy keep normal routing.
  window.addEventListener('pagereveal', event => {
    if (event.viewTransition) event.viewTransition.finished.then(disable, disable);
    else disable();
  }, { once: true });
})();
