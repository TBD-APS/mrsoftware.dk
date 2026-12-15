import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { authyGuideEntries } from './authy-guide.mjs';

export const publicMediaPath = '/cms-media/';
export const privateMediaPath = '/api/cms/v1/media/';
export const mediaSlots = Object.freeze({
  'home-hero': ['image', 'video'], 'workslip-case': ['image'],
  ...Object.fromEntries(authyGuideEntries.map(entry => [entry, ['image']])),
});
const assetKey = /^([a-z-]+)\/(image|video)\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const formats = new Map([
  ['image/jpeg', bytes => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255],
  ['image/png', bytes => [137, 80, 78, 71, 13, 10, 26, 10].every((part, index) => bytes[index] === part)],
  ['image/webp', bytes => ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP'],
  ['video/mp4', bytes => ascii(bytes, 4, 8) === 'ftyp'],
]);
const uploadLimits = { image: 10 * 1024 ** 2, video: 64 * 1024 ** 2 };
const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const labels = ['da', 'en'];

export function mediaKeyParts(key) {
  if (typeof key !== 'string') return null;
  const match = assetKey.exec(key);
  if (!match || !Object.hasOwn(mediaSlots, match[1]) || !mediaSlots[match[1]].includes(match[2])) return null;
  return { entry: match[1], kind: match[2] };
}

export function findEditorialRevision(state, id) {
  return state?.revisions.find(revision => revision.info.id === id);
}

export async function uploadEditorialMedia(bucket, request, entry, kind) {
  if (!Object.hasOwn(mediaSlots, entry) || !mediaSlots[entry].includes(kind)) throw new CmsError('unknown_entry');
  if (!bucket) throw new CmsError('media_unavailable');
  const mime = request.headers.get('Content-Type');
  const sniff = formats.get(mime);
  if (!sniff || !mime.startsWith(kind + '/')) throw new CmsError('media_unsupported');
  const size = Number(request.headers.get('Content-Length') ?? request.headers.get('X-Upload-Length'));
  if (!Number.isSafeInteger(size) || size < 12 || !request.body) throw new CmsError('invalid_content');
  if (size > uploadLimits[kind]) throw new CmsError('media_too_large');
  const key = `${entry}/${kind}/${crypto.randomUUID()}`;
  const prefix = new Uint8Array(12);
  let offset = 0;
  let invalid = false;
  const inspect = new TransformStream({
    transform(chunk, controller) {
      if (offset < prefix.length) {
        const extra = chunk.subarray(0, prefix.length - offset);
        prefix.set(extra, offset);
        offset += extra.length;
        if (offset === prefix.length && !sniff(prefix)) {
          invalid = true;
          throw new CmsError('media_unsupported');
        }
      }
      controller.enqueue(chunk);
    },
  });
  const transfer = new FixedLengthStream(size);
  try {
    await Promise.all([
      request.body.pipeThrough(inspect).pipeTo(transfer.writable),
      bucket.put(key, transfer.readable, { httpMetadata: { contentType: mime } }),
    ]);
  } catch {
    throw new CmsError(invalid ? 'media_unsupported' : 'media_unavailable');
  }
  return { key };
}

// A picture that was approved elsewhere and is already in memory. Its key follows from its
// bytes, so choosing the same picture again finds the copy that is here instead of storing another.
export async function storeEditorialPicture(bucket, entry, { bytes, contentType, digest }) {
  if (!contentType?.startsWith('image/') || !formats.get(contentType)?.(bytes)) throw new CmsError('media_unsupported');
  const [, ...parts] = /^(.{8})(.{4})(.{4})(.{4})(.{12})/u.exec(digest);
  const key = `${entry}/image/${parts.join('-')}`;
  try {
    if (!await bucket.head(key)) await bucket.put(key, bytes, { httpMetadata: { contentType } });
  } catch { throw new CmsError('media_unavailable'); }
  return key;
}

export async function readEditorialMedia(bucket, request, key, access) {
  const headers = new Headers({
    'Cache-Control': access === 'private' ? 'private, no-store' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(access === 'private' && { 'Cross-Origin-Resource-Policy': 'same-origin' }),
  });
  const ref = mediaKeyParts(key);
  if (!bucket || !ref) return new Response(null, { status: 404, headers });
  if (!['GET', 'HEAD'].includes(request.method)) {
    headers.set('Allow', 'GET, HEAD');
    return new Response(null, { status: 405, headers });
  }
  let asset;
  try {
    asset = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key, { range: request.headers });
  } catch (error) {
    if (!String(error.message).endsWith('(10039)')) throw error;
    const metadata = await bucket.head(key);
    if (metadata) headers.set('Content-Range', `bytes */${metadata.size}`);
    return new Response(null, { status: 416, headers });
  }
  const mime = asset?.httpMetadata?.contentType;
  if (!formats.has(mime) || !mime.startsWith(ref.kind + '/')) return new Response(null, { status: 404, headers });
  headers.set('Content-Type', mime);
  headers.set('Accept-Ranges', 'bytes');
  const range = asset.range;
  if (range && request.headers.has('Range')) {
    const start = range.offset ?? Math.max(0, asset.size - (range.suffix ?? asset.size));
    const length = Math.min(range.length ?? asset.size, asset.size - start);
    headers.set('Content-Range', `bytes ${start}-${start + length - 1}/${asset.size}`);
    headers.set('Content-Length', length);
    return new Response(asset.body ?? null, { status: 206, headers });
  }
  headers.set('Content-Length', asset.size);
  return new Response(asset.body ?? null, { headers });
}

export async function validateDraftMedia(bucket, entry, media) {
  const slots = Object.hasOwn(mediaSlots, entry) ? mediaSlots[entry] : null;
  if (!slots || !object(media) || Object.keys(media).some(key => !slots.includes(key))) throw new CmsError('invalid_content');
  if (!bucket) throw new CmsError('media_unavailable');
  const checked = {};
  for (const kind of slots.filter(key => Object.hasOwn(media, key))) {
    const value = media[kind];
    if (value === null) { checked[kind] = null; continue; }
    const key = value?.key;
    const ref = mediaKeyParts(key);
    if (!object(value) || ref?.entry !== entry || ref.kind !== kind || Object.keys(value).some(k => k !== 'key' && (kind === 'video' || k !== 'alt'))) {
      throw new CmsError('invalid_content');
    }
    const asset = await bucket.head(key);
    if (!asset?.httpMetadata?.contentType?.startsWith(kind + '/') || !formats.has(asset.httpMetadata.contentType)) throw new CmsError('invalid_content');
    checked[kind] = { key };
    if (kind === 'image') {
      const { alt } = value;
      if (!object(alt) || Object.keys(alt).some(key => !labels.includes(key)) ||
          labels.some(locale => typeof alt[locale] !== 'string' || alt[locale].length > 180 || /[<>\u0000-\u001f]/u.test(alt[locale]))) {
        throw new CmsError('invalid_content');
      }
      checked.image.alt = { da: alt.da, en: alt.en };
    }
  }
  return checked;
}

// Store website media alongside each immutable revision. The Boney content contract and
// its state transition remain shared by Backoffice, MCP, publishing and rollback.
export function withDraftMedia(store, subject, idempotencyKey, changes) {
  const mediaFingerprint = changes === undefined ? null : JSON.stringify(changes);
  let parentMedia;
  return {
    async read(document) {
      const state = await store.read(document);
      const receipt = state?.receipts.find(item => item.actor === subject && item.key === idempotencyKey);
      if (receipt && (receipt.mediaFingerprint ?? null) !== mediaFingerprint) throw new CmsError('idempotency_key_reused');
      parentMedia = findEditorialRevision(state, state?.draft)?.media;
      return state;
    },
    async compareExchange(document, version, next, translation) {
      const media = Object.fromEntries(Object.entries({ ...parentMedia, ...changes }).filter(([, value]) => value !== null));
      const draft = findEditorialRevision(next, next.draft);
      if (Object.keys(media).length) draft.media = media;
      if (mediaFingerprint !== null) next.receipts.at(-1).mediaFingerprint = mediaFingerprint;
      return store.compareExchange(document, version, next, translation);
    },
  };
}
