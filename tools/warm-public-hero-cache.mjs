import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const publicDirectory = '/assets/hero/editorial/';
const sourceDirectory = new URL('..' + publicDirectory, import.meta.url);
const fingerprintedImage = /^[a-z-]+\.[a-f0-9]{12}\.webp$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const retryDelays = [300, 1000];
// A file that is new in this release can answer 404 (or a 5xx) at the edge for
// a moment after traffic moves to the new version. Such a response is asked
// again a few times before the release stops; every other mismatch stops it at
// once.
const unavailableDelays = [1000, 2000, 4000, 8000];
const notLiveYet = status => status === 404 || status === 429 || status >= 500;

export async function warmPublicHeroCache(request = fetch, { directory = sourceDirectory, pause = delay } = {}) {
  const names = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && fingerprintedImage.test(entry.name))
    .map(entry => entry.name).sort();
  if (!names.length) throw Error('The release contains no public hero images to warm');

  async function warm(name) {
    const url = 'https://mrsoftware.dk' + publicDirectory + name;
    const original = await readFile(new URL(name, directory));
    const expectedHash = sha256(original);
    if (!expectedHash.startsWith(name.split('.')[1])) throw Error(`The public hero filename does not match the release image: ${name}`);

    for (let attempt = 0, unavailable = 0, requests = 0; ;) {
      const response = await request(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000) });
      requests++;
      if (notLiveYet(response.status) && unavailable < unavailableDelays.length) {
        await response.body?.cancel();
        await pause(unavailableDelays[unavailable++]);
        continue;
      }
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      const directives = (response.headers.get('cache-control') ?? '').toLowerCase().split(',').map(directive => directive.trim());
      const cacheStatus = response.headers.get('cf-cache-status');
      if (response.status !== 200 || contentType !== 'image/webp' || Number(response.headers.get('content-length')) !== original.length ||
          !directives.includes('public') || !directives.includes('immutable') ||
          directives.some(directive => ['private', 'no-store', 'no-cache'].includes(directive)) || response.headers.has('set-cookie')) {
        await response.body?.cancel();
        throw Error(`Public hero image is unavailable or not cacheable: ${url} (HTTP ${response.status} after ${requests} GETs)`);
      }
      if (sha256(Buffer.from(await response.arrayBuffer())) !== expectedHash) {
        throw Error(`Public hero image does not match the release: ${url}`);
      }
      if (cacheStatus === 'HIT') {
        const colo = /-([A-Z0-9]{3})$/.exec(response.headers.get('cf-ray') ?? '')?.[1];
        if (!colo) throw Error(`The verified cache hit has no Cloudflare location: ${url}`);
        return { url, bytes: original.length, cacheStatus, colo, attempts: requests };
      }
      if (attempt === retryDelays.length) {
        throw Error(`Cloudflare did not report a HIT for ${url} after ${requests} GETs (${cacheStatus ?? 'no cache status'})`);
      }
      await pause(retryDelays[attempt++]);
    }
  }

  const warmed = [];
  for (let offset = 0; offset < names.length; offset += 4) {
    warmed.push(...await Promise.all(names.slice(offset, offset + 4).map(warm)));
  }
  return warmed;
}
