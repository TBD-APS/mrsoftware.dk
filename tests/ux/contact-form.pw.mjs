import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';

const saley = 'https://saley.mrsoftware.dk/api/enquiries';
const visitor = { name: 'Synthetic Prospect', company: 'Example Company', email: 'prospect@example.test' };

let server, origin, temp;
test.beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'public-contact-'));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum' });
  server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  await rm(temp, { recursive: true, force: true });
});

// A stand-in for Saley and for the ad tags, so the test sends nothing outside. `answers` are used in order, the last
// one again and again: a status, 'down', or a promise to wait for before the receipt.
async function open(page, path, answers = [201]) {
  const sent = [], wakes = [], problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (/Content Security Policy/i.test(message.text())) problems.push(message.text()); });
  await page.route('https://connect.facebook.net/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route('https://bzrcdn.openai.com/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route('https://www.googletagmanager.com/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.route(saley, async route => {
    const request = route.request();
    const headers = {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With', Vary: 'Origin',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') { wakes.push(request.url()); return route.fulfill({ json: { supportsOtherProduct: true }, headers }); }
    sent.push(request.postDataJSON());
    let answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer === 'down') return route.abort('connectionfailed');
    if (answer instanceof Promise) { await answer; answer = 201; }
    return answer < 300
      ? route.fulfill({ status: answer, json: { received: true, reference: 'MR-TEST-1' }, headers })
      : route.fulfill({ status: answer, json: { error: 'Refused' }, headers });
  });
  await page.goto(origin + path);
  return { sent, wakes, problems };
}
const field = (page, name) => page.locator(`#enquiry [name="${name}"]`);
async function fill(page, details = visitor) {
  for (const [name, value] of Object.entries(details)) await field(page, name).fill(value);
}
const send = page => page.locator('#enquiry button[type="submit"]');
const status = page => page.locator('#enquiry-status');
const answer = (page, name) => page.getByRole('dialog', { name: 'Cookies' }).getByRole('button', { name, exact: true }).click();
const pixel = page => page.evaluate(() => window.fbq?.queue.map(call => [...call]) ?? null);
// What OpenAI, LinkedIn and Google Ads count as a sent form. None gets the product or anything the visitor wrote.
const counted = page => page.evaluate(() => ({
  openAi: window.oaiq?.q.filter(([call]) => call === 'measure') ?? null,
  linkedIn: window.lintrk?.q ?? null,
  google: window.dataLayer?.filter(entry => entry.event === 'demo_enquiry_submitted') ?? null,
}));
const oneForm = { openAi: [['measure', 'lead_created', { type: 'customer_action' }]], linkedIn: [['track', { conversion_id: 33307010 }]], google: [{ event: 'demo_enquiry_submitted' }] };

for (const [locale, home, labels] of [
  ['en', '/', { cta: 'Contact us about Roady', allow: 'Accept', done: 'Thank you. We have your message.' }],
  ['da', '/da/', { cta: 'Roady', allow: 'Accepter', done: 'Tak. Vi har fået din besked.' }],
]) {
  test(`contact form: from the ${locale} Roady page to a receipt, and the ad tags learn only that it was sent, Meta also the product`, async ({ page }) => {
    const { sent, wakes, problems } = await open(page, home + 'products/roady/');
    await answer(page, labels.allow);
    await page.locator('main a.button').first().click();
    await expect(page).toHaveURL(origin + home + 'contact/?product=roady');
    await expect(field(page, 'product')).toHaveValue('roady');
    // Opening the page contacts nobody; starting on the form wakes Saley once, with nothing the visitor wrote.
    expect(wakes).toEqual([]);
    await fill(page, { ...visitor, message: 'We count goods by hand.' });
    await expect.poll(() => wakes).toEqual([saley]);
    expect(sent).toEqual([]);
    await send(page).click();

    const done = page.locator('#enquiry-done');
    await expect(done).toBeFocused();
    await expect(done).toBeInViewport({ ratio: 1 });
    await expect(done.getByRole('heading', { name: labels.done })).toBeVisible();
    await expect(done).toContainText(visitor.email);
    await expect(done).toContainText('MR-TEST-1');
    await expect(page.locator('#enquiry')).toBeHidden();
    // Saley has no Roady yet, so the message says it.
    expect(sent).toEqual([{
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/), ...visitor, product: 'other', packageId: null,
      message: 'Product: Roady\n\nWe count goods by hand.', website: '',
    }]);
    const reported = await pixel(page);
    expect(reported.at(-1)).toEqual(['track', 'Lead', { content_name: 'Roady' }]);
    expect(reported.filter(([, event]) => event === 'Lead')).toHaveLength(1);
    expect(await counted(page)).toEqual(oneForm);
    const told = JSON.stringify([reported, await counted(page), await page.evaluate(() => window.dataLayer.map(entry => entry.event ?? [...entry]))]);
    for (const secret of [...Object.values(visitor), 'by hand', 'MR-TEST-1']) expect(told).not.toContain(secret);
    expect(page.url()).toBe(origin + home + 'contact/?product=roady');
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['mr-software-consent-7']);
    expect(problems).toEqual([]);
  });
}

// The other languages: the form explains a missing field, says when it could not send, and ends in a receipt.
for (const [locale, name, texts] of [
  ['sv', 'Endast nödvändiga', ['Fyll i namn, företag och e-post.', 'Vi kunde inte bekräfta', 'Tack. Vi har fått ditt meddelande.']],
  ['nb', 'Bare nødvendige', ['Fyll inn navn, bedrift og e-post.', 'Vi kunne ikke bekrefte', 'Takk. Vi har fått meldingen din.']],
  ['de', 'Nur notwendige', ['Geben Sie Name, Unternehmen und E-Mail-Adresse ein.', 'Wir konnten nicht bestätigen', 'Danke. Wir haben Ihre Nachricht erhalten.']],
  ['fi', 'Vain välttämättömät', ['Täytä nimi, yritys ja sähköposti.', 'Emme voineet vahvistaa', 'Kiitos. Olemme saaneet viestisi.']],
  ['nl', 'Alleen noodzakelijke', ['Vul je naam, bedrijf en e-mailadres in.', 'We konden niet bevestigen', 'Bedankt. We hebben je bericht ontvangen.']],
]) {
  test(`contact form: the ${locale} page speaks its own language from the product page to the receipt`, async ({ page }) => {
    const { sent, problems } = await open(page, `/${locale}/products/tradey/`, ['down', 201]);
    await page.locator('#consent').getByRole('button', { name, exact: true }).click();
    await page.locator('main a.button').first().click();
    await expect(page).toHaveURL(`${origin}/${locale}/contact/?product=tradey`);
    await expect(field(page, 'product')).toHaveValue('tradey');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await send(page).click();
    await expect(status(page)).toHaveText(texts[0]);
    await fill(page);
    await send(page).click();
    await expect(status(page)).toContainText(texts[1]);
    await send(page).click();
    await expect(page.locator('#enquiry-done').getByRole('heading', { name: texts[2] })).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ requestId: sent[0].requestId, ...visitor, product: 'tradey', packageId: null, message: '', website: '' });
    expect(problems).toEqual([]);
  });
}

test('contact form: without an Allow nothing is reported, and Saley gets its own product names', async ({ page }) => {
  const { sent } = await open(page, '/contact/?product=shippy');
  await answer(page, 'Only necessary');
  await fill(page);
  await send(page).click();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  expect(await pixel(page)).toBeNull();
  expect(await counted(page)).toEqual({ openAi: null, linkedIn: null, google: null });
  expect(sent[0]).toMatchObject({ product: 'shippy', message: '' });

  // An unknown product in the address, or none chosen, is an enquiry about nothing in particular.
  await page.goto(origin + '/contact/?product=workslip');
  await expect(field(page, 'product')).toHaveValue('');
  await fill(page);
  await send(page).click();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  expect(sent[1]).toMatchObject({ product: 'other', message: '' });
});

test('contact form: a form sent after withdrawing is counted nowhere', async ({ page }) => {
  // Storage only reads, so the page stays with the tags switched off instead of starting again.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mr-software-consent-7', 'allow');
      sessionStorage.setItem('seeded', '1');
    }
    for (const name of ['setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('Read-only', 'SecurityError'); };
  });
  const { sent } = await open(page, '/contact/');
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await answer(page, 'Only necessary');
  await fill(page);
  await send(page).click();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect((await pixel(page)).some(([, event]) => event === 'Lead')).toBe(false);
  expect(await counted(page)).toEqual({ openAi: [], linkedIn: [], google: [] });
});

test('contact form: a failed send keeps the text, ends the wait, and a retry is the same enquiry', async ({ page }) => {
  const { sent } = await open(page, '/contact/', ['down', 500, 429, 400, 201]);
  await answer(page, 'Accept');
  await fill(page, { ...visitor, message: 'Keep this text.' });
  for (const text of [/could not confirm/, /could not confirm/, /Too many messages/, /was not sent\. Check what you wrote/]) {
    await send(page).click();
    await expect(status(page)).toHaveText(text);
    await expect(status(page)).toBeFocused();
    await expect(send(page)).toBeEnabled();
    await expect(page.locator('#enquiry')).not.toHaveAttribute('aria-busy');
    await expect(field(page, 'message')).toHaveValue('Keep this text.');
    await expect(page.locator('#enquiry [data-email] a')).toBeVisible();
  }
  expect((await pixel(page)).some(([, event]) => event === 'Lead')).toBe(false);
  expect(await counted(page)).toEqual({ openAi: [], linkedIn: [], google: [] });
  // Only changed details make a new enquiry.
  await field(page, 'company').fill('Another Company');
  await send(page).click();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  const ids = sent.map(enquiry => enquiry.requestId);
  expect(new Set(ids.slice(0, 4)).size).toBe(1);
  expect(ids[4]).not.toBe(ids[0]);
});

test('contact form: a sleeping Saley shows that it is still sending, and nothing done meanwhile changes the enquiry', async ({ page }) => {
  let wake;
  await page.clock.install();
  const { sent } = await open(page, '/da/contact/?product=roady', [new Promise(resolve => { wake = resolve; })]);
  await answer(page, 'Accepter');
  await fill(page);
  await send(page).click();
  await expect(status(page)).toHaveText('Sender…');
  await expect(send(page)).toBeDisabled();
  await expect(page.locator('#enquiry')).toHaveAttribute('aria-busy', 'true');
  // The button is off, so submit the form itself: only the script's own check stops a second enquiry.
  await page.locator('#enquiry').evaluate(form => form.requestSubmit());
  await field(page, 'product').selectOption('shippy');
  await page.clock.fastForward(5000);
  await expect(status(page)).toHaveText('Sender stadig. Det kan tage op til et minut.');
  wake();
  await expect(page.locator('#enquiry-done')).toBeVisible();
  expect(sent).toHaveLength(1);
  // Meta hears about the product that was sent, not the one chosen afterwards.
  expect((await pixel(page)).filter(([, event]) => event === 'Lead')).toEqual([['track', 'Lead', { content_name: 'Roady' }]]);
});

test('contact form: missing or wrong details go to the field and send nothing', async ({ page }) => {
  const { sent } = await open(page, '/contact/');
  await answer(page, 'Only necessary');
  await send(page).click();
  await expect(status(page)).toHaveText('Fill in your name, company and email.');
  await expect(field(page, 'name')).toBeFocused();
  await expect(field(page, 'name')).toHaveAttribute('aria-invalid', 'true');
  await fill(page, { ...visitor, email: 'prospect' });
  await send(page).click();
  await expect(status(page)).toHaveText('Check the email address.');
  await expect(field(page, 'email')).toBeFocused();
  await expect(field(page, 'name')).not.toHaveAttribute('aria-invalid');
  expect(sent).toEqual([]);
});

for (const path of ['/contact/', '/da/contact/']) {
  test(`contact form: ${path} starts on the first screen, fits and is accessible`, async ({ page }) => {
    await open(page, path);
    const height = page.viewportSize().height;
    const heading = await page.locator('h1').boundingBox();
    expect(heading.y + heading.height).toBeLessThanOrEqual(height * 0.5);
    await answer(page, path === '/contact/' ? 'Only necessary' : 'Kun nødvendige');
    await expect(field(page, 'name')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const control of await page.locator('#enquiry').locator('select, input:not([name="website"]), textarea, button').all()) {
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    // Smaller text in a field makes an iPhone zoom in.
    for (const control of await page.locator('#enquiry').locator('select, input:not([name="website"]), textarea').all()) {
      expect(parseFloat(await control.evaluate(element => getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
    }
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  });
}

test('contact form: without JavaScript the page gives the email address instead', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(origin + '/contact/');
  await expect(page.locator('#enquiry')).toBeHidden();
  await expect(page.locator('noscript a')).toHaveAttribute('href', 'mailto:wp@mrsoftware.dk');
  await context.close();
});
