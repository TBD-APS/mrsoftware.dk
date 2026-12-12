import test from 'node:test';
import assert from 'node:assert/strict';
import { publicWebsiteEntry } from '../website-entry.mjs';

test('the legacy Danish Workslip features URL redirects permanently to its replacement', () => {
  for (const host of ['mrsoftware.dk', 'www.mrsoftware.dk']) {
    for (const path of ['/features', '/features/']) {
      for (const method of ['GET', 'HEAD']) {
        const response = publicWebsiteEntry(new Request(`https://${host}${path}?utm_source=partner`, { method }));
        assert.equal(response.status, 301);
        assert.equal(response.headers.get('Location'), 'https://mrsoftware.dk/da/products/workslip/?utm_source=partner');
      }
    }
  }
  for (const url of ['https://mrsoftware.dk/features/other/', 'https://dashboard.mrsoftware.dk/features/', 'https://mrsoftware.dk/da/products/workslip/']) {
    assert.equal(publicWebsiteEntry(new Request(url)), null);
  }
  assert.equal(publicWebsiteEntry(new Request('https://mrsoftware.dk/features/', { method: 'POST' })), null);
});

test('company entry redirects keep only valid public product/package context and never run on dashboard hosts', async () => {
  const module = await import('../website-entry.mjs').catch(() => ({}));
  assert.equal(typeof module.publicCommercialEntry, 'function', 'Public company entry routing is required');
  const route = (pathname, host = 'mrsoftware.dk', method = 'GET') => module.publicCommercialEntry(new Request(`https://${host}${pathname}`, { method }));
  for (const [from, to] of [
    ['/demos/', '/'], ['/demos/workslip/', '/workslip/jobs/ws-1042/'], ['/demos/tradey/', '/tradey/offers/offer-1048/'], ['/demos/shippy/', '/shippy/shipments/shp-2048/'],
    ['/demos/workslip/install/', '/workslip/install/'], ['/demos/tradey/install/', '/tradey/install/'], ['/demos/shippy/install/', '/shippy/install/'],
    ['/pricing/', '/pricing/'], ['/pricing/workslip/', '/pricing/?product=workslip'],
    ['/pricing/?product=workslip&package=workslip-core&return=https://wrong.example.test', '/pricing/?product=workslip&package=workslip-core'],
    ['/pricing/?product=tradey&package=workslip-core', '/pricing/?product=tradey'], ['/pricing/?product=unknown&package=unknown', '/pricing/'],
  ]) assert.equal(route(from).headers.get('Location'), 'https://demos.mrsoftware.dk' + to);
  for (const host of ['dashboard.mrsoftware.dk', 'backoffice.mrsoftware.dk', 'unknown.example.test']) assert.equal(route('/pricing/', host), null);
  assert.equal(route('/_development/'), null);
  assert.equal(route('/pricing/', 'mrsoftware.dk', 'POST').status, 405);
  assert.equal(await route('/demos/', 'mrsoftware.dk', 'HEAD').text(), '');
});
