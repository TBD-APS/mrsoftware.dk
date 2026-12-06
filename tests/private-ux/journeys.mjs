const english = { selector: 'fieldset', hasText: 'English' };

export const journeys = [
  {
    id: 'cms-draft', task: 'Save a draft of the English homepage hero', start: '', budget: { clicks: 1, fields: 4 },
    steps: [
      { fill: 'Heading', within: english, value: 'A new homepage draft' },
      { fill: 'Emphasized words', within: english, value: 'for the editorial rehearsal' },
      { fill: 'Button label', within: english, value: 'Read more' },
      { fill: 'Button path', within: english, value: '/contact/' },
      { click: 'button', name: 'Save draft' },
    ],
    done: { text: [['h1', /^CMS$/], ['#cms-status', /Draft saved|A saved draft is available/i]] },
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
