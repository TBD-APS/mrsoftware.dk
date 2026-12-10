import { createServer } from 'node:http';
import { test as base, expect } from '@playwright/test';
import { authyAdapter } from '../../commercial/server/identity.mjs';
import { startCommercialSite } from '../helpers/commercial-http.mjs';
import { commercialSettings, ownerSubject } from '../helpers/commercial.mjs';
import { authyCustomerFixture } from '../helpers/authy-customer.mjs';

const test = base.extend({
  app: async ({}, use) => {
    const features = authyCustomerFixture();
    const app = await startCommercialSite({
      editorial: true, customerFeatureReader: features.reader,
      bindings: { ...features.settings, CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: ownerSubject },
    });
    try { await use(app); } finally { await app.close(); }
  },
});

test('backoffice opens CMS and exposes feature flags on desktop and phone', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/');
  await expect(page.getByRole('heading', { level: 1, name: 'CMS' })).toBeVisible();
  await expect(page.getByLabel('Website content')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Backoffice' });
  await expect(nav.getByRole('link', { name: /^(Today|Leads|Customers|Sales|Quotes|Catalogue)$/ })).toHaveCount(0);
  const legacy = await page.request.get(app.privateBase + 'backoffice/?view=customer&id=synthetic');
  expect(legacy.url()).toBe(app.privateBase + 'backoffice/');
  expect((await page.request.get(app.privateBase + 'api/backoffice/state')).status()).toBe(404);
  await nav.getByRole('link', { name: 'Feature flags' }).click();
  await expect(page).toHaveURL(/\/backoffice\/feature-flags\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Feature flags' })).toBeVisible();
  await expect(page.locator('[data-flag="backoffice"]')).toHaveText('On');
  await expect(page.locator('[data-flag="publishing"]')).toHaveText('Off');
  await expect(page.getByRole('region', { name: 'Newsletter delivery module' })).toContainText('Turned on');
});

test('Sign out leaves backoffice and Authy in one click and offers to sign in again', async ({ page }) => {
  // A local stand-in for Authy's sign-out: it sends the browser back to the callback.
  const logouts = [];
  const authy = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    logouts.push(url);
    response.writeHead(url.pathname === '/logout' ? 303 : 404, { Location: url.searchParams.get('post_logout_redirect_uri') ?? '/' });
    response.end();
  });
  await new Promise(resolve => authy.listen(0, '127.0.0.1', resolve));
  const features = authyCustomerFixture();
  const app = await startCommercialSite({
    editorial: true, customerFeatureReader: features.reader, authy: authyAdapter({ server: `http://127.0.0.1:${authy.address().port}` }),
    bindings: { ...features.settings, CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: ownerSubject },
  });
  try {
    const callback = new URL('/auth/callback', app.privateBase).href;
    await page.goto(app.privateBase + 'backoffice/feature-flags/');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(new URL('/auth/signed-out', app.privateBase).href);
    await expect(page.getByRole('heading', { level: 1, name: 'You are signed out' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/auth/sign-in');
    expect(logouts.map(url => [url.pathname, url.searchParams.get('client_id'), url.searchParams.get('post_logout_redirect_uri')]))
      .toEqual([['/logout', commercialSettings.AUTHY_CLIENT_ID, callback]]);

    // The CMS page has no forms, so its link opens a confirmation with the same button.
    await page.goto(app.privateBase + 'backoffice/cms/');
    await page.getByRole('link', { name: 'Log ud' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign out of backoffice' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'You are signed out' })).toBeVisible();
    expect(logouts).toHaveLength(2);
  } finally {
    await app.close();
    await new Promise(resolve => { authy.close(resolve); authy.closeAllConnections(); });
  }
});

test('CMS saves an exact localized draft and previews it after reload', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/');
  const english = page.getByRole('group', { name: 'English' });
  await english.getByLabel('Heading', { exact: true }).fill('Synthetic CMS heading');
  await english.getByLabel('Emphasized words').fill('for this rehearsal.');
  await english.getByLabel('Button label').fill('Read more');
  await english.getByLabel('Button path').fill('/contact/');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText('Draft saved.');
  await page.reload();
  await expect(english.getByLabel('Heading', { exact: true })).toHaveValue('Synthetic CMS heading');
  await page.getByRole('button', { name: 'Preview draft' }).click();
  const preview = page.getByRole('region', { name: 'Draft compared with published content' });
  await expect(preview).toContainText('Synthetic CMS heading');
  await expect(preview).toContainText('Website default copy');
  await page.getByLabel('Website content').selectOption('workslip-case');
  await expect(english.getByLabel('Text', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview draft' })).toBeDisabled();
});
