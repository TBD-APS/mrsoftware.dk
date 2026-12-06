import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const publicDirectory = '/assets/hero/editorial/';
const sourceDirectory = new URL('..' + publicDirectory, import.meta.url);
const fingerprintedImage = /^[a-z-]+\.[a-f0-9]{12}\.webp$/;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const retryDelays = [300, 1000];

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

    for (let attempt = 0; ; attempt++) {
      const response = await request(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000) });
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      const directives = (response.headers.get('cache-control') ?? '').toLowerCase().split(',').map(directive => directive.trim());
      const cacheStatus = response.headers.get('cf-cache-status');
      if (response.status !== 200 || contentType !== 'image/webp' || Number(response.headers.get('content-length')) !== original.length ||
          !directives.includes('public') || !directives.includes('immutable') ||
          directives.some(directive => ['private', 'no-store', 'no-cache'].includes(directive)) || response.headers.has('set-cookie')) {
        await response.body?.cancel();
        throw Error(`Public hero image is unavailable or not cacheable: ${url} (HTTP ${response.status})`);
      }
      if (sha256(Buffer.from(await response.arrayBuffer())) !== expectedHash) {
        throw Error(`Public hero image does not match the release: ${url}`);
      }
      if (cacheStatus === 'HIT') {
        const colo = /-([A-Z0-9]{3})$/.exec(response.headers.get('cf-ray') ?? '')?.[1];
        if (!colo) throw Error(`The verified cache hit has no Cloudflare location: ${url}`);
        return { url, bytes: original.length, cacheStatus, colo, attempts: attempt + 1 };
      }
      if (attempt === retryDelays.length) {
        throw Error(`Cloudflare did not report a HIT for ${url} after ${attempt + 1} GETs (${cacheStatus ?? 'no cache status'})`);
      }
      await pause(retryDelays[attempt]);
    }
  }

  const warmed = [];
  for (let offset = 0; offset < names.length; offset += 4) {
    warmed.push(...await Promise.all(names.slice(offset, offset + 4).map(warm)));
  }
  return warmed;
}
