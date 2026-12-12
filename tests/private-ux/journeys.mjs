export const journeys = [
  {
    id: 'cms-section-text', task: 'Change the team intro on the homepage from its picture', start: '', budget: { clicks: 2, fields: 1 },
    steps: [
      { clickCard: '.cms-section-card', hasText: 'The team' },
      { fill: 'English', within: { selector: 'fieldset', hasText: 'Intro text' }, value: 'We build software around the way your team already works.' },
      { click: 'button', name: 'Save draft' },
    ],
    // The English intro differs from the website text after the save and after the gate's reload,
    // so the typed text was stored as a draft rather than only reported as saved.
    done: { route: '?page=home&section=who', text: [['h2#cms-section-title', /^The team$/], ['#cms-status', /Draft saved|saved draft that is not published/i],
      ['fieldset:has-text("Intro text") .field:has([lang="en"]) .cms-original', /^Website text: “/]], inView: '#cms-status' },
  },
  {
    id: 'feature-flags', task: 'See the current website feature flags', start: '', budget: { clicks: 1, fields: 0 },
    steps: [{ click: 'link', name: 'Feature flags' }],
    done: { route: 'feature-flags/', text: [['h1', /^Feature flags$/], ['[data-flag="authoring"]', /^On$/],
      ['[data-customer-module-status]', /^Turned on$/]], inView: 'h1' },
  },
  {
    id: 'newsletter-module-status', task: 'Check current newsletter delivery without changing a draft', start: 'newsletter/', budget: { clicks: 1, fields: 0 },
    steps: [{ click: 'button', name: 'Check again' }],
    done: { route: 'newsletter/', text: [['h1', /Newsletter/], ['[data-customer-module-status]', /Turned on/]], inView: 'h1' },
  },
];
