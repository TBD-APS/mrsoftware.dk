import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

for (const locale of ['', 'da/']) {
  test(`Use-case art lifts without sideways movement (${locale || 'en'})`, async ({ page, context, isMobile }) => {
    test.skip(isMobile, 'Pointer hover is a desktop interaction.');
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale);
      await page.evaluate(() => document.fonts.ready);
      const cards = page.locator('.use-case-cards > .card');
      await expect(cards).toHaveCount(4);

      for (const id of ['tradey', 'shippy', 'roady']) {
        const card = cards.filter({ has: page.locator(`#${id}-title`) });
        const art = card.locator('.scene > :is(.float, .float-stack)');
        await art.scrollIntoViewIfNeeded();
        const geometry = () => art.evaluate(node => {
          const scene = node.parentElement.getBoundingClientRect();
          const relative = element => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return { x: x - scene.x, y: y - scene.y, width, height };
          };
          return [relative(node), ...Array.from(node.querySelectorAll('.float'), relative)];
        });
        const baseline = await geometry();
        const layout = () => cards.evaluateAll(nodes => {
          const grid = nodes[0].parentElement.getBoundingClientRect();
          return nodes.map(node => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return [x - grid.x, y - grid.y, width, height].map(Math.round);
          });
        });
        const beforeLayout = await layout();
        await card.locator('h3 a').hover();
        await expect.poll(async () => baseline[0].y - (await geometry())[0].y).toBeGreaterThan(1);
        // Wait for the animation to settle, so a transient horizontal shift cannot pass.
        await art.evaluate(async node => {
          await Promise.allSettled([node, ...node.querySelectorAll('.float')]
            .flatMap(element => element.getAnimations().map(animation => animation.finished)));
        });
        const after = await geometry();
        for (let i = 0; i < baseline.length; i++) {
          expect(Math.abs(after[i].x - baseline[i].x), `${id} overlay ${i} moves only vertically`).toBeLessThanOrEqual(1);
          expect(after[i].width).toBe(baseline[i].width);
          expect(after[i].y).toBeLessThan(baseline[i].y);
        }
        expect(await layout()).toEqual(beforeLayout);
        await page.mouse.move(1, 1);
      }
    } finally { await app.close(); }
  });
}
