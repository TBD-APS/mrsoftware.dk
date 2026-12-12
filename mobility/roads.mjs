const trafficBase = 'https://storage.googleapis.com/trafikkort-data/geojson/';
// In overlapping feeds, keep the first category published for an ID here.
const roadLayers = {
  'current-roadblocks.point': 'closure',
  'current-blocking-roadwork.point': 'works',
  'current-roadwork.point': 'works',
  'current-queue.point': 'queue',
  'current-other-traffic-announcements.point': 'other',
};
const countUrl = 'https://wfs-kbhkort.kk.dk/k101/ows?' + new URLSearchParams({
  service: 'WFS',
  version: '1.0.0',
  request: 'GetFeature',
  typeName: 'k101:trafiktaelling',
  outputFormat: 'json',
  SRSNAME: 'EPSG:4326',
});

async function fetchPoints(url, fetcher) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Trafikdatakilden svarede med HTTP ${response.status}.`);
  const collection = await response.json();
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error('Trafikdatakilden returnerede ugyldig GeoJSON.');
  }
  return collection.features.filter(feature => {
    if (feature?.geometry?.type !== 'Point' || !Array.isArray(feature.geometry.coordinates) || !feature.properties) return false;
    const [lon, lat] = feature.geometry.coordinates;
    return Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90;
  });
}

const markupTag = /<\/?(?:a|b|br|div|em|font|h[1-6]|i|li|ol|p|span|strong|sub|sup|u|ul)(?:\s+[a-z-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"']+))*\s*\/?>/gi;

function plainText(value) {
  if (typeof value !== 'string') return '';
  // Decode escaped angle brackets before stripping tags, so escaped markup such
  // as &lt;b&gt; cannot survive as literal HTML in a label or detail. Only
  // formatting tags the feed uses (with name="value" attributes) are removed,
  // so ordinary text such as "bredde < 3 m > 2 m" or "A<B og C>D" keeps its
  // words. Labels are rendered as text, never as HTML.
  return value.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(markupTag, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/\s+/gu, ' ').trim();
}

const localClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Copenhagen', dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
});

// Match the source's Danish wall-clock validity periods across summer and winter time.
function comparablePeriod(value) {
  const parts = /^(\d\d)-(\d\d)-(\d{4}) kl\. (\d\d:\d\d)$/.exec(value);
  return parts && `${parts[3]}-${parts[2]}-${parts[1]} ${parts[4]}`;
}

export async function fetchRoads(fetcher = fetch) {
  // One failing feed must not hide the layers that did load; only fail when none did.
  const settled = await Promise.allSettled(Object.entries(roadLayers).map(async ([layer, roadType]) => {
    const points = await fetchPoints(`${trafficBase}${layer}.json`, fetcher);
    return points.map(({ geometry, properties }) => ({ geometry, properties, roadType }));
  }));
  const collections = settled.filter(result => result.status === 'fulfilled').map(result => result.value);
  if (!collections.length) throw settled[0].reason;
  const now = localClock.format(Date.now());
  const roads = new Map();
  for (const { properties, geometry, roadType } of collections.flat()) {
    const { featureId, visible, suspended, future, overrunning } = properties;
    if (!featureId || visible === false || suspended || future) continue;
    const begin = comparablePeriod(properties.beginPeriod);
    const end = comparablePeriod(properties.endPeriod);
    if ((begin && begin > now) || (end && end < now && !overrunning)) continue;
    const id = `VD-${featureId}`;
    const label = plainText(properties.header) || plainText(properties.title);
    if (!label || roads.has(id)) continue;
    const [lon, lat] = geometry.coordinates;
    const updated = Date.parse(properties.lastModifiedString);
    const detail = [plainText(properties.description), plainText(properties.kommune)].filter(Boolean).join(' · ');
    roads.set(id, {
      id, label, kind: 'road', roadType, lat, lon, observedAt: Number.isFinite(updated) ? new Date(updated).toISOString() : null, detail,
    });
  }
  return [...roads.values()];
}

const number = new Intl.NumberFormat('da-DK');
const measures = [
  ['aadt_koretojer', 'motorkøretøjer/døgn'],
  ['aadt_cykler', 'cykler/døgn'],
  ['aadt_fod_7_19', 'fodgængere kl. 7–19'],
  ['aadt_fod_7_21', 'fodgængere kl. 7–21'],
  ['aadt_fod_7_24', 'fodgængere kl. 7–24'],
];

function countDate(value) {
  const parts = /^(\d{4})(\d\d)(\d\d)$/.exec(value);
  if (!parts) return null;
  const date = `${parts[1]}-${parts[2]}-${parts[3]}`;
  const parsed = Date.parse(date);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().startsWith(date) ? date : null;
}

export async function fetchCounts(fetcher = fetch) {
  const features = await fetchPoints(countUrl, fetcher);
  const counts = [];
  for (const { id, properties, geometry } of features) {
    const observedAt = countDate(properties.taelle_dato);
    const year = properties.aar || observedAt?.slice(0, 4);
    const label = plainText(properties.vejnavn);
    if (!id || !label || !/^\d{4}$/.test(year)) continue;
    const values = [];
    for (const [field, unit] of measures) {
      const value = properties[field];
      if (Number.isFinite(value) && value >= 0) values.push(`${number.format(value)} ${unit}`);
    }
    if (!values.length) continue;
    const [lon, lat] = geometry.coordinates;
    counts.push({
      id: `KK-${id}`, label, kind: 'count', lat, lon, observedAt,
      detail: [plainText(properties.beskrivelse), `Årsdøgntrafik ${year} · ${values.join(' · ')}`].filter(Boolean).join(' · '),
    });
  }
  return counts;
}
