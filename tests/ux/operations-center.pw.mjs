import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const languages = [
  { locale: 'demo/operations/', port: 'Rotterdam', role: 'Gateway · Netherlands', status: 'Act now', other: 'Singapore', shipments: '847', onTime: '91.2%', close: 'Close', pause: 'Pause motion', play: 'Play motion', badge: 'Model with example data' },
  { locale: 'da/demo/operations/', port: 'Rotterdam', role: 'Gateway · Holland', status: 'Handle nu', other: 'Singapore', shipments: '847', onTime: '91,2 %', close: 'Luk', pause: 'Sæt bevægelse på pause', play: 'Start bevægelse', badge: 'Model med eksempeldata' },
];

for (const language of languages) {
  test(`Open a gateway on the command center model and come back (${language.locale.startsWith('da') ? 'da' : 'en'})`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(publicBase(app.base) + language.locale);
      const section = page.locator('.ops-screen');
      // The model says what it is before anyone reads figures into it.
      await expect(section.locator('.ops-badge')).toHaveText(language.badge);
      await expect(section.locator('.ops-kpi-in-motion dd')).not.toBeEmpty();
      // Centre the map so the sticky header does not cover it.
      await section.locator('.ops-canvas').evaluate(canvas => canvas.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(section.locator('.ops-land')).toBeVisible();
      // The dot, not the whole mark: the mark's pulsing ring never stands still.
      const node = section.locator('.ops-node[data-node="rotterdam"] .ops-dot');
      const card = section.locator('#ops-rotterdam');

      if (testInfo.project.name !== 'phone') {
        // Resting the pointer on a gateway shows its week without opening anything.
        await node.hover();
        const tooltip = section.locator('.ops-tooltip');
        await expect(tooltip).toBeVisible();
        await expect(tooltip).toContainText(language.port);
        await expect(tooltip).toContainText(language.role);
        await expect(tooltip).toContainText(language.onTime);
        await expect(card).toBeHidden();
      }

      // One click on the gateway opens its card, in view, at its own address.
      await node.click();
      await expect(page).toHaveURL(/#ops-rotterdam$/);
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();
      await expect(card.locator('h4')).toHaveText(language.port);
      await expect(card.locator('.ops-card-status')).toHaveText(language.status);
      await expect(card.locator('[data-number]').first()).toHaveText(language.shipments);
      await expect(card.locator('[data-percent]')).toHaveText(language.onTime);
      await expect(section.locator('.ops-hint')).toBeHidden();

      // A route's gateway name opens that gateway's card.
      await card.getByRole('link', { name: language.other }).first().click();
      await expect(page).toHaveURL(/#ops-singapore$/);
      await expect(section.locator('#ops-singapore')).toBeInViewport();
      await expect(card).toBeHidden();

      // Back returns to the previous card, and reload keeps it.
      await page.goBack();
      await expect(page).toHaveURL(/#ops-rotterdam$/);
      await expect(card).toBeVisible();
      await page.reload();
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();

      // Closing shows the hint again.
      await card.getByRole('link', { name: language.close }).click();
      await expect(card).toBeHidden();
      await expect(section.locator('.ops-hint')).toBeVisible();
      await expect(page).toHaveURL(/#operations-screen$/);

      expect(errors).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });

  test(`An exception opens its gateway's card (${language.locale.startsWith('da') ? 'da' : 'en'})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const section = page.locator('.ops-screen');
      await section.locator('.ops-alert[data-severity="critical"] a').click();
      await expect(page).toHaveURL(/#ops-rotterdam$/);
      await expect(section.locator('#ops-rotterdam')).toBeVisible();
    } finally {
      await app.close();
    }
  });

  test(`The command center moves only on screen and can be paused (${language.locale.startsWith('da') ? 'da' : 'en'})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const section = page.locator('.ops-screen');
      await expect(section).not.toHaveClass(/is-animated/);
      await section.locator('.ops-canvas').scrollIntoViewIfNeeded();
      await expect(section).toHaveClass(/is-animated/);
      const button = section.getByRole('button', { name: language.pause });
      await button.click();
      await expect(section).not.toHaveClass(/is-animated/);
      await expect(section.getByRole('button', { name: language.play })).toBeVisible();
      await section.getByRole('button', { name: language.play }).click();
      await expect(section).toHaveClass(/is-animated/);
    } finally {
      await app.close();
    }
  });
}

test('Visitors who ask for less motion get a still screen with no pause button', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base) + 'demo/operations/');
    const section = page.locator('.ops-screen');
    await section.locator('.ops-canvas').scrollIntoViewIfNeeded();
    await expect(section.locator('.ops-node').first()).toBeVisible();
    await expect(section).not.toHaveClass(/is-animated/);
    await expect(section.locator('.ops-motion')).toBeHidden();
  } finally {
    await app.close();
  }
});

test('Without JavaScript a gateway address still opens its card', async ({ browser }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    await prepareContext(context, app.base);
    const page = await context.newPage();
    await page.goto(publicBase(app.base) + 'demo/operations/#ops-santos');
    const card = page.locator('#ops-santos');
    await expect(card).toBeVisible();
    await expect(card).toBeInViewport();
    await expect(card.locator('[data-percent]')).toHaveText('89.8%');
  } finally {
    await context.close();
    await app.close();
  }
});
