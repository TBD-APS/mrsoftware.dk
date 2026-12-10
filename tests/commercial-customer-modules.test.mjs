import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { customerReaderSettings, customerWorkspace, readCustomerFeatures, requireNewsletterDelivery, CustomerModuleError } from '../commercial/server/customer-modules.mjs';
import { createApplication } from '../commercial/server/application.mjs';
import { checkedCustomerModules } from '../commercial/src/scripts/sales/customer-modules.mjs';
import { authyCustomerFixture, customerWorkspace as workspace, moduleMetadata } from './helpers/authy-customer.mjs';
import { commercialSettings, createCommercialHarness, ownerSubject, testSubject } from './helpers/commercial.mjs';
import { productionCommercial } from './helpers/production-commercial.mjs';

const base = '/api/backoffice/newsletter';
const delivery = { NEWSLETTER_SEND_ENABLED: 'true', NEWSLETTER_FROM_EMAIL: 'letters@example.test', NEWSLETTER_RESEND_API_KEY: 're_fixture' };
const draft = { subject: 'Synthetic newsletter', language: 'en', body: 'Explicitly approved test text.' };
const optIn = { email: 'reader@example.test', consentAt: '2020-11-09', consentReference: 'Synthetic consent 321', confirmed: true };
async function approved(app, options) {
  assert.equal((await app.call('POST', base + '/subscribers', optIn, options)).status, 201);
  const created = (await app.call('POST', base + '/campaigns', draft, options)).body.item;
  return (await app.call('POST', base + '/campaigns/' + created.id + '/approve', { revision: created.revision }, options)).body.item;
}
const sendPath = item => base + '/campaigns/' + item.id + '/send';
const confirm = item => ({ revision: item.revision, confirm: true });

test('original SDK verifies signed machine exchange, exact fixed customer and revision zero', async () => {
  const fixture = authyCustomerFixture(), current = await fixture.reader();
  assert.equal(current.availability.version, 0); assert.deepEqual(current.workspace, workspace);
  assert.equal(fixture.state.exchanges, 1); assert.equal(checkedCustomerModules(current, workspace).enabled, true);
  const catalogue = JSON.parse(await readFile(new URL('../authy.features.json', import.meta.url)));
  assert.equal(catalogue.applicationId, workspace.applicationId);
  assert.deepEqual(catalogue.features.map(f => [f.key, f.dependencies, f.customImplementation]), [['newsletter-delivery', [], false]]);
  fixture.state.enabled = false;
  await assert.rejects(requireNewsletterDelivery(fixture.settings, undefined, fixture.reader), error => error.status === 403 && error.code === 'feature_disabled');
  for (const field of ['unavailable', 'revoked', 'foreign', 'wrongConnection', 'badCatalogue']) {
    fixture.state[field] = true;
    await assert.rejects(fixture.reader(), error => error instanceof CustomerModuleError && error.status === 503 && !error.message.includes('synthetic-private'));
    fixture.state[field] = false;
  }
  for (const mutate of [v => v.workspace.organization = 'foreign', v => v.availability.scope.tenantId = 'foreign', v => v.managementUrl += '/foreign', v => v.availability.version = -1, v => v.availability.features[0].customImplementation = true]) {
    const value = structuredClone(moduleMetadata()); mutate(value); assert.throws(() => checkedCustomerModules(value, workspace));
  }
});

test('missing/partial/malformed readers never become local or human metadata identities', async () => {
  assert.equal(customerReaderSettings({}), null); assert.deepEqual(customerWorkspace({}), { applicationId: 'mrsoftware-website', organization: null, registeredClient: null });
  await assert.rejects(readCustomerFeatures({}), error => error.status === 503);
  const fixture = authyCustomerFixture();
  for (const env of [{ AUTHY_FEATURE_CLIENT_ID: workspace.registeredClient }, { ...fixture.settings, AUTHY_FEATURE_MACHINE_CLIENT_ID: 'mc_' + 'a'.repeat(62) }, { ...fixture.settings, AUTHY_FEATURE_PRIVATE_JWK: '{}' }]) assert.throws(() => customerReaderSettings(env), CustomerModuleError);
});

test('Authy sign-in and exact private host precede metadata; session remains independent of a feature reader outage', async () => {
  const fixture = authyCustomerFixture(); let identity;
  const app = createApplication({ verifyIdentity: async () => identity, customerFeatureReader: fixture.reader });
  const env = { ...commercialSettings, ...fixture.settings };
  const request = (host, path) => app.fetch(new Request('https://' + host + path), env);
  assert.equal((await request(env.DEMO_HOST, '/api/v1/features')).status, 404);
  assert.equal((await request(env.BACKOFFICE_HOST, '/api/v1/features')).status, 401); assert.equal(fixture.state.exchanges, 0);
  // A valid sign-in that is not on BACKOFFICE_PEOPLE, even one claiming an approved email.
  identity = { sub: testSubject(2), email: 'william@example.test' };
  assert.equal((await request(env.BACKOFFICE_HOST, '/api/v1/features')).status, 403); assert.equal(fixture.state.exchanges, 0);
  identity = { sub: ownerSubject };
  assert.equal((await request(env.BACKOFFICE_HOST, '/api/v1/features?organization=foreign')).status, 400);
  const current = await request(env.BACKOFFICE_HOST, '/api/v1/features'); assert.equal(current.status, 200);
  assert.equal(current.headers.get('cache-control'), 'private, no-store'); assert.deepEqual((await current.json()).workspace, workspace);
  fixture.state.unavailable = true;
  assert.equal((await request(env.BACKOFFICE_HOST, '/api/v1/features')).status, 503);
  assert.deepEqual(await (await request(env.BACKOFFICE_HOST, '/api/backoffice/session')).json(), { email: 'william@example.test', customerWorkspace: workspace });
});

test('actual delivery refuses off/outage before a claim and preserves drafts, approval, consent and public unsubscribe', async t => {
  const features = authyCustomerFixture(); let sends = 0;
  const app = await createCommercialHarness(t, { customerFeatureReader: features.reader, newsletterSender: async () => { sends++; return ['provider-fixture']; } });
  const options = { env: { ...delivery, ...features.settings } };
  const item = await approved(app, options); const reads = features.state.reads;
  assert.equal(reads, 0);
  features.state.enabled = false;
  assert.equal((await app.call('POST', sendPath(item), confirm(item), options)).status, 403);
  features.state.unavailable = true;
  assert.equal((await app.call('POST', sendPath(item), confirm(item), options)).status, 503);
  const workspaceResult = await app.call('GET', base, undefined, options);
  assert.equal(workspaceResult.body.campaigns[0].revision, item.revision); assert.equal(workspaceResult.body.campaigns[0].status, 'approved');
  assert.equal((await app.request('GET', base + '/campaigns/' + item.id + '/export', undefined, options)).status, 200);
  const row = await app.db.prepare('SELECT token FROM newsletter_subscribers').first();
  const url = 'https://' + app.env.DEMO_HOST + '/newsletter/unsubscribe/' + row.token;
  assert.equal((await app.app.fetch(new Request(url), app.env)).status, 200);
  assert.equal((await app.app.fetch(new Request(url, { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) }), app.env)).status, 200);
  assert.equal((await app.call('GET', base)).body.activeSubscribers, 0);
  assert.equal(sends, 0);
});

for (const outage of [false, true]) test('a pause after claim releases only a known unsent attempt: ' + (outage ? 'outage' : 'off'), async t => {
  const features = authyCustomerFixture(); let sends = 0;
  const app = await createCommercialHarness(t, { customerFeatureReader: features.reader, newsletterSender: async () => { sends++; return ['provider-fixture']; } });
  const options = { env: { ...delivery, ...features.settings } }, item = await approved(app, options);
  features.state.onRead = () => { if (features.state.reads === 2) { features.state.enabled = false; features.state.unavailable = outage; } };
  const denied = await app.call('POST', sendPath(item), confirm(item), options);
  assert.equal(denied.status, outage ? 503 : 403); assert.equal(sends, 0);
  assert.deepEqual(denied.body.unsent, { campaignId: item.id, revision: item.revision + 2, status: 'approved', providerStarted: false });
  const retained = (await app.call('GET', base)).body.campaigns[0];
  assert.equal(retained.status, 'approved'); assert.equal(retained.revision, item.revision + 2); assert.equal(retained.delivery, null);
  assert.deepEqual(retained.approval, item.approval);
  features.state.onRead = null; features.state.enabled = true; features.state.unavailable = false;
  assert.equal((await app.call('POST', sendPath(item), confirm(item), options)).status, 409);
  const accepted = await app.call('POST', sendPath(retained), confirm(retained), options);
  assert.equal(accepted.body.item.status, 'accepted'); assert.equal(sends, 1);
});

for (const uncertain of [false, true]) test('a pause during the provider call preserves the known receipt or uncertain hold: ' + uncertain, async t => {
  const features = authyCustomerFixture(); let sends = 0;
  const app = await createCommercialHarness(t, { customerFeatureReader: features.reader, newsletterSender: async () => { sends++; features.state.enabled = false; if (uncertain) throw Error('synthetic unknown transport'); return ['provider-fixture']; } });
  const options = { env: { ...delivery, ...features.settings } }, item = await approved(app, options);
  const result = await app.call('POST', sendPath(item), confirm(item), options);
  assert.equal(result.status, 200); assert.equal(result.body.item.status, uncertain ? 'uncertain' : 'accepted');
  if (!uncertain) assert.deepEqual(result.body.item.delivery.providerIds, ['provider-fixture']);
  assert.equal((await app.call('POST', sendPath(item), confirm(result.body.item), options)).status, 409);
  features.state.enabled = true;
  assert.equal((await app.call('POST', sendPath(item), confirm(result.body.item), options)).status, 409); assert.equal(sends, 1);
});

test('actual bundled Worker uses a signed Authy sign-in and the original machine SDK, never public metadata', async t => {
  const features = authyCustomerFixture(); features.state.enabled = false;
  const app = await productionCommercial(t, { bindings: features.settings, outbound: features.transport });
  assert.equal((await app.request('/api/v1/features')).status, 404);
  assert.equal((await app.request('/api/v1/features', { host: 'backoffice.mrsoftware.dk' })).status, 401);
  const jwt = await app.token();
  const result = await app.request('/api/v1/features', { host: 'backoffice.mrsoftware.dk', jwt });
  assert.equal(result.status, 200); const metadata = await result.json(); assert.equal(metadata.availability.version, 0); assert.equal(metadata.availability.features[0].enabled, false);
  assert.deepEqual(metadata.workspace, workspace); assert.equal(features.state.exchanges, 1);
  features.state.revoked = true;
  assert.equal((await app.request('/api/v1/features', { host: 'backoffice.mrsoftware.dk', jwt })).status, 503);
});

test('partial metadata configuration never blocks the core session or draft access', async t => {
  const app = await createCommercialHarness(t);
  for (const env of [{ AUTHY_FEATURE_CLIENT_ID: workspace.registeredClient }, { ...authyCustomerFixture().settings, AUTHY_FEATURE_PRIVATE_JWK: '{}' }]) {
    const options = { env, host: app.env.BACKOFFICE_HOST };
    const session = await app.call('GET', '/api/backoffice/session', undefined, options);
    assert.equal(session.status, 200);
    assert.deepEqual(session.body, { email: 'william@example.test', customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null } });
    assert.equal((await app.call('GET', base, undefined, options)).status, 200);
    assert.equal((await app.call('GET', '/api/backoffice/state', undefined, options)).status, 200);
    const metadata = await app.call('GET', '/api/v1/features', undefined, options);
    assert.equal(metadata.status, 503); assert.equal(metadata.body.code, 'authy_features_unavailable');
    assert.throws(() => customerReaderSettings(env), CustomerModuleError);
  }
});
