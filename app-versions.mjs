const SNAPSHOT_URL = 'https://raw.githubusercontent.com/TBD-APS/mrsoftware.dk/app-version-snapshot/app-versions.json';
const APP_IDS = ['website', 'guessy', 'saassy', 'shippy'];
const VERSION = /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
const MAX_BYTES = 8192;

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return null;
  const normalized = date.toISOString();
  return value === normalized || value === normalized.replace('.000Z', 'Z') ? normalized : null;
}

function publicSnapshot(payload, now) {
  const checkedAt = timestamp(payload?.checkedAt);
  if (payload?.schemaVersion !== 1 || !checkedAt || Date.parse(checkedAt) > now + 5 * 60_000) throw Error('Invalid snapshot date');
  const apps = {};
  for (const id of APP_IDS) {
    const row = payload.apps?.[id];
    if (!row || !['released', 'unreleased', 'unavailable'].includes(row.status)) throw Error('Invalid app status');
    apps[id] = { status: row.status };
    if (row.status === 'released' || (row.status === 'unavailable' && (row.version != null || row.publishedAt != null))) {
      const publishedAt = timestamp(row.publishedAt);
      if (typeof row.version !== 'string' || VERSION.exec(row.version)?.[0] !== row.version || !publishedAt || publishedAt > checkedAt) {
        throw Error('Invalid release identity');
      }
      apps[id] = { status: row.status, version: row.version, publishedAt };
    }
  }
  return { schemaVersion: 1, checkedAt, stale: now - Date.parse(checkedAt) > 36 * 3_600_000, apps };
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
