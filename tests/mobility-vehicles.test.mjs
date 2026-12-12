import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAircraft, fetchTrains, lookupAircraft } from '../mobility/vehicles.mjs';

const json = value => async () => Response.json(value);
const aircraft = {
  flight: 'SAS51B  ', category: 'A3', type: 'adsb_icao', hex: '4a91f8',
  lat: 55.68, lon: 12.57, seen_pos: 2,
};

test('aircraft snapshot uses the position age and includes only observed airline flights around Denmark', async () => {
  const now = Date.now();
  const result = await fetchAircraft(json({ now, ac: [
    aircraft, { ...aircraft, flight: 'OYABC' }, { ...aircraft, flight: 'RCH123' },
    { ...aircraft, flight: 'BAW5', dbFlags: 1 }, { ...aircraft, flight: 'BAW7', dbFlags: 8 },
    { ...aircraft, flight: 'BAW6', lat: 40 }, { ...aircraft, flight: 'FIN41', seen_pos: 3600 },
    { ...aircraft, flight: 'FIN42', seen_pos: null }, { ...aircraft, flight: 'FIN43', lat: null },
    { ...aircraft, flight: 'KLM11', category: 'A1' }, { ...aircraft, flight: 'KLM12', type: 'other' },
  ] }));
  assert.deepEqual(result, [{
    id: 'SAS51B', label: 'SAS51B', kind: 'air', lat: 55.68, lon: 12.57,
    observedAt: new Date(now - 2000).toISOString(), detail: 'SAS · ADS-B',
  }]);
  for (const skew of [-3 * 60_000, 30_000]) {
    assert.deepEqual(await fetchAircraft(json({ now: now + skew, ac: [aircraft] })), []);
  }
});

test('callsign lookup matches a single public airline flight globally', async () => {
  const now = Date.now();
  const distant = { ...aircraft, lat: 40, lon: -74 };
  const result = await lookupAircraft(' sas51b ', async url => {
    assert.equal(url, 'https://api.adsb.lol/v2/callsign/SAS51B');
    return Response.json({ now, ac: [{ ...aircraft, flight: 'SAS5' }, distant] });
  });
  assert.equal(result.lat, 40);
  assert.equal(result.id, 'SAS51B');
  for (const invalid of ['SK123', 'SAS', 'RCH123', 'SAS/123', null, ['SAS51B']]) {
    assert.equal(await lookupAircraft(invalid, assert.fail), null);
  }
  assert.equal(await lookupAircraft('SAS51B', json({ now, ac: [distant, { ...distant, hex: 'abcdef' }] })), null);
  assert.equal(await lookupAircraft('SAS51B', json({ now, ac: [] })), null);
});

test('train IDs preserve departure date and only fresh Finnish GPS fixes survive', async () => {
  const now = Date.now();
  const timestamp = new Date(now - 5000).toISOString();
  const departureDate = new Date(now - 86_400_000).toISOString().slice(0, 10);
  const train = {
    trainNumber: 11, departureDate, timestamp, location: { type: 'Point', coordinates: [24.9, 60.2] },
    isGpsLocation: true, speed: 80,
  };
  const rows = [
    train, { ...train, timestamp: new Date(now - 6000).toISOString(), speed: 75 },
    { ...train, trainNumber: 12, isGpsLocation: false },
    { ...train, trainNumber: 13, timestamp: new Date(now - 6 * 60_000).toISOString() },
    { ...train, trainNumber: 14, timestamp: new Date(now + 60_000).toISOString() },
    { ...train, trainNumber: 15, location: { type: 'Point', coordinates: [60.2, 24.9] } },
    { ...train, trainNumber: 16, departureDate: '2026-02-31' }, { ...train, trainNumber: -4 },
    { ...train, trainNumber: 17, location: { type: 'Point', coordinates: [null, 60.2] } },
  ];
  const result = await fetchTrains(async (url, options) => {
    assert.equal(url, 'https://rata.digitraffic.fi/api/v1/train-locations/latest/');
    assert.ok(options.headers['Digitraffic-User']);
    return Response.json(rows);
  });
  assert.deepEqual(result, [{
    id: `FI:${departureDate}:11`, label: 'Tog 11', kind: 'rail', lat: 60.2, lon: 24.9,
    observedAt: timestamp, detail: 'Finland · GPS · 80 km/t',
  }]);
});

test('upstream failures stay distinct from successful empty observations', async () => {
  for (const adapter of [fetchAircraft, fetchTrains]) {
    await assert.rejects(adapter(async () => new Response(null, {
      status: 429, headers: { 'Retry-After': '300' },
    })), error => error.status === 429 && error.retryAfter === '300');
    await assert.rejects(adapter(json({})), /Ugyldige/);
  }
});

test('aircraft accept a Unix-seconds provider time and compare hex codes without case', async () => {
  const now = Date.now();
  const seconds = await fetchAircraft(json({ now: now / 1000, ac: [aircraft] }));
  assert.equal(seconds.length, 1);
  assert.equal(seconds[0].observedAt, new Date(now - 2000).toISOString());
  const mixed = await lookupAircraft('SAS51B', json({ now, ac: [aircraft, { ...aircraft, hex: '4A91F8', seen_pos: 1 }] }));
  assert.equal(mixed?.id, 'SAS51B');
});
