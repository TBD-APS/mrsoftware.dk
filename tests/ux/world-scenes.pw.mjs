import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

// The homepage shipment scene: a delayed container told as a short story on a
// dark map. It plays while it is on screen, can be paused, and its steps jump
// straight to each part. Reduced motion waits on the final state.
const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const languages = [
  {
    locale: '', pause: 'Pause', play: 'Play', carrier: 'Carrier update', told: 'Customer told', spotted: 'Delay spotted',
    sent: 'Sent. The customer sees the new date on the order.', status: 'A person approved the message. The customer sees the date on the order.',
    spottedStatus: 'Missed connection in Singapore', arrival: '16 Jan',
  },
  {
    locale: 'da/', pause: 'Pause', play: 'Afspil', carrier: 'Besked fra rederiet', told: 'Kunden har fået besked', spotted: 'Forsinkelse opdaget',
    sent: 'Sendt. Kunden ser den nye dato på ordren.', status: 'En medarbejder godkendte beskeden. Kunden ser datoen på ordren.',
    spottedStatus: 'Mistet forbindelse i Singapore', arrival: '16. jan.',
  },
];

const showScene = scene => scene.locator('.scene-bar').evaluate(bar => bar.scrollIntoView({ block: 'end', behavior: 'instant' }));

for (const language of languages) {
  test(`The shipment scene plays, pauses and jumps to a step (${language.locale || 'en'})`, async ({ page, context }) => {
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const scene = page.locator('#scene-delay');
      await showScene(scene);
      await expect(scene).toHaveClass(/\bis-playing\b/);
      await expect(scene.locator('.scene-map')).toBeVisible();

      // The story moves on by itself: the carrier's message arrives after a few seconds.
      const carrier = scene.locator('.scene-message[data-from="carrier"]');
      await expect(carrier).toContainText(language.carrier);
      await expect(carrier).toHaveClass(/\bis-on\b/, { timeout: 10_000 });

      // One press stops all movement and the button offers to start it again.
      await scene.getByRole('button', { name: language.pause, exact: true }).click();
      const play = scene.getByRole('button', { name: language.play, exact: true });
      await expect(play).toBeVisible();
      await expect(scene).not.toHaveClass(/\bis-playing\b/);
      const stoppedAt = await scene.evaluate(stage => stage.style.getPropertyValue('--scene-progress'));
      await page.waitForTimeout(400);
      expect(await scene.evaluate(stage => stage.style.getPropertyValue('--scene-progress'))).toBe(stoppedAt);

      // A step shows the whole of that part, with its status, while paused.
      await scene.getByRole('button', { name: language.spotted, exact: true }).click();
      await expect(scene.getByRole('button', { name: language.spotted, exact: true })).toHaveAttribute('aria-current', 'step');
      await expect(scene.locator('.scene-status')).toHaveText(language.spottedStatus, { useInnerText: true });
      await expect(scene.locator('.scene-alert')).toHaveClass(/\bis-on\b/);
      await expect(scene.locator('.scene-message').last()).not.toHaveClass(/\bis-on\b/);

      await scene.getByRole('button', { name: language.told, exact: true }).click();
      await expect(scene.locator('.scene-status')).toHaveText(language.status, { useInnerText: true });
      await expect(scene.locator('.scene-message').last()).toHaveText(new RegExp(language.sent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await expect(scene.locator('.scene-message').last()).toHaveClass(/\bis-on\b/);
      await expect(scene.locator('.scene-order')).toContainText(language.arrival);
      await expect(scene.locator('.scene-alert')).not.toHaveClass(/\bis-on\b/);

      await play.click();
      await expect(scene).toHaveClass(/\bis-playing\b/);
    } finally { await app.close(); }
  });
}

test('Reduced motion shows the finished scene and does not play it', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(publicBase(app.base));
    const scene = page.locator('#scene-delay');
    await showScene(scene);
    await expect(scene).toHaveClass(/\bis-live\b/);
    await expect(scene.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(scene).not.toHaveClass(/\bis-playing\b/);
    await expect(scene.locator('.scene-message').last()).toHaveClass(/\bis-on\b/);
    await expect(scene.locator('.scene-resolved')).toHaveClass(/\bis-on\b/);
    expect(await scene.evaluate(stage => stage.style.getPropertyValue('--scene-progress'))).toBe('1.0000');
  } finally { await app.close(); }
});

test('On a phone the steps sit under the map, and map labels stay readable', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'Phone layout only.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(publicBase(app.base));
    const scene = page.locator('#scene-delay');
    await showScene(scene);
    const visual = await scene.locator('.scene-visual').boundingBox();
    const bar = await scene.locator('.scene-bar').boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(visual.y + visual.height);
    expect(bar.y - (visual.y + visual.height)).toBeLessThan(40);
    const label = await scene.locator('.scene-stop text').first().boundingBox();
    expect(label.height).toBeGreaterThanOrEqual(11);
    for (const button of await scene.locator('.scene-bar button').all()) {
      expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(24);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally { await app.close(); }
});
