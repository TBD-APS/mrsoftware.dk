import { checkSnapshot, MAX_JSON } from '../dashboard/private-files.mjs';
import { identityToken } from './azure-identity.mjs';

// The reviewed snapshot lies in its own private container. It is never in the image, because this repository and its
// build artifacts are public. The app reads the one file with its own identity, which can change nothing.
const containerAddress = /^https:\/\/[a-z0-9]{3,24}\.blob\.core\.windows\.net\/[a-z0-9]+(?:-[a-z0-9]+)+$/;
const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

async function readText(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.byteLength) > MAX_JSON) throw new Error('The snapshot file is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parse(text) {
  // JSON.parse quotes the text it could not read, and this error ends in a log.
  try { return JSON.parse(text); } catch { throw new Error('The snapshot file is not JSON.'); }
}

export function createDashboardSnapshot({ container, clientId, identity = { endpoint: process.env.IDENTITY_ENDPOINT, header: process.env.IDENTITY_HEADER },
  fetcher = (...args) => globalThis.fetch(...args), now = Date.now, ttlMs = 60_000 } = {}) {
  if (!containerAddress.test(container ?? '')) throw new Error('Set the snapshot container\'s own HTTPS address, without a key.');
  if (!guid.test(clientId ?? '') || !identity?.endpoint || !identity.header) throw new Error('The snapshot needs the dashboard\'s own identity.');
  const token = identityToken(clientId, { ...identity, fetcher, now });
  let snapshot = null, etag, checked = -Infinity, flight;

  async function load() {
    const response = await fetcher(container + '/snapshot.json', {
      redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: 'Bearer ' + await token(), 'x-ms-version': '2023-11-03', ...(etag ? { 'If-None-Match': etag } : {}) },
    });
    if (response.status === 200) {
      snapshot = checkSnapshot(parse(await readText(response)));
      etag = response.headers.get('etag');
    } else {
      await response.body?.cancel();
      if (response.status === 404) [snapshot, etag] = [null, undefined];
      else if (response.status !== 304) throw new Error(`Storage answered ${response.status}.`);
    }
    checked = now();
  }

  /** The current snapshot, or null when none has been added. A failed read is an error and never shows an older one. */
  return async () => {
    if (now() - checked >= ttlMs) await (flight ??= load().finally(() => { flight = undefined; }));
    return snapshot;
  };
}
