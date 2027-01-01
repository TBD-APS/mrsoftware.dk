import test from 'node:test';
import assert from 'node:assert/strict';
import { withPlatformCms } from '../cms/platform-cms.mjs';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import { applyWebsiteTranslation, translationWaitMs, websiteTranslationRequest } from '../commercial/src/scripts/platform-cms-translation.mjs';
import { catalogueVersion, context, fakeAuthy, fixtureOwner, otherInstallation, platformFixture, settings, target } from './helpers/platform-cms-fixture.mjs';

const origin = 'https://backoffice.mrsoftware.dk';
const env = { ...settings, BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', AUTHY_CLIENT_ID: '11111111-1111-4111-8111-111111111102' };
const signed = { Cookie: '__Host-mr-platform-cms=cms-fixture-token' };
const homepageTexts = homepageFields.map(field => 'Dansk tekst til ' + field.label);

function post(operation, body, extraHeaders = signed) {
  return new Request(origin + '/api/cms/platform/' + operation, {
    method: 'POST', body: JSON.stringify(body), headers: { Origin: origin, 'X-Requested-With': 'MRSoftware',
      'Content-Type': 'application/json', ...extraHeaders },
  });
}

function setup({ translate = () => assert.fail('Argos was asked'), permissions = ['read', 'edit'], sites = () => {} } = {}) {
  const peer = platformFixture();
  const calls = [];
  const fetcher = async (url, request) => {
    const operation = url.pathname.split('/').at(-1);
    if (operation === 'sites') {
      sites();
      calls.push({ operation });
      return Response.json({ sites: [{ target, domains: ['mrsoftware.dk'], catalogueVersion, permissions }] });
    }
    if (operation !== 'translate') return peer.fetcher(url, request);
    // The CMS reads translate strictly: from, to and texts, and nothing that names a page or a draft.
    const input = JSON.parse(request.body);
    calls.push({ operation, input });
    return translate(input, request);
  };
  return { handler: withPlatformCms(() => new Response('legacy'), { ownerSubject: fixtureOwner, authy: fakeAuthy, fetcher }), calls };
}

test('the website owner translates every filled-in Danish homepage text to English through the CMS', async () => {
  const { handler, calls } = setup({ translate: input =>
    Response.json({ from: input.from, to: input.to, translations: input.texts.map(text => 'EN ' + text) }) });
  const response = await handler(post('translate', { context, document: 'home-page', from: 'da', to: 'en', texts: homepageTexts }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await response.json(), { from: 'da', to: 'en', translations: homepageTexts.map(text => 'EN ' + text) });
  assert.deepEqual(calls.map(call => call.operation), ['sites', 'translate']);
  assert.deepEqual(calls[1].input, { from: 'da', to: 'en', texts: homepageTexts });
  // Without a document the editor's default page is used, like every other operation.
  assert.equal((await handler(post('translate', { context, from: 'da', to: 'en', texts: ['Hej'] }), env)).status, 200);
});

test('a full website batch of long texts fits the request body the origin reads', async () => {
  // 21 texts of 1,200 three-byte characters are about 74 KB, more than the 64 KB other operations get.
  const texts = homepageFields.map(() => '€'.repeat(1200));
  const { handler, calls } = setup({ translate: input => Response.json({ from: 'da', to: 'en', translations: input.texts }) });
  const response = await handler(post('translate', { context, from: 'da', to: 'en', texts }), env);
  assert.equal(response.status, 200);
  assert.equal(calls.find(call => call.operation === 'translate').input.texts.length, homepageFields.length);
  // Anything larger than the rules allow is still refused before it is read in full.
  const oversized = await handler(post('translate', { context, from: 'da', to: 'en', texts, padding: 'x'.repeat(300_000) }), env);
  assert.deepEqual([oversized.status, (await oversized.json()).error.code], [413, 'request_too_large']);
});

test('refuses other languages, too many texts, other pages, readers and stale tabs before Argos is asked', async () => {
  const { handler, calls } = setup();
  for (const body of [
    { from: 'en', to: 'da', texts: ['Hello'] }, { from: 'da', to: 'de', texts: ['Hej'] },
    { from: 'da', to: 'en', texts: [...homepageTexts, 'En for meget'] }, { from: 'da', to: 'en', texts: [] },
    { from: 'da', to: 'en', texts: ['  '] }, { from: 'da', to: 'en', texts: ['x'.repeat(1201)] },
    { from: 'da', to: 'en', texts: [42] }, { from: 'da', to: 'en' },
    // Only pages this editor may open: never The Room's page or a path.
    { document: 'page-room-home', from: 'da', to: 'en', texts: ['Hej'] },
    { document: '../home-page', from: 'da', to: 'en', texts: ['Hej'] },
  ]) assert.equal((await handler(post('translate', { context, ...body }), env)).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal((await handler(post('translate', { context: { ...context, installationId: otherInstallation },
    from: 'da', to: 'en', texts: ['Hej'] }), env)).status, 409);
  assert.equal((await handler(post('translate', { context, from: 'da', to: 'en', texts: ['Hej'] }, {}), env)).status, 401);
  const reader = setup({ permissions: ['read'] });
  const refused = await reader.handler(post('translate', { context, from: 'da', to: 'en', texts: ['Hej'] }), env);
  assert.deepEqual([refused.status, (await refused.json()).error.code], [403, 'forbidden']);
  assert.equal([...calls, ...reader.calls].some(call => call.operation === 'translate'), false);
});

test('passes the CMS translation errors on and refuses a website answer that does not fit the question', async () => {
  const body = { context, from: 'da', to: 'en', texts: ['Hej', 'Farvel'] };
  const answer = (status, payload) => setup({ translate: () => Response.json(payload, { status }) }).handler;
  for (const [status, code] of [[504, 'translation_timeout'], [503, 'translation_unavailable'], [404, 'unknown_operation']]) {
    const response = await answer(status, { error: { code } })(post('translate', body), env);
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: { code } });
  }
  const other = await answer(500, { error: { code: 'internal' } })(post('translate', body), env);
  assert.deepEqual([other.status, (await other.json()).error.code], [503, 'platform_unavailable']);
  for (const payload of [
    { from: 'da', to: 'en', translations: ['Hi'] }, { from: 'en', to: 'da', translations: ['Hej', 'Farvel'] },
    { from: 'da', to: 'en', translations: ['Hi', ''] }, { from: 'da', to: 'en', translations: ['Hi', 'x'.repeat(2401)] },
    { from: 'da', to: 'en', translations: ['Hi', null] }, { from: 'da', to: 'en' },
  ]) {
    const response = await answer(200, payload)(post('translate', body), env);
    assert.deepEqual([response.status, (await response.json()).error.code], [503, 'translation_unavailable']);
  }
});

test('one deadline covers sign-in, the site lookup and the website translation', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const body = { context, from: 'da', to: 'en', texts: ['Hej'] };
  // A site lookup that eats the whole budget leaves no time to ask Argos.
  const late = setup({ sites: () => { now += 94_500; } });
  const response = await late.handler(post('translate', body), env);
  assert.deepEqual([response.status, (await response.json()).error.code], [504, 'translation_timeout']);
  assert.equal(late.calls.some(call => call.operation === 'translate'), false);
  // A slow lookup shortens the wait for Argos; when that runs out, the editor hears translation_timeout.
  let signal;
  const slow = setup({ sites: () => { now += 7000; }, translate: (input, request) => {
    signal = request.signal;
    throw new DOMException('The operation timed out.', 'TimeoutError');
  } });
  const timedOut = await slow.handler(post('translate', body), env);
  assert.deepEqual([timedOut.status, (await timedOut.json()).error.code], [504, 'translation_timeout']);
  assert.ok(signal);
});

test('a website translation body that stalls past the deadline is a timeout, and a broken body is not', async t => {
  let expire;
  t.mock.method(AbortSignal, 'timeout', () => {
    const limit = new AbortController();
    expire = () => limit.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    return limit.signal;
  });
  const body = { context, from: 'da', to: 'en', texts: ['Hej'] };
  const answer = stalls => setup({ translate: (input, { signal }) => new Response(new ReadableStream({
    pull(stream) {
      if (stalls) expire();
      stream.error(stalls ? signal.reason : new TypeError('connection lost'));
    },
  }, { highWaterMark: 0 }), { headers: { 'Content-Type': 'application/json' } }) }).handler;
  const stalled = await answer(true)(post('translate', body), env);
  assert.deepEqual([stalled.status, (await stalled.json()).error.code], [504, 'translation_timeout']);
  const broken = await answer(false)(post('translate', body), env);
  assert.deepEqual([broken.status, (await broken.json()).error.code], [503, 'platform_unavailable']);
});

const rows = [
  { locale: 'da', id: 'cms_a', value: 'Overskrift' }, { locale: 'da', id: 'cms_b', value: '  ' },
  { locale: 'da', id: 'cms_c', value: 'Beskrivelse' }, { locale: 'en', id: 'cms_a', value: 'Old heading' },
  { locale: 'en', id: 'cms_b', value: 'Kept' }, { locale: 'en', id: 'cms_c', value: '' },
];

test('the editor asks only for the filled-in Danish fields, in field order', () => {
  assert.deepEqual(websiteTranslationRequest(rows), { ids: ['cms_a', 'cms_c'],
    body: { from: 'da', to: 'en', texts: ['Overskrift', 'Beskrivelse'] } });
  assert.deepEqual(websiteTranslationRequest(rows.filter(row => row.locale === 'en')).ids, []);
  assert.deepEqual(websiteTranslationRequest(undefined).ids, []);
  // The editor waits a little longer than Cloudflare's 100 seconds, so a request that never settles still ends.
  assert.equal(translationWaitMs, 105_000);
});

test('the editor uses an answer only while the Danish text is unchanged, and never a blank one', () => {
  const asked = websiteTranslationRequest(rows);
  const answer = { from: 'da', to: 'en', translations: ['Heading', 'Description'] };
  assert.deepEqual([...applyWebsiteTranslation(asked, rows, answer)], [['cms_a', 'Heading'], ['cms_c', 'Description']]);
  const changed = rows.map(row => row.locale === 'da' && row.id === 'cms_c' ? { ...row, value: 'Ny beskrivelse' } : row);
  assert.equal(applyWebsiteTranslation(asked, changed, answer), null);
  for (const wrong of [
    { ...answer, from: 'en' }, { ...answer, to: 'da' }, { ...answer, translations: ['Heading'] },
    { ...answer, translations: ['Heading', ' '] }, { ...answer, translations: ['Heading', 7] }, null,
  ]) assert.equal(applyWebsiteTranslation(asked, rows, wrong), null);
});
