import commercial from './playwright.commercial.config.mjs';
export default {
  ...commercial,
  testMatch: ['tests/commercial-ux/backoffice.pw.mjs', 'commercial/private/tests/ux/*.pw.mjs'],
  outputDir: '.browser-tests/private/results',
  reporter: [ ...(process.env.CI ? [['github']] : []), ['list'], ['html', { outputFolder: '.browser-tests/private/report', open: 'never' }], ['json', { outputFile: '.browser-tests/private/report.json' }] ],
};
