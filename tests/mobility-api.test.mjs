import assert from 'node:assert/strict';
import test from 'node:test';
import { createMobilityApi } from '../mobility/api.mjs';

const request = (path, method = 'GET') => new Request('https://mrsoftware.dk/api/mobility/' + path, { method });

test('only public mobility reads and known airline identifiers reach a provider', async () => {
  const api = createMobilityApi({ fetcher: () => assert.fail('Unexpected provider request') });
  assert.equal(await api(new Request('https://dashboard.mrsoftware.dk/api/mobility/rail')), null);
  assert.equal((await api(request('rail', 'POST'))).status, 405);
  assert.equal((await api(request('flight/JJD00001234'))).status, 400);
  assert.equal((await api(request('ship/invalid'))).status, 400);
  assert.equal((await api(request('constructor'))).status, 404);
});

test('caches an unknown MMSI separately from upstream failures and shares AIS backoff', async () => {
  let requests = 0;
  const api = createMobilityApi({ fetcher: async url => {
    requests++;
    if (url.includes('/vessels/230123456')) return new Response(null, { status: 404 });
    if (url.includes('meri.digitraffic.fi')) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
    return Response.json([]);
  } });
  const missing = await api(request('ship/230123456'));
  assert.equal(missing.status, 200);
  assert.equal((await missing.json()).item, null);
  assert.equal((await api(request('ship/230123456'))).status, 200);
  assert.equal(requests, 1);
  assert.equal((await api(request('ship/230123455'))).status, 429);
  assert.equal((await api(request('ship'))).status, 429);
  assert.equal(requests, 2);
  assert.equal((await api(request('rail'))).status, 200);
});

test('shares concurrent and cached reads, then refreshes at the layer interval', async () => {
  let time = Date.now();
  let requests = 0;
  const api = createMobilityApi({ now: () => time, fetcher: async () => {
    requests++;
    return Response.json([]);
  } });
  const [a, b] = await Promise.all([api(request('rail')), api(request('rail'))]);
  assert.deepEqual(await a.json(), await b.json());
  time += 29_000;
  assert.equal((await api(request('rail'))).status, 200);
  assert.equal(requests, 1);
  time += 1000;
  assert.equal((await (await api(request('rail'))).json()).checkedAt, new Date(time).toISOString());
  assert.equal(requests, 2);
});

test('honours shared aircraft backoff while an unrelated layer stays available', async () => {
  let calls = 0;
  const api = createMobilityApi({ fetcher: async url => {
    calls++;
    if (url.includes('digitraffic.fi')) return Response.json([]);
    return new Response(null, { status: 429, headers: { 'Retry-After': '300' } });
  } });
  assert.equal((await api(request('air'))).status, 429);
  const search = await api(request('flight/SAS51B'));
  assert.equal(search.status, 429);
  assert.equal(search.headers.get('Retry-After'), '300');
  assert.equal(calls, 1);
  assert.equal((await api(request('rail'))).status, 200);
});

test('caps distinct lookup misses while retaining budget for the regular snapshot', async () => {
  let calls = 0;
  const api = createMobilityApi({ fetcher: async () => { calls++; return Response.json({ now: Date.now(), ac: [] }); } });
  for (let i = 1; i <= 200; i++) {
    const result = await api(request('flight/SAS' + i));
    assert.equal((await result.json()).item, null);
  }
  assert.equal((await api(request('flight/sas123'))).status, 200);
  assert.equal((await api(request('flight/SAS201'))).status, 429);
  assert.equal((await api(request('air'))).status, 200);
  assert.equal(calls, 201);
});

test('aircraft failures keep the aircraft error lifetime for snapshots and lookups alike', async () => {
  let time = Date.now();
  let calls = 0;
  const api = createMobilityApi({ now: () => time, fetcher: async url => {
    calls++;
    return url.includes('adsb.lol') ? new Response(null, { status: 503 }) : Promise.reject(new Error('down'));
  } });
  const air = await api(request('air'));
  assert.equal(air.status, 503);
  assert.equal(air.headers.get('Retry-After'), '300');
  const lookup = await api(request('flight/SAS51B'));
  assert.equal(lookup.status, 503);
  assert.equal(lookup.headers.get('Retry-After'), '300');
  const rail = await api(request('rail'));
  assert.equal(rail.status, 503);
  assert.equal(rail.headers.get('Retry-After'), '20');
  time += 21_000;
  await api(request('air'));
  await api(request('flight/SAS51B'));
  assert.equal(calls, 3);
});

test('caps distinct ship lookups per day while the vessel snapshot stays available', async () => {
  let lookups = 0;
  const api = createMobilityApi({ fetcher: async url => {
    if (url.includes('/vessels/')) { lookups++; return new Response(null, { status: 404 }); }
    return url.includes('/locations') ? Response.json({ type: 'FeatureCollection', features: [] }) : Response.json([]);
  } });
  for (let i = 0; i < 500; i++) {
    assert.equal((await api(request('ship/' + String(230000000 + i)))).status, 200);
  }
  const capped = await api(request('ship/230999999'));
  assert.equal(capped.status, 429);
  assert.ok(Number(capped.headers.get('Retry-After')) > 0);
  assert.equal((await api(request('ship/230000000'))).status, 200);
  assert.equal((await api(request('ship'))).status, 200);
  assert.equal(lookups, 500);
});
