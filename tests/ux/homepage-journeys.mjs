export const homepageJourneys = [
  {
    id: 'understand-configured-suite',
    task: 'Understand Authy and the customer-specific product suite',
    budget: 1,
    target: '#foundation',
    expectedHeading: /One suite, configured for your business/,
  },
  {
    id: 'understand-company',
    task: 'Understand MR Software on arrival',
    budget: 0,
    target: null,
    expectedHeading: /Software for plumbing and freight/,
  },
  {
    id: 'find-solutions',
    task: 'Find the use cases',
    budget: 1,
    target: '#solutions',
    expectedHeading: /Start with the work you need to get done/,
  },
  {
    id: 'see-results',
    task: 'See the Workslip workflow',
    budget: 1,
    target: '#results',
    expectedHeading: /From paper jobs to searchable KLS records/,
  },
  {
    id: 'start-contact',
    task: 'Start a conversation',
    budget: 1,
    target: '#contact',
    expectedHeading: /Tell us where the work gets stuck/,
  },
  {
    id: 'find-stories',
    task: 'Find the product stories',
    budget: 1,
    target: '#stories',
    expectedHeading: /Four working days, and the choices behind them/,
  },
];
