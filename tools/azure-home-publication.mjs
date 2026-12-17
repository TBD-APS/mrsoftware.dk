import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import { renderAzureHomepage, validateAzureHomepageContent } from './azure-minimum-pages.mjs';

export const publicHomeProjectionPath = '/api/website/published-home';
export const homeRevisionHeader = 'x-mr-home-revision';
const publicProjectionUrl = 'https://cms.mrsoftware.dk' + publicHomeProjectionPath;
const sourceAgeHeader = 'x-mr-home-source-age-ms';
export class PublicHomeUnavailable extends Error {
  constructor() { super('Public homepage projection unavailable'); }
}
const hash = /^[a-f0-9]{64}$/;
export const homeRevision = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const exact = (object, keys) => object && typeof object === 'object' && !Array.isArray(object) &&
  Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
const plainOnly = /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const both = ['da', 'en'];

async function json(response) {
  if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '') || !response.body)
    throw new Error('Public homepage response was not JSON');
  const bytes = new Uint8Array(64 * 1024);
  const reader = response.body.getReader();
  let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0, length)));
      if (length + value.length > bytes.length) {
        await reader.cancel();
        throw new Error('Public homepage response too large');
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally { reader.releaseLock(); }
}

// This bridge accepts only the Platform host's dedicated published-content response.
// It rejects accidental extra metadata as well as a mismatched field catalogue.
export function projectPlatformPublicHome(value, catalogueVersion) {
  if (!hash.test(catalogueVersion ?? '') || !exact(value, ['revision', 'catalogueVersion', 'fields']) ||
      !homeRevision(value.revision) || value.catalogueVersion !== catalogueVersion || !exact(value.fields, both)) {
    throw new Error('Invalid public homepage envelope');
  }
  const snapshot = {version: 1, locales: {}};
  for (const locale of both) {
    if (!exact(value.fields[locale], homepageFields.map(field => field.id))) throw new Error('Invalid public homepage fields');
    const modules = snapshot.locales[locale] = {};
    for (const {module, key, id} of homepageFields) {
      const field = value.fields[locale][id];
      if (!exact(field, ['kind', 'text']) || field.kind !== 'plain' || typeof field.text !== 'string' || plainOnly.test(field.text))
        throw new Error('Invalid public homepage text');
      (modules[module] ??= {})[key] = field.text;
    }
  }
  validateAzureHomepageContent(snapshot);
  return {revision: value.revision, catalogueVersion, snapshot};
}

// Within one instance, revalidate no more than once per TTL. A successful withdrawal
// clears the snapshot immediately; a failed refresh can only reuse a last published value.
function cache(load, {ttl = 3000, maxStale = 60_000, now = Date.now} = {}) {
  let entry, asOf = 0, retryAt = 0, flight;
  return async () => {
    if (now() >= retryAt) {
      flight ??= (async () => {
        try {
          const {value, sourceAge = 0} = await load();
          entry = value;
          asOf = now() - sourceAge;
        } catch {
          if (entry === null) entry = undefined;
        } finally { retryAt = now() + ttl; flight = undefined; }
      })();
    }
    await flight;
    const age = Math.max(0, now() - asOf);
    return {entry: age <= maxStale ? entry : undefined, age};
  };
}

export function createPublicHomeRelay(backendOrigin, catalogueVersion, fetcher = (...args) => globalThis.fetch(...args), options) {
  if (!hash.test(catalogueVersion ?? '')) throw new Error('Set the exact public homepage catalogue');
  const load = cache(async () => {
    const response = await fetcher(new URL('/api/cms/public-home', backendOrigin), {
      redirect: 'error', signal: AbortSignal.timeout(1500), headers: {Accept: 'application/json'},
    });
    if (response.status === 404) return {value: null};
    if (!response.ok) throw new Error('Public projection unavailable');
    return {value: projectPlatformPublicHome(await json(response), catalogueVersion)};
  }, options);
  return async () => {
    const {entry, age} = await load();
    if (entry === undefined) return new Response(null, {status: 503});
    // This is a transport to the website, not a crawlable homepage. Propagate the
    // snapshot age so the website cannot restart the stale window by reading the relay.
    return entry === null ? new Response(null, {status: 404}) :
      Response.json(entry, {headers: {[sourceAgeHeader]: String(age)}});
  };
}

export function createPublicHomeReader(catalogueVersion, fetcher = (...args) => globalThis.fetch(...args), options) {
  if (!hash.test(catalogueVersion ?? '')) throw new Error('Set the exact public homepage catalogue');
  const now = options?.now ?? Date.now;
  const load = cache(async () => {
    const began = now();
    const response = await fetcher(publicProjectionUrl, {
      redirect: 'error', signal: AbortSignal.timeout(2000), headers: {Accept: 'application/json'},
    });
    if (response.status === 404) return {value: null};
    if (!response.ok) throw new Error('Public projection unavailable');
    // During a rolling update the previous relay may omit age; it only served fresh snapshots.
    const age = response.headers.get(sourceAgeHeader) ?? '0';
    if (!/^\d{1,15}$/.test(age)) throw new Error('Invalid public projection age');
    const value = await json(response);
    if (!exact(value, ['revision', 'catalogueVersion', 'snapshot']) || value.catalogueVersion !== catalogueVersion ||
        !homeRevision(value.revision)) throw new Error('Invalid public projection');
    validateAzureHomepageContent(value.snapshot);
    const pages = Object.fromEntries(both.map(locale => [locale, renderAzureHomepage(locale, value.snapshot)]));
    return {value: {revision: value.revision, pages}, sourceAge: Number(age) + Math.max(0, now() - began)};
  }, options);
  return async locale => {
    const {entry} = await load();
    if (entry === undefined) throw new PublicHomeUnavailable();
    return entry === null ? null : {revision: entry.revision, html: entry.pages[locale]};
  };
}

export async function publishedHomeVisible(revision, fetcher = (...args) => globalThis.fetch(...args)) {
  if (!homeRevision(revision)) return false;
  try {
    const responses = await Promise.all(['https://mrsoftware.dk/', 'https://mrsoftware.dk/da/'].map(url => fetcher(url, {
      method: 'HEAD', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2500),
    })));
    return responses.every(response => response.ok && response.headers.get(homeRevisionHeader) === revision);
  } catch { return false; }
}
