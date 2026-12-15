import test from 'node:test';
import assert from 'node:assert/strict';

test('runnable preview is loopback-only, visibly synthetic and uses local CMS storage', async () => {
  const module = await import('../tools/preview-commercial.mjs').catch(() => ({}));
  assert.equal(typeof module.startCommercialPreview, 'function', 'A runnable local commercial preview is required');
  const site = await module.startCommercialPreview();
  try {
    assert.equal(site.address, '127.0.0.1');
    for (const pathname of ['/', '/pricing/', '/tradey/offers/offer-1048/']) {
      const response = await fetch(new URL(pathname, site.base));
      assert.equal(response.status, 200);
      assert.match(await response.text(), /Local preview · Synthetic examples/);
    }
    const response = await fetch(site.privateBase, { redirect: 'manual' });
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(new URL(response.headers.get('Location')).pathname, '/backoffice/');
    const flags = await (await fetch(new URL('/api/backoffice/feature-flags', site.privateBase))).json();
    assert.deepEqual(flags.editorial, { backoffice: true, authoring: true, publishing: false, media: false, pictures: false, permissions: ['edit', 'read'] });
    const website = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };
    const cms = await fetch(new URL('/api/cms/v1/read', site.privateBase), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
      body: JSON.stringify({ document: website }),
    });
    assert.equal(cms.status, 200);
    assert.equal((await cms.json()).version, null);
    assert.equal((await fetch(new URL('/api/backoffice/state', site.privateBase))).status, 404);
  } finally { await site.close(); }
});
