const SNAPSHOT_URL = 'https://raw.githubusercontent.com/TBD-APS/mrsoftware.dk/app-version-snapshot/app-versions.json';
const REPOSITORY_ID = /^[a-z0-9_.-]{1,100}$/;
// Only the website and the products sold on it are public. Every other
// repository, internal or built for a customer, stays off the status page.
const PUBLIC_APPS = new Set(['website', 'roady', 'shippy', 'tradey', 'producey']);
const VERSION = /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
const MAX_BYTES = 1_048_576;
const PRIVATE_TEXT = /https?:|www\.|[\w.-]+\/[\w.-]+|\b[\da-f]{7,40}\b|[<>\x00-\x1f\x7f]/i;

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  const normalized = date.toISOString();
  return value === normalized || value === normalized.replace('.000Z', 'Z') ? normalized : null;
}

function releaseIdentity(row, checkedAt) {
  const publishedAt = timestamp(row?.publishedAt);
  if (typeof row?.version !== 'string' || VERSION.exec(row.version)?.[0] !== row.version || !publishedAt || publishedAt > checkedAt) {
    return null;
  }
  return { version: row.version, publishedAt };
}

function publicHistory(history, ids, checkedAt) {
  return Object.fromEntries(ids.flatMap(id => {
    if (!Array.isArray(history[id])) return [];
    const releases = new Map();
    for (const row of history[id]) {
      const release = releaseIdentity(row, checkedAt);
      if (!release || releases.get(release.version)?.publishedAt >= release.publishedAt) continue;
      const notes = Object.fromEntries(['da', 'en'].map(language => {
        const lines = row.notes?.[language];
        const safe = Array.isArray(lines) ? lines.filter(line =>
          typeof line === 'string' && line.trim() === line && line.length > 0 && line.length <= 240 && !PRIVATE_TEXT.test(line)) : [];
        return [language, safe.slice(0, 6)];
      }));
      releases.set(release.version, { ...release, notes });
    }
    return [[id, [...releases.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))]];
  }));
}

function publicSnapshot(payload, now) {
  const checkedAt = timestamp(payload?.checkedAt);
  if (payload?.schemaVersion !== 1 || !checkedAt || Date.parse(checkedAt) > now + 5 * 60_000) throw Error('Invalid snapshot date');
  if (!payload.apps || typeof payload.apps !== 'object' || Array.isArray(payload.apps) || !Object.hasOwn(payload.apps, 'website')) {
    throw Error('Invalid repository inventory');
  }
  const entries = Object.entries(payload.apps);
  if (entries.length > 250) throw Error('Too many repositories');
  for (const [id] of entries) {
    if (REPOSITORY_ID.exec(id)?.[0] !== id || id === '.' || id === '..') throw Error('Invalid repository identifier');
  }
  const apps = Object.fromEntries(entries.filter(([id]) => PUBLIC_APPS.has(id)).map(([id, row]) => {
    if (!row || !['released', 'unreleased', 'unavailable'].includes(row.status)) throw Error('Invalid app status');
    if (row.status === 'released' || (row.status === 'unavailable' && (row.version != null || row.publishedAt != null))) {
      const release = releaseIdentity(row, checkedAt);
      if (!release) throw Error('Invalid release identity');
      return [id, { status: row.status, ...release }];
    }
    return [id, { status: row.status }];
  }));
  const snapshot = { schemaVersion: 1, checkedAt, stale: now - Date.parse(checkedAt) > 36 * 3_600_000, apps };
  if (payload.history && typeof payload.history === 'object' && !Array.isArray(payload.history)) {
    snapshot.history = publicHistory(payload.history, Object.keys(apps), checkedAt);
  }
  return snapshot;
}

async function readSnapshot(response) {
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > MAX_BYTES) throw Error('Snapshot unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let json = '';
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      length += chunk.value.byteLength;
      if (length > MAX_BYTES) throw Error('Snapshot exceeds size limit');
      json += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function withAppVersions(next, { fetchSnapshot = fetch, now = Date.now } = {}) {
  return async (request, env, context) => {
    const url = new URL(request.url);
    if (url.hostname !== 'mrsoftware.dk' || url.pathname !== '/api/app-versions') return next(request, env, context);
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' };
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    try {
      // Workers accepts manual redirects. The status check in readSnapshot rejects them.
      const response = await fetchSnapshot(SNAPSHOT_URL, { redirect: 'manual', signal: AbortSignal.timeout(6000) });
      const snapshot = publicSnapshot(await readSnapshot(response), now());
      return new Response(request.method === 'HEAD' ? null : JSON.stringify(snapshot), { headers: { ...headers, 'Cache-Control': 'public, max-age=120' } });
    } catch {
      return new Response(null, { status: 503, headers });
    }
  };
}
