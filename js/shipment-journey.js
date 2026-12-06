const journey = document.querySelector('.shipment-journey');

if (journey) {
  const stages = [...journey.querySelectorAll('.shipment-stage')];
  const links = [...journey.querySelectorAll('.shipment-stage-nav a')];
  const bar = journey.querySelector('.shipment-stage-bar');
  const ids = new Set(stages.map(stage => stage.id));
  const selectedStage = () => {
    const fragment = window.location.hash.slice(1);
    return ids.has(fragment) ? fragment : stages[0].id;
  };

  function showStage(id) {
    for (const stage of stages) stage.hidden = stage.id !== id;
    for (const link of links) {
      if (link.hash === `#${id}`) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
  }

  for (const link of links) link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    const id = selectedStage();
    showStage(id);
    const stage = document.getElementById(id);
    if (stage.getBoundingClientRect().top < bar.getBoundingClientRect().bottom - 1) {
      stage.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  });

  const sync = () => showStage(selectedStage());
  window.addEventListener('hashchange', sync);
  window.addEventListener('popstate', sync);

  journey.dataset.enhanced = '';
  sync();
  if (ids.has(location.hash.slice(1))) journey.scrollIntoView({ behavior: 'instant' });
}
