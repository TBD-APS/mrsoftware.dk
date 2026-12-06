import { test, expect } from '@playwright/test';
import { startCommercialSite } from '../../../../tests/helpers/commercial-http.mjs';
import { authyCustomerFixture, moduleMetadata } from '../../../../tests/helpers/authy-customer.mjs';

// Tasks: reach newsletter modules (desktop 1 / phone 2 clicks); check a pause
// (1 metadata-only click); preserve a draft through pause/recovery (2 checks).
async function site() {
  const features = authyCustomerFixture(); let sends = 0;
  const app = await startCommercialSite({ customerFeatureReader: features.reader, newsletterSender: async messages => { sends++; return messages.map(() => 'synthetic-receipt'); },
    bindings: { ...features.settings, NEWSLETTER_SEND_ENABLED: 'true', NEWSLETTER_FROM_EMAIL: 'letters@example.test', NEWSLETTER_RESEND_API_KEY: 're_fixture' } });
  // The public unsubscribe destination is deployment-owned; the private HTTP
  // fixture keeps its actual loopback origin and native write checks unchanged.
  app.env.DEMO_HOST = 'demos.mrsoftware.dk';
  return { ...app, features, sends: () => sends };
}
const post = async (app, route, body) => {
  const response = await fetch(app.privateBase + route, { method: 'POST', headers: { Origin: new URL(app.privateBase).origin, 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' }, body: JSON.stringify(body) });
  expect(response.ok).toBe(true); return response.json();
};
async function approve(app) {
  await post(app, 'api/backoffice/newsletter/subscribers', { email: 'reader@example.test', consentAt: '2020-11-09', consentReference: 'Synthetic consent evidence', confirmed: true });
  const { item } = await post(app, 'api/backoffice/newsletter/campaigns', { subject: 'Synthetic approved news', language: 'en', body: 'Synthetic text only. Nothing leaves this test.' });
  return (await post(app, 'api/backoffice/newsletter/campaigns/' + item.id + '/approve', { revision: item.revision })).item;
}

test('newsletter modules are one desktop or two phone clicks, scoped, read-only and recoverable', async ({ page }, info) => {
  const app = await site(); app.features.state.enabled = false;
  try {
    const writes = []; page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()); });
    await page.goto(app.privateBase + 'backoffice/');
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    let clicks = 0;
    if (info.project.name === 'phone') { await page.getByRole('button', { name: 'More', exact: true }).click(); clicks++; }
    await page.getByRole('link', { name: 'Newsletter', exact: true }).filter({ visible: true }).click(); clicks++;
    expect(clicks).toBeLessThanOrEqual(info.project.name === 'phone' ? 2 : 1);
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned off for this workspace');
    const link = page.getByRole('link', { name: 'Manage in Authy' });
    expect(await link.getAttribute('href')).toBe(moduleMetadata().managementUrl);
    await expect(link).toHaveAttribute('target', '_blank');
    expect((await page.getByRole('button', { name: 'Check again' }).boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.locator('[data-customer-module-status]').evaluate(node => { node.style.outline = '3px solid #ae7e20'; });
    await info.attach('newsletter-modules-' + info.project.name, { body: await page.screenshot(), contentType: 'image/png' });
    app.features.state.unavailable = true; await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toContainText('Status is unavailable'); await expect(link).toHaveCount(0);
    app.features.state.unavailable = false; app.features.state.enabled = true; await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    expect(writes).toEqual([]); expect(app.sends()).toBe(0);
  } finally { await app.close(); }
});

test('pause and recovery preserve unsaved newsletter text and never submit or redraw it', async ({ page }) => {
  const app = await site();
  try {
    await page.goto(app.privateBase + 'backoffice/newsletter/');
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    await page.getByLabel('Subject', { exact: true }).fill('Keep my unsaved subject');
    await page.getByLabel('Email body', { exact: true }).fill('Keep this unsaved text through a pause.');
    const writes = []; page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()); });
    app.features.state.enabled = false; await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned off for this workspace');
    await expect(page.getByLabel('Subject', { exact: true })).toHaveValue('Keep my unsaved subject');
    app.features.state.enabled = true; await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    await expect(page.getByLabel('Email body', { exact: true })).toHaveValue('Keep this unsaved text through a pause.');
    expect(writes).toEqual([]); expect(app.sends()).toBe(0);
    await page.route('**/api/v1/features', route => route.fulfill({ status: 401, json: { error: 'Sign in with an authorized account.' } }));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('#main')).toContainText('Sign in');
    await expect(page.getByLabel('Email body', { exact: true })).toHaveCount(0);
  } finally { await app.close(); }
});

test('pause disables only delivery; edited approval stays locked after recovery and drafts remain usable', async ({ page }) => {
  const app = await site(); await approve(app);
  try {
    await page.goto(app.privateBase + 'backoffice/newsletter/');
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    await page.getByRole('button', { name: 'Open Synthetic approved news' }).click();
    const send = page.getByRole('button', { name: 'Send newsletter', exact: true });
    await expect(send).toBeEnabled();
    app.features.state.enabled = false; await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned off for this workspace'); await expect(send).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Download saved text' })).toBeVisible();
    await page.getByLabel('Subject', { exact: true }).fill('Unsaved change clears delivery permission');
    app.features.state.enabled = true; await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on'); await expect(send).toBeDisabled();
    expect(app.sends()).toBe(0);
  } finally { await app.close(); }
});

test('a pending draft save keeps New draft disabled through a metadata pause and completes only once', async ({ page }) => {
  const app = await site(); let release, intercepted;
  const waiting = new Promise(resolve => { intercepted = resolve; });
  const resume = new Promise(resolve => { release = resolve; });
  let saves = 0;
  try {
    await page.goto(app.privateBase + 'backoffice/newsletter/');
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    await page.getByLabel('Subject', { exact: true }).fill('One pending draft');
    await page.getByLabel('Email body', { exact: true }).fill('Retain the native busy boundary.');
    await page.route('**/api/backoffice/newsletter/campaigns', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      saves++; intercepted(); await resume; await route.continue();
    });
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await waiting;
    const newDraft = page.getByRole('button', { name: 'New draft', exact: true });
    await expect(newDraft).toBeDisabled();
    app.features.state.enabled = false; await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned off for this workspace');
    await expect(newDraft).toBeDisabled();
    release();
    await expect(page.getByText('Draft saved. Nothing was sent.', { exact: true })).toBeVisible();
    await expect(newDraft).toBeEnabled();
    expect(saves).toBe(1); expect(await app.count('newsletter_campaigns')).toBe(1); expect(app.sends()).toBe(0);
  } finally { release?.(); await app.close(); }
});

test('a known unsent pause advances only the saved revision and a fresh confirmed retry sends once', async ({ page }) => {
  const app = await site(); await approve(app);
  try {
    await page.goto(app.privateBase + 'backoffice/newsletter/');
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    await page.getByRole('button', { name: 'Open Synthetic approved news' }).click();
    const confirmation = page.getByLabel('I confirm delivery to the approved audience.');
    await confirmation.check();
    let reads = 0;
    app.features.state.onRead = () => { if (++reads === 2) app.features.state.enabled = false; };
    await page.getByRole('button', { name: 'Send newsletter', exact: true }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned off for this workspace');
    await expect(page.getByRole('button', { name: 'Send newsletter', exact: true })).toBeDisabled();
    expect(app.sends()).toBe(0);
    const requiredFreshConfirmation = !await confirmation.isChecked();
    app.features.state.onRead = null; app.features.state.enabled = true;
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('[data-customer-module-status]')).toHaveText('Turned on');
    expect(app.sends()).toBe(0);
    await confirmation.uncheck(); await confirmation.check();
    await page.getByRole('button', { name: 'Send newsletter', exact: true }).click();
    await expect(page.getByText('Provider accepted the newsletter. Recipient delivery is not confirmed.', { exact: true })).toBeVisible();
    expect(app.sends()).toBe(1); expect(await app.count('newsletter_campaigns')).toBe(1);
    expect(requiredFreshConfirmation).toBe(true);
    expect((await app.call('GET', '/api/backoffice/newsletter')).body.campaigns[0].status).toBe('accepted');
    await expect(page.getByRole('button', { name: 'Send newsletter', exact: true })).toHaveCount(0);
  } finally { await app.close(); }
});

test('malformed optional reader settings keep native drafts usable and close only delivery', async ({ page }) => {
  const app = await site(); app.env.AUTHY_FEATURE_PRIVATE_JWK = '{}';
  try {
    await page.goto(app.privateBase + 'backoffice/newsletter/');
    await expect(page.locator('[data-customer-module-status]')).toContainText('Status is unavailable');
    await expect(page.getByRole('link', { name: 'Manage in Authy' })).toHaveCount(0);
    await page.getByLabel('Subject', { exact: true }).fill('Core draft stays available');
    await page.getByLabel('Email body', { exact: true }).fill('Native Access and draft storage do not depend on optional module setup.');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByText('Draft saved. Nothing was sent.', { exact: true })).toBeVisible();
    expect(await app.count('newsletter_campaigns')).toBe(1); expect(app.sends()).toBe(0);
  } finally { await app.close(); }
});
