import { nextRoadyDemoPhase } from './roady-live-state.js';

const demo = document.querySelector('[data-roady-live]');
if (demo) {
  const acknowledge = demo.querySelector('[data-roady-acknowledge]');
  const confirm = demo.querySelector('[data-roady-resolution]');
  const pickup = demo.querySelector('[data-roady-pickup]');
  const reset = demo.querySelector('[data-roady-reset]');
  const panel = demo.querySelector('[data-roady-controls]');
  const result = demo.querySelector('[data-roady-result]');
  let phase = 'open';

  const render = (focus = false) => {
    panel.hidden = false;
    acknowledge.hidden = phase !== 'open';
    confirm.hidden = phase !== 'acknowledged';
    reset.hidden = phase === 'open';
    for (const entry of demo.querySelectorAll('[data-roady-phase]')) entry.hidden = entry.dataset.roadyPhase !== phase;
    if (focus) result.focus({ preventScroll: true });
  };

  const update = (action, confirmed = false) => {
    const next = nextRoadyDemoPhase(phase, action, confirmed);
    if (next === phase) return;
    if (action === 'reset') confirm.reset();
    phase = next;
    render(true);
  };

  acknowledge.addEventListener('click', () => update('acknowledge'));
  confirm.addEventListener('submit', event => { event.preventDefault(); update('resolve', pickup.checked); });
  reset.addEventListener('click', () => update('reset'));
  render();
}
