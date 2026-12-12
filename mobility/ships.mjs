const base = 'https://meri.digitraffic.fi/api/ais/v1';
const minute = 60_000;
const snapshotAge = 15 * minute;
const metadataCache = new WeakMap();
const civilTypes = new Set([20, 30, 31, 32, 33, 34, 36, 37, 40, 50, 52, 53, 54, 58]);

export function isMmsi(id) {
  return typeof id === 'string' && /^\d{9}$/.test(id);
}

function civilVessel(metadata) {
  const type = metadata?.shipType;
  return civilTypes.has(type) || (Number.isInteger(type) && type >= 60 && type <= 89);
}

async function getJson(fetcher, path, optional = false) {
  const response = await fetcher(base + path, {
    headers: { Accept: 'application/json', 'Digitraffic-User': 'mrsoftware.dk mobility mission' },
    signal: AbortSignal.timeout(10_000),
  });
  if (optional && response.status === 404) return null;
  if (!response.ok) {
    const error = new Error(`AIS-datakilden svarede med HTTP ${response.status}.`);
    error.status = response.status;
    error.retryAfter = response.headers.get('Retry-After');
    throw error;
  }
  const data = await response.json();
  if (data === null) throw new Error('Ugyldige AIS-data.');
  return data;
}

async function bulkMetadata(fetcher) {
  const now = Date.now();
  const cached = metadataCache.get(fetcher);
  if (cached?.until > now) return cached.promise;
  const promise = getJson(fetcher, '/vessels').then(rows => {
    if (!Array.isArray(rows)) throw new Error('Ugyldige AIS-fartøjsdata.');
    return new Map(rows.filter(civilVessel).map(row => [String(row.mmsi), row]));
  });
  metadataCache.set(fetcher, { until: now + 10 * minute, promise });
  try { return await promise; }
  catch (error) {
    metadataCache.delete(fetcher);
    throw error;
  }
}

// AIS pads names with trailing @. Strip them in linear time; a regex such as
// /@+\s*$/ backtracks quadratically on a long run of @ that is not at the end.
export function vesselName(value) {
  if (typeof value !== 'string') return '';
  const text = value.trimEnd();
  let end = text.length;
  while (end > 0 && text[end - 1] === '@') end--;
  return text.slice(0, end).trim();
}

function positions(collection, vessels, earliest, now) {
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error('Ugyldige AIS-positioner.');
  }
  const latest = new Map();
  for (const feature of collection.features) {
    const p = feature?.properties;
    const id = String(feature?.mmsi);
    const vessel = vessels.get(id);
    if (!vessel || !isMmsi(id) || String(p?.mmsi) !== id) continue;
    if (feature.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) continue;
    const [lon, lat] = feature.geometry.coordinates;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180 || (lon === 0 && lat === 0)) continue;
    // AIS second 60 means no time stamp is available; 61–63 designate manual input,
    // dead reckoning or an inoperative fix.
    if (!Number.isInteger(p.timestamp) || p.timestamp < 0 || p.timestamp > 59) continue;
    const time = p.timestampExternal;
    if (!Number.isSafeInteger(time) || time < earliest || time > now + 5_000) continue;
    const observedAt = new Date(time).toISOString();
    if (latest.has(id) && latest.get(id).observedAt >= observedAt) continue;
    const detail = ['AIS'];
    if (Number.isFinite(p.sog) && p.sog >= 0 && p.sog < 102.3) detail.push(`${p.sog} kn`);
    if (Number.isFinite(p.cog) && p.cog >= 0 && p.cog < 360) detail.push(`${p.cog}°`);
    const name = vesselName(vessel.name);
    latest.set(id, { id, label: name || id, kind: 'ship', lat, lon, observedAt, detail: detail.join(' · ') });
  }
  return [...latest.values()];
}

export async function fetchShips(fetcher = fetch) {
  const now = Date.now();
  const [collection, vessels] = await Promise.all([
    getJson(fetcher, '/locations?from=' + (now - snapshotAge)), bulkMetadata(fetcher),
  ]);
  return positions(collection, vessels, now - snapshotAge, now);
}

export async function lookupShip(id, fetcher = fetch) {
  if (!isMmsi(id)) return null;
  const vessel = await getJson(fetcher, '/vessels/' + id, true);
  if (vessel === null) return null;
  if (typeof vessel !== 'object' || Array.isArray(vessel) || !isMmsi(String(vessel.mmsi))) {
    throw new Error('Ugyldige AIS-fartøjsdata.');
  }
  // A vessel without a ship type is not shown as civil, exactly as in the bulk snapshot.
  if (String(vessel.mmsi) !== id || !civilVessel(vessel)) return null;
  // The default 24-hour query omits vessels that left reception more than a day ago.
  const collection = await getJson(fetcher, '/locations?mmsi=' + id + '&from=0');
  // Unix seconds accidentally supplied as milliseconds would otherwise land in 1970.
  const earliest = Date.UTC(2000, 0, 1);
  return positions(collection, new Map([[id, vessel]]), earliest, Date.now())[0] ?? null;
}
