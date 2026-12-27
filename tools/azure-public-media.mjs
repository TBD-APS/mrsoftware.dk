import { createPublishedReader } from '@mr-software/content/published';
import { isMedia, mediaFiles, mediaFileType } from '../cms/site-media-slots.mjs';

// The pictures and films the owner has published in the CMS. The site reads them straight from their container with its
// own identity, which can read that container and nothing else, so it never waits for the CMS to start.
export const publicMediaPath = '/media/';
const containerAddress = /^https:\/\/[a-z0-9]{3,24}\.blob\.core\.windows\.net\/[a-z0-9]+(?:-[a-z0-9]+)+$/;
const storageVersion = '2023-11-03';
const listLimit = 256 * 1024;
// A player asks for a film from here to the end. It gets the film in parts, so one visitor never holds all of it.
const filmPart = 4 * 1024 * 1024;
const revision = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// Azure's own endpoint in the container app answers with a token for the site's identity. Nothing here is a secret of ours.
function identityToken(clientId, { endpoint, header, fetcher, now }) {
  let token, expires = 0, flight;
  const load = async () => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ resource: 'https://storage.azure.com/', 'api-version': '2019-08-01', client_id: clientId });
    const response = await fetcher(url, { headers: { 'X-IDENTITY-HEADER': header }, redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('The site identity did not get a storage token.');
    const body = await response.json();
    const until = Number(body.expires_on) * 1000;
    if (typeof body.access_token !== 'string' || !Number.isFinite(until)) throw new Error('The site identity got an unreadable token.');
    [token, expires] = [body.access_token, until];
  };
  return async () => {
    if (now() > expires - 5 * 60_000) await (flight ??= load().finally(() => { flight = undefined; }));
    return token;
  };
}

function published(body) {
  if (body?.schemaVersion !== 'site-media-v1' || !revision.test(body.revision ?? '') || typeof body.places !== 'object' || !body.places)
    throw new Error('Invalid list of published media.');
  // A place this version of the site does not know is left out. The rest is still shown.
  const places = Object.fromEntries(Object.entries(body.places).filter(([id, media]) => isMedia(id, media)));
  return { revision: body.revision, places, files: new Set(Object.values(places).flatMap(mediaFiles)) };
}

export function createPublicMedia({ container, clientId, identity = { endpoint: process.env.IDENTITY_ENDPOINT, header: process.env.IDENTITY_HEADER },
  fetcher = (...args) => globalThis.fetch(...args), now = Date.now, ttlMs = 10_000, maxStaleMs } = {}) {
  if (!containerAddress.test(container ?? '')) throw new Error('Set the media container\'s own HTTPS address, without a key.');
  if (!revision.test(clientId ?? '') || !identity?.endpoint || !identity.header) throw new Error('Published media needs the site\'s own identity.');
  const token = identityToken(clientId, { ...identity, fetcher, now });
  const get = async (name, { signal, range } = {}) => fetcher(container + '/' + name, {
    redirect: 'error', signal,
    headers: { Authorization: 'Bearer ' + await token(), 'x-ms-version': storageVersion, 'Accept-Encoding': 'identity', ...(range ? { Range: range } : {}) },
  });
  const read = createPublishedReader({
    ttlMs, ...(maxStaleMs === undefined ? {} : { maxStaleMs }), now, bundled: null,
    async fetchPublished({ signal }) {
      const response = await get('published.json', { signal });
      if (!response.ok) { await response.body?.cancel(); return { status: response.status }; }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        if ((size += chunk.byteLength) > listLimit) throw new Error('The list of published media is too long.');
        chunks.push(chunk);
      }
      return { status: 200, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
    },
    validate: published,
  });

  // A failed refresh must never extend permission to serve a withdrawn file.
  async function current() {
    const result = await read();
    return result.stale ? null : result.document;
  }

  return {
    /** What the owner has published, or null when there is nothing or it cannot be read. Then the site shows its own pictures. */
    async places() {
      const document = await current();
      return document && Object.keys(document.places).length ? document.places : null;
    },
    /** One published file. Serve only files referenced by at least one slot in the last successful refresh. */
    async file(name, { range, signal } = {}) {
      const document = await current();
      const type = mediaFileType(name);
      if (!type || !document?.files.has(name)) return new Response('Not found', { status: 404 });
      const [, from, to] = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(type === 'video/mp4' && range ? range : '') ?? [];
      const part = from === undefined ? undefined : `bytes=${from}-${Math.min(to ? Number(to) : Infinity, Number(from) + filmPart - 1)}`;
      // The time limit is for the answer to begin. A slow connection may take its time with the file itself.
      const slow = new AbortController(), timer = setTimeout(() => slow.abort(), 10_000);
      let response;
      try { response = await get('files/' + name, { range: part, signal: AbortSignal.any([slow.signal, ...(signal ? [signal] : [])]) }); }
      finally { clearTimeout(timer); }
      if (![200, 206].includes(response.status)) {
        await response.body?.cancel();
        const total = response.headers.get('content-range');
        return response.status === 416 ? new Response(null, { status: 416, headers: total ? { 'Content-Range': total } : {} })
          : new Response(response.status === 404 ? 'Not found' : 'Website unavailable', { status: response.status === 404 ? 404 : 503 });
      }
      const headers = new Headers({ 'Content-Type': type, 'Cache-Control': 'no-store', ...(type === 'video/mp4' ? { 'Accept-Ranges': 'bytes' } : {}) });
      for (const kept of ['content-length', 'content-range']) if (response.headers.has(kept)) headers.set(kept, response.headers.get(kept));
      return new Response(response.body, { status: response.status, headers });
    },
  };
}
