import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { productionCommercial } from './helpers/production-commercial.mjs';

test('built production Worker sends signed-in visitors and retired sales links to CMS', async t => {
  const app = await productionCommercial(t);
  const jwt = await app.token();
  const denied = await app.request('/?view=customers', { host: 'backoffice.mrsoftware.dk' });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('cache-control'), 'private, no-store');
  const entry = await app.request('/?view=customers', { host: 'backoffice.mrsoftware.dk', jwt });
  assert.equal(entry.status, 307);
  assert.equal(entry.headers.get('location'), 'https://backoffice.mrsoftware.dk/backoffice/');
  assert.equal(entry.headers.get('cache-control'), 'private, no-store');
  const bookmark = await app.request('/backoffice/?view=customer&id=synthetic', { host: 'backoffice.mrsoftware.dk', jwt });
  assert.equal(bookmark.status, 307);
  assert.equal(bookmark.headers.get('location'), 'https://backoffice.mrsoftware.dk/backoffice/');
});

test('approved backoffice users see their CMS roles and the deployed Worker rejects legacy sales routes', async t => {
  const app = await productionCommercial(t, {
    allowedEmails: 'owner@example.test,staff@example.test',
    bindings: { CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: 'synthetic-owner' },
  });
  for (const [sub, email, permissions] of [['synthetic-owner', 'owner@example.test', ['edit', 'read']], ['synthetic-staff', 'Staff@Example.Test', []]]) {
    const jwt = await app.token({ sub, email });
    const request = (path, method = 'GET') => app.request(path, { host: 'backoffice.mrsoftware.dk', jwt, method });
    const session = await request('/api/backoffice/session');
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { email: email.toLowerCase(), customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null } });
    assert.equal(session.headers.get('cache-control'), 'private, no-store');
    const flags = await request('/api/backoffice/feature-flags');
    assert.equal(flags.status, 200);
    assert.equal(flags.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await flags.json(), { editorial: { backoffice: true, authoring: true, publishing: false, permissions } });
    assert.equal((await request('/api/backoffice/feature-flags', 'POST')).status, 405);
    for (const path of ['/pricing/', '/api/catalog', '/api/backoffice/state', '/api/backoffice/today', '/api/backoffice/leads.csv', '/api/backoffice/customers', '/api/backoffice/opportunities', '/api/backoffice/quotes', '/api/backoffice/voice/session']) {
      const retired = await request(path, path.endsWith('/session') || path.endsWith('/customers') ? 'POST' : 'GET');
      assert.equal(retired.status, 404, path);
      assert.equal(retired.headers.get('cache-control'), 'private, no-store');
    }
  }
  const outsider = await app.request('/api/backoffice/feature-flags', { host: 'backoffice.mrsoftware.dk', jwt: await app.token({ email: 'unknown@example.test' }) });
  assert.equal(outsider.status, 403);
  assert.equal(outsider.headers.get('cache-control'), 'private, no-store');
  assert.equal((await app.db.prepare('SELECT count(*) AS total FROM sales_customers').first()).total, 0);
});

test('production routing protects actual private HTML and private entry assets on every host', async t => {
  const app = await productionCommercial(t);
  const html = await readFile(new URL('../.commercial-dist/backoffice/index.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
  const policy = JSON.parse(await readFile(new URL('../.local/commercial-asset-policy.json', import.meta.url), 'utf8'));
  assert.ok(scripts.length > 0);
  const jwt = await app.token();
  for (const route of new Set(['/backoffice/', '/backoffice/index.html', '/backoffice/feature-flags/', '/api/backoffice/feature-flags', ...scripts, ...policy.protectedAssets])) {
    for (const host of ['demos.mrsoftware.dk', 'unknown.example.test']) assert.equal((await app.request(route, { host, jwt })).status, 404, `${host}${route}`);
    if (['/backoffice/cms/index.html', '/backoffice/cms/live/index.html'].includes(route)) continue;
    const denied = await app.request(route, { host: 'backoffice.mrsoftware.dk' });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('cache-control'), 'private, no-store');
    const response = await app.request(route, { host: 'backoffice.mrsoftware.dk', jwt });
    assert.ok([200, 307, 308].includes(response.status));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  for (const route of ['/backoffice/cms/', '/backoffice/cms', '/backoffice/cms/index.html', '/backoffice/cms/live/', '/backoffice/cms/live/index.html', '/backoffice/cms/live/frame']) {
    const disabled = await app.request(route, { host: 'backoffice.mrsoftware.dk', jwt });
    assert.equal(disabled.status, 404);
    assert.equal(disabled.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal((await app.request('/')).status, 200);
  assert.equal((await app.request('/pricing/')).status, 200);
  assert.equal((await app.request(scripts[0].replace('/_astro/', '/%5Fastro/'))).status, 404);
  for (const claims of [{ aud: 'dashboard-audience' }, { iss: 'https://other.cloudflareaccess.com' }, { exp: 1 }, { sub: '' }, { email: 'other@example.test' }]) {
    assert.equal((await app.request('/backoffice/', { host: 'backoffice.mrsoftware.dk', jwt: await app.token(claims) })).status, claims.email ? 403 : 401);
  }
});
