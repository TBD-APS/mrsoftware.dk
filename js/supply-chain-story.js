const root = document.querySelector('#supply-chain-story');

if (root) {
  const steps = [...root.querySelectorAll('[data-story-step]')];
  const panels = [...root.querySelectorAll('[data-story-panel]')];
  const buttons = steps.map((step, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mrButton = 'plain';
    button.className = step.className;
    button.innerHTML = step.innerHTML;
    button.dataset.storyStep = step.dataset.storyStep;
    button.dataset.storyTarget = step.dataset.storyTarget;
    button.setAttribute('aria-controls', step.dataset.storyTarget);
    button.setAttribute('aria-pressed', String(index === 0));
    step.replaceWith(button);
    return button;
  });

  const select = (id, focus = false) => {
    for (const button of buttons) {
      const active = button.dataset.storyStep === id;
      button.setAttribute('aria-pressed', String(active));
      button.tabIndex = active ? 0 : -1;
      if (active && focus) button.focus();
    }
    for (const panel of panels) panel.hidden = panel.dataset.storyPanel !== id;
  };

  buttons.forEach((button, index) => {
    button.addEventListener('click', () => select(button.dataset.storyStep));
    button.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % buttons.length;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = buttons.length - 1;
      if (next === undefined) return;
      event.preventDefault();
      select(buttons[next].dataset.storyStep, true);
    });
  });

  select(buttons[0].dataset.storyStep);
  root.dataset.storyReady = '';
}
