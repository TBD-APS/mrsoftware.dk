// Browser tests of the company site and the private dashboard, on desktop and phone.
//
//   npm run test:browser                          every test
//   npm run test:browser -- -g <title>            one test
//   npm run test:browser -- --project phone       one viewport
//   npx playwright show-report .browser-tests/report
//   npx playwright show-trace .browser-tests/results/<test>/trace.zip
import { defineConfig } from '@playwright/test';

const output = '.browser-tests';
const viewports = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

export default defineConfig({
  testDir: 'tests/ux',
  // Not *.spec.*, so the unit test runner never picks these up.
  testMatch: '*.pw.mjs',
  outputDir: `${output}/results`,
  // Every test starts its own app, so two run side by side without sharing state.
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  // One retry, on CI only.
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 5_000 },
  reporter: [
    // On GitHub each failure is also an annotation on the pull request.
    ...(process.env.CI ? [['github']] : []),
    ['list'],
    ['html', { outputFolder: `${output}/report`, open: 'never' }],
    ['json', { outputFile: `${output}/report.json` }],
  ],
  use: {
    // The installed Google Chrome, or UX_CHROME; Playwright downloads no browser.
    ...(process.env.UX_CHROME ? { launchOptions: { executablePath: process.env.UX_CHROME } } : { channel: 'chrome' }),
    headless: true,
    deviceScaleFactor: 2,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: Object.entries(viewports).map(([name, use]) => ({ name, use })),
});
