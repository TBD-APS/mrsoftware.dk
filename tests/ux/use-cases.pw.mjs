import { test, expect } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';
import { useCaseJourneys } from './use-case-journeys.mjs';

const entries = [
  { name: 'English', start: '/#solutions', cards: '#solutions .use-case-cards > article', overview: '#solutions .use-case-overview' },
  { name: 'Danish', start: '/da/#solutions', cards: '#solutions .use-case-cards > article', overview: '#solutions .use-case-overview' },
];

for (const entry of entries) {
  for (const journey of useCaseJourneys) {
    test(`${entry.name}: open the ${journey.name} use case from the whole card`, async ({ page, context }, testInfo) => {
      const app = await startSite();
      try {
        await prepareContext(context, app.base);
        const origin = new URL(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk')).origin;
        await page.goto(origin + entry.start);
        const cards = page.locator(entry.cards);
        await expect(cards.locator('h3')).toHaveText(useCaseJourneys.map(item => item.name));
        const card = cards.filter({ has: page.getByRole('link', { name: journey.name, exact: true }) });
        const control = card;
        const target = entry.name === 'Danish' ? '/da' + journey.target : journey.target;
        await control.scrollIntoViewIfNeeded();
        // Every written label must fit in the illustration, including longer Danish words.
        const clippedLabels = await card.locator('.scene').evaluate(scene => {
          const bounds = scene.getBoundingClientRect();
          const walker = document.createTreeWalker(scene, NodeFilter.SHOW_TEXT);
          const clipped = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            if ([...range.getClientRects()].some(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1)) clipped.push(node.textContent.trim());
          }
          return clipped;
        });
        expect(clippedLabels, 'Use-case illustrations keep all labels readable').toEqual([]);
        if (journey.id === 'tradey') {
          await expect(page.locator(entry.overview)).toBeVisible();
          // The sticky header would cover the heading in a capture taller than the viewport.
          // Hide it only during this overview capture; navigation runs with the real header.
          await testInfo.attach(`use-cases-${entry.name.toLowerCase()}-${testInfo.project.name}`, {
            body: await page.locator(entry.overview).screenshot({ style: '.site-header { visibility: hidden; }' }),
            contentType: 'image/png',
          });
        }
        // One real action must reach the case without an intermediate step.
        await control.click({ position: { x: 8, y: 8 } });
        await expect(page).toHaveURL(origin + target);
        const heading = page.getByRole('heading', { name: entry.name === 'Danish' ? journey.danishHeading : journey.heading, exact: true });
        await expect(heading).toBeInViewport();
        await page.reload();
        await expect(page).toHaveURL(origin + target);
        await expect(heading).toBeInViewport();
        await page.goBack();
        await expect(page).toHaveURL(origin + entry.start);
        await expect(control).toBeInViewport();
      } finally { await app.close(); }
    });
  }
}
