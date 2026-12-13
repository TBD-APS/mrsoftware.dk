import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchShips, isMmsi, lookupShip, vesselName } from '../mobility/ships.mjs';

const mmsi = 230123456;
const id = String(mmsi);
const vessel = { mmsi, shipType: 60, name: 'FERRY TEST@@' };
const packet = (features = []) => Response.json({ type: 'FeatureCollection', features });
function point(time, properties = {}, coordinates = [22.1, 60.3]) {
  return {
    type: 'Feature', mmsi: properties.mmsi ?? mmsi, geometry: { type: 'Point', coordinates },
    properties: { mmsi, timestampExternal: time, timestamp: 12, sog: 9.5, cog: 170.2, ...properties },
  };
}

test('ship layer joins the last fresh received AIS fix to its civil vessel and shares bulk metadata reads', async () => {
  const now = Date.now();
  const other = mmsi + 1;
  const unknown = mmsi + 2;
  const calls = [];
  const fetcher = async (url, options) => {
    assert.ok(options.headers['Digitraffic-User']);
    const path = new URL(url).pathname;
    calls.push(path);
    if (path.endsWith('/vessels')) return Response.json([
      vessel, { mmsi: other, shipType: 36, name: ' ' }, { mmsi: unknown, shipType: 0 },
    ]);
    assert.equal(path, '/api/ais/v1/locations');
    assert.ok(Math.abs(Number(new URL(url).searchParams.get('from')) - (now - 15 * 60_000)) < 5_000);
    return packet([
      point(now - 3_000), point(now - 8_000, { sog: 3 }), point(now - 999_000),
      point(now - 2_000, { mmsi: other, sog: 102.3, cog: 360 }),
      point(now - 1_000, { mmsi: unknown }), point(now - 1_000, { mmsi: other + 10 }),
      point(now, { timestamp: 60 }), point(now, { timestamp: 61 }), point(now, { timestamp: 62 }), point(now, { timestamp: 63 }),
      point(now, {}, [181, 91]), point(now, {}, [0, 0]), point(now, {}, [null, 60]),
      point(now + 61_000), point(Math.trunc(now / 1_000)),
    ]);
  };
  const [first, second] = await Promise.all([fetchShips(fetcher), fetchShips(fetcher)]);
  assert.deepEqual(first, [
    { id, label: 'FERRY TEST', kind: 'ship', lat: 60.3, lon: 22.1, observedAt: new Date(now - 3_000).toISOString(), detail: 'AIS · 9.5 kn · 170.2°' },
    { id: String(other), label: String(other), kind: 'ship', lat: 60.3, lon: 22.1, observedAt: new Date(now - 2_000).toISOString(), detail: 'AIS' },
  ]);
  assert.deepEqual(second, first);
  assert.equal(calls.filter(path => path.endsWith('/vessels')).length, 1);
});

test('MMSI lookup preserves older last-known positions and checks the exact vessel identity', async () => {
  const old = Date.now() - 3 * 86400_000;
  const ship = await lookupShip(id, async url => {
    const request = new URL(url);
    if (request.pathname === '/api/ais/v1/vessels/' + id) return Response.json(vessel);
    assert.equal(request.pathname, '/api/ais/v1/locations');
    assert.equal(request.searchParams.get('mmsi'), id);
    assert.equal(request.searchParams.get('from'), '0');
    return packet([point(old), point(old + 100, { mmsi: mmsi + 1 }), point(Math.trunc(old / 1000))]);
  });
  assert.equal(ship.id, id);
  assert.equal(ship.observedAt, new Date(old).toISOString());
  for (const invalid of ['23012345', '2301234567', 'MMSI:' + id, id + '/abc', null, 230123456]) {
    assert.equal(isMmsi(invalid), false);
    assert.equal(await lookupShip(invalid, assert.fail), null);
  }
  assert.equal(isMmsi(id), true);
  for (const metadata of [{ ...vessel, shipType: 35 }, { ...vessel, mmsi: mmsi + 1 }, { mmsi, name: 'NO TYPE' }, { ...vessel, shipType: null }]) {
    assert.equal(await lookupShip(id, async url => {
      assert.ok(url.endsWith('/vessels/' + id));
      return Response.json(metadata);
    }), null);
  }
});

test('distinguishes missing metadata or positions from an unavailable or malformed AIS feed', async () => {
  const status = code => new Response(null, { status: code, headers: { 'Retry-After': '60' } });
  assert.equal(await lookupShip(id, async () => status(404)), null);
  assert.equal(await lookupShip(id, async url => url.includes('/vessels/') ? Response.json(vessel) : packet()), null);
  await assert.rejects(lookupShip(id, async url => url.includes('/vessels/') ? Response.json(vessel) : status(404)), /404/);
  await assert.rejects(lookupShip(id, async () => status(429)), error => error.status === 429 && error.retryAfter === '60');
  await assert.rejects(lookupShip(id, async () => Response.json([])), /Ugyldige/);
  await assert.rejects(lookupShip(id, async url => url.includes('/vessels/') ? Response.json(vessel) : Response.json({})), /Ugyldige/);
  let first = true;
  const recovering = async url => {
    if (url.includes('/locations')) return packet();
    if (first) { first = false; return status(503); }
    return Response.json([]);
  };
  await assert.rejects(fetchShips(recovering), /503/);
  assert.deepEqual(await fetchShips(recovering), []);
});

test('vessel names lose trailing AIS padding in linear time', () => {
  assert.equal(vesselName('FERRY TEST@@'), 'FERRY TEST');
  assert.equal(vesselName('A @@  '), 'A');
  assert.equal(vesselName('A@@ @@'), 'A@@');
  assert.equal(vesselName('@@@'), '');
  assert.equal(vesselName(null), '');
  const long = '@'.repeat(200_000) + 'x';
  const started = performance.now();
  assert.equal(vesselName(long), long);
  assert.ok(performance.now() - started < 200);
});
