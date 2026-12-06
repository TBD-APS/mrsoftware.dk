import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const publicBase = base => base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
const loader = 'https://www.googletagmanager.com/gtm.js?id=GTM-N6K5694F';

function described(violations) {
  return violations.map(violation => `${violation.id} (${violation.impact}): ${violation.nodes.map(node => node.target.join(' ')).join('; ')}`);
}

async function openPublic(page, context, path = '') {
  const app = await startSite();
  await prepareContext(context, app.base, { tagChoice: null });
  const requests = [];
  page.on('request', request => {
    if (request.url().startsWith(loader)) requests.push(request.url());
  });
  await page.goto(publicBase(app.base) + path);
  return { app, requests };
}

test('Allow remembers the choice and loads the container', async ({ page, context }) => {
  const { app, requests } = await openPublic(page, context);
  try {
    const banner = page.getByRole('region', { name: 'Google tags' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy-policy/');
    expect(requests).toEqual([]);
    await expect(page.locator(`script[src="${loader}"]`)).toHaveCount(0);
    const allow = banner.getByRole('button', { name: 'Allow' });
    const necessary = banner.getByRole('button', { name: 'Only necessary' });
    const allowBox = await allow.boundingBox();
    const necessaryBox = await necessary.boundingBox();
    expect(allowBox.height).toBeGreaterThanOrEqual(44);
    expect(allowBox.width).toBeGreaterThanOrEqual(44);
    expect(necessaryBox.height).toBeGreaterThanOrEqual(44);
    expect(necessaryBox.width).toBeGreaterThanOrEqual(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await allow.click();
    await expect(banner).toHaveCount(0);
    await expect(page.locator(`script[src="${loader}"]`)).toHaveCount(1);
    expect(requests).toEqual([loader]);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Google tags' })).toHaveCount(0);
    await expect(page.locator(`script[src="${loader}"]`)).toHaveCount(1);
    expect(requests).toEqual([loader, loader]);
  } finally {
    await app.close();
  }
});

test('Only necessary remembers the choice and leaves the container off', async ({ page, context }) => {
  const { app, requests } = await openPublic(page, context);
  try {
    const banner = page.getByRole('region', { name: 'Google tags' });
    await banner.getByRole('button', { name: 'Only necessary' }).click();
    await expect(banner).toHaveCount(0);
    expect(requests).toEqual([]);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Google tags' })).toHaveCount(0);
    await expect(page.locator(`script[src="${loader}"]`)).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally {
    await app.close();
  }
});

test('Danish copy uses the stored labels', async ({ page, context }) => {
  const { app } = await openPublic(page, context, 'da/');
  try {
    const banner = page.getByRole('region', { name: 'Google-tags' });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Google-tags er slået fra, indtil du tillader dem.');
    await expect(banner.getByRole('button', { name: 'Tillad' })).toBeVisible();
    await expect(banner.getByRole('button', { name: 'Kun det nødvendige' })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'Privatlivspolitik' })).toHaveAttribute('href', '/da/privacy-policy/');
  } finally {
    await app.close();
  }
});

test('another hostname shows no banner and loads no container', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { tagChoice: null });
    const requests = [];
    page.on('request', request => {
      let hostname = '';
      try { hostname = new URL(request.url()).hostname; } catch { hostname = ''; }
      if (hostname === 'www.googletagmanager.com') requests.push(request.url());
    });
    await page.goto(app.base);
    await expect(page.getByRole('region', { name: 'Google tags' })).toHaveCount(0);
    await expect(page.locator(`script[src="${loader}"]`)).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally {
    await app.close();
  }
});

test('the banner has no WCAG A or AA violations', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'Axe runs once per page on desktop.');
  const { app } = await openPublic(page, context);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.getByRole('region', { name: 'Google tags' })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(described(results.violations)).toEqual([]);
  } finally {
    await app.close();
  }
});
