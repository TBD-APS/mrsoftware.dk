import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

// The homepage hero plays a short silent map film on a loop, over its own first
// frame. Phones, reduced motion and failed loads keep the still poster.
const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const film = '**/assets/hero/editorial/home-map.*.mp4';
const languages = [
  { locale: '', pause: 'Pause motion', play: 'Play motion', caption: 'Example routes, not customer figures.' },
  { locale: 'da/', pause: 'Sæt bevægelse på pause', play: 'Start bevægelse', caption: 'Eksempler på ruter, ikke kundetal.' },
];

function filmRequests(page) {
  const requests = [];
  page.on('request', request => {
    if (/\/assets\/hero\/editorial\/home-map\.[a-f0-9]{12}\.mp4$/.test(new URL(request.url()).pathname)) requests.push(request.url());
  });
  return requests;
}

for (const language of languages) {
  test(`The hero map film loops on wide screens and pauses on request (${language.locale || 'en'})`, async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'Phones keep the still poster.');
    const app = await startSite();
    try {
      await prepareContext(context, app.base);
      await page.goto(publicBase(app.base) + language.locale);
      const hero = page.locator('.hero-loop');
      const video = hero.locator('video');
      const toggle = hero.getByRole('button', { name: language.pause });

      await expect(video).toBeVisible();
      await expect(video).toHaveAttribute('src', /\/assets\/hero\/editorial\/home-map\.[a-f0-9]{12}\.mp4$/);
      await expect.poll(() => video.evaluate(element => element.currentTime)).toBeGreaterThan(0);
      expect(await video.evaluate(element => ({
        controls: element.controls, muted: element.muted, loop: element.loop, autoplay: element.autoplay,
      }))).toEqual({ controls: false, muted: true, loop: true, autoplay: false });

      // One press stops all movement; the button then offers to start it again.
      await toggle.press('Enter');
      const play = hero.getByRole('button', { name: language.play });
      await expect(play).toBeFocused();
      await expect.poll(() => video.evaluate(element => element.paused)).toBe(true);
      const stoppedAt = await video.evaluate(element => element.currentTime);
      await page.waitForTimeout(400);
      expect(await video.evaluate(element => element.currentTime)).toBe(stoppedAt);
      await play.click();
      await expect(hero.getByRole('button', { name: language.pause })).toBeVisible();
      await expect.poll(() => video.evaluate(element => element.currentTime)).toBeGreaterThan(stoppedAt);
      await expect(hero.locator('figcaption')).toHaveText(language.caption);
    } finally { await app.close(); }
  });
}

test('Phones and reduced motion keep the still poster and download no film', async ({ page, context }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    if (testInfo.project.name !== 'phone') await page.emulateMedia({ reducedMotion: 'reduce' });
    const requests = filmRequests(page);
    await page.goto(publicBase(app.base));
    await page.waitForLoadState('load');
    const hero = page.locator('.hero-loop');
    await expect(hero.locator('img')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(hero.locator('video')).toBeHidden();
    await expect(hero.locator('.hero-loop-toggle')).toBeHidden();
    expect(requests).toEqual([]);
  } finally { await app.close(); }
});

test('A film that fails to load leaves the poster and no dead button', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'Phones never request the film.');
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await context.route(film, route => route.abort());
    const failed = page.waitForEvent('requestfailed', request => request.url().includes('/home-map.'));
    await page.goto(publicBase(app.base));
    await failed;
    const hero = page.locator('.hero-loop');
    await expect(hero.locator('img')).toBeVisible();
    await expect.poll(() => hero.locator('video').evaluate(element => element.hasAttribute('src'))).toBe(false);
    await expect(hero.locator('video')).toBeHidden();
    await expect(hero.locator('.hero-loop-toggle')).toBeHidden();
  } finally { await app.close(); }
});
