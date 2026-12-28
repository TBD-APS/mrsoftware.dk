import { isMedia, mediaFileType, mediaSlots } from './site-media-slots.mjs';

// The website editor's calls about pictures and films. Only what is checked here reaches the CMS, and only what is
// checked here comes back. The CMS itself decides who the owner is and refuses a change to an older version.
const operations = { 'media-read': 'site-media-read', 'media-save': 'site-media-save', 'media-publish': 'site-media-publish',
  'media-undo': 'site-media-undo', 'media-file': 'site-media-file', 'media-upload': 'site-media-upload' };
export const siteMediaOperation = operation => (Object.hasOwn(operations, operation) ? operations[operation] : null);
export const siteMediaCodes = new Map([['unknown_operation', 404], ['invalid_request', 400], ['unavailable_file', 400],
  ['unsupported_file', 400], ['film_not_approved', 400], ['location_in_file', 400], ['file_too_large', 413], ['stale_version', 409], ['invalid_transition', 409]]);

const versionPattern = /^[a-f0-9]{64}$/;
const places = new Set(mediaSlots.map(slot => slot.id));

export function siteMediaInput(operation, body) {
  if (operation === 'media-read') return {};
  if (operation === 'media-file') return mediaFileType(body?.file) ? { file: body.file } : null;
  const { version, place, media, confirmed } = body ?? {};
  if (!versionPattern.test(version ?? '') || !places.has(place)) return null;
  if (operation !== 'media-save') return confirmed === true ? { version, place, confirmed } : null;
  // Without media the place becomes empty.
  if (media === undefined) return { version, place };
  return isMedia(place, media) ? { version, place, media } : null;
}

export function siteMediaView(result) {
  if (!versionPattern.test(result?.version ?? '') || typeof result.canPublish !== 'boolean' ||
      !result.places || typeof result.places !== 'object') return null;
  const known = {};
  for (const [id, place] of Object.entries(result.places)) {
    // A place this version of the site does not have is left alone and not shown.
    if (!places.has(id) || !place || typeof place !== 'object' || Array.isArray(place)) continue;
    const { draft, published, canUndo } = place;
    known[id] = { ...(isMedia(id, draft) ? { draft } : {}), ...(isMedia(id, published) ? { published } : {}), canUndo: canUndo === true };
  }
  return { version: result.version, canPublish: result.canPublish, places: known };
}

export const siteMediaUploaded = (result, type) => (mediaFileType(result?.file) === type ? { file: result.file } : null);
