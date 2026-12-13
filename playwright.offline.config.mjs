import { defineConfig } from '@playwright/test';

export default defineConfig({
  testMatch: '**/offline-demo.pw.mjs',
  outputDir: '.local/offline-demo-test-results',
  use: {
    headless: true,
    ...(process.env.UX_CHROME ? { launchOptions: { executablePath: process.env.UX_CHROME } } : { channel: 'chrome' }),
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
