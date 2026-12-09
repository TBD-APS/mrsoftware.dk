// Plays the homepage shipment scene (tools/build-world-scenes.mjs) on a
// timeline. Markup carries the times: data-at / data-until switch an element
// on and off, data-draw="from to" draws a route, data-follow moves the ship
// along the routes, and the step list (data-seek) jumps to a step. The scene
// plays while it is on screen, loops, and has a pause button. With reduced
// motion it waits on the final state and the steps move through it.
const clamp = value => Math.min(1, Math.max(0, value));
const span = value => value.split(' ').map(Number);

export function stateAt(time, { at, until }) {
  return time >= at && (until === undefined || time < until);
}

export function progressAt(time, [from, to]) {
  return clamp((time - from) / (to - from));
}

export function currentStep(time, starts) {
  let current = 0;
  starts.forEach((start, index) => { if (time >= start) current = index; });
  return current;
}

function setUp(stage) {
  const end = Number(stage.dataset.sceneEnd);
  const starts = span(stage.dataset.sceneStarts);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const timed = [...stage.querySelectorAll('[data-at]')].map(element => ({
    element,
    at: Number(element.dataset.at),
    until: element.dataset.until === undefined ? undefined : Number(element.dataset.until),
  }));
  const drawn = [...stage.querySelectorAll('[data-draw]')].map(element => ({ element, window: span(element.dataset.draw) }));
  const ship = stage.querySelector('[data-follow]');
  const legs = ship ? ship.dataset.follow.split(' ').map(name => drawn.find(({ element }) => element.classList.contains(`scene-leg-${name}`))).filter(Boolean) : [];
  const steps = [...stage.querySelectorAll('.scene-phases li')];
  const statuses = [...stage.querySelectorAll('.scene-status span')];
  const toggle = stage.querySelector('.scene-toggle');
  const label = toggle.querySelector('.scene-toggle-label');

  let time = still.matches ? end : 0;
  let paused = still.matches;
  let visible = false;
  let last = 0;
  let frame = 0;

  function render() {
    for (const item of timed) item.element.classList.toggle('is-on', stateAt(time, item));
    for (const { element, window } of drawn) element.style.strokeDashoffset = String(1 - progressAt(time, window));
    if (ship && legs.length) {
      const [first, ...rest] = legs;
      const leg = [...rest].reverse().find(item => time >= item.window[0]) ?? first;
      const lastLeg = legs.at(-1);
      const on = time >= first.window[0] && time < lastLeg.window[1];
      ship.classList.toggle('is-on', on);
      if (on) {
        const path = leg.element;
        const point = path.getPointAtLength(path.getTotalLength() * progressAt(time, leg.window));
        ship.setAttribute('transform', `translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`);
      }
    }
    const step = currentStep(time, starts);
    steps.forEach((item, index) => {
      item.classList.toggle('is-current', index === step);
      item.classList.toggle('is-done', index < step);
      item.querySelector('button')?.setAttribute('aria-current', index === step ? 'step' : 'false');
    });
    statuses.forEach((item, index) => item.classList.toggle('is-current', index === step));
    stage.style.setProperty('--scene-progress', (time / end).toFixed(4));
  }

  const playing = () => visible && !paused && document.visibilityState === 'visible';

  function tick(now) {
    frame = 0;
    if (!playing()) return;
    time += Math.min(now - last, 250) / 1000;
    last = now;
    if (time >= end) time = 0;
    render();
    frame = requestAnimationFrame(tick);
  }

  function update() {
    stage.classList.toggle('is-playing', playing());
    toggle.dataset.state = paused ? 'paused' : 'playing';
    label.textContent = paused ? toggle.dataset.labelPlay : toggle.dataset.labelPause;
    if (playing() && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  // The steps become buttons only here, so nothing looks clickable without
  // JavaScript. A paused scene shows the whole step; a playing one starts it.
  steps.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mrButton = 'plain';
    button.textContent = item.textContent;
    button.addEventListener('click', () => {
      time = paused ? (starts[index + 1] ?? end) - 0.01 : starts[index];
      render();
      update();
    });
    item.replaceChildren(button);
  });

  toggle.addEventListener('click', () => {
    paused = !paused;
    if (!paused && time >= end - 0.02) time = 0;
    render();
    update();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }, { threshold: 0.35 }).observe(stage);
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', () => {
    if (still.matches) {
      paused = true;
      time = end;
      render();
    }
    update();
  });

  toggle.hidden = false;
  stage.classList.add('is-live');
  render();
  update();
}

if (typeof document !== 'undefined') {
  for (const stage of document.querySelectorAll('[data-scenes] .scene-stage')) setUp(stage);
}
