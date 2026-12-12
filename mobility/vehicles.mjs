const aircraftApi = 'https://api.adsb.lol/v2';
const trainsUrl = 'https://rata.digitraffic.fi/api/v1/train-locations/latest/';
const minute = 60_000;

// ICAO operator codes for selected passenger airlines serving northern Europe.
const airlines = new Map([
  ['AFR', 'Air France'], ['BAW', 'British Airways'], ['DLH', 'Lufthansa'],
  ['EIN', 'Aer Lingus'], ['FIN', 'Finnair'], ['KLC', 'KLM Cityhopper'],
  ['KLM', 'KLM'], ['NAX', 'Norwegian'], ['NSZ', 'Norwegian Air Sweden'],
  ['RYR', 'Ryanair'], ['SAS', 'SAS'], ['SVS', 'SAS Link'], ['SZS', 'SAS Connect'],
]);

export function callsign(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim().toUpperCase();
  return /^[A-Z]{3}(?=[A-Z0-9]*\d)[A-Z0-9]{1,4}$/.test(id) && airlines.has(id.slice(0, 3)) ? id : null;
}

function inside(lat, lon, south, west, north, east) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= south && lat <= north && lon >= west && lon <= east;
}

function fresh(time, now, maxAge) {
  return Number.isFinite(time) && time >= now - maxAge && time <= now + 5_000;
}

async function getJson(fetcher, url, headers) {
  const response = await fetcher(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    const error = new Error(`Datakilden svarede med HTTP ${response.status}.`);
    error.status = response.status;
    error.retryAfter = response.headers.get('Retry-After');
    throw error;
  }
  return response.json();
}

async function aircraftPositions(fetcher, path, requestedId) {
  const data = await getJson(fetcher, aircraftApi + path, { Accept: 'application/json' });
  if (!Array.isArray(data?.ac) || !Number.isFinite(data.now)) throw new Error('Ugyldige flydata.');
  const now = Date.now();
  // ADS-B.lol answers in milliseconds; accept a Unix-seconds `now` too instead of treating it as stale.
  const providerNow = data.now < 1e12 ? data.now * 1000 : data.now;
  const positions = new Map();
  const ambiguous = new Set();
  for (const plane of data.ac) {
    const id = callsign(plane?.flight);
    if (!id || (requestedId && id !== requestedId)) continue;
    if (!['A3', 'A4', 'A5'].includes(plane.category) || (plane.dbFlags & 13)) continue;
    if (!['adsb_icao', 'mlat'].includes(plane.type) || !/^[0-9a-f]{6}$/i.test(plane.hex)) continue;
    if (!Number.isFinite(plane.seen_pos) || plane.seen_pos < 0) continue;
    const time = providerNow - plane.seen_pos * 1000;
    if (!fresh(providerNow, now, 2 * minute) || !fresh(time, now, 2 * minute)) continue;
    if (!inside(plane.lat, plane.lon, -90, -180, 90, 180)) continue;
    if (!requestedId && !inside(plane.lat, plane.lon, 54.45, 7.8, 57.9, 15.3)) continue;
    const previous = positions.get(id);
    const hex = plane.hex.toLowerCase();
    if (previous && previous.hex !== hex) ambiguous.add(id);
    if (previous && previous.time >= time) continue;
    const method = plane.type === 'mlat' ? 'MLAT' : 'ADS-B';
    const record = {
      id, label: id, kind: 'air', lat: plane.lat, lon: plane.lon,
      observedAt: new Date(time).toISOString(),
      detail: `${airlines.get(id.slice(0, 3))} · ${method}`,
    };
    positions.set(id, { hex, time, record });
  }
  for (const id of ambiguous) positions.delete(id);
  return Array.from(positions.values(), value => value.record);
}

export function fetchAircraft(fetcher = fetch) {
  return aircraftPositions(fetcher, '/lat/56.2/lon/10.7/dist/185', null);
}

export async function lookupAircraft(id, fetcher = fetch) {
  const normalized = callsign(id);
  if (!normalized) return null;
  const matches = await aircraftPositions(fetcher, '/callsign/' + normalized, normalized);
  return matches[0] ?? null;
}

export async function fetchTrains(fetcher = fetch) {
  const data = await getJson(fetcher, trainsUrl, {
    Accept: 'application/json', 'Digitraffic-User': 'mrsoftware.dk mobility mission',
  });
  if (!Array.isArray(data)) throw new Error('Ugyldige togdata.');
  const now = Date.now();
  const positions = new Map();
  for (const train of data) {
    if (train?.isGpsLocation !== true || train.location?.type !== 'Point') continue;
    if (!Array.isArray(train.location.coordinates)) continue;
    const [lon, lat] = train.location.coordinates;
    if (!inside(lat, lon, 59.7, 19, 70.2, 31.7)) continue;
    if (!Number.isSafeInteger(train.trainNumber) || train.trainNumber < 1) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(train.departureDate)) continue;
    const departure = new Date(train.departureDate);
    if (!Number.isFinite(departure.getTime()) || !departure.toISOString().startsWith(train.departureDate)) continue;
    const time = typeof train.timestamp === 'string' ? Date.parse(train.timestamp) : NaN;
    if (!fresh(time, now, 5 * minute)) continue;
    const id = `FI:${train.departureDate}:${train.trainNumber}`;
    const observedAt = new Date(time).toISOString();
    if (positions.has(id) && positions.get(id).observedAt >= observedAt) continue;
    const speed = Number.isFinite(train.speed) && train.speed >= 0 ? ` · ${Math.round(train.speed)} km/t` : '';
    positions.set(id, { id, label: `Tog ${train.trainNumber}`, kind: 'rail', lat, lon, observedAt, detail: `Finland · GPS${speed}` });
  }
  return Array.from(positions.values());
}
