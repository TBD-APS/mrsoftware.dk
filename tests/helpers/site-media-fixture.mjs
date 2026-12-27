import { createHash } from 'node:crypto';

// Fixture files for the pictures and films the owner puts in a place. A file is named by its content, as in the CMS.
const hash = text => createHash('sha256').update(text).digest('hex');
const nameOf = (label, extension = 'webp') => hash(label) + '.' + extension;
const file = (label, width = 1600, height = 900) => ({ file: nameOf(label), width, height });

export const picture = (label, { small = false, film = false } = {}) => ({
  picture: file(label), ...(small ? { small: file(label + '-small', 960, 540) } : {}),
  ...(film ? { film: nameOf(label + '-film', 'mp4') } : {}), alt: { da: label + ' på dansk', en: label + ' in English' },
});
export const publishedList = places => ({ schemaVersion: 'site-media-v1', revision: '77777777-7777-4777-8777-777777777701',
  publishedAt: '2026-12-27T10:00:00+00:00', places, previous: {} });

// The storage account and Azure's identity endpoint, as the public site calls them. Files can be given their real bytes.
export function siteMediaStorage(list, extra = {}, { filmSize = 64, now = Date.now, files: real = new Map() } = {}) {
  const container = 'https://account.blob.core.windows.net/website-cms-media';
  const contents = new Map(real), labels = new Map(), failing = new Set(), calls = { token: 0, list: 0 };
  const add = (label, extension = 'webp', bytes) => {
    const name = nameOf(label, extension);
    labels.set(label, name);
    if (!contents.has(name)) contents.set(name, bytes ?? Buffer.from(label.padEnd(extension === 'mp4' ? filmSize : 64, '.')));
  };
  let current = list;
  for (const [label, bytes] of Object.entries(extra)) add(label, 'webp', bytes);
  for (const media of Object.values(list.places)) {
    const label = media.alt.da.replace(/ på dansk$/, '');
    add(label);
    if (media.small) add(label + '-small');
    if (media.film) add(label + '-film', 'mp4');
  }
  async function fetcher(input, { headers = {} } = {}) {
    const url = new URL(input);
    if (url.hostname === 'identity.test') {
      calls.token += 1;
      if (failing.has('token') || headers['X-IDENTITY-HEADER'] !== 'fixture' || url.searchParams.get('resource') !== 'https://storage.azure.com/')
        return new Response(null, { status: 400 });
      return Response.json({ access_token: 'fixture-token', ...(failing.has('expiry') ? {} : { expires_on: String(Math.floor(now() / 1000) + 3600) }) });
    }
    if (headers.Authorization !== 'Bearer fixture-token' || !headers['x-ms-version'] || !url.href.startsWith(container + '/')) return new Response(null, { status: 403 });
    const name = url.pathname.slice('/website-cms-media/'.length);
    if (name === 'published.json') {
      calls.list += 1;
      return failing.has('list') ? new Response(null, { status: 503 }) : new Response(typeof current === 'string' ? current : JSON.stringify(current));
    }
    const bytes = contents.get(name.replace(/^files\//, ''));
    if (failing.has('files')) return new Response(null, { status: 500 });
    if (!name.startsWith('files/') || !bytes) return new Response(null, { status: 404 });
    const range = /^bytes=(\d+)-(\d+)$/.exec(headers.Range ?? '');
    if (!range) return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } });
    const from = Number(range[1]), to = Math.min(Number(range[2]), bytes.length - 1);
    if (from >= bytes.length) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + bytes.length } });
    return new Response(bytes.subarray(from, to + 1), { status: 206,
      headers: { 'Content-Length': String(to - from + 1), 'Content-Range': `bytes ${from}-${to}/${bytes.length}` } });
  }
  return {
    settings: { container, clientId: '88888888-8888-4888-8888-888888888801', identity: { endpoint: 'http://identity.test/token', header: 'fixture' }, fetcher },
    name: nameOf, bytes: label => contents.get(labels.get(label)), count: () => ({ ...calls }),
    publish(next) { current = next; }, fail(what) { failing.add(what); }, recover() { failing.clear(); },
  };
}
