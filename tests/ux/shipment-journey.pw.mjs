import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const story = 'stories/the-shipment/';
const danishStory = 'da/' + story;

test('Danish product and story readers can open the Danish shipment demo', async ({ context, page }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    for (const source of ['da/products/shippy/', danishStory]) {
      await page.goto(base + source);
      await page.getByRole('link', { name: 'Se en forsendelse i den danske demo', exact: true }).click();
      await expect(page).toHaveURL(base + 'da/demo/shippy/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'da');
      await expect(page.getByRole('heading', { name: 'Forsendelser', exact: true })).toBeVisible();
    }
  } finally { await app.close(); }
});

test('customers enter the shipment journey at the question they need to answer', async ({ context, page }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    const entrances = [
      ['da/', 'Følg varerne fra A til B', danishStory, 'shipment-journey', 'shipment-ready'],
      ['da/products/shippy/', 'Følg varerne fra leverandøren', danishStory, 'shipment-ready', 'shipment-ready'],
      ['da/integrations/', 'Se, hvad rederiets status betyder', danishStory, 'shipment-transit', 'shipment-transit'],
      ['da/integrations/', 'Se, hvordan lageret planlægger varemodtagelsen', danishStory, 'shipment-ramp', 'shipment-ramp'],
      ['products/roady/', 'See what confirms a delivery', story, 'shipment-received', 'shipment-received'],
    ];
    for (const [source, link, target, fragment, stage] of entrances) {
      await page.goto(base + source);
      await page.getByRole('link', { name: link, exact: true }).click();
      await expect(page).toHaveURL(base + target + '#' + fragment);
      await expect(page.locator('.shipment-stage:visible')).toHaveCount(1);
      await expect(page.locator('#' + stage)).toBeVisible();
      await expect(page.locator(`.shipment-stage-nav a[href="#${stage}"]`)).toHaveAttribute('aria-current', 'step');
    }
    await page.reload();
    await expect(page.locator('#shipment-received')).toBeVisible();
    await expect(page.locator('#shipment-received')).toContainText('The status of B stays separate.');
  } finally { await app.close(); }
});

test('The shipment steps stay in reach while reading on a large screen', async ({ context, page }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + story + '#shipment-journey');
    const bar = page.locator('.shipment-stage-bar');
    if (testInfo.project.name === 'phone') {
      await expect(bar).toHaveCSS('position', 'static');
      return;
    }
    const copy = page.locator('#shipment-ready .shipment-stage-copy');
    await copy.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(bar).toHaveCSS('position', 'sticky');
    await expect(bar).toBeInViewport({ ratio: 1 });
    const header = await page.locator('.site-header').boundingBox();
    expect(Math.abs((await bar.boundingBox()).y - header.height)).toBeLessThan(2);
    const next = bar.getByRole('link', { name: 'In transit' });
    await next.click();
    await expect(next).toHaveAttribute('aria-current', 'step');
    await expect(page).toHaveURL(base + story + '#shipment-transit');
    const frame = await page.locator('#shipment-transit img').boundingBox();
    const menu = await bar.boundingBox();
    expect(frame.y).toBeGreaterThanOrEqual(menu.y + menu.height - 1);
    await page.locator('.site-footer').evaluate(element => element.scrollIntoView({ behavior: 'instant' }));
    await expect(bar).not.toBeInViewport();
  } finally { await app.close(); }
});

test('the warehouse can distinguish an observed departure from a planned booking', async ({ context, page, browser }, testInfo) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    const writes = [];
    page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.url()); });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base + danishStory + '#shipment-journey');
    const stages = page.getByRole('navigation', { name: 'Forsendelsens trin' });
    const transit = stages.locator('[href="#shipment-transit"]');
    await transit.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(base + danishStory + '#shipment-transit');
    await expect(transit).toBeFocused();
    const observed = page.locator('#shipment-transit');
    await expect(observed).toContainText('Container A er afsejlet fra Shanghai.');
    await expect(observed).toContainText('Container B er booket. Afgangen er endnu ikke bekræftet.');
    await expect(observed).toBeVisible();
    const picture = observed.getByRole('img');
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await picture.evaluate(img => new URL(img.currentSrc).pathname.split('/').pop())).toBe(
      testInfo.project.name === 'phone' ? 'transit-mobile.webp' : 'transit.webp',
    );
    const frame = await picture.boundingBox();
    expect(frame.width).toBeGreaterThanOrEqual(page.viewportSize().width - 1);
    await observed.screenshot({path: testInfo.outputPath('forsendelsen.png'), animations: 'disabled', style: '.site-header, .skip-link { visibility: hidden }'});

    await stages.getByRole('link', { name: 'Planlægning af rampen' }).click();
    await expect(page.locator('#shipment-ramp')).toContainText('Tiden for B er stadig åben.');
    await expect(observed).toBeHidden();
    await page.goBack();
    await expect(observed).toBeVisible();
    await page.goForward();
    await expect(page.locator('#shipment-ramp')).toBeVisible();
    expect(writes).toEqual([]);

    const noScripts = await browser.newContext({ javaScriptEnabled: false });
    try {
      await prepareContext(noScripts, app.base, { signedIn: false });
      const staticPage = await noScripts.newPage();
      await staticPage.goto(base + danishStory + '#shipment-received');
      await expect(staticPage.locator('.shipment-stage:visible')).toHaveCount(4);
      await expect(staticPage.locator('#shipment-received')).toContainText('Modtagelsen af A registreres på ordren.');
    } finally { await noScripts.close(); }
  } finally { await app.close(); }
});
