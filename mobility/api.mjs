import { fetchRoads, fetchCounts } from './roads.mjs';
import { fetchShips, isMmsi, lookupShip } from './ships.mjs';
import { callsign, fetchAircraft, fetchTrains, lookupAircraft } from './vehicles.mjs';

const second = 1000;
const day = 86400 * second;
const sources = {
  air: { read: fetchAircraft, ttl: 300 },
  rail: { read: fetchTrains, ttl: 30 },
  ship: { read: fetchShips, ttl: 60 },
  road: { read: fetchRoads, ttl: 60 },
  count: { read: fetchCounts, ttl: 86400 },
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function retrySeconds(value, now) {
  if (!value) return 30;
  const parsed = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / second);
  return Number.isFinite(parsed) ? Math.min(86400, Math.max(1, parsed)) : 30;
}

// A local instance shares requests between visitors. Keep the feed caches
// independent so a failure in one supplier cannot hide another supplier's data.
export function createMobilityApi({ fetcher = fetch, now = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();
  let aircraftDay = -1;
  let aircraftCount = 0;
  let lookupCount = 0;
  let shipLookupDay = -1;
  let shipLookupCount = 0;
  const retryAt = new Map();

  async function get(key, ttl, source, read) {
    const time = now();
    for (const [id, entry] of cache) if (entry.until <= time) cache.delete(id);
    if (cache.has(key)) return cache.get(key).result;
    if (pending.has(key)) return pending.get(key);
    const retryTime = retryAt.get(source);
    if (retryTime > time) {
      return { status: 429, body: { error: 'rate_limited' }, headers: { 'Retry-After': String(Math.ceil((retryTime - time) / second)) } };
    }

    if (source === 'air') {
      const currentDay = Math.floor(time / day);
      if (currentDay !== aircraftDay) {
        aircraftDay = currentDay;
        aircraftCount = 0;
        lookupCount = 0;
      }
      const lookup = key.startsWith('flight/');
      if (aircraftCount >= 500 || (lookup && lookupCount >= 200)) {
        const remaining = Math.ceil(((currentDay + 1) * day - time) / second);
        return { status: 429, body: { error: 'rate_limited' }, headers: { 'Retry-After': String(remaining) } };
      }
      aircraftCount++;
      if (lookup) lookupCount++;
    }
    // Each distinct MMSI is its own upstream request and cache entry, so lookups get a daily cap too.
    if (key.startsWith('ship/')) {
      const currentDay = Math.floor(time / day);
      if (currentDay !== shipLookupDay) {
        shipLookupDay = currentDay;
        shipLookupCount = 0;
      }
      if (shipLookupCount >= 500) {
        const remaining = Math.ceil(((currentDay + 1) * day - time) / second);
        return { status: 429, body: { error: 'rate_limited' }, headers: { 'Retry-After': String(remaining) } };
      }
      shipLookupCount++;
    }
    const work = (async () => {
      let result;
      let lifetime = ttl;
      try {
        const data = await read();
        result = { status: 200, body: { ...data, checkedAt: new Date(now()).toISOString() } };
      } catch (error) {
        const limited = error?.status === 429;
        lifetime = limited ? retrySeconds(error.retryAfter, now()) : (source === 'air' ? ttl : 20);
        if (limited) retryAt.set(source, Math.max(retryAt.get(source) ?? 0, now() + lifetime * second));
        result = {
          status: limited ? 429 : 503,
          body: { error: limited ? 'rate_limited' : 'source_unavailable' },
          headers: { 'Retry-After': String(lifetime) },
        };
      }
      cache.set(key, { result, until: now() + lifetime * second });
      return result;
    })();
    pending.set(key, work);
    try { return await work; }
    finally { pending.delete(key); }
  }

  return async function mobilityApi(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/mobility/') || url.hostname !== 'mrsoftware.dk') return null;
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' });
    const key = url.pathname.slice('/api/mobility/'.length);
    let result;
    if (Object.hasOwn(sources, key)) {
      const { read, ttl } = sources[key];
      result = await get(key, ttl, key, async () => ({ items: await read(fetcher) }));
    } else if (key.startsWith('ship/')) {
      const mmsi = key.slice(5);
      if (!isMmsi(mmsi)) return json({ error: 'invalid_mmsi' }, 400);
      result = await get(key, sources.ship.ttl, 'ship', async () => ({ item: await lookupShip(mmsi, fetcher) }));
    } else if (key.startsWith('flight/')) {
      const id = callsign(key.slice(7));
      if (!id) return json({ error: 'unsupported_callsign' }, 400);
      result = await get('flight/' + id, 300, 'air', async () => ({ item: await lookupAircraft(id, fetcher) }));
    } else {
      return json({ error: 'unknown_source' }, 404);
    }
    return json(result.body, result.status, result.headers);
  };
}

export const mobilityApi = createMobilityApi();

export function withMobility(handler) {
  return async (request, env, context) => await mobilityApi(request) ?? handler(request, env, context);
}
