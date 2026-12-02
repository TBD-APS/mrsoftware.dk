const root = document.querySelector('[data-mini-demo]');

if (root) {
  const choices = root.querySelector('.mini-demo-choices');
  const panels = [...root.querySelectorAll('[data-mini-product]')];
  const controls = root.querySelector('.mini-demo-controls');
  const next = root.querySelector('[data-mini-next]');
  const back = root.querySelector('[data-mini-back]');
  const restart = root.querySelector('[data-mini-restart]');
  let product = 'workslip';
  let step = '1';
  const readLocation = () => /^#mini-demo-(workslip|tradey|shippy)-([12])$/.exec(location.hash);

  const render = ({ focus = false } = {}) => {
    root.dataset.enhanced = '';
    choices.hidden = step !== '1';
    controls.hidden = false;
    next.hidden = step !== '1';
    back.hidden = step !== '2';
    root.querySelector('.mini-demo-progress').hidden = false;
    root.querySelector('.mini-demo-status').hidden = false;
    root.querySelectorAll('[name="mini-demo-product"]').forEach(input => { input.checked = input.value === product; });
    root.querySelectorAll('[data-mini-progress]').forEach(item => {
      if (item.dataset.miniProgress === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    root.querySelectorAll('[data-mini-status]').forEach(item => { item.hidden = item.dataset.miniStatus !== step; });
    for (const panel of panels) panel.hidden = panel.dataset.miniProduct !== product || panel.dataset.miniStep !== step;
    if (focus) {
      root.scrollIntoView({ block: 'start', behavior: 'instant' });
      panels.find(panel => !panel.hidden)?.querySelector('h3').focus({ preventScroll: true });
    }
  };

  const navigate = (chosen, target, { replace = false, focus = true, fromFirst = false } = {}) => {
    const oldURL = location.href;
    product = chosen;
    step = target;
    const state = { ...history.state, miniDemoFromFirst: fromFirst };
    history[replace ? 'replaceState' : 'pushState'](state, '', `#mini-demo-${product}-${step}`);
    render({ focus });
    // The existing language switch follows hashchange, which History API writes do not emit.
    window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href }));
  };

  choices.addEventListener('change', event => {
    if (event.target.name === 'mini-demo-product') navigate(event.target.value, '1', { replace: true, focus: false });
  });
  next.addEventListener('click', () => {
    // Keep an actual first screen in history, including when a visitor started at another anchor.
    navigate(product, '1', { replace: true, focus: false });
    navigate(product, '2', { fromFirst: true });
  });
  back.addEventListener('click', () => {
    if (history.state?.miniDemoFromFirst) history.back();
    else navigate(product, '1', { replace: true });
  });
  restart.addEventListener('click', () => navigate('workslip', '1', { replace: true }));
  const restore = ({ focus = false } = {}) => {
    const match = readLocation();
    product = match?.[1] ?? 'workslip';
    step = match?.[2] ?? '1';
    render({ focus: focus && Boolean(match) });
  };
  window.addEventListener('popstate', () => restore({ focus: true }));
  window.addEventListener('hashchange', () => restore());
  restore();
}
