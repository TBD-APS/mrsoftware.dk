import { createAuthyMachineTokenExchange, validateAuthyMachineRegistration } from '@mr-software/feature-flags/authy-machine';
import { authyMachineSigner } from '../commercial/server/authy-machine.mjs';
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { authyGuideParts } from './authy-guide.mjs';
import { mediaSlots, storeEditorialPicture } from './editorial-media.mjs';

// Pictures a person has approved in Filey, for the person editing the website. Backoffice
// asks Filey with its own machine connection in Authy, so nobody needs a Filey sign-in here
// and the browser never sees a key or a token. Filey lets this connection read approved
// pictures and nothing else. The contract is in Filey's docs/approved-pictures.md.
const filey = 'https://filey.mrsoftware.dk/api/approved-pictures';
export const pictureSettings = Object.freeze({ clientId: 'CMS_FILEY_MACHINE_CLIENT_ID', audience: 'CMS_FILEY_AUDIENCE', connectionId: 'CMS_FILEY_CONNECTION_ID' });
export const pictureSecret = 'CMS_FILEY_PRIVATE_JWK';
export const picturePreviewPath = /^\/api\/cms\/v1\/pictures\/([^/]+)\/preview$/u;
export const wishLimit = 200;
const answerLimit = 64 * 1024;
const previewLimit = 2 * 1024 ** 2;
const pictureLimit = 10 * 1024 ** 2;
const webFormats = ['image/jpeg', 'image/png', 'image/webp'];
const pictureId = /^[A-Za-z0-9_-]{1,64}$/u;
const checksum = /^[a-f0-9]{64}$/u;

/** The connection's public registration: null when none of it is set, an error when only some of it is. */
export function pictureRegistration(env) {
  const registration = Object.fromEntries(Object.entries(pictureSettings).map(([key, name]) => [key, (env[name] ?? '').trim()]));
  if (Object.values(registration).every(value => !value)) return null;
  validateAuthyMachineRegistration(registration);
  return registration;
}

function connection(env) {
  try {
    const registration = pictureRegistration(env);
    return registration && { registration, signer: authyMachineSigner(env[pictureSecret]) };
  } catch { return null; }
}

/** Whether this person can ask for pictures: they can edit, pictures can be stored, and Filey is connected. */
export const canAskForPictures = (env, permissions) =>
  env.CMS_AUTHORING_ENABLED === 'true' && permissions.includes('edit') && Boolean(env.EDITORIAL_CMS_MEDIA) && connection(env) !== null;

// Words that say someone wants a picture, not what should be in it.
const filler = new Set(`
  jeg du vi os mig man det den de der som en et er var at og eller i på til fra af om med for ikke har have kan kunne skal skulle vil ville gerne
  ny nyt nye andet anden andre bedre lav lave find finde giv hent hente vis vise tegn tegne brug bruge ønsker ønske ønskes mangler tak venligst hej lige her
  billede billeder billedet tegning tegninger tegningen grafik illustration illustrationer foto fotos hvor hvordan noget nogle nogen
  i you we us me the a an is are was be to and or in on of for from with about not have has can could should would will want like need please hi hello here
  new another other better make create find get give fetch show draw use some any where how that this it which
  image images picture pictures drawing drawings graphic graphics illustration illustrations photo photos
`.trim().split(/\s+/u));

/** "Jeg vil gerne have et nyt billede af roller" → ["roller"]. */
export function wishWords(wish) {
  const words = wish.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return [...new Set(words)].filter(word => !filler.has(word)).slice(0, 12);
}

// What the part itself is called, in both languages. File names in Filey can be in either.
const partWords = new Map([
  ['home-hero', 'forside hero'], ['workslip-case', 'workslip'],
  ...authyGuideParts.map(({ entry, suggestion }) => [entry, `${suggestion.da.heading} ${suggestion.en.heading}`]),
]);

async function readAll(response, limit) {
  if (Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

// The token lives five minutes. Keeping it saves Authy one sign-in for each picture shown.
// Filey still asks Authy on every read whether the connection is on.
let held = null;

async function readFiley(env, path, timeout) {
  const settings = connection(env);
  if (!settings) throw new CmsError('pictures_not_connected');
  const signal = AbortSignal.timeout(timeout);
  const { clientId, audience, connectionId } = settings.registration;
  const owner = [clientId, audience, connectionId, env[pictureSecret]].join(' ');
  try {
    if (held?.owner !== owner || held.token.expiresAt().getTime() < Date.now() + 30_000) {
      held = { owner, token: await createAuthyMachineTokenExchange().acquire(settings.registration, settings.signer, { signal }) };
    }
    const response = await fetch(filey + path, {
      redirect: 'manual', signal, headers: { Authorization: 'Bearer ' + held.token.credential() },
    });
    if (response.status === 200) return response;
    await response.body?.cancel();
    if (response.status === 401) held = null;
    if (response.status === 404) throw new CmsError('picture_not_found');
  } catch (error) {
    if (error instanceof CmsError) throw error;
  }
  throw new CmsError('pictures_unavailable');
}

// Only what the editor shows, and only when it has the agreed shape.
function checkedPicture(item) {
  const positive = value => Number.isSafeInteger(value) && value > 0;
  if (typeof item?.id !== 'string' || !pictureId.test(item.id) || typeof item.name !== 'string' || item.name.length > 300 || !webFormats.includes(item.contentType) ||
      !positive(item.bytes) || Number.isNaN(Date.parse(item.approvedAt))) throw new CmsError('pictures_unavailable');
  return {
    id: item.id, name: item.name, contentType: item.contentType, bytes: item.bytes,
    width: positive(item.width) ? item.width : null, height: positive(item.height) ? item.height : null,
    approvedAt: item.approvedAt, preview: item.preview === true, tooLarge: item.bytes > pictureLimit,
  };
}

async function search(env, words) {
  const response = await readFiley(env, words.length ? '?q=' + encodeURIComponent(words.join(' ').slice(0, 200)) : '', 15_000);
  let answer;
  try { answer = JSON.parse(new TextDecoder().decode(await readAll(response, answerLimit))); } catch { throw new CmsError('pictures_unavailable'); }
  if (!Array.isArray(answer?.items) || answer.items.length > 12 || !Number.isSafeInteger(answer.total) || answer.total < answer.items.length) {
    throw new CmsError('pictures_unavailable');
  }
  return { items: answer.items.map(checkedPicture), total: answer.total };
}

const checkEntry = entry => {
  if (!Object.hasOwn(mediaSlots, entry) || !mediaSlots[entry].includes('image')) throw new CmsError('unknown_entry');
};

/**
 * Approved pictures for one part of the website. `match` says why these are shown: they fit the
 * words of the wish, they fit the part, or they are the newest because nothing else was found.
 */
export async function findPictures(env, entry, wish) {
  checkEntry(entry);
  if (typeof wish !== 'string' || wish.length > wishLimit) throw new CmsError('invalid_request');
  const words = wishWords(wish);
  for (const [match, terms] of [['wish', words], ['part', wishWords(partWords.get(entry) ?? '')]]) {
    if (!terms.length) continue;
    const found = await search(env, terms);
    if (found.total) return { words, match, ...found };
  }
  return { words, match: 'newest', ...await search(env, []) };
}

/** Copies one approved picture into the CMS. The website shows it only after a draft with it is published. */
export async function copyPicture(env, entry, id) {
  checkEntry(entry);
  if (!pictureId.test(id)) throw new CmsError('invalid_request');
  if (!env.EDITORIAL_CMS_MEDIA) throw new CmsError('media_unavailable');
  const response = await readFiley(env, `/${id}/file`, 45_000);
  const expected = response.headers.get('X-Filey-Sha256');
  const contentType = response.headers.get('Content-Type');
  let bytes;
  try { bytes = await readAll(response, pictureLimit); } catch { throw new CmsError('pictures_unavailable'); }
  if (!bytes) throw new CmsError('media_too_large');
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
  // The copy must be the exact picture a person approved.
  if (!checksum.test(expected ?? '') || digest !== expected) throw new CmsError('pictures_unavailable');
  return { key: await storeEditorialPicture(env.EDITORIAL_CMS_MEDIA, entry, { bytes, contentType, digest }), contentType, bytes: bytes.length };
}

/** A small copy for the person choosing. It is private and not stored here. */
export async function showPicture(env, id) {
  if (!pictureId.test(id)) throw new CmsError('picture_not_found');
  const response = await readFiley(env, `/${id}/preview`, 15_000);
  let bytes;
  try { bytes = await readAll(response, previewLimit); } catch { /* Reported below. */ }
  if (!bytes || response.headers.get('Content-Type') !== 'image/webp') throw new CmsError('pictures_unavailable');
  return new Response(bytes, { headers: {
    'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  } });
}
