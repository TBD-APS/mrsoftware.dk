import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');

for (const locale of ['', 'da/']) {
  test(`/${locale} the skip link puts focus in the main content`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + locale);
      await page.keyboard.press('Tab');
      await expect(page.locator('.skip-link')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('main#main')).toBeFocused();
      await expect(page).toHaveURL(/#main$/);

      await page.keyboard.press('Tab');
      await expect(page.locator('main#main :focus')).toHaveCount(1);
    } finally {
      await app.close();
    }
  });

  test(`/${locale} mobile navigation hands focus to the chosen section`, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'phone', 'Mobile navigation only.');
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(publicBase(app.base) + locale);
      const toggle = page.locator('.nav-toggle');
      const entry = page.locator('#main-nav a[href="#solutions"], #main-nav a[href="/da/#solutions"]').first();
      const section = page.locator('#solutions');
      await toggle.focus();
      await page.keyboard.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('.language-switch')).toHaveJSProperty('inert', true);
      await expect(page.locator('.site-header .brand')).toHaveJSProperty('inert', true);
      await entry.focus();
      await page.keyboard.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('.language-switch')).toHaveJSProperty('inert', false);
      await expect(section).toBeFocused();
      await expect(page).toHaveURL(/#solutions$/);
      await expect.poll(() => section.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(55);
    } finally {
      await app.close();
    }
  });
}
