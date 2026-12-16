import test from 'node:test';
import assert from 'node:assert/strict';
import { publicWebsiteEntry } from '../website-entry.mjs';

test('retired Workslip product addresses redirect permanently to the plumbing customer story', () => {
  const story = 'https://mrsoftware.dk/stories/the-job/';
  const danishStory = 'https://mrsoftware.dk/da/stories/the-job/';
  for (const [path, location] of [
    ['/products/workslip', story], ['/da/products/workslip', danishStory], ['/demo/workslip', story], ['/da/demo/workslip', danishStory],
    ['/demos/workslip', story], ['/demos/workslip/install', story], ['/pricing/workslip', story], ['/features', danishStory],
  ]) {
    for (const host of ['mrsoftware.dk', 'www.mrsoftware.dk']) {
      for (const suffix of ['', '/']) {
        for (const method of ['GET', 'HEAD']) {
          const response = publicWebsiteEntry(new Request(`https://${host}${path}${suffix}?utm_source=partner`, { method }));
          assert.equal(response.status, 301, `${method} ${host}${path}${suffix}`);
          assert.equal(response.headers.get('Location'), location + '?utm_source=partner');
        }
      }
    }
  }
  for (const url of ['https://mrsoftware.dk/features/other/', 'https://dashboard.mrsoftware.dk/features/', 'https://dashboard.mrsoftware.dk/products/workslip/', 'https://mrsoftware.dk/stories/the-job/']) {
    assert.equal(publicWebsiteEntry(new Request(url)), null);
  }
  assert.equal(publicWebsiteEntry(new Request('https://mrsoftware.dk/products/workslip/', { method: 'POST' })), null);
});

test('company entry redirects keep only valid public product/package context and never run on dashboard hosts', async () => {
  const module = await import('../website-entry.mjs').catch(() => ({}));
  assert.equal(typeof module.publicCommercialEntry, 'function', 'Public company entry routing is required');
  const route = (pathname, host = 'mrsoftware.dk', method = 'GET') => module.publicCommercialEntry(new Request(`https://${host}${pathname}`, { method }));
  for (const [from, to] of [
    ['/demos/', '/'], ['/demos/tradey/', '/tradey/offers/offer-1048/'], ['/demos/shippy/', '/shippy/shipments/shp-2048/'],
    ['/demos/tradey/install/', '/tradey/install/'], ['/demos/shippy/install/', '/shippy/install/'],
    ['/pricing/', '/pricing/'], ['/pricing/tradey/', '/pricing/?product=tradey'],
    ['/pricing/?product=shippy&package=shippy-track&return=https://wrong.example.test', '/pricing/?product=shippy&package=shippy-track'],
    ['/pricing/?product=tradey&package=shippy-track', '/pricing/?product=tradey'], ['/pricing/?product=unknown&package=unknown', '/pricing/'],
    ['/pricing/?product=workslip&package=workslip-core', '/pricing/'],
  ]) assert.equal(route(from).headers.get('Location'), 'https://demos.mrsoftware.dk' + to);
  for (const host of ['dashboard.mrsoftware.dk', 'backoffice.mrsoftware.dk', 'unknown.example.test']) assert.equal(route('/pricing/', host), null);
  assert.equal(route('/_development/'), null);
  assert.equal(route('/pricing/', 'mrsoftware.dk', 'POST').status, 405);
  assert.equal(await route('/demos/', 'mrsoftware.dk', 'HEAD').text(), '');
});
