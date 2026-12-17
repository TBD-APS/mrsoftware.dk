import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/azure-backoffice',
  testMatch: '*.pw.mjs',
  outputDir: '.browser-tests/azure-backoffice',
  retries: process.env.CI ? 1 : 0,
  workers: 1, // Astro uses a single prerender scratch directory per source root.
  use: process.env.UX_CHROME ? { launchOptions: { executablePath: process.env.UX_CHROME } } : { channel: 'chrome' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
