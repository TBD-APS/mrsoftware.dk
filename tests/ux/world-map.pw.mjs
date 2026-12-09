import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const languages = [
  { locale: '', port: 'Rotterdam', country: 'Netherlands', other: 'Singapore', shipments: '847', onTime: '98.2%', close: 'Close', pause: 'Pause motion', play: 'Play motion' },
  { locale: 'da/', port: 'Rotterdam', country: 'Holland', other: 'Singapore', shipments: '847', onTime: '98,2 %', close: 'Luk', pause: 'Sæt bevægelse på pause', play: 'Start bevægelse' },
];

for (const language of languages) {
  test(`Open a port on the shipment map and come back (${language.locale || 'en'})`, async ({ page, context }, testInfo) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      const home = publicBase(app.base) + language.locale;
      await page.goto(home);
      const section = page.locator('#world-map');
      // Centre the map so the sticky header does not cover it. Jump there: the
      // site scrolls smoothly, and a dot still sliding under the pointer would
      // close its tooltip again.
      await section.locator('.world-map-canvas').evaluate(canvas => canvas.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(section.locator('.world-map-land')).toBeVisible();
      // The dot, not the whole mark: the mark's pulsing ring never stands still.
      const node = section.locator('.world-map-node[data-node="rotterdam"] .world-map-dot');
      const card = section.locator('#map-rotterdam');

      if (testInfo.project.name !== 'phone') {
        // Resting the pointer on a port shows its week without opening anything.
        await node.hover();
        const tooltip = section.locator('.world-map-tooltip');
        await expect(tooltip).toBeVisible();
        await expect(tooltip).toContainText(language.port);
        await expect(tooltip).toContainText(language.country);
        await expect(tooltip).toContainText(language.onTime);
        await expect(card).toBeHidden();
      }

      // One click on the port opens its card, in view, at its own address.
      await node.click();
      await expect(page).toHaveURL(/#map-rotterdam$/);
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();
      await expect(card.locator('h3')).toHaveText(language.port);
      await expect(card.locator('[data-number]').first()).toHaveText(language.shipments);
      await expect(card.locator('[data-percent]')).toHaveText(language.onTime);
      await expect(section.locator('.world-map-ports')).toBeHidden();

      // A route's port name opens that port's card.
      await card.getByRole('link', { name: language.other }).click();
      await expect(page).toHaveURL(/#map-singapore$/);
      await expect(section.locator('#map-singapore')).toBeInViewport();
      await expect(card).toBeHidden();

      // Back returns to the previous card, and reload keeps it.
      await page.goBack();
      await expect(page).toHaveURL(/#map-rotterdam$/);
      await expect(card).toBeVisible();
      await page.reload();
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();

      // Closing shows the port list again.
      await card.getByRole('link', { name: language.close }).click();
      await expect(card).toBeHidden();
      await expect(section.locator('.world-map-ports')).toBeVisible();
      await expect(page).toHaveURL(/#world-map$/);

      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });

  test(`The shipment map moves only on screen and can be paused (${language.locale || 'en'})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const section = page.locator('#world-map');
      await expect(section).not.toHaveClass(/is-animated/);
      await section.locator('.world-map-canvas').scrollIntoViewIfNeeded();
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

test('Visitors who ask for less motion get a still map with no pause button', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    const section = page.locator('#world-map');
    await section.locator('.world-map-canvas').scrollIntoViewIfNeeded();
    await expect(section.locator('.world-map-node').first()).toBeVisible();
    await expect(section).not.toHaveClass(/is-animated/);
    await expect(section.locator('.world-map-motion')).toBeHidden();
  } finally {
    await app.close();
  }
});

test('Without JavaScript a port address still opens its card', async ({ browser }) => {
  const app = await startSite();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    await prepareContext(context, app.base);
    const page = await context.newPage();
    await page.goto(publicBase(app.base) + '#map-genoa');
    const card = page.locator('#map-genoa');
    await expect(card).toBeVisible();
    await expect(card).toBeInViewport();
    await expect(card.locator('[data-percent]')).toHaveText('88.5%');
  } finally {
    await context.close();
    await app.close();
  }
});
