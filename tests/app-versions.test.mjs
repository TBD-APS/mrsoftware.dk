import assert from 'node:assert/strict';
import test from 'node:test';
import { withAppVersions } from '../app-versions.mjs';

const checkedAt = '2026-12-04T07:00:00Z';
const version = { version: '1.2.3', publishedAt: '2026-12-03T11:00:00Z' };
const input = () => ({ schemaVersion: 1, checkedAt, apps: {
  website: { status: 'released', ...version, revision: 'private value' },
  guessy: { status: 'unavailable', ...version, link: 'private value' },
  greeny: { status: 'released', ...version },
  saassy: { status: 'unreleased' },
  'mr-saassy': { status: 'released', ...version },
  shippy: { status: 'unavailable' },
  'new-app': { status: 'released', ...version },
  boney: { status: 'released', ...version },
  'donor-trust-network': { status: 'unreleased' },
  workslip: { status: 'unreleased' },
} });
const request = (path = '/api/app-versions', init) => new Request('https://mrsoftware.dk' + path, init);
const handler = (fetchSnapshot, now = Date.parse(checkedAt)) => withAppVersions(() => new Response('next', { status: 404 }), { fetchSnapshot, now: () => now });

test('only the fixed public route publishes the website and sold products, without internal repositories or private fields', async () => {
  let fetchCount = 0;
  const handle = handler((url, options) => {
    fetchCount++;
    assert.equal(url, 'https://raw.githubusercontent.com/TBD-APS/mrsoftware.dk/app-version-snapshot/app-versions.json');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers, undefined);
    return Response.json(input());
  }, Date.parse(checkedAt) + 37 * 3_600_000);

  assert.equal((await handle(new Request('https://dashboard.mrsoftware.dk/api/app-versions'))).status, 404);
  assert.equal((await handle(request('/api/version'))).status, 404);
  assert.equal((await handle(request('/api/app-versions', { method: 'PUT' }))).status, 405);
  assert.equal(fetchCount, 0);

  const response = await handle(request('/api/app-versions?url=https://invalid.example/', { headers: { Authorization: 'sensitive' } }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    schemaVersion: 1, checkedAt: '2026-12-04T07:00:00.000Z', stale: true, apps: {
      website: { status: 'released', version: '1.2.3', publishedAt: '2026-12-03T11:00:00.000Z' },
      shippy: { status: 'unavailable' },
    },
  });
  const head = await handle(request('/api/app-versions', { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('unreachable, oversized, malformed and future snapshots never masquerade as confirmed releases', async () => {
  const invalidVersion = input();
  invalidVersion.apps.website.version = '1.2.3\n';
  const invalidRepo = input();
  invalidRepo.apps['TBD-APS/private-repo'] = { status: 'unreleased' };
  const incomplete = input();
  delete incomplete.apps.website;
  for (const fetchSnapshot of [
    () => new Response('secret upstream error', { status: 403 }),
    () => new Response(null, { status: 302, headers: { Location: 'https://invalid.example/' } }),
    () => new Response(' '.repeat(1_048_577)),
    () => new Response('not json'),
    () => Response.json(invalidVersion),
    () => Response.json(invalidRepo),
    () => Response.json(incomplete),
    () => Response.json({ ...input(), checkedAt: '2027-01-01T00:00:00Z' }),
  ]) {
    const response = await handler(fetchSnapshot)(request());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(await response.text(), '');
  }
});

test('release history keeps distinct valid versions and projects only plain-text public notes', async () => {
  const data = input();
  data.history = {
    website: [
      { version: '1.0.0', publishedAt: '2026-12-01T04:30:00Z' },
      { ...version, notes: { da: ['Ny udgivelsesside', 'https://invalid.example', '<script>', 'se TBD-APS/private', 'commit 897f921'], en: ['New release page'] }, commit: 'private value' },
      { version: '1.2.3', publishedAt: '2026-12-02T11:00:00Z' },
      { version: '1.2.4', publishedAt: '2026-12-05T11:00:00Z' },
      { version: '1.2.4-rc.1', publishedAt: version.publishedAt },
    ],
    'mr-saassy': [version],
    greeny: [version],
    guessy: [version],
    unrelated: [version],
  };
  const response = await handler(() => Response.json(data))(request());
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).history, {
    website: [
      { version: '1.2.3', publishedAt: '2026-12-03T11:00:00.000Z', notes: { da: ['Ny udgivelsesside'], en: ['New release page'] } },
      { version: '1.0.0', publishedAt: '2026-12-01T04:30:00.000Z', notes: { da: [], en: [] } },
    ],
  });
});
