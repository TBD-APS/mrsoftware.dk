import { test as base, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { productionCommercial, productionOwner } from '../helpers/production-commercial.mjs';
import { fileyPicturesFixture } from '../helpers/filey-pictures.mjs';
import { acceptLocaleDraftReply, dispatchLocaleDrafts } from '../../cms/editorial-locale-drafts.mjs';

const workerOrigin = 'https://backoffice.mrsoftware.dk';
const browserOrigin = workerOrigin;
const translationOrigin = 'https://translation.example.test';
const translationToken = 'cms-translation-fixture';
const path = '/backoffice/cms/';
const documentKey = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };
const original = {
  da: { kind: 'hero', heading: 'Spar tid i', emphasis: 'forsyningskæden.', cta: { label: 'Bed om en gennemgang', path: '/da/contact/#book-demo' } },
  en: { kind: 'hero', heading: 'Save time across', emphasis: 'your supply chain.', cta: { label: 'Request a walkthrough', path: '/contact/#book-demo' } },
};
const withHeading = heading => ({ ...original, da: { ...original.da, heading } });
// Authy subjects (Entra object IDs). The editor is not on BACKOFFICE_PEOPLE; the CMS
// admits it by subject alone. The sales-only person is on the list without a CMS role.
const editorSubject = '00000000-0000-4000-8000-0000000000d1';
const salesOnlySubject = '00000000-0000-4000-8000-0000000000d2';

const test = base.extend({
  translation: [false, { option: true }],
  argos: [false, { option: true }],
  filey: [null, { option: true }],
  editorInBackoffice: [false, { option: true }],
  cms: async ({ context, translation, argos, filey, editorInBackoffice }, use) => {
    const cleanup = [];
    const pictures = filey && await fileyPicturesFixture(filey);
    let translationUnavailable = false;
    try {
      const app = await productionCommercial({ after: callback => cleanup.unshift(callback) }, {
        editorial: true, people: [
          `${productionOwner}=owner@example.test`, `${salesOnlySubject}=sales-only@example.test`,
          ...(editorInBackoffice ? [`${editorSubject}=editor@example.test`] : []),
        ].join(','), bindings: {
          CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_PUBLISH_ENABLED: 'true',
          CMS_EDITOR_SUBJECTS: editorSubject, CMS_PUBLISHER_SUBJECTS: productionOwner, CMS_CONFIRMATION_KEY: '01'.repeat(32),
          ...(translation && { CMS_TRANSLATION_ORIGIN: translationOrigin, CMS_TRANSLATION_TOKEN: translationToken }),
          ...pictures?.settings,
          ...(argos && { CMS_ARGOS_QUEUE_ENABLED: 'true', CMS_ARGOS_CLIENT_ID: editorSubject, CMS_ARGOS_CLIENT_SECRET: 'fixture' }),
        },
        ...(pictures && { outbound: pictures.transport }),
        ...(translation && { outbound: async request => {
          expect(request.url).toBe(`${translationOrigin}/v1/translate`);
          expect(request.headers.get('Authorization')).toBe(`Bearer ${translationToken}`);
          expect(await request.json()).toEqual({ from: 'da', to: 'en', texts: ['Overblik over dagens opgaver'] });
          if (translationUnavailable) {
            translationUnavailable = false;
            return new Response(null, { status: 503 });
          }
          return Response.json({ translations: ['An overview of today’s tasks'] });
        } }),
      });
      const editor = await app.token({ sub: editorSubject });
      const publisher = await app.token();
      const dispatch = (path, jwt, { method = 'GET', body, headers = {} } = {}) => app.mf.dispatchFetch(workerOrigin + path, {
        method, redirect: 'manual', headers: { ...(jwt && { Cookie: `__Host-mr-backoffice=${jwt}` }), ...headers }, body,
      });
      const post = (path, jwt, body) => dispatch(path, jwt, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', Origin: workerOrigin },
        body: JSON.stringify(body),
      });
      const read = async (document = documentKey) => (await post('/api/cms/v1/read', editor, { document })).json();
      const draft = async (content, expectedVersion = null, document = documentKey) => {
        const args = { document, content, expectedVersion, idempotencyKey: crypto.randomUUID() };
        const call = async args => {
          const response = await post('/mcp/cms', editor, {
            jsonrpc: '2.0', method: 'tools/call', id: 1, params: { name: 'cms_v1_draft', arguments: args },
          });
          const { result } = await response.json();
          expect(result.isError).toBeFalsy();
          return JSON.parse(result.content[0].text);
        };
        const inspection = await call(args);
        expect(inspection.status).toBe('confirmation_required');
        return call({ ...args, confirmationToken: inspection.confirmationToken });
      };
      let viewer = editor;
      let loseReceipt = false;
      const beforeNext = new Map();
      const publishRequests = [];
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== browserOrigin) return route.abort();
        const method = request.method();
        const body = request.postDataBuffer() ?? undefined;
        const before = method === 'POST' && beforeNext.get(url.pathname);
        if (before) {
          beforeNext.delete(url.pathname);
          await before(request);
        }
        const browserHeaders = await request.allHeaders();
        const headers = {};
        for (const name of ['content-type', 'content-length', 'x-requested-with', 'x-upload-length', 'origin']) {
          if (browserHeaders[name]) headers[name] = browserHeaders[name] === browserOrigin ? workerOrigin : browserHeaders[name];
        }
        const response = await dispatch(url.pathname + url.search, viewer, { method, body, headers });
        const publication = url.pathname === '/api/cms/v1/publish' && body ? JSON.parse(body) : null;
        if (publication?.confirmationToken) {
          publishRequests.push(publication);
          if (loseReceipt) {
            loseReceipt = false;
            await response.arrayBuffer();
            return route.fulfill({ status: 503, json: { error: { code: 'store_unavailable' } } });
          }
        }
        const responseHeaders = new Headers(response.headers);
        responseHeaders.delete('content-encoding');
        const bytes = Buffer.from(await response.arrayBuffer());
        try {
          await route.fulfill({ status: response.status, headers: Object.fromEntries(responseHeaders), body: bytes });
        } catch (error) {
          // A live update can cancel a previous frame's outstanding asset requests.
          if (!String(error.message).includes('Route is already handled!')) throw error;
        }
      });
      await use({
        ...app, editor, publisher, filey: pictures?.state, dispatch, read, draft, publishRequests,
        signInAsPublisher() { viewer = publisher; },
        beforeNextBrowserRead(callback) { beforeNext.set('/api/cms/v1/read', callback); },
        beforeNextBrowserDraft(callback) { beforeNext.set('/api/cms/v1/draft', callback); },
        beforeNextBrowserBrief(callback) { beforeNext.set('/api/cms/v1/change-brief', callback); },
        beforeNextBrowserPictures(callback) { beforeNext.set('/api/cms/v1/pictures', callback); },
        loseNextPublicationReceipt() { loseReceipt = true; },
        failNextTranslation() { translationUnavailable = true; },
      });
    } finally {
      try {
        // Close the live preview and stop its polling while requests still use the test Worker.
        await context.close();
      } finally {
        for (const callback of cleanup) await callback();
      }
    }
  },
});

test.describe('editor workspace with signed CMS access', () => {
  test.use({ editorInBackoffice: true });

  test('live preview edits the selected body with text blocks and saves a contextual brief', async ({ page, cms }, info) => {
    const story = { ...documentKey, entry: 'workslip-case' };
    await page.goto(browserOrigin + '/backoffice/cms/live/?entry=workslip-case');
    await page.getByRole('button', { name: 'Redigér', exact: true }).click();
    const frame = page.frameLocator('#preview-frame');
    const selected = frame.getByRole('button', { name: 'Brødtekst · Rich text' });
    const dialog = page.getByRole('dialog', { name: 'Rich text' });
    if (info.project.name === 'desktop') {
      await selected.focus();
      await expect(page.getByRole('button', { name: 'Rich text', exact: true })).toBeEnabled();
      await selected.press('r');
    } else await selected.tap();
    await expect(dialog).toBeVisible();
    const text = dialog.getByRole('textbox', { name: 'Text', exact: true });
    await text.fill('aaa');
    await text.evaluate(control => {
      control.setSelectionRange(0, 1);
      control.dispatchEvent(new Event('select'));
    });
    await dialog.getByRole('button', { name: 'Bold', exact: true }).click();
    await text.evaluate(control => control.setSelectionRange(0, 0));
    await text.press('a');
    await expect(dialog.locator('[data-format-preview]')).toHaveText('aaaa');
    expect(await dialog.locator('[data-format-preview]').evaluate(node =>
      [...node.childNodes].map(child => [child.nodeName, child.textContent]),
    )).toEqual([['#text', 'a'], ['STRONG', 'a'], ['#text', 'aa']]);
    const source = 'Syntetisk overskrift\nFørste punkt\nAndet punkt\nLæs vejledningen';
    await text.fill(source);
    const selectText = async term => text.evaluate((control, needle) => {
      const start = control.value.indexOf(needle);
      control.setSelectionRange(start, start + needle.length);
      control.dispatchEvent(new Event('select'));
    }, term);
    await selectText('Syntetisk overskrift');
    await dialog.getByRole('combobox', { name: 'Block type' }).selectOption('heading');
    await selectText('Første punkt\nAndet punkt');
    await dialog.getByRole('combobox', { name: 'Block type' }).selectOption('bullets');
    await selectText('Læs vejledningen');
    await dialog.getByLabel('Link address').fill('javascript:synthetic');
    await dialog.getByRole('button', { name: 'Add link', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Use an HTTPS address');
    await dialog.getByLabel('Link address').fill('/contact/');
    await dialog.getByRole('button', { name: 'Add link', exact: true }).click();
    await expect(dialog.locator('[data-format-preview] a')).toHaveAttribute('href', '/contact/');
    await dialog.getByRole('button', { name: 'Use formatted text' }).click();
    await expect(selected.locator('h3')).toHaveText('Syntetisk overskrift');
    await expect(selected.locator('ul > li')).toHaveText(['Første punkt', 'Andet punkt']);
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await expect(frame.locator('[data-cms-rich-body] h3')).toHaveText('Syntetisk overskrift');
    await page.reload();
    await expect(frame.locator('[data-cms-rich-body] ul > li')).toHaveText(['Første punkt', 'Andet punkt']);
    await expect(frame.locator('[data-cms-rich-body] a')).toHaveAttribute('href', '/contact/');
    const saved = await cms.read(story);
    expect(saved.draft.content.da.body).toBe(source.replaceAll('\n', ' '));
    expect(saved.draft.content.en.body).toBeTruthy();
    expect(saved.draft.formatting.da.body.lines.map(line => line.kind)).toEqual(['heading', 'bullets', 'bullets', 'paragraph']);
    expect(saved.draft.formatting.en).toBeUndefined();
    expect(saved.publishedRevision).toBeNull();

    await page.getByRole('button', { name: 'Beskriv en større ændring' }).click();
    const brief = page.getByRole('dialog', { name: 'Beskriv en større ændring' });
    await expect(brief.locator('[data-brief-context]')).toHaveText('Homepage · Workslip customer story');
    await brief.getByLabel('Hvad skal ændres?').fill('Syntetisk forslag gemt fra Live preview.');
    let releaseBrief;
    const saving = new Promise(resolve => { releaseBrief = resolve; });
    cms.beforeNextBrowserBrief(() => saving);
    try {
      await brief.getByRole('button', { name: 'Gem til gennemgang' }).click();
      await expect(brief.getByRole('button', { name: 'Luk' })).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(brief).toBeVisible();
    } finally { releaseBrief(); }
    await expect(brief.locator('[data-brief-list]')).toContainText('Syntetisk forslag gemt fra Live preview.');
    expect((await cms.read(story)).version).toBe(saved.version);
  });

  test('rich text uses a field-scoped shortcut and survives a bilingual draft and live preview', async ({ page, cms }, info) => {
    const story = { ...documentKey, entry: 'workslip-case' };
    await page.goto(browserOrigin + '/backoffice/');
    await page.getByRole('link', { name: 'Workslip customer story' }).click();
    const body = page.getByRole('group', { name: /^\d+ Text$/ });
    const english = body.getByRole('textbox', { name: 'English', exact: true });
    const danish = body.getByRole('textbox', { name: 'Danish', exact: true });
    const rich = body.locator('.inline-field').filter({ has: page.getByRole('textbox', { name: 'English', exact: true }) }).getByRole('button', { name: 'Rich text', exact: true });
    const dialogue = page.getByRole('dialog', { name: 'Rich text' });
    await expect(rich).toBeVisible();
    await english.fill('Ordinary ');
    await english.press('End');
    await english.press('r');
    await expect(english).toHaveValue('Ordinary r');
    await expect(dialogue).toBeHidden();
    await expect(page.getByRole('group', { name: /^\d+ Heading$/ }).getByRole('button', { name: /Rich text/ })).toHaveCount(0);
    await expect(page.getByRole('group', { name: /Link goes to/ }).getByRole('button', { name: /Rich text/ })).toHaveCount(0);

    await english.fill('Synthetic formatted story');
    const daBefore = await danish.inputValue();
    await rich.focus();
    await rich.dispatchEvent('keydown', { key: 'r', ctrlKey: true });
    await rich.dispatchEvent('keydown', { key: 'r', metaKey: true });
    await expect(dialogue).toBeHidden();
    await rich.press('r');
    if (info.project.name === 'phone') {
      await expect(dialogue).toBeHidden();
      await rich.tap();
    }
    await expect(dialogue).toBeVisible();
    const text = dialogue.getByRole('textbox', { name: 'Text', exact: true });
    await text.evaluate(input => { input.setSelectionRange(0, 9); input.dispatchEvent(new Event('select')); });
    await dialogue.getByRole('button', { name: 'Bold', exact: true }).click();
    await expect(dialogue.locator('[data-format-preview] strong')).toHaveText('Synthetic');
    await dialogue.getByRole('button', { name: 'Use formatted text' }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('#cms-status')).toContainText('Draft saved');
    const saved = await cms.read(story);
    expect(saved.draft.content.da.body).toBe(daBefore);
    expect(saved.draft.content.en.body).toBe('Synthetic formatted story');
    expect(saved.draft.formatting).toEqual({ en: { body: [[0, 9, 'strong']] } });
    expect(saved.publishedRevision).toBeNull();

    await page.reload();
    await rich.click();
    await expect(dialogue.locator('[data-format-preview] strong')).toHaveText('Synthetic');
    await dialogue.getByRole('button', { name: 'Cancel', exact: true }).click();
    const live = page.getByRole('link', { name: 'See it on the page' });
    await expect(live).toHaveAttribute('href', '/backoffice/cms/live/?entry=workslip-case');
    await live.click();
    await page.getByRole('combobox', { name: 'Sprog', exact: true }).selectOption('en');
    const rendered = page.frameLocator('#preview-frame').locator('#results .copy > p.lead').first();
    await expect(rendered.locator('strong')).toHaveText('Synthetic');
    await expect(rendered).toHaveText('Synthetic formatted story');
  });

  test('a section change brief stays private across reload and is reviewable without a content draft', async ({ page, cms }) => {
    const product = { ...documentKey, entry: 'home-page' };
    const url = browserOrigin + '/backoffice/?page=home&section=contact';
    const description = 'Syntetisk forslag om et nyt trin.\nVis en tydelig opsummering.';
    await page.goto(url);
    await page.getByRole('button', { name: 'Beskriv en større ændring' }).click();
    const dialog = page.getByRole('dialog', { name: 'Beskriv en større ændring' });
    await expect(dialog.locator('[data-brief-context]')).toHaveText('Homepage · Contact');
    await dialog.getByLabel('Hvad skal ændres?').fill(description);
    await dialog.getByRole('button', { name: 'Gem til gennemgang' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Forslaget er gemt til intern gennemgang.');
    expect((await cms.read(product)).version).toBeNull();
    await page.reload();
    await page.getByRole('button', { name: 'Beskriv en større ændring' }).click();
    await expect(dialog.locator('[data-brief-list]')).toContainText('Syntetisk forslag om et nyt trin.');

    cms.signInAsPublisher();
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Beskriv en større ændring' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ændringsforslag' }).click();
    const review = page.getByRole('dialog', { name: 'Ændringsforslag' });
    await expect(review.locator('[data-brief-list]')).toContainText('Vis en tydelig opsummering.');
    await expect(review.getByRole('button', { name: 'Gem til gennemgang' })).toBeHidden();
  });

  test('format-only paragraph changes can be saved and cleared without editing the bundled text', async ({ page, cms }) => {
    const product = { ...documentKey, entry: 'home-page' };
    await page.goto(browserOrigin + '/backoffice/?page=home&section=hero');
    const intro = page.getByRole('group', { name: /^\d+ Intro text$/ });
    const rich = intro.locator('.inline-field').filter({ has: page.getByRole('textbox', { name: 'English', exact: true }) }).getByRole('button', { name: 'Rich text', exact: true });
    const dialogue = page.getByRole('dialog', { name: 'Rich text' });
    const field = dialogue.getByRole('textbox', { name: 'Text', exact: true });
    await rich.click();
    const original = await field.inputValue();
    await field.evaluate(input => { input.setSelectionRange(0, 8); input.dispatchEvent(new Event('select')); });
    await dialogue.getByRole('button', { name: 'Italic', exact: true }).click();
    await dialogue.getByRole('button', { name: 'Use formatted text' }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('#cms-status')).toContainText('Draft saved');
    const saved = await cms.read(product);
    expect(saved.draft.content.en.fields).toContainEqual({ id: 'hero-intro', text: original });
    expect(saved.draft.formatting).toEqual({ en: { 'hero-intro': [[0, 8, 'em']] } });

    await rich.click();
    await field.evaluate(input => { input.setSelectionRange(0, 8); input.dispatchEvent(new Event('select')); });
    await dialogue.getByRole('button', { name: 'Clear formatting', exact: true }).click();
    await dialogue.getByRole('button', { name: 'Use formatted text' }).click();
    await expect(page.getByRole('button', { name: 'Save draft', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.locator('#cms-status')).toContainText('Draft saved');
    const cleared = await cms.read(product);
    expect(cleared.draft.content.en.fields).toEqual([]);
    expect(cleared.draft.formatting).toBeUndefined();
    expect(cleared.publishedRevision).toBeNull();
  });
});

test.describe('translation enabled', () => {
  test.use({ translation: true });

  test('one edited language is translated and saved into a bilingual preview', async ({ page, cms }) => {
    const document = { ...documentKey, entry: 'home-page' };
    await page.goto(browserOrigin + '/backoffice/cms/live/?entry=home-page');
    const heading = page.frameLocator('#preview-frame').locator('[data-cms-field="use-cases-heading"]');
    await expect(heading).toBeVisible();
    await page.getByRole('button', { name: 'Redigér', exact: true }).click();
    await expect(heading).toHaveAttribute('contenteditable', 'plaintext-only');
    await heading.fill('Overblik over dagens opgaver');
    cms.failNextTranslation();
    await page.getByRole('button', { name: 'Oversæt og gem', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Oversættelsen kunne ikke gennemføres' })).toBeVisible();
    await expect(heading).toHaveText('Overblik over dagens opgaver');
    expect((await cms.read(document)).draft).toBeNull();
    await page.getByRole('button', { name: 'Oversæt og gem', exact: true }).click();
    await expect(page.getByLabel('Sprog', { exact: true })).toHaveValue('en');
    await expect(heading).toHaveText('An overview of today’s tasks');
    await expect(page.locator('#preview-status')).toHaveText('Kladde');
    const record = await cms.read(document);
    expect(record.draft.content).toEqual({
      da: { kind: 'fields', fields: [{ id: 'use-cases-heading', text: 'Overblik over dagens opgaver' }] },
      en: { kind: 'fields', fields: [{ id: 'use-cases-heading', text: 'An overview of today’s tasks' }] },
    });
    expect(record.publishedRevision).toBeNull();
  });
});

test.describe('page translation drafts', () => {
  test.use({ argos: true });

  test('an editor chooses a target, saves Danish and previews the completed draft', async ({ page, cms }) => {
    await page.goto(browserOrigin + '/backoffice/cms/live/');
    await page.getByRole('button', { name: 'Redigér', exact: true }).click();
    await page.getByText('Sprog til denne side', { exact: false }).click();
    await expect(page.locator('#preview-language-targets input')).toHaveCount(49);
    await page.getByLabel('Find sprog').fill('tysk');
    await page.getByRole('checkbox', { name: 'tysk', exact: true }).check();
    const hero = page.frameLocator('#preview-frame').locator('#hero-heading > span');
    await hero.fill('Nyt dansk overblik');
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await expect.poll(async () => (await cms.read()).translationDrafts.selected).toEqual(['de']);
    await cms.draft({
      da: { kind: 'story', heading: 'Kundehistorien', body: 'Sådan bruger vi Workslip.' },
      en: { kind: 'story', heading: 'Customer story', body: 'This is how we use Workslip.' },
    }, null, { ...documentKey, entry: 'workslip-case' });
    const env = { EDITORIAL_CMS: await cms.mf.getD1Database('EDITORIAL_CMS') };
    const messages = [];
    await dispatchLocaleDrafts(env, { async submit(encoded) {
      messages.push(JSON.parse(Buffer.from(encoded, 'base64')));
    } });
    expect(messages).toHaveLength(2);
    const job = messages.find(message => message.request.texts[0] === 'Nyt dansk overblik');
    const story = messages.find(message => message.request.texts[0] === 'Kundehistorien');
    expect(job.request.to).toBe('de');
    expect(story.request.to).toBe('de');
    await acceptLocaleDraftReply(env, { jobId: job.jobId, translations: ['Neue Übersicht', 'Lieferkette', 'Demo anfragen'] });
    await acceptLocaleDraftReply(env, { jobId: story.jobId, translations: ['Kundengeschichte', 'So verwenden wir Workslip.'] });
    await expect(page.locator('#preview-language-drafts option')).toHaveText('tysk');
    await page.getByRole('button', { name: 'Redigér', exact: true }).click();
    await expect(page.locator('#preview-language-drafts')).toHaveAttribute('disabled', '');
    await page.getByRole('button', { name: 'Annullér', exact: true }).click();
    await expect(page.locator('#preview-language-drafts')).not.toHaveAttribute('disabled', '');
    await page.getByLabel('Sprog', { exact: true }).selectOption('draft:de');
    await expect(hero).toHaveText('Neue Übersicht');
    await expect(page.frameLocator('#preview-frame').locator('#results-heading')).toHaveText('Kundengeschichte');
    await expect(page.locator('#preview-status')).toHaveText('Oversættelseskladde');
    expect((await cms.read()).publishedRevision).toBeNull();
  });

  test('the language page shows how far each part is, retries a failed language and opens a finished draft', async ({ page, cms }, testInfo) => {
    const saved = await cms.dispatch('/api/cms/v1/draft', cms.editor, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', Origin: workerOrigin },
      body: JSON.stringify({ document: documentKey, content: withHeading('Nyt dansk overblik'), expectedVersion: null, idempotencyKey: crypto.randomUUID(), translationLocales: ['de', 'fr'] }),
    });
    expect(saved.status).toBe(200);
    const env = { EDITORIAL_CMS: await cms.mf.getD1Database('EDITORIAL_CMS') };
    const messages = [];
    const queue = { async submit(encoded) { messages.push(JSON.parse(Buffer.from(encoded, 'base64'))); } };
    await dispatchLocaleDrafts(env, queue);
    expect(messages.map(message => message.request.to).sort()).toEqual(['de', 'fr']);
    const to = locale => messages.find(message => message.request.to === locale);
    await acceptLocaleDraftReply(env, { jobId: to('de').jobId, translations: ['Neue Übersicht', 'Lieferkette', 'Demo anfragen'] });
    // A heading over the field's limit fails the French draft.
    await acceptLocaleDraftReply(env, { jobId: to('fr').jobId, translations: ['x'.repeat(121), 'chaîne', 'Demander'] });

    await page.goto(browserOrigin + path);
    await page.getByRole('link', { name: 'Sprog', exact: true }).click();
    await expect(page).toHaveURL(browserOrigin + '/backoffice/cms/languages/');
    await expect(page.getByRole('heading', { name: 'Sprog', level: 1 })).toBeVisible();
    const status = page.getByRole('status');
    // The languages belong to the whole homepage; its other two parts have no draft to translate yet.
    await expect(status).toHaveText('2 af 49 sprog er valgt · 1 klar · 1 mislykket · 4 ikke startet');
    await expect(page.getByRole('columnheader')).toHaveText(['Del af webstedet', 'fransk', 'tysk']);
    await expect(page.getByRole('rowheader')).toHaveText(['Forsidens top', 'Workslip-casen', 'Forside']);
    const hero = page.getByRole('row', { name: /^Forsidens top/u });
    await expect(hero.getByRole('cell')).toHaveText([/^Mislykket/u, 'Klar']);
    await expect(page.getByRole('row', { name: /^Workslip-casen/u }).getByRole('cell')).toHaveText(['Ikke startet', 'Ikke startet']);
    await expect(page.getByText('har ingen valgte sprog og vises ikke')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);

    // A retry made while the table is being fetched is followed by a fresh fetch,
    // so the answer from before the retry is never the last one shown.
    let reads = 0;
    const answers = [];
    let release;
    const held = new Promise(resolve => { release = resolve; });
    page.on('request', request => { if (request.url().endsWith('/api/cms/v1/languages')) reads++; });
    page.on('response', response => { if (response.url().endsWith('/api/cms/v1/languages')) answers.push(response.serverAddr()); });
    // The route stays for the rest of the test. One that expires while it holds a request
    // hands that request to the real website instead of the test Worker.
    await page.route('**/api/cms/v1/languages', async route => { await held; await route.fallback(); });
    await page.getByRole('button', { name: 'Hent seneste' }).click();
    const retried = page.waitForResponse(response => response.url().endsWith('/api/cms/v1/languages-retry'));
    await page.getByRole('button', { name: 'Prøv fransk for Forsidens top igen' }).click();
    expect((await retried).status()).toBe(200);
    release();
    await expect(status).toHaveText('fransk for Forsidens top er sat i kø igen. 2 af 49 sprog er valgt · 1 klar · 1 venter · 4 ikke startet');
    await expect(page.getByText('Køen sender højst 6 tekststykker ad gangen: 0 er sendt, og 1 venter.', { exact: false })).toBeVisible();
    await expect(hero.getByRole('button')).toHaveCount(0);
    expect(reads).toBe(2);
    // Both were answered by the test Worker: only an answer from the network has a server address.
    expect(await Promise.all(answers)).toEqual([null, null]);
    await dispatchLocaleDrafts(env, queue);
    expect(messages).toHaveLength(3);

    await hero.getByRole('link', { name: 'Klar: åbn tysk for Forsidens top i Live preview' }).click();
    await expect(page).toHaveURL(browserOrigin + '/backoffice/cms/live/?entry=home-hero&draft=de');
    await expect(page.frameLocator('#preview-frame').locator('#hero-heading > span')).toHaveText('Neue Übersicht');
    await expect(page.locator('#preview-status')).toHaveText('Oversættelseskladde');
    await expect(page.getByLabel('Sprog', { exact: true })).toHaveValue('draft:de');

    // A publisher sees the same table but cannot put a translation back in line.
    await acceptLocaleDraftReply(env, { jobId: messages[2].jobId, translations: ['x'.repeat(121), 'chaîne', 'Demander'] });
    cms.signInAsPublisher();
    await page.goto(browserOrigin + '/backoffice/cms/languages/');
    await expect(status).toHaveText('2 af 49 sprog er valgt · 1 klar · 1 mislykket · 4 ikke startet');
    await expect(hero.getByRole('cell')).toHaveText(['Mislykket', 'Klar']);
    await expect(hero.getByRole('button')).toHaveCount(0);
  });
});

test('editor changes text and uploads new media on the homepage preview before saving a bilingual draft', async ({ page, cms }) => {
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  const preview = page.frameLocator('#preview-frame');
  await expect(preview.locator('#hero-heading')).not.toHaveText('');
  await page.getByRole('button', { name: 'Redigér', exact: true }).click();
  const heading = preview.getByRole('textbox', { name: 'Overskrift', exact: true });
  await heading.fill('Nyt overblik til montører');
  await preview.locator('input[type="file"][accept*="image/webp"]').setInputFiles('assets/hero/editorial/home-compact.cc7ae4466ecd.webp');
  const photo = preview.locator('.hero-media picture img');
  await expect(photo).toHaveAttribute('src', /\/api\/cms\/v1\/media\/home-hero\/image\//);
  await preview.getByLabel('Alt-tekst').fill('Trailer ved rampen');
  await preview.locator('input[type="file"][accept="video/mp4"]').setInputFiles('assets/hero/editorial/home.dd5793f1f454.mp4');
  await expect(preview.locator('.hero-media')).toHaveAttribute('data-hero-video', /\/api\/cms\/v1\/media\/home-hero\/video\//);
  await preview.getByRole('button', { name: 'Se video', exact: true }).click();
  await expect(preview.locator('#hero-film')).toHaveAttribute('src', /\/api\/cms\/v1\/media\/home-hero\/video\//);
  expect((await cms.read()).draft).toBeNull();
  await page.getByLabel('Sprog', { exact: true }).selectOption('en');
  await expect(preview.locator('html')).toHaveAttribute('data-preview-locale', 'en');
  await expect(heading).not.toHaveText('');
  await heading.fill('A new view for field teams');
  await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
  await expect(page.getByRole('status', { name: '' }).filter({ hasText: 'Kladde' }).first()).toBeVisible();
  const { draft, publishedRevision } = await cms.read();
  expect(draft.content.da.heading).toBe('Nyt overblik til montører');
  expect(draft.content.en.heading).toBe('A new view for field teams');
  expect(draft.media.image.alt.da).toBe('Trailer ved rampen');
  expect(draft.media.video.key).toMatch(/^home-hero\/video\//);
  expect(publishedRevision).toBeNull();
  await expect(page.getByRole('button', { name: 'Redigér', exact: true })).toBeVisible();
  await expect(photo).toHaveAttribute('src', /\/api\/cms\/v1\/media\/home-hero\/image\//);
});

test('a pending background read cannot delay or replace the saved preview', async ({ page, cms }) => {
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  const edit = page.getByRole('button', { name: 'Redigér', exact: true });
  const preview = page.frameLocator('#preview-frame');
  await expect(edit).toBeEnabled();
  const stale = await cms.read();
  const pending = Promise.withResolvers(), reached = Promise.withResolvers(), waiting = Promise.withResolvers();
  // The route stays to the end of the test and holds only its first read. When the last route of a
  // page expires, a read still on its way to the test Worker is sent to the real website instead.
  let held = false;
  await page.route('**/api/cms/v1/read', async route => {
    if (held) return route.fallback();
    held = true;
    await pending.promise;
    await route.fulfill({ json: stale });
  });
  const started = page.waitForRequest('**/api/cms/v1/read');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const slowRead = await started;
  try {
    await edit.click();
    await preview.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('Den nyeste kladde');
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await expect(page.locator('#preview-status')).toHaveText('Kladde');
    await expect(edit).toBeEnabled();
    // The page's next read waits on its way to the test Worker while the held one is answered,
    // so no newer answer can put the saved preview back before it is checked.
    cms.beforeNextBrowserRead(request => { reached.resolve(request); return waiting.promise; });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const laterRead = await reached.promise;
    pending.resolve();
    await (await slowRead.response()).finished();
    await expect(page.locator('#preview-frame')).not.toHaveAttribute('inert');
    await edit.click();
    await expect(preview.getByRole('textbox', { name: 'Overskrift', exact: true })).toHaveText('Den nyeste kladde');
    waiting.resolve();
    // Only an answer from the network has a server address.
    expect(await (await laterRead.response())?.serverAddr(), 'the waiting read is answered by the test Worker').toBeNull();
  } finally { pending.resolve(); waiting.resolve(); }
});

test('alt text uses click-to-edit controls and saves the draft from the field', async ({ page, cms }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  const preview = page.frameLocator('#preview-frame');
  await page.getByRole('button', { name: 'Redigér', exact: true }).click();
  const alt = preview.getByLabel('Alt-tekst', { exact: true });
  await expect(alt).toBeHidden();
  await preview.locator('input[type="file"][accept*="image/webp"]').setInputFiles('assets/hero/editorial/home-compact.cc7ae4466ecd.webp');
  const photo = preview.locator('.hero-media picture img');
  await expect(photo).toHaveAttribute('src', /\/api\/cms\/v1\/media\/home-hero\/image\//);
  const field = preview.locator('.inline-field');
  const cancel = field.getByRole('button', { name: 'Annullér', exact: true });
  const save = field.getByRole('button', { name: 'Gem', exact: true });
  await expect(alt).toHaveAttribute('placeholder', '-');
  await alt.click();
  await expect(alt).toBeFocused();
  await expect(save).toBeHidden();
  await alt.fill('Midlertidig beskrivelse');
  await page.getByLabel('Sprog', { exact: true }).selectOption('en');
  await expect(alt).toHaveValue('');
  await page.getByLabel('Sprog', { exact: true }).selectOption('da');
  await expect(alt).toHaveValue('Midlertidig beskrivelse');
  await alt.press('Escape');
  await expect(alt).toHaveValue('');
  await expect(photo).toHaveAttribute('alt', '');
  await alt.fill('x'.repeat(180));
  expect(await preview.locator('html').evaluate(html => html.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
  await alt.fill('Trailer ved rampen');
  await expect(photo).toHaveAttribute('alt', 'Trailer ved rampen');
  await field.getByRole('button', { name: 'Vis feltinfo' }).click();
  await expect(field.getByText('Beskriv billedets indhold for skærmlæsere.')).toBeVisible();
  await alt.focus();
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(alt).toBeFocused();
  await page.emulateMedia({ forcedColors: null });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
  const screenshot = testInfo.outputPath('inline-alt.png');
  await field.screenshot({ path: screenshot });
  await testInfo.attach('Click-to-edit alt text', { path: screenshot, contentType: 'image/png' });
  const pending = Promise.withResolvers();
  await page.route('**/api/cms/v1/draft', async route => {
    await pending.promise;
    await route.fulfill({ status: 503, json: { error: { code: 'store_unavailable' } } });
  }, { times: 1 });
  await save.click();
  try {
    await expect(alt).toBeDisabled();
    await expect(cancel).toBeDisabled();
    await expect(save).toBeDisabled();
  } finally { pending.resolve(); }
  await expect(page.getByRole('alert').filter({ hasText: 'Kladden kunne ikke gemmes' })).toBeVisible();
  await expect(alt).toHaveValue('Trailer ved rampen');
  await expect(save).toBeEnabled();
  await expect(alt).toBeFocused();
  await cancel.click();
  await expect(alt).toHaveValue('');
  expect((await cms.read()).draft).toBeNull();
  await alt.fill('Trailer ved rampen');
  await alt.press('Enter');
  await expect(page.locator('#preview-status')).toHaveText('Kladde');
  const { draft, publishedRevision } = await cms.read();
  expect(draft.media.image.alt.da).toBe('Trailer ved rampen');
  expect(publishedRevision).toBeNull();
  await expect(photo).toHaveAttribute('alt', 'Trailer ved rampen');
  await page.getByRole('button', { name: 'Redigér', exact: true }).click();
  await alt.fill('Ny beskrivelse');
  await alt.press('Escape');
  await expect(alt).toHaveValue('Trailer ved rampen');
  await expect(page.getByRole('button', { name: 'Gem kladde', exact: true })).toBeDisabled();
  const saves = [];
  page.on('request', request => { if (request.url().endsWith('/api/cms/v1/draft')) saves.push(request); });
  await alt.fill('Trailer ved rampen ');
  await expect(field).toHaveAttribute('data-dirty', 'true');
  await save.click();
  await expect(alt).toHaveValue('Trailer ved rampen');
  await expect(field).toHaveAttribute('data-dirty', 'false');
  await expect(save).toBeHidden();
  await preview.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('En ny overskrift');
  await alt.fill('Trailer ved rampen ');
  await save.click();
  await expect(page.locator('#preview-status')).toHaveText('Kladde');
  expect((await cms.read()).draft.content.da.heading).toBe('En ny overskrift');
  // Observe both actions through the real save and reload. Only the changed heading should reach the API.
  expect(saves.map(request => request.postDataJSON().content.da.heading)).toEqual(['En ny overskrift']);
  expect(errors).toEqual([]);
});

test('live preview updates after an MCP draft and publishes exactly the reviewed revision', async ({ page, cms }, testInfo) => {
  const livePath = '/backoffice/cms/live/';
  expect((await cms.dispatch(livePath)).status).toBe(401);
  expect((await cms.request(livePath, { jwt: cms.editor })).status).toBe(404);
  expect((await cms.dispatch(livePath + 'templates/da.txt', cms.editor)).status).toBe(404);
  const baseline = await cms.dispatch(livePath + 'frame?entry=home-hero&locale=da&version=', cms.editor);
  expect(baseline.status).toBe(200);
  expect(baseline.headers.get('cache-control')).toBe('private, no-store');
  expect(await baseline.text()).not.toContain('<script');
  await page.goto(browserOrigin + livePath);
  const frame = page.frameLocator('#preview-frame');
  const heading = frame.locator('#hero-heading');
  await expect(heading).not.toHaveText('');
  await expect(page.getByRole('button', { name: 'Udgiv', exact: true })).toBeHidden();

  const first = await cms.draft(withHeading('Live kladde fra MCP'));
  await expect(heading).toContainText('Live kladde fra MCP', { timeout: 10_000 });
  expect((await cms.dispatch(livePath + 'frame?entry=home-hero&locale=da&version=', cms.editor)).status).toBe(409);
  expect((await cms.read()).publishedRevision).toBeNull();

  cms.signInAsPublisher();
  await page.reload();
  await expect(heading).toContainText('Live kladde fra MCP');
  const publish = page.getByRole('button', { name: 'Udgiv', exact: true });
  await expect(publish).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
  await publish.click();
  const dialog = page.getByRole('dialog', { name: 'Udgiv kladden?' });
  await expect(dialog).toContainText('Live kladde fra MCP');
  expect((await cms.read()).approvedRevision).toBeNull();

  const newer = await cms.draft(withHeading('Nyeste kladde fra MCP'), first.version);
  const confirm = dialog.getByRole('button', { name: 'Bekræft udgivelse' });
  await confirm.click();
  await expect(dialog).toBeHidden();
  expect((await cms.read()).publishedRevision).toBeNull();
  await expect(heading).toContainText('Nyeste kladde fra MCP', { timeout: 10_000 });

  await publish.click();
  await expect(dialog).toContainText('Nyeste kladde fra MCP');
  cms.loseNextPublicationReceipt();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Prøv igen');
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(publish).toBeDisabled();
  const final = await cms.read();
  expect(final.publishedRevision).toBe(newer.revision);
  expect(final.audit.filter(item => item.action === 'publish')).toHaveLength(1);
  expect(cms.publishRequests).toHaveLength(2);
  expect(cms.publishRequests[0]).toEqual(cms.publishRequests[1]);
});

test('a publisher puts an earlier version back and takes the part off the site with a reason', async ({ page, cms }, testInfo) => {
  cms.signInAsPublisher();
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  const heading = page.frameLocator('#preview-frame').locator('#hero-heading');
  const publish = page.getByRole('button', { name: 'Udgiv', exact: true });
  const earlier = page.getByRole('button', { name: 'Tidligere versioner' });
  const publishDraft = async (text, version) => {
    const draft = await cms.draft(withHeading(text), version);
    await expect(heading).toContainText(text, { timeout: 10_000 });
    await publish.click();
    await page.getByRole('button', { name: 'Bekræft udgivelse' }).click();
    await expect.poll(async () => (await cms.read()).publishedRevision).toBe(draft.revision);
    return draft.revision;
  };
  await expect(heading).not.toHaveText('');
  await expect(earlier).toBeDisabled();
  const first = await publishDraft('Første udgivelse', null);
  const second = await publishDraft('Anden udgivelse', (await cms.read()).version);

  await expect(earlier).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);
  await earlier.click();
  const dialog = page.getByRole('dialog', { name: 'Tidligere versioner' });
  const choice = dialog.getByLabel('Siden skal vise');
  await expect(choice.locator('option')).toHaveCount(2);
  await expect(choice).toHaveValue(first);
  const changes = dialog.getByRole('region', { name: 'Ændringer i forhold til siden nu' });
  await expect(changes).toContainText('Overskrift: Anden udgivelse → Første udgivelse');
  const restore = dialog.getByRole('button', { name: 'Sæt denne version tilbage' });
  await restore.click();
  await expect(dialog).toBeVisible();
  expect((await cms.read()).publishedRevision).toBe(second);
  const reason = dialog.getByLabel('Begrundelse');
  await reason.fill('Prisen <var> forkert');
  await restore.click();
  await expect(dialog.getByRole('alert')).toContainText('begrundelse');
  await reason.fill('Prisen var forkert');
  await restore.click();
  await expect(dialog).toBeHidden();
  const restored = await cms.read();
  expect(restored.publishedRevision).toBe(first);
  expect(restored.audit.at(-1)).toMatchObject({ action: 'rollback', revision: first, reason: 'Prisen var forkert' });
  expect(restored.draft.info.id).toBe(second);

  await expect(earlier).toBeEnabled();
  await earlier.click();
  await expect(choice).toHaveValue(second);
  await choice.selectOption({ label: 'Grundteksten – tag denne del af siden' });
  await expect(changes).toContainText('“Første udgivelse” tages af siden.');
  await expect(dialog).toContainText('kan ikke sættes tilbage senere');
  await reason.fill('Kampagnen er slut');
  // A newer draft saved while the dialog is open makes the reviewed difference stale.
  await cms.draft(withHeading('Nyere kladde'), restored.version);
  await dialog.getByRole('button', { name: 'Tag denne del af siden' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#preview-error')).toContainText('Indholdet har ændret sig');
  expect((await cms.read()).publishedRevision).toBe(first);

  await expect(heading).toContainText('Nyere kladde', { timeout: 10_000 });
  await earlier.click();
  await choice.selectOption({ label: 'Grundteksten – tag denne del af siden' });
  await reason.fill('Kampagnen er slut');
  await dialog.getByRole('button', { name: 'Tag denne del af siden' }).click();
  await expect(dialog).toBeHidden();
  const withdrawn = await cms.read();
  expect(withdrawn.publishedRevision).toBeNull();
  expect(withdrawn.audit.at(-1)).toMatchObject({ action: 'withdraw', revision: first, reason: 'Kampagnen er slut' });
  await expect(earlier).toBeDisabled();
});

test('the activity page shows who changed what, filters by account and shows what a version changed', async ({ page, cms }, testInfo) => {
  const first = await cms.draft(withHeading('Første kladde'));
  const second = await cms.draft(withHeading('Anden kladde'), first.version);
  const approve = async body => (await cms.dispatch('/api/cms/v1/approve', cms.publisher, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', Origin: workerOrigin }, body: JSON.stringify(body),
  })).json();
  const approval = { document: documentKey, revision: second.revision, expectedVersion: second.version, idempotencyKey: crypto.randomUUID() };
  const { confirmationToken } = await approve(approval);
  expect((await approve({ ...approval, confirmationToken })).revision).toBe(second.revision);

  cms.signInAsPublisher();
  await page.goto(browserOrigin + path);
  await page.getByRole('link', { name: 'Aktivitet' }).click();
  await expect(page).toHaveURL(browserOrigin + '/backoffice/cms/activity/');
  await expect(page.getByRole('heading', { name: 'Aktivitet', level: 1 })).toBeVisible();
  const rows = page.locator('[data-activity-list] > li');
  const status = page.getByRole('status');
  await expect(status).toHaveText('3 handlinger');
  // The publisher is on the Backoffice list; the editor is not and shows as an account.
  await expect(rows.nth(0)).toContainText('Godkendt · Forsidens top');
  await expect(rows.nth(0)).toContainText('owner@example.test');
  await expect(rows.nth(1)).toContainText('Kladde gemt · Forsidens top');
  await expect(rows.nth(1)).toContainText('Ukendt konto (…00d1)');
  await expect(rows.nth(0).getByRole('link', { name: 'Åbn i Live preview' })).toHaveAttribute('href', '/backoffice/cms/live/?entry=home-hero');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(testInfo.project.use.viewport.width);

  await rows.nth(1).getByRole('button', { name: 'Vis ændringer' }).click();
  await expect(rows.nth(1)).toContainText('Overskrift: Første kladde → Anden kladde');
  await expect(rows.nth(1).getByRole('button', { name: 'Vis ændringer' })).toBeHidden();

  await page.getByLabel('Konto').selectOption({ label: 'owner@example.test' });
  await expect(status).toHaveText('1 handling');
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Konto').selectOption({ label: 'Alle' });
  await expect(page.getByLabel('Del af webstedet').locator('option')).toHaveText(['Hele webstedet', 'Forsidens top']);

  // A draft saved meanwhile shows after "Hent seneste", and the chosen filter stays.
  await page.getByLabel('Del af webstedet').selectOption({ label: 'Forsidens top' });
  await cms.draft(withHeading('Tredje kladde'), (await cms.read()).version);
  await page.getByRole('button', { name: 'Hent seneste' }).click();
  await expect(status).toHaveText('4 handlinger');
  await expect(page.getByLabel('Del af webstedet')).toHaveValue('home-hero');
});

test('the activity page says so when nothing has been saved', async ({ page, cms }) => {
  await page.goto(browserOrigin + '/backoffice/cms/activity/');
  await expect(page.getByRole('status')).toHaveText('Der er ikke gemt eller udgivet noget i CMS’et endnu.');
  await expect(page.getByLabel('Konto')).toBeHidden();
  expect((await cms.dispatch('/backoffice/cms/activity', cms.editor)).status).toBe(308);
});

test('a failed comparison cannot be confirmed and a withdrawn draft cannot be published again', async ({ page, cms }) => {
  cms.signInAsPublisher();
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  const publish = page.getByRole('button', { name: 'Udgiv', exact: true });
  const earlier = page.getByRole('button', { name: 'Tidligere versioner' });
  const draft = await cms.draft(withHeading('Eneste udgivelse'));
  await expect(page.frameLocator('#preview-frame').locator('#hero-heading')).toContainText('Eneste udgivelse', { timeout: 10_000 });
  await publish.click();
  await page.getByRole('button', { name: 'Bekræft udgivelse' }).click();
  await expect.poll(async () => (await cms.read()).publishedRevision).toBe(draft.revision);

  await page.route('**/api/cms/v1/preview', route => route.abort(), { times: 1 });
  await expect(earlier).toBeEnabled();
  await earlier.click();
  const dialog = page.getByRole('dialog', { name: 'Tidligere versioner' });
  const changes = dialog.getByRole('region', { name: 'Ændringer i forhold til siden nu' });
  const withdraw = dialog.getByRole('button', { name: 'Tag denne del af siden' });
  await expect(changes).toContainText('Luk vinduet, og prøv igen.');
  await expect(withdraw).toBeDisabled();
  await dialog.getByRole('button', { name: 'Annullér' }).click();

  await earlier.click();
  await expect(changes).toContainText('“Eneste udgivelse” tages af siden.');
  await dialog.getByLabel('Begrundelse').fill('Skal ikke vises');
  await withdraw.click();
  await expect(dialog).toBeHidden();
  expect((await cms.read()).publishedRevision).toBeNull();
  // The server never approves a withdrawn revision again, so the page does not offer it.
  await expect(page.locator('#preview-status')).toHaveText('Taget af siden', { timeout: 10_000 });
  await expect(publish).toBeDisabled();
  await expect(earlier).toBeDisabled();
});

test('an editor without the publisher role sees no earlier versions', async ({ page, cms }) => {
  await cms.draft(withHeading('Kun en kladde'));
  await page.goto(browserOrigin + '/backoffice/cms/live/');
  await expect(page.frameLocator('#preview-frame').locator('#hero-heading')).toContainText('Kun en kladde');
  await expect(page.getByRole('button', { name: 'Tidligere versioner' })).toBeHidden();
});

test('live preview switches to the Workslip case and keeps a partial translation as a draft', async ({ page, cms }) => {
  const story = { ...documentKey, entry: 'workslip-case' };
  await cms.draft({ da: { kind: 'story', heading: 'Ny Workslip-case fra MCP', body: 'Kladde til casen.' } }, null, story);
  cms.signInAsPublisher();
  await page.goto(browserOrigin + '/backoffice/cms/live/?entry=workslip-case');
  const frame = page.frameLocator('#preview-frame');
  await expect(frame.locator('#results-heading')).toHaveText('Ny Workslip-case fra MCP');
  const publish = page.getByRole('button', { name: 'Udgiv', exact: true });
  await expect(publish).toBeDisabled();
  await page.getByLabel('Sprog', { exact: true }).selectOption('en');
  await expect(frame.locator('#results-heading')).not.toHaveText('Ny Workslip-case fra MCP');
  await expect(page.locator('#preview-status')).toContainText('ét sprog mangler');
  expect((await cms.read(story)).publishedRevision).toBeNull();
});

test('named homepage text fields share inline and MCP drafts', async ({ page, cms }) => {
  const home = { ...documentKey, entry: 'home-page' };
  const livePath = '/backoffice/cms/live/';
  const field = id => page.frameLocator('#preview-frame').locator('[data-cms-field="' + id + '"]');
  expect((await cms.dispatch(livePath + 'templates/home-page/fields.json', cms.editor)).status).toBe(404);
  await page.goto(browserOrigin + livePath + '?entry=home-page');
  const homeHeading = field('use-cases-heading');
  const catalog = await cms.read(home);
  expect(catalog.page.fields.da.find(item => item.id === 'use-cases-heading').text).toBeTruthy();
  await expect(homeHeading).toBeVisible();
  await cms.draft({
    da: { kind: 'fields', fields: [{ id: 'use-cases-heading', text: 'Arbejdsgange fra MCP' }] },
    en: { kind: 'fields', fields: [] },
  }, null, home);
  await expect(homeHeading).toHaveText('Arbejdsgange fra MCP', { timeout: 10_000 });

  // An inline edit after the MCP draft keeps the MCP text in the same draft.
  const contactHeading = field('contact-heading');
  await expect(contactHeading).toBeVisible();
  await page.getByRole('button', { name: 'Redigér', exact: true }).click();
  await expect(contactHeading).toHaveAttribute('contenteditable', 'plaintext-only');
  await contactHeading.fill('Fortæl os, hvor det går i stå');
  await page.getByLabel('Sprog', { exact: true }).selectOption('en');
  await expect(page.frameLocator('#preview-frame').locator('html')).toHaveAttribute('data-preview-locale', 'en');
  await expect(contactHeading).not.toHaveText('');
  await expect(contactHeading).toHaveAttribute('contenteditable', 'plaintext-only');
  await contactHeading.fill('Tell us where work stops');
  await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
  await expect(page.locator('#preview-status')).toHaveText('Kladde');
  const draft = (await cms.read(home)).draft;
  expect(draft.content.da.fields).toEqual(expect.arrayContaining([
    { id: 'use-cases-heading', text: 'Arbejdsgange fra MCP' },
    { id: 'contact-heading', text: 'Fortæl os, hvor det går i stå' },
  ]));
  expect(draft.content.en.fields).toEqual([{ id: 'contact-heading', text: 'Tell us where work stops' }]);

  cms.signInAsPublisher();
  await page.goto(browserOrigin + livePath + '?entry=home-page');
  await page.getByRole('button', { name: 'Udgiv', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Udgiv kladden?' });
  await expect(dialog).toContainText('Fortæl os, hvor det går i stå');
  await expect(dialog).toContainText('Tell us where work stops');
  await dialog.getByRole('button', { name: 'Bekræft udgivelse' }).click();
  await expect(dialog).toBeHidden();
  expect((await cms.read(home)).publishedRevision).toBe(draft.info.id);
});

test('every homepage field can be edited bilingually and published from the live preview', async ({ page, cms }, testInfo) => {
  test.setTimeout(300_000);
  const home = { ...documentKey, entry: 'home-page' };
  const catalogue = await cms.read(home);
  expect(catalogue.page.fields.da.length).toBeGreaterThanOrEqual(117);
  expect(catalogue.page.fields.da.map(({ id }) => id).sort()).toEqual(catalogue.page.fields.en.map(({ id }) => id).sort());
  await page.goto(browserOrigin + '/backoffice/cms/live/?entry=home-page');
  await page.getByRole('button', { name: 'Redigér', exact: true }).click();
  const frame = page.frameLocator('#preview-frame');
  const editable = id => frame.locator('[data-cms-field="' + id + '"][data-inline-field]:visible').first();
  const richEditor = page.getByRole('dialog', { name: 'Rich text', exact: true });
  const expectedIds = catalogue.page.fields.da.map(({ id }) => id).sort();
  const content = {};

  for (const language of ['da', 'en']) {
    if (language === 'en') await page.getByLabel('Sprog', { exact: true }).selectOption('en');
    await expect(frame.locator('html')).toHaveAttribute('data-preview-locale', language);
    await expect(frame.locator('[data-inline-field]').first()).toBeVisible();
    const actualIds = await frame.locator('[data-inline-field]').evaluateAll(nodes =>
      [...new Set(nodes.map(node => node.dataset.cmsField))].sort());
    expect(actualIds).toEqual(expectedIds);
    content[language] = { kind: 'fields', fields: [] };
    for (const { id, richText, text: original } of catalogue.page.fields[language]) {
      const text = (language === 'da' ? 'Udkast – ' : 'Draft – ') + original;
      const field = editable(id);
      await expect(field).toBeVisible();
      if (richText) {
        await field.press('Enter');
        await richEditor.getByRole('textbox', { name: 'Text', exact: true }).fill(text);
        await richEditor.getByRole('button', { name: 'Use formatted text' }).click();
        await expect(richEditor).toBeHidden();
      } else {
        await field.fill(text);
      }
      content[language].fields.push({ id, text });
    }
  }

  await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
  await expect(page.locator('#preview-status')).toHaveText('Kladde');
  const draft = (await cms.read(home)).draft;
  expect(draft.content).toEqual(content);

  cms.signInAsPublisher();
  await page.reload();
  await page.getByRole('button', { name: 'Udgiv', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Udgiv kladden?' });
  for (const locale of ['da', 'en']) {
    await expect(dialog.locator('li[lang="' + locale + '"]')).toHaveCount(expectedIds.length);
  }
  await expect(dialog.getByRole('heading')).toBeInViewport();
  await expect(dialog.locator('li').first()).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Annullér' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Bekræft udgivelse' })).toBeInViewport();
  await testInfo.attach('Bilingual homepage review', { body: await page.screenshot(), contentType: 'image/png' });
  await dialog.locator('li').last().scrollIntoViewIfNeeded();
  await expect(dialog.locator('li').last()).toBeInViewport();
  await expect(dialog.getByRole('heading')).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Annullér' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Udgiv', exact: true }).click();
  await expect(dialog.locator('li').first()).toBeInViewport();
  await dialog.getByRole('button', { name: 'Bekræft udgivelse' }).click();
  await expect(dialog).toBeHidden();
  expect((await cms.read(home)).publishedRevision).toBe(draft.info.id);
});

test('editor compares the MCP draft in Danish and English and the publisher confirms its exact revision', async ({ page, cms }, testInfo) => {
  const copy = withHeading('Overblik for montører');
  const draft = await cms.draft(copy);
  const salesOnly = await cms.token({ sub: salesOnlySubject });
  expect((await cms.dispatch(path, null)).status).toBe(401);
  expect((await cms.dispatch(path, salesOnly)).status).toBe(403);
  expect((await cms.dispatch('/api/backoffice/session', cms.editor)).status).toBe(403);
  expect((await cms.request(path, { jwt: cms.editor })).status).toBe(404);
  const pageResponse = await page.goto(browserOrigin + path);
  expect(pageResponse.status()).toBe(200);
  expect(pageResponse.headers()['cache-control']).toBe('private, no-store');
  await expect(page.getByRole('button', { name: 'Dansk' })).toHaveAccessibleDescription('1 ændring');
  await expect(page.getByRole('button', { name: 'English' })).toHaveAccessibleDescription('Uændret');
  const current = page.getByRole('article', { name: 'Nuværende' });
  const proposed = page.getByRole('article', { name: 'Forhåndsvisning' });
  await expect(current.getByRole('heading', { level: 3 })).not.toHaveText('');
  await expect(proposed.getByRole('heading', { level: 3 })).toContainText(copy.da.heading);
  await expect(proposed.locator('img')).toHaveJSProperty('complete', true);
  expect(await proposed.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Godkend revision' })).toBeHidden();
  await page.getByText('Se ændrede felter', { exact: true }).click();
  await expect(page.locator('#editorial-diff')).toContainText(copy.da.heading);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(proposed.getByRole('heading', { level: 3 })).not.toContainText(copy.da.heading);
  await expect(proposed.getByRole('heading', { level: 3 })).not.toHaveText('');
  await expect(page.getByText('Samme indhold i dette sprog.')).toBeVisible();
  await page.getByRole('button', { name: 'Dansk' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(await cms.read()).toMatchObject({ approvedRevision: null, publishedRevision: null });

  cms.signInAsPublisher();
  await page.goto(browserOrigin + '/backoffice/seo/');
  await page.getByRole('link', { name: 'Webstedets indhold' }).click();
  await expect(proposed.getByRole('heading', { level: 3 })).toContainText(copy.da.heading);
  await page.getByText('Se ændrede felter', { exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const screenshot = testInfo.outputPath('cms-preview.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach('Privat CMS-forhåndsvisning', { path: screenshot, contentType: 'image/png' });
  await page.getByRole('button', { name: 'Godkend revision' }).click();
  const dialog = page.getByRole('dialog', { name: 'Godkend denne revision?' });
  await expect(dialog).toContainText(draft.revision);
  await expect(dialog).toContainText(copy.da.heading);
  await expect(dialog).toContainText(copy.en.heading);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect((await cms.read()).approvedRevision).toBeNull();
  await page.getByRole('button', { name: 'Godkend revision' }).click();
  await dialog.getByRole('button', { name: 'Bekræft godkendelse' }).click();
  await expect(page.getByRole('status')).toContainText('Revisionen er godkendt');
  expect(await cms.read()).toMatchObject({ approvedRevision: draft.revision, publishedRevision: null });
  await page.getByRole('button', { name: 'Udgiv revision' }).click();
  const publication = page.getByRole('dialog', { name: 'Udgiv denne revision?' });
  await expect(publication).toContainText(draft.revision);
  await expect(publication).toContainText(copy.da.heading);
  expect((await cms.read()).publishedRevision).toBeNull();
  cms.loseNextPublicationReceipt();
  const confirm = publication.getByRole('button', { name: 'Bekræft udgivelse' });
  await confirm.click();
  await expect(publication.getByRole('alert')).toContainText('Prøv igen');
  await confirm.click();
  await expect(page.getByRole('status')).toContainText('Revisionen er udgivet.');
  expect(cms.publishRequests).toHaveLength(2);
  expect(cms.publishRequests[0]).toEqual(cms.publishRequests[1]);
  const final = await cms.read();
  expect(final.publishedRevision).toBe(draft.revision);
  expect(final.audit.filter(item => item.action === 'publish')).toHaveLength(1);
  await expect(current.getByRole('heading', { level: 3 })).toContainText(copy.da.heading);
  await expect(page.getByRole('button', { name: 'Udgiv revision' })).toBeHidden();
});

test('marks the missing language before switching the CMS preview', async ({ page, cms }) => {
  await cms.draft({ da: { ...original.da, heading: 'Ny dansk topsektion' } });
  cms.signInAsPublisher();
  await page.goto(browserOrigin + path);
  const danish = page.getByRole('button', { name: 'Dansk' });
  const english = page.getByRole('button', { name: 'English' });
  await expect(danish).toHaveAccessibleDescription('1 ændring');
  await expect(english).toHaveAccessibleDescription('Oversættelse mangler i revisionen');
  await expect(english.locator('[data-locale-state]')).toBeVisible();
  await english.click();
  await expect(page.getByText('Revisionen mangler engelsk tekst.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Godkend revision' })).toBeHidden();
  expect(await cms.read()).toMatchObject({ approvedRevision: null, publishedRevision: null });
});

test('requires a new review after a concurrent change and preserves the newer draft', async ({ page, cms }) => {
  const draft = await cms.draft(withHeading('Første kladde'));
  cms.signInAsPublisher();
  await page.goto(browserOrigin + path);
  await page.getByRole('button', { name: 'Godkend revision' }).click();
  await page.getByRole('button', { name: 'Bekræft godkendelse' }).click();
  await page.getByRole('button', { name: 'Udgiv revision' }).click();
  const version = (await cms.read()).version;
  const newer = await cms.draft(withHeading('Nyere kladde'), version);
  await page.getByRole('button', { name: 'Bekræft udgivelse' }).click();
  await expect(page.getByRole('alert').filter({ visible: true })).toContainText('Indholdet har ændret sig');
  expect((await cms.read()).publishedRevision).toBeNull();
  await page.getByRole('button', { name: 'Hent seneste' }).click();
  const revision = page.getByRole('combobox', { name: 'Revision', exact: true });
  await expect(revision).toBeVisible();
  await revision.selectOption(newer.revision);
  await expect(page.getByRole('article', { name: 'Forhåndsvisning' })).toContainText('Nyere kladde');
  await expect(page.getByRole('button', { name: 'Godkend revision' })).toBeVisible();
  await revision.selectOption(draft.revision);
  await expect(page.getByRole('article', { name: 'Forhåndsvisning' })).toContainText('Første kladde');
  await expect(page.getByText('En nyere kladde er gemt. Vælg seneste kladde for at godkende eller udgive.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Udgiv revision' })).toBeHidden();
  expect((await cms.read()).publishedRevision).toBeNull();
  await revision.selectOption(newer.revision);
  await page.getByRole('button', { name: 'Godkend revision' }).click();
  await page.getByRole('button', { name: 'Bekræft godkendelse' }).click();
  await expect(page.getByRole('status')).toContainText('Revisionen er godkendt');
  await page.getByRole('button', { name: 'Udgiv revision' }).click();
  await expect(page.getByRole('dialog', { name: 'Udgiv denne revision?' })).toContainText('Nyere kladde');
  await page.getByRole('button', { name: 'Bekræft udgivelse' }).click();
  await expect(page.getByRole('status')).toContainText('Revisionen er udgivet.');
  await expect(page.getByRole('article', { name: 'Nuværende' })).toContainText('Nyere kladde');
  expect(await cms.read()).toMatchObject({ publishedRevision: newer.revision, draft: { info: { id: newer.revision } } });
});

test.describe('editor on the backoffice list', () => {
  test.use({ editorInBackoffice: true });

  test('CMS page replaces the homepage picture with its descriptions in one draft', async ({ page, cms }) => {
    await page.goto(browserOrigin + '/backoffice/?page=home&section=hero');
    const picture = page.getByRole('group', { name: '4 Picture' });
    if (test.info().project.name === 'desktop') {
      // The picture's number focuses its choose button, not a hidden description field.
      await page.getByRole('button', { name: /^Go to text 4[: ]/ }).click();
      await expect(picture.getByRole('button', { name: 'Choose a new picture' })).toBeFocused();
    }
    await expect(picture).toContainText('The picture on the website now.');
    const file = fileURLToPath(new URL('../../assets/hero/editorial/home-compact.cc7ae4466ecd.webp', import.meta.url));
    await picture.locator('input[type="file"]').setInputFiles(file);
    await expect(picture).toContainText('New picture chosen: home-compact.cc7ae4466ecd.webp. Save the draft to keep it.');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('#cms-form-error')).toHaveText('Describe the new picture in Danish and English.');
    await picture.getByLabel('Describe the picture in Danish').fill('Trailer ved rampen');
    await picture.getByLabel('Describe the picture in English').fill('Trailer at the ramp');

    let releaseSave;
    const saving = new Promise(resolve => { releaseSave = resolve; });
    cms.beforeNextBrowserDraft(() => saving);
    const sent = page.waitForRequest('**/api/cms/v1/draft');
    try {
      await page.getByRole('button', { name: 'Save draft' }).click();
      await sent;
      await picture.getByLabel('Describe the picture in English').fill('Trailer near the ramp');
    } finally {
      releaseSave();
    }
    await expect(page.locator('#cms-status')).toHaveText('Draft saved. Newer changes are still unsaved.');
    expect((await cms.read()).draft.media.image.alt).toEqual({ da: 'Trailer ved rampen', en: 'Trailer at the ramp' });
    await expect(picture.getByLabel('Describe the picture in English')).toHaveValue('Trailer near the ramp');
    await expect(picture.locator('.cms-field-state')).toHaveText('Not saved');

    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('#cms-status')).toHaveText('Draft saved. Readers see the change after it is published.');
    const { draft, publishedRevision } = await cms.read();
    expect(draft.media.image.key).toMatch(/^home-hero\/image\//);
    expect(draft.media.image.alt).toEqual({ da: 'Trailer ved rampen', en: 'Trailer near the ramp' });
    expect(draft.content).toEqual(original);
    expect(publishedRevision).toBeNull();
    await expect(picture).toContainText('The saved draft has its own picture.');

    // The guide in Authy has its own button. The link to the saved draft is there again on the way back.
    const review = page.getByRole('link', { name: 'Review and publish' });
    await expect(review).toBeVisible();
    const pages = page.getByRole('navigation', { name: 'Pages' });
    await pages.getByRole('link', { name: 'Authy', exact: true }).click();
    await page.locator('[data-section-card="authy/roles"]').getByRole('link', { name: 'Roles' }).click();
    await expect(page.getByRole('heading', { name: 'Roles' })).toBeVisible();
    await expect(review).toBeHidden();
    await page.goBack();
    await page.goBack();
    await expect(review).toHaveAttribute('href', '/backoffice/cms/live/?entry=home-hero');
    await expect(review).toBeVisible();
  });
});

test.describe('The guide in Authy', () => {
  test.use({ editorInBackoffice: true });

  test('A picture and its text are saved and published in Authy from the CMS page', async ({ page, cms }) => {
    const document = { ...documentKey, entry: 'authy-roles' };
    const status = page.locator('#cms-status');
    const picture = page.getByRole('group', { name: '1 Picture' });
    const publish = page.getByRole('button', { name: 'Publish in Authy' });
    await page.goto(browserOrigin + '/backoffice/');
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Authy', exact: true }).click();
    await expect(page).toHaveURL(browserOrigin + '/backoffice/?page=authy');
    await expect(status).toHaveText('0 of 6 parts are published in Authy.');
    await expect(page.getByRole('button', { name: 'Beskriv en større ændring' })).toBeHidden();
    const card = page.locator('[data-section-card="authy/roles"]');
    await expect(card).toContainText('Not in Authy yet');
    await card.getByRole('link', { name: 'Roles' }).click();
    await expect(status).toHaveText('Choose a picture and save the draft. Then you can publish it in Authy.');
    await expect(page.getByRole('link', { name: 'See it in Authy' })).toHaveAttribute('href', 'https://authy.mrsoftware.dk/guide#roles');
    await expect(page.locator('#cms-shot-image')).toBeHidden();

    // The picture comes with a suggested description, so it can be saved at once.
    const file = fileURLToPath(new URL('../../assets/hero/editorial/home-compact.cc7ae4466ecd.webp', import.meta.url));
    await picture.locator('input[type="file"]').setInputFiles(file);
    await expect(picture).toContainText('New picture chosen');
    await expect(picture.getByLabel('Describe the picture in Danish')).toHaveValue(/^Sara har rollen Medarbejder/);
    await expect(page.locator('#cms-shot-image')).toHaveAttribute('src', /^\/api\/cms\/v1\/media\/authy-roles\/image\//);
    await expect(page.locator('#cms-shot-image')).toBeVisible();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(status).toHaveText('The draft is saved. People in Authy see it after you publish it.');
    await expect(publish).toBeHidden();
    const saved = await cms.read(document);
    expect(saved.draft.content.da.heading).toBe('Roller');
    expect(saved.publishedRevision).toBeNull();

    // A publisher confirms what people will see. Cancel changes nothing.
    cms.signInAsPublisher();
    await page.reload();
    await publish.click();
    const dialog = page.getByRole('dialog', { name: 'Publish this part in Authy?' });
    await expect(dialog.locator('img')).toHaveJSProperty('complete', true);
    await expect(dialog).toContainText('Hver person har én rolle i organisationen.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect((await cms.read(document)).publishedRevision).toBeNull();

    // The answer is lost after the change was made. The page shows what the CMS has.
    cms.loseNextPublicationReceipt();
    await publish.click();
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#cms-error')).toBeVisible();
    await expect(status).toHaveText('People in Authy see this now.');
    await expect(publish).toBeHidden();
    expect((await cms.read(document)).publishedRevision).toBe(saved.draft.info.id);
    await page.getByRole('link', { name: '← All parts of the Authy guide' }).click();
    await expect(status).toHaveText('1 of 6 parts are published in Authy.');
    await expect(card).toContainText('Published in Authy');
    await expect(page.getByText('Changed', { exact: true })).toHaveCount(0);
    await expect(card.locator('img')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('Pictures from Filey', () => {
  const document = { ...documentKey, entry: 'authy-roles' };
  const names = ['authy-2-roller-da.webp', 'authy-2-roller-en.webp', ...Array.from({ length: 5 }, (_, index) => `lager-${index + 1}.webp`)];
  test.use({ editorInBackoffice: true, filey: { names } });
  const open = async page => {
    await page.goto(browserOrigin + '/backoffice/?page=authy&section=roles');
    const field = page.getByRole('group', { name: '1 Picture' });
    return { field, log: field.getByRole('log'), wish: field.getByLabel('Which picture do you want?') };
  };
  const fits = page => page.evaluate(() => window.document.documentElement.scrollWidth - innerWidth);

  test('An editor asks for a picture in their own words and saves the one they choose', async ({ page, cms }) => {
    const { field, log, wish } = await open(page);
    await wish.fill('Jeg vil gerne have et nyt billede af roller');
    await wish.press('Enter');
    await expect(log).toContainText('I found 2 approved pictures for “roller”.');
    await expect(wish).toHaveValue('');
    const pictures = log.getByRole('listitem');
    await expect(pictures).toHaveCount(2);
    // The answer is in view above the bar with Save draft, so it can be used at once.
    const bar = (await page.getByRole('button', { name: 'Save draft' }).boundingBox()).y;
    await expect.poll(async () => { const box = await pictures.first().getByRole('button').boundingBox(); return box.y + box.height; }).toBeLessThan(bar);
    await expect(pictures.first()).toContainText(/1120 × 700 · \d+ KB · approved 14 Dec 2026/);
    for (const image of await pictures.locator('img').all()) await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    expect((await cms.read(document)).draft, 'asking saves nothing').toBeNull();

    await pictures.first().getByRole('button', { name: 'Use this picture: authy-2-roller-da.webp' }).click();
    await expect(log).toContainText('“authy-2-roller-da.webp” is chosen.');
    await expect(pictures.first().getByRole('button', { name: 'Chosen: authy-2-roller-da.webp' })).toHaveText('Chosen');
    await expect(pictures.first().getByRole('button')).toBeDisabled();
    await expect(field).toContainText('New picture chosen: authy-2-roller-da.webp. Save the draft to keep it.');
    await expect(field.getByLabel('Describe the picture in Danish')).toHaveValue(/^Sara har rollen Medarbejder/);
    await expect(page.locator('#cms-shot-image')).toHaveAttribute('src', /^\/api\/cms\/v1\/media\/authy-roles\/image\//);
    expect(await fits(page)).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('#cms-status')).toHaveText('The draft is saved. People in Authy see it after you publish it.');
    const saved = await cms.read(document);
    expect(saved.draft.media.image.alt.en).toMatch(/^Sara has the role Employee/);
    expect(saved.publishedRevision).toBeNull();
  });

  test('The chat says what it found, what went wrong and lets the person try again', async ({ page, cms }) => {
    const { log, wish } = await open(page);
    const ask = page.getByRole('button', { name: 'Find pictures' });
    const pictures = log.getByRole('listitem');

    cms.filey.offline = true;
    await wish.fill('lager');
    await ask.click();
    await expect(log).toContainText('Filey did not answer. Nothing was changed.');
    await expect(wish).toHaveValue('lager');
    cms.filey.offline = false;
    cms.filey.pictures[2].item.bytes = 12 * 1024 ** 2;
    cms.filey.pictures[3].item.preview = false;
    await ask.click();
    await expect(log).toContainText('I found 5 approved pictures for “lager”.');
    await expect(pictures).toHaveCount(4);
    await expect(pictures.first()).toContainText('Too large for the website.');
    await expect(pictures.first().getByRole('button')).toHaveCount(0);
    await expect(pictures.nth(1)).toContainText('No preview');
    await log.getByRole('button', { name: 'Show 1 more' }).click();
    await expect(pictures).toHaveCount(5);
    await expect(pictures.last().getByRole('button')).toBeFocused();

    // Nothing is called this, so the answer says so and shows what fits the part.
    // What the person writes while Filey answers stays in the field.
    let answer;
    const answered = new Promise(resolve => { answer = resolve; });
    cms.beforeNextBrowserPictures(() => answered);
    await wish.fill('a picture of a cat');
    await ask.click();
    await wish.fill('the next question');
    answer();
    await expect(log).toContainText('I found no approved picture for “cat”. These approved pictures fit this part.');
    await expect(pictures).toHaveCount(2);
    await expect(wish).toHaveValue('the next question');

    // A person withdrew the picture in Filey while it was shown here.
    const withdrawn = cms.filey.pictures.splice(0, 1);
    await pictures.first().getByRole('button').click();
    await expect(log).toContainText('This picture is no longer approved in Filey.');
    await expect(pictures.first().getByRole('button', { name: 'Use this picture: authy-2-roller-da.webp' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
    expect(withdrawn).toHaveLength(1);
    expect(await fits(page)).toBeLessThanOrEqual(0);
  });

  test('Without the connection the page says so and a picture can still be uploaded', async ({ page, cms }) => {
    expect(cms.filey.requests).toEqual([]);
    await page.route('**/api/backoffice/feature-flags', async route => {
      await route.fulfill({ json: { editorial: { backoffice: true, authoring: true, publishing: true, media: true, pictures: false, permissions: ['edit', 'read'] } } });
    });
    const { field, wish } = await open(page);
    await expect(field).toContainText('You can ask for approved pictures here when Filey is connected to the CMS.');
    await expect(field.getByRole('button', { name: 'Choose a new picture' })).toBeVisible();
    await expect(wish).toHaveCount(0);
  });
});
