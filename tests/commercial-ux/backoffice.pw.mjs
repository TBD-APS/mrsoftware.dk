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
  await expect(page.getByRole('link', { name: 'Top of the page' }).first()).toBeVisible();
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

test('CMS shows each part of a page as a picture and saves its texts as a draft', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/');
  const homepage = page.getByRole('region', { name: 'Homepage' });
  await expect(homepage.locator('.cms-section-card')).toHaveCount(13);
  await expect(homepage.locator('.cms-section-card img')).toHaveCount(13);
  await homepage.getByRole('link', { name: 'Top of the page' }).click();
  await expect(page).toHaveURL(/\/backoffice\/\?page=home&section=hero$/);
  const section = page.getByRole('region', { name: 'Top of the page' });
  await expect(section.locator('#cms-shot-image')).toBeVisible();
  await expect(section.locator('.cms-mark-box')).toHaveCount(12);

  // A number on the picture jumps to its text, and the text marks its place on the picture.
  // A phone shows the numbers on the boxes instead, because number buttons would cover the small picture.
  if (test.info().project.name === 'desktop') await section.getByRole('button', { name: /^Go to text 6: Intro text$/ }).click();
  else {
    await expect(section.locator('.cms-mark')).toHaveCount(12);
    for (const mark of await section.locator('.cms-mark').all()) await expect(mark).toBeHidden();
    await expect(section.locator('.cms-mark-box[data-items="5"]')).toHaveAttribute('data-numbers', '6');
    await section.locator('#cms-field-6 [name="da"]').focus();
  }
  await expect(section.locator('#cms-field-6 input[name="da"], #cms-field-6 textarea[name="da"]')).toBeFocused();
  await expect(section.locator('.cms-mark-box.is-active')).toHaveAttribute('data-items', '5');

  const heading = section.getByRole('group', { name: '2 Heading' });
  const websiteHeadingEn = await heading.getByLabel('English').inputValue();
  const websiteHeadingDa = await heading.getByLabel('Danish').inputValue();
  expect(websiteHeadingEn.trim()).not.toBe('');
  expect(websiteHeadingDa.trim()).not.toBe('');
  await heading.getByLabel('English').fill('Synthetic CMS heading');
  const kicker = section.getByRole('group', { name: '1 Small label above the heading' });
  const websiteKickerDa = await kicker.getByLabel('Danish').inputValue();
  expect(websiteKickerDa.trim()).not.toBe('');
  await kicker.getByLabel('Danish').fill('Syntetisk etiket');
  await expect(heading).toContainText('Website text:');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText('Draft saved. Readers see the change after it is published.');
  await expect(page.getByRole('link', { name: 'Review and publish' })).toHaveAttribute('href', '/backoffice/cms/live/?entry=home-page');

  await page.reload();
  await expect(heading.getByLabel('English')).toHaveValue('Synthetic CMS heading');
  await expect(heading.getByLabel('Danish')).toHaveValue(websiteHeadingDa);
  await expect(kicker.getByLabel('Danish')).toHaveValue('Syntetisk etiket');
  await page.getByRole('link', { name: '← All parts of the homepage' }).click();
  await expect(homepage.locator('[data-section-card="home/hero"]')).toContainText('2 changes from the website');

  // A website text comes back, and a heading of the structured top cannot be emptied.
  await homepage.locator('[data-section-card="home/hero"]').click({ position: { x: 40, y: 40 } });
  await kicker.getByRole('button', { name: 'Use website text' }).click();
  await expect(kicker.getByLabel('Danish')).toHaveValue(websiteKickerDa);
  await heading.getByLabel('Danish').fill('');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-form-error')).toContainText('Text 2 (Heading, Danish) cannot be empty.');
  await heading.getByLabel('Danish').fill(websiteHeadingDa);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await page.reload();
  await expect(kicker.getByLabel('Danish')).toHaveValue(websiteKickerDa);
  await expect(kicker.locator('.cms-field-state')).toHaveText('');

  await page.getByRole('link', { name: '← All parts of the homepage' }).click();
  await homepage.getByRole('link', { name: 'Contact', exact: true }).click();
  await expect(page).toHaveURL(/\?page=home&section=contact$/);
  const checks = page.getByRole('group', { name: /^\d+ Primary: link text$/ });
  const websiteCta = await checks.getByLabel('English').inputValue();
  expect(websiteCta.trim()).not.toBe('');
  await checks.getByLabel('English').fill('Book a walkthrough');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await page.goBack();
  await expect(page).toHaveURL(/\?page=home$/);
  await expect(page.locator('[data-section-card="home/contact"]')).toContainText('1 change from the website');
  await homepage.getByRole('link', { name: 'Contact', exact: true }).click();
  await checks.getByLabel('English').fill(' ');
  await checks.getByLabel('English').press('Tab');
  await expect(checks.getByLabel('English')).toHaveValue(websiteCta);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await page.reload();
  await expect(checks.getByLabel('English')).toHaveValue(websiteCta);
  await expect(checks.locator('.cms-field-state')).toHaveText('');
});

test('CMS loads a part opened while the texts load and keeps a text changed while its draft saves', async ({ app, page }) => {
  // The texts arrive late, so the contact part is opened while the homepage still loads.
  let openReads;
  const reads = new Promise(resolve => { openReads = resolve; });
  await page.route('**/api/cms/v1/read', async route => { await reads; await route.continue(); });
  await page.goto(app.privateBase + 'backoffice/');
  await expect(page.locator('#cms-status')).toHaveText('Loading website content…');
  await page.getByRole('region', { name: 'Homepage' }).getByRole('link', { name: 'Contact', exact: true }).click();
  await expect(page).toHaveURL(/\?page=home&section=contact$/);
  openReads();
  const checks = page.getByRole('group', { name: /^\d+ Primary: link text$/ });
  await expect(checks.getByLabel('English')).not.toHaveValue('');

  // A text changed while the draft saves was not sent, so it stays unsaved.
  let openSave;
  const saving = new Promise(resolve => { openSave = resolve; });
  await page.route('**/api/cms/v1/draft', async route => { await saving; await route.continue(); });
  await checks.getByLabel('English').fill('Book a walkthrough');
  const sent = page.waitForRequest('**/api/cms/v1/draft');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await sent;
  await checks.getByLabel('English').fill('Book a call');
  openSave();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await expect(checks.getByLabel('English')).toHaveValue('Book a call');
  await expect(checks.locator('.cms-field-state')).toHaveText('Not saved');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();

  // The click-to-edit field cancels to the text that was sent, even when typing continued during save.
  await checks.getByLabel('English').press('Escape');
  await expect(checks.getByLabel('English')).toHaveValue('Book a walkthrough');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
});

test('CMS reads back a bilingual draft and marks whitespace-normalized text as saved', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/');
  await page.getByRole('region', { name: 'Homepage' }).getByRole('link', { name: 'Contact', exact: true }).click();
  const checks = page.getByRole('group', { name: /^\d+ Primary: link text$/ });
  await expect(checks.getByLabel('English')).not.toHaveValue('');
  const da = 'Book en gennemgang til kladden';
  const en = 'Book a walkthrough for the draft';
  await checks.getByLabel('Danish').fill(da);
  await checks.getByLabel('English').fill(en + '  ');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await expect(checks.locator('.inline-field:has([name="en"])')).toHaveAttribute('data-dirty', 'false');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();

  const read = page.waitForResponse(response =>
    response.url().endsWith('/api/cms/v1/read') && response.request().postDataJSON()?.document?.entry === 'home-page');
  await page.reload();
  const response = await read;
  expect(response.ok()).toBe(true);
  const stored = await response.json();
  expect(stored.publishedRevision).toBeNull();
  expect(stored.draft.content.da.fields).toContainEqual({ id: 'contact-primary-link', text: da });
  expect(stored.draft.content.en.fields).toContainEqual({ id: 'contact-primary-link', text: en });
  await expect(checks.getByLabel('Danish')).toHaveValue(da);
  await expect(checks.getByLabel('English')).toHaveValue(en);
});

test('CMS confirms a draft save after leaving the section for its overview', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/?page=home&section=contact');
  const checks = page.getByRole('group', { name: /^\d+ Primary: link text$/ });
  await expect(checks.getByLabel('English')).not.toHaveValue('');
  await checks.getByLabel('English').fill('Book a walkthrough');

  let releaseSave;
  const saving = new Promise(resolve => { releaseSave = resolve; });
  await page.route('**/api/cms/v1/draft', async route => { await saving; await route.continue(); });
  const sent = page.waitForRequest('**/api/cms/v1/draft');
  await page.getByRole('button', { name: 'Save draft' }).click();
  try {
    await sent;
    await page.getByRole('link', { name: '← All parts of the homepage' }).click();
    await expect(page).toHaveURL(/\?page=home$/);
  } finally {
    releaseSave();
  }

  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await expect(page.locator('#cms-error')).toBeHidden();
  await page.getByRole('region', { name: 'Homepage' }).getByRole('link', { name: 'Contact', exact: true }).click();
  await expect(checks.getByLabel('English')).toHaveValue('Book a walkthrough');
  await expect(page.getByRole('link', { name: 'Review and publish' })).toHaveAttribute('href', '/backoffice/cms/live/?entry=home-page');
});

test('CMS draws an English text that differs from the website on its place in the picture', async ({ app, page }) => {
  await page.goto(app.privateBase + 'backoffice/?page=home&section=hero');
  const section = page.getByRole('region', { name: 'Top of the page' });
  await expect(section.locator('#cms-shot-image')).toBeVisible();
  await expect(section.locator('.cms-patch')).toHaveCount(0);
  const heading = section.getByRole('group', { name: '2 Heading' });
  const kicker = section.getByRole('group', { name: '1 Small label above the heading' });
  const websiteHeadingEn = await heading.getByLabel('English').inputValue();
  expect(websiteHeadingEn.trim()).not.toBe('');

  // The picture shows English, so a Danish change leaves it alone.
  await kicker.getByLabel('Danish').fill('Syntetisk etiket');
  await expect(section.locator('.cms-patch')).toHaveCount(0);

  // Typing redraws the text on its own box, in a size that fits the box.
  await heading.getByLabel('English').fill('Synthetic picture heading');
  const patch = section.locator('.cms-patch[data-item="1"]');
  await expect(patch).toHaveText('Synthetic picture heading');
  const [patchBox, markBox] = await Promise.all([patch.boundingBox(), section.locator('.cms-mark-box[data-items="1"]').boundingBox()]);
  for (const key of ['x', 'y', 'width', 'height']) expect(Math.abs(patchBox[key] - markBox[key])).toBeLessThan(3);
  expect(await patch.evaluate(node => node.firstElementChild.offsetHeight <= node.clientHeight + 1
    && node.firstElementChild.scrollWidth <= node.clientWidth + 1)).toBe(true);

  // Cancel puts the website text back on the picture.
  await heading.getByLabel('English').press('Escape');
  await expect(heading.getByLabel('English')).toHaveValue(websiteHeadingEn);
  await expect(section.locator('.cms-patch')).toHaveCount(0);

  // A saved draft is drawn after a reload too.
  await heading.getByLabel('English').fill('Synthetic picture heading');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.locator('#cms-status')).toHaveText(/^Draft saved/);
  await page.reload();
  await expect(patch).toHaveText('Synthetic picture heading');
  await expect(section.locator('.cms-patch')).toHaveCount(1);
});
