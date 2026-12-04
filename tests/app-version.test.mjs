import test from 'node:test';
import assert from 'node:assert/strict';
import { withAppVersion } from '../app-version.mjs';

const env = { APP_VERSION: '1.0.0', APP_REVISION: 'a'.repeat(40) };
const handler = withAppVersion(() => new Response('existing handler', { status: 401 }));
const request = (host = 'mrsoftware.dk', method = 'GET', path = '/api/version') => new Request(`https://${host}${path}`, { method });

test('public version endpoint serves the standard contract without sign-in or caching', async () => {
  const response = await handler(request(), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(await response.json(), { version: '1.0.0', revision: env.APP_REVISION });
  assert.equal(await (await handler(request('mrsoftware.dk', 'HEAD'), env)).text(), '');
});

test('private hosts and other paths retain their existing handler', async () => {
  for (const host of ['dashboard.mrsoftware.dk', 'demos.mrsoftware.dk', 'preview.workers.dev', 'www.mrsoftware.dk']) {
    const response = await handler(request(host), env);
    assert.equal(response.status, 401);
    assert.equal(await response.text(), 'existing handler');
  }
  assert.equal((await handler(request('mrsoftware.dk', 'GET', '/_development/data.js'), env)).status, 401);
});

test('writes and missing or malformed release identity never look like a released version', async () => {
  const response = await handler(request('mrsoftware.dk', 'POST'), env);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET, HEAD');
  for (const identity of [{}, { ...env, APP_VERSION: 'v1.0.0' }, { ...env, APP_VERSION: '1.0' }, { ...env, APP_VERSION: '1.0.0\n' }, { ...env, APP_REVISION: 'abcdef1' }, { ...env, APP_REVISION: env.APP_REVISION + '\n' }]) {
    assert.equal((await handler(request(), identity)).status, 503);
  }
});
