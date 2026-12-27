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

// The CMS behind the editor, with the same calls, answers and refusals as Platform's services/cms (SiteMedia.cs).
export function siteMediaBackend({ canPublish = true } = {}) {
  const files = new Map(), calls = [], refusals = [];
  let draft = {}, published = {}, previous = {}, change = 0;
  const version = () => hash('version ' + change), key = media => JSON.stringify(media ?? null);
  const refuse = (code, status) => Response.json({ error: { code } }, { status });
  const view = () => Response.json({ version: version(), canPublish, places: Object.fromEntries(
    [...new Set([...Object.keys(draft), ...Object.keys(published), ...Object.keys(previous)])].map(place => [place,
      { draft: draft[place], published: published[place], canUndo: Object.hasOwn(previous, place) }])) });
  return {
    calls, files, published: () => structuredClone(published), draft: () => structuredClone(draft),
    /** Somebody else changes something, such as the same owner in a second window. */
    elsewhere(place, media) { draft[place] = media; change += 1; },
    /** The next call to an operation is refused with this. */
    refuse(operation, code, status) { refusals.push({ operation, code, status }); },
    async answer(operation, { headers, body }) {
      const refusal = refusals.findIndex(item => item.operation === operation);
      if (headers.Authorization !== 'Bearer cms-fixture-token') return refuse('sign_in_required', 401);
      if (operation === 'site-media-upload') {
        const bytes = Buffer.from(await new Response(body).arrayBuffer()), type = headers['Content-Type'];
        calls.push({ operation, type, size: bytes.length });
        if (refusal >= 0) { const [{ code, status }] = refusals.splice(refusal, 1); return refuse(code, status); }
        const extension = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'video/mp4': '.mp4' }[type];
        const signature = { '.webp': [8, 'WEBP'], '.jpg': [0, '\xff\xd8'], '.mp4': [4, 'ftyp'] }[extension];
        if (!signature || !bytes.subarray(signature[0]).toString('latin1').startsWith(signature[1])) return refuse('unsupported_file', 400);
        const file = createHash('sha256').update(bytes).digest('hex') + extension;
        files.set(file, { type, bytes });
        return Response.json({ file });
      }
      const input = JSON.parse(body), { place, media } = input;
      calls.push({ operation, input });
      if (refusal >= 0) { const [{ code, status }] = refusals.splice(refusal, 1); return refuse(code, status); }
      if (operation === 'site-media-file') {
        const file = files.get(input.file);
        return file ? new Response(file.bytes, { headers: { 'Content-Type': file.type } }) : refuse('not_found', 404);
      }
      if (operation === 'site-media-read') return view();
      if (input.version !== version()) return refuse('stale_version', 409);
      if (operation === 'site-media-save') {
        if (media && [media.picture.file, media.small?.file, media.film].filter(Boolean).some(file => !files.has(file))) return refuse('unavailable_file', 400);
        if (media) draft[place] = media; else delete draft[place];
      } else {
        if (!canPublish) return refuse('forbidden', 403);
        const undo = operation === 'site-media-undo', next = undo ? previous[place] : draft[place];
        if (undo ? !Object.hasOwn(previous, place) : key(next) === key(published[place])) return refuse('invalid_transition', 409);
        if (undo) delete previous[place]; else previous[place] = published[place];
        if (next) published[place] = next; else delete published[place];
      }
      change += 1;
      return view();
    },
  };
}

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
  const approvals = [];
  for (const [place, media] of Object.entries(list.places)) {
    const label = media.alt.da.replace(/ på dansk$/, '');
    add(label);
    if (media.small) add(label + '-small');
    if (media.film) {
      const key = label + '-film';
      const bytes = real.get(media.film) ?? Buffer.from(key.padEnd(filmSize, '.'));
      const digest = hash(bytes);
      media.film = digest + '.mp4';
      contents.set(media.film, bytes);
      labels.set(key, media.film);
      approvals.push(`silent-v1:${digest}:${bytes.length}:1000:${place}`);
    }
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
    const ETag = '"fixture-v1"';
    if (headers['If-Match'] && headers['If-Match'] !== ETag) return new Response(null, { status: 412 });
    const range = /^bytes=(\d+)-(\d+)$/.exec(headers.Range ?? '');
    if (!range) return new Response(bytes, { headers: { ETag, 'Content-Length': String(bytes.length) } });
    const from = Number(range[1]), to = Math.min(Number(range[2]), bytes.length - 1);
    if (from >= bytes.length) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + bytes.length } });
    return new Response(bytes.subarray(from, to + 1), { status: 206,
      headers: { ETag, 'Content-Length': String(to - from + 1), 'Content-Range': `bytes ${from}-${to}/${bytes.length}` } });
  }
  return {
    settings: { approvedFilms: approvals.join(';'), container, clientId: '88888888-8888-4888-8888-888888888801', identity: { endpoint: 'http://identity.test/token', header: 'fixture' }, fetcher },
    name: (label, extension) => labels.get(label) ?? nameOf(label, extension), bytes: label => contents.get(labels.get(label)), count: () => ({ ...calls }),
    publish(next) { current = next; }, fail(what) { failing.add(what); }, recover() { failing.clear(); },
  };
}
