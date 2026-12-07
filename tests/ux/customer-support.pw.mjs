import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const locales = [
  { path: 'contact/', title: 'Customer support', hours: 'Opening hours', availability: 'Monday to Friday, 08:00–20:00 Danish time. You can email us at any time.', subject: 'MR Software support' },
  { path: 'da/contact/', title: 'Kundeservice', hours: 'Åbningstider', availability: 'Mandag til fredag kl. 08.00–20.00 dansk tid. Du kan skrive til os, når det passer dig.', subject: 'Kundeservice hos MR Software' },
];

for (const locale of locales) {
  test(`${locale.title} is reachable by keyboard and shows the confirmed hours and support email`, async ({ page, context }) => {
    const site = await startSite();
    try {
      await prepareContext(context, site.base);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const contact = site.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale.path;
      const response = await page.goto(contact);
      expect(response.status()).toBe(200);

      const jump = page.getByRole('link', { name: locale.title, exact: true });
      await jump.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(contact + '#customer-support');

      const support = page.getByRole('region', { name: locale.title, exact: true });
      await expect(support).toBeFocused();
      await expect(support.getByRole('heading', { name: locale.hours, exact: true })).toBeVisible();
      await expect(support.getByText(locale.availability, { exact: true })).toBeVisible();

      await page.keyboard.press('Tab');
      const email = support.getByRole('link', { name: 'wp@mrsoftware.dk', exact: true });
      await expect(email).toBeFocused();
      const emailAddress = new URL(await email.getAttribute('href'));
      expect(emailAddress.protocol).toBe('mailto:');
      expect(emailAddress.pathname).toBe('wp@mrsoftware.dk');
      expect(emailAddress.searchParams.get('subject')).toBe(locale.subject);

      await expect(page.locator('#book-demo-form')).toBeVisible();
      const results = await new AxeBuilder({ page }).include('#customer-support').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    } finally {
      await site.close();
    }
  });
}
