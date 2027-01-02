import { AuthyUnavailable, authyAdapter, identitySettings, readCookie } from '../commercial/server/identity.mjs';
import { createAuthySite, wantsSignInPage } from '../commercial/server/authy-session.mjs';
import { HttpError, readJson } from '../commercial/server/validation.mjs';
import { homepageSuggestionInput, validatedHomepageSuggestion } from './platform-cms-suggestion.mjs';
import { danishAlone, danishTwice, hasEnglish, isRoomAsset, roomBlockLimit, roomDraftFrameSource, siteKey, validSiteProfile, validSiteBlocks, roomModulesVersion, validRoomBlocks, validRoomGroups, validRoomLabels } from './room-browser/room-contract.js';
import { theRoom, websiteCmsClient } from './room-shops.mjs';
import { quoteCatalog, quoteDraft } from './quote-cms-contract.mjs';
import { homepageFields } from './azure-homepage-fields.mjs';
import { siteMediaCodes, siteMediaInput, siteMediaOperation, siteMediaUploaded, siteMediaView } from './site-media-gateway.mjs';
import { mediaFileType, mediaUploadLimits } from './site-media-slots.mjs';

export const pilotPage = '/backoffice/cms/platform/';
const privateOrigin = 'https://backoffice.mrsoftware.dk';
const platformOrigin = 'https://api.mrsoftware.dk';
const apiPrefix = '/api/cms/platform/';
const authPrefix = '/auth/platform-cms';
const cookies = { session: '__Host-mr-platform-cms', refresh: '__Host-mr-platform-cms-refresh', login: '__Host-mr-platform-cms-login' };
const hex = /^[a-f0-9]{64}$/;
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const exact = (a, b) => a && a.organizationId === b.organizationId && a.applicationId === b.applicationId && a.installationId === b.installationId;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow' };
const json = (body, status = 200) => Response.json(body, { status, headers });
const error = (code, status) => json({ error: { code } }, status);
const defaultAuthy = authyAdapter();
export const defaultDocument = 'home-page';
const corporateScope = Object.freeze({organizationId:'6d8403bf-21cb-41bd-aa31-e92a9a035235',applicationId:'website',installationId:'4b8cf329-ed78-4bbc-93ef-c678899f85a6'});
const corporateAssignmentClaim = 'authy_corporate_cms_access';
const corporateAssignmentValue = 'managed-explicit-admin-v1';
const pagePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*-page$|^home-page$/;

export const platformCmsBindings = Object.freeze(['PLATFORM_CMS_ENABLED', 'PLATFORM_CMS_AUTHY_CLIENT_ID',
  'PLATFORM_CMS_ORGANIZATION_ID', 'PLATFORM_CMS_INSTALLATION_ID', 'PLATFORM_CMS_CATALOGUE_VERSION']);

export function platformCmsSettings(env) {
  const { PLATFORM_CMS_AUTHY_CLIENT_ID: clientId, PLATFORM_CMS_ORGANIZATION_ID: organizationId,
    PLATFORM_CMS_INSTALLATION_ID: installationId, PLATFORM_CMS_CATALOGUE_VERSION: catalogueVersion } = env;
  if (env.PLATFORM_CMS_ENABLED !== 'true' || !uuid(clientId) || !uuid(organizationId) || !uuid(installationId) ||
      !hex.test(catalogueVersion ?? '') || clientId === identitySettings(env)?.clientId || clientId === env.AUTHY_CLIENT_ID)
    return null;
  const target = { organizationId, applicationId: 'website', installationId };
  const corporate = clientId === websiteCmsClient && exact(target, corporateScope);
  // The actual corporate installation and client cannot be rebound independently.
  if ((clientId === websiteCmsClient || exact(target, corporateScope)) && !corporate) return null;
  return { clientId, target, catalogueVersion, ...(corporate ? {requiresCorporateAssignment:true} : {}) };
}

// The website translates Danish to English only. One call carries at most one text per homepage field.
const websiteTranslation = Object.freeze({ pairs: [['da', 'en']], limit: Math.min(homepageFields.length, 128) });
// The person's role in the whole organization. A role in one branch does not count, and a public account has none.
// The Authy app must stay Managed, so that a token carries the role only while the app is allowed for that person there.
function organizationRole(identity, organizationId) {
  if (Object.hasOwn(identity, 'authy_kind')) return undefined;
  const grants = Array.isArray(identity.authy_roles) ? identity.authy_roles : [];
  return grants.find(grant => grant?.org === organizationId && !Object.hasOwn(grant, 'filial'))?.role;
}
const websiteBrowser = { name: 'Platform CMS', page: pilotPage, api: apiPrefix, auth: authPrefix,
  cookies, document: defaultDocument, documents: pagePattern, domain: 'mrsoftware.dk', settings: platformCmsSettings,
  translation: websiteTranslation,
  // Corporate membership alone is not app assignment (including bootstrap recovery administrators).
  // Authy signs the scoped proof and the CMS checks current access and the same proof again.
  allowIdentity: (identity, config) => organizationRole(identity, config.target.organizationId) === 'admin' &&
    (!config.requiresCorporateAssignment || identity[corporateAssignmentClaim] === corporateAssignmentValue &&
      identity.authy_roles.filter(grant=>grant?.org===config.target.organizationId&&!Object.hasOwn(grant,'filial')).length===1) };
export const roomCmsOrigin = theRoom.cmsOrigin;
export const roomCmsClient = theRoom.client;
export const roomInstallationId = theRoom.installation;
export const roomOwnerId = theRoom.owner;
// The shop an editor serves comes with its environment, like its bundle. Without one it is HER NORDIC.
const shopOf = env => env?.ROOM_SHOP ?? theRoom;
// Each shop has a private CMS app of its own. App ingress is internal, so Azure inserts
// .internal. before the environment label. The label itself is not pinned. The website CMS
// name has no extra label because that environment is internal as a whole.
export const roomPrivateBackendPattern = (shop = theRoom) =>
  new RegExp('^https://ca-' + (shop.quoteOnly ? shop.deploymentKey : shop.page.site) + '-cms-prod\\.internal\\.[a-z][a-z0-9-]+\\.swedencentral\\.azurecontainerapps\\.io$');
export const roomPublishedPath = '/api/cms/room-published';
export const roomModulesPublishedPath = '/api/cms/room-modules-published';
export const roomMediaPath = '/cms-media/';
const moduleReads = ['room-modules-read', 'room-media-list', 'room-media-preview', 'room-product-preview', 'room-product-picture', 'room-site-preview', 'room-site-picture', 'room-article-preview'];
const moduleOperations = [...moduleReads, 'room-modules-draft', 'room-modules-publish', 'room-modules-rollback'];
const roomDraftOperations = [...moduleReads, 'open', 'draft', 'preview', 'translate', 'room-modules-draft'];
const roomStaffOperations = {
  employee: roomDraftOperations,
  admin: [...roomDraftOperations, 'publish-room', 'rollback-room', 'room-modules-publish', 'room-modules-rollback'],
};
// One public storefront origin. ROOM_PUBLIC_ORIGIN overrides the shop's own; the previous shop host stays accepted.
export const [roomShopLegacyOrigin] = theRoom.formerOrigins;
const httpsOrigin = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value && !url.username && !url.password ? url.origin : null;
  } catch { return null; }
};
export function roomShopOrigin(env = process.env) {
  const raw = env?.ROOM_PUBLIC_ORIGIN;
  if (raw == null || raw === '') return shopOf(env).page.origin;
  const origin = httpsOrigin(raw);
  if (!origin) throw new Error('ROOM_PUBLIC_ORIGIN must be an https origin.');
  if (shopOf(env).quoteOnly && origin !== shopOf(env).page.origin) throw new Error('Quote origin must repeat its reviewed address.');
  return origin;
}
export function roomShopOrigins(env = process.env) {
  return [...new Set([roomShopOrigin(env), ...(shopOf(env).formerOrigins ?? [])])];
}
export function roomCorsOrigin(requestOrigin, env = process.env) {
  return roomShopOrigins(env).includes(requestOrigin) ? requestOrigin : roomShopOrigin(env);
}
const roomShopHost = origin => new URL(origin).host;
function roomSiteBound(site, env) {
  const hosts = roomShopOrigins(env).map(roomShopHost);
  return Array.isArray(site?.domains) && site.domains.some(domain => hosts.includes(domain));
}
const textFields = shop => Object.values(shop.page.text);
const shopLocales = shop => shop.page.danishOnly ? ['da'] : ['da', 'en'];
// The rules keep two languages. A shop that writes only Danish may not send or receive an English text at all.
const inBothLanguages = (shop, value) => !shop.page.danishOnly ? value : hasEnglish(value) ? null : danishTwice(value);
const roomReviewLocales = ['sv', 'nb', 'de', 'fi', 'nl'];
const publishedAtPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
// Authy decides who works in the Room's CMS, through the person's role in the whole shop organization: an employee
// saves drafts and an administrator also releases them. The CMS service checks the same role on every call.
function roomRole(identity, config, shop) {
  if (Object.hasOwn(identity, 'authy_kind')) return null;
  if (shop.quoteOnly) {
    const grants = Array.isArray(identity.authy_roles) ? identity.authy_roles : [];
    return identity.sub === config.owner && grants.some(grant => grant?.org === config.target.organizationId &&
      !Object.hasOwn(grant, 'filial') && ['admin','employee'].includes(grant.role)) ? 'owner' : null;
  }
  if (identity.sub === config.owner) return 'owner';
  // Only HER NORDIC has a reviewed organization-wide staff policy. Other shops stay owner-only.
  if (shop.installation !== theRoom.installation) return null;
  const role = organizationRole(identity, config.target.organizationId);
  return Object.hasOwn(roomStaffOperations, role) ? role : null;
}
const roomBrowser = shop => ({
  shop, name: shop.page.brand + ' CMS', page: '/cms/', api: '/api/cms/room/', auth: '/auth/room-cms',
  cookies: { session: '__Host-room-cms', refresh: '__Host-room-cms-refresh', login: '__Host-room-cms-login' },
  ...(shop.quoteOnly && { api: '/api/cms/quote/', auth: '/auth/quote-cms',
    cookies: { session: '__Host-quote-cms', refresh: '__Host-quote-cms-refresh', login: '__Host-quote-cms-login' } }),
  document: shop.page.document,
  // A shop translates its text fields between its two languages, and nothing else.
  translation: shop.page.danishOnly ? undefined
    : Object.freeze({ pairs: [['da', 'en'], ['en', 'da']], limit: textFields(shop).length }),
  allowIdentity: (identity, config) => roomRole(identity, config, shop) !== null,
  settings(env) {
    const config = platformCmsSettings(env);
    if (!config || env.ROOM_CMS_BROWSER !== 'true' || (shop.quoteOnly ? env.AUTHY_CLIENT_ID != null : env.AUTHY_CLIENT_ID !== shop.shopClient) ||
        config.clientId !== shop.client || config.clientId === websiteCmsClient ||
        config.target.organizationId !== shop.organization || config.target.installationId !== shop.installation ||
        config.catalogueVersion !== shop.catalogueVersion || env.ROOM_CMS_OWNER_OBJECT_ID !== shop.owner ||
        [config.clientId, shop.shopClient, websiteCmsClient, shop.organization].includes(config.target.installationId)) return null;
    try { roomShopOrigin(env); } catch { return null; }
    return { ...config, owner: shop.owner, target: { ...config.target, applicationId: 'shoppy' } };
  },
});

class CmsProblem extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

const admittedCodes = new Map([
  ['unknown_operation', 404], ['forbidden', 403], ['feature_disabled', 403], ['stale_catalogue', 409], ['catalogue_unavailable', 409],
  ['stale_version', 409], ['idempotency_key_reused', 409], ['invalid_field', 400], ['invalid_content', 400],
  ['invalid_request', 400], ['unknown_entry', 404], ['revision_not_found', 404], ['stale_revision', 409], ['invalid_transition', 409], ['write_conflict', 409],
  ['campaign_ended', 400], ['unavailable_image', 400],
]);
// Argos answers through the CMS. The CMS waits 90 seconds, which covers Argos starting from zero
// replicas, and Cloudflare waits 100 seconds for this origin, so the proxy waits in between.
// One deadline for the whole translate request, counted from when it reaches this Worker. The CMS waits
// up to 90 s for Argos, and Cloudflare ends any answer after 100 s, so sign-in, the site lookup and
// translate together stay under 95 s.
const translationDeadlineMs = 95_000;
const translationCodes = new Map([...admittedCodes, ['unknown_operation', 404], ['translation_unavailable', 503],
  ['translation_timeout', 504], ['payload_too_large', 413], ['result_too_large', 413]]);
const roomProposalCodes = new Map([...translationCodes, ['invalid_translation', 502], ['incomplete_source', 400]]);
const roomReviewOperations = ['locale-review-read', 'locale-review-record', 'locale-review-edit'];
const roomReviewCodes = new Map([...roomProposalCodes, ['catalogue_unavailable', 503], ['stale_locale_policy', 400], ['invalid_locale', 400]]);
const articleCodes = new Map([...admittedCodes, ['not_found', 404], ['idempotency_conflict', 409], ['store_unavailable', 503]]);
const reviewKey = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{8,90}$/.test(value);
const reviewText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 1200;

// Each editor names the language pairs it may ask for and how many texts one call carries.
// Only from, to and the texts reach the CMS, never a document or a draft.
const translationTextLength = 1200;
// The body must fit every request the rules accept: a character can take six bytes as JSON (\u0001).
const translationBodyLimit = ({ limit }) => 64 * 1024 + limit * translationTextLength * 6;
export function translationInput(body, { pairs, limit }) {
  const texts = body?.texts;
  if (!pairs.some(([from, to]) => body?.from === from && body?.to === to) || !Array.isArray(texts) ||
      texts.length < 1 || texts.length > limit ||
      texts.some(text => typeof text !== 'string' || !text.trim() || text.length > translationTextLength)) return null;
  return { from: body.from, to: body.to, texts };
}

async function sendOperation(fetcher, backendOrigin, operation, input, token, signal,
  { timeout = 6000, admitted = admittedCodes, upload } = {}) {
  const deadline = AbortSignal.timeout(timeout);
  const response = await fetcher(new URL('/api/cms/v2/' + operation, backendOrigin), {
    method: 'POST', redirect: 'manual', signal: AbortSignal.any([signal, deadline]),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': upload?.type ?? 'application/json', Accept: 'application/json' },
    // A film passes through as it arrives. Only the CMS holds it whole.
    ...(upload ? { body: upload.body, duplex: 'half' } : { body: JSON.stringify(input) }),
  });
  if (response.status === 401) throw new CmsProblem('sign_in_required', 401);
  if (response.status === 403) throw new CmsProblem('forbidden', 403);
  const type = response.headers.get('Content-Type');
  if (response.redirected || !type?.startsWith('application/json')) throw new CmsProblem('platform_unavailable', 503);
  let payload;
  try { payload = await readJson(response, { limit: 1_048_576 }); }
  catch {
    // readJson hides why the body ended, so ask the deadline itself.
    if (deadline.aborted) throw deadline.reason;
    throw new CmsProblem('platform_unavailable', 503);
  }
  if (!response.ok) {
    const code = payload?.error?.code;
    if (response.status === 413 && code === 'invalid_request') throw new CmsProblem('request_too_large', 413);
    if (admitted.get(code) === response.status) throw new CmsProblem(code, response.status);
    throw new CmsProblem('platform_unavailable', 503);
  }
  return payload;
}

const projectionLimit = 256 * 1024;
// The CMS writes a Danish letter as six bytes, so a full 256 KB draft can arrive three times as large.
const modulesProjectionLimit = 1024 * 1024;
const mediaLimit = 4 * 1024 * 1024;
const mediaTypes = ['image/png', 'image/webp', 'video/mp4'];
const roomProjectionHeaders = (requestOrigin, env) => ({
  'Access-Control-Allow-Origin': roomCorsOrigin(requestOrigin, env), Vary: 'Origin', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
});
const projectJson = (body, status, requestOrigin, env) => Response.json(body, { status, headers: roomProjectionHeaders(requestOrigin, env) });
const exactKeys = (value, keys) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
// This read-only result is not a publishable locale map. Only the exact
// backend-generated source-bound job may be displayed in an owner review.
function roomLocaleProposalResult(result, input, roomTextFields) {
  const sha = value => typeof value === 'string' && hex.test(value);
  if (!exactKeys(result, ['reviewOnly', 'reviewRequired', 'document', 'catalogueVersion', 'expectedVersion',
    'sourceRevision', 'sourceLocale', 'locale', 'provider', 'providerJobId', 'requestSha256', 'resultSha256', 'fields']) ||
      result.reviewOnly !== true || result.reviewRequired !== true || result.document !== input.document ||
      result.catalogueVersion !== input.catalogueVersion || result.expectedVersion !== input.expectedVersion ||
      result.sourceRevision !== input.revision || result.sourceLocale !== 'en' || result.locale !== input.locale ||
      result.provider !== 'argos' || !uuid(result.providerJobId) || !sha(result.requestSha256) ||
      !sha(result.resultSha256) || !Array.isArray(result.fields) || result.fields.length !== roomTextFields.length)
    return null;
  const validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 1200;
  if (new Set(result.fields.map(field => field?.fieldId)).size !== roomTextFields.length ||
      result.fields.some(field => !exactKeys(field, ['fieldId', 'sourceDa', 'sourceEn', 'sourceSha256', 'proposal']) ||
        !roomTextFields.includes(field.fieldId) || !sha(field.sourceSha256) ||
        ![field.sourceDa, field.sourceEn, field.proposal].every(validText))) return null;
  return result;
}


function roomReviewReceipt(result, sourceRevision = null) {
  return exactKeys(result, ['version', 'revision', 'sourceRevision']) &&
    uuid(result.version) && uuid(result.revision) && uuid(result.sourceRevision) &&
    (sourceRevision === null || sourceRevision === result.sourceRevision) ? result : null;
}
function roomReviewResult(result, input, roomTextFields) {
  if (!exactKeys(result, ['version', 'draft', 'stale', 'reviewOnly', 'reviewRequired']) ||
      result.reviewOnly !== true || result.reviewRequired !== true || typeof result.stale !== 'boolean') return null;
  if (result.draft === null) return result.version === null && result.stale === false ? result : null;
  const draft = result.draft;
  if (!uuid(result.version) || !exactKeys(draft, ['id', 'content', 'actor', 'at']) || !uuid(draft.id)) return null;
  const data = draft.content;
  const sha = value => typeof value === 'string' && hex.test(value);
  if (!exactKeys(data, ['sourceVersion', 'sourceRevision', 'catalogueVersion', 'policyVersion', 'locale', 'translator',
    'providerJobId', 'providerRequestSha256', 'providerResultSha256', 'rawProposalSha256', 'fields']) ||
    !uuid(data.sourceVersion) || !uuid(data.sourceRevision) || !uuid(data.providerJobId) ||
    data.catalogueVersion !== input.catalogueVersion || data.locale !== input.locale || data.translator !== 'argos' ||
    ![data.policyVersion, data.providerRequestSha256, data.providerResultSha256, data.rawProposalSha256].every(sha) ||
    !Array.isArray(data.fields) || data.fields.length !== roomTextFields.length ||
    new Set(data.fields.map(field => field?.fieldId)).size !== roomTextFields.length ||
    data.fields.some(field => !exactKeys(field, ['fieldId', 'sourceSha256', 'raw', 'edited']) ||
      !roomTextFields.includes(field.fieldId) || !sha(field.sourceSha256) || !reviewText(field.raw) || !reviewText(field.edited))) return null;
  // Actor identity and audit time are unnecessary for editing; keep them on the private backend.
  return { ...result, draft: { id: draft.id, content: data } };
}


function publishedRoomText(value) {
  return value?.kind === 'plain' && typeof value.text === 'string' && value.text.length >= 1 && value.text.length <= 1200
    ? { kind: 'plain', text: value.text } : null;
}

function projectRoomPublished(body, shop) {
  if (!exactKeys(body, ['schemaVersion', 'target', 'document', 'revision', 'catalogueVersion', 'publishedAt', 'locales'])) return null;
  if (body.schemaVersion !== 'v2' || body.document !== shop.page.document || body.catalogueVersion !== shop.catalogueVersion) return null;
  if (!uuid(body.revision) || !publishedAtPattern.test(body.publishedAt ?? '')) return null;
  if (!exactKeys(body.target, ['organizationId', 'applicationId', 'installationId'])) return null;
  if (body.target.organizationId !== shop.organization || body.target.applicationId !== 'shoppy' || body.target.installationId !== shop.installation) return null;
  if (!exactKeys(body.locales, shopLocales(shop))) return null;
  const locales = {};
  for (const locale of shopLocales(shop)) {
    const row = body.locales[locale];
    if (!exactKeys(row, ['fields']) || !exactKeys(row.fields, textFields(shop))) return null;
    const fields = {};
    for (const id of textFields(shop)) {
      const field = publishedRoomText(row.fields[id]);
      if (!field) return null;
      fields[id] = field;
    }
    locales[locale] = { fields };
  }
  return {
    schemaVersion: 'v2',
    target: { organizationId: shop.organization, applicationId: 'shoppy', installationId: shop.installation },
    document: shop.page.document, revision: body.revision, catalogueVersion: shop.catalogueVersion, publishedAt: body.publishedAt, locales,
  };
}


export function projectRoomModules(body, shop = theRoom) {
  // A shop with product groups, or with Danish alone, always publishes v6. No other shop does.
  const { danishOnly, groups, labels } = shop.page;
  const version = danishOnly || groups ? Number(body?.schemaVersion === 'room-modules-v6') * 6
    : ['room-modules-v1', 'room-modules-v2', 'room-modules-v3', 'room-modules-v4', 'room-modules-v5'].indexOf(body?.schemaVersion) + 1;
  // The rules refuse every field they do not name, so a layout that passes them carries nothing else.
  const keys = ['schemaVersion', 'installationId', 'document', 'revision', 'blocks'];
  if (version === 4 || version >= 5 && Object.hasOwn(body, 'labels')) keys.push('labels');
  if (groups) keys.push('groups');
  const layout = version && inBothLanguages(shop, body);
  if (!layout || !exactKeys(layout, keys) || keys.includes('labels') && !(labels && validRoomLabels(layout.labels)) ||
      groups && !validRoomGroups(layout.groups) ||
      body.installationId !== shop.installation || body.document !== shop.page.document || !uuid(body.revision) ||
      !validRoomBlocks(layout.blocks) || roomModulesVersion(layout.blocks) > version) return null;
  return body;
}

export async function readRoomModulesPublished(fetcher, backendOrigin, signal, accept, requestOrigin, env) {
  // Validate the entire revision before projecting only what this reader can display.
  const supports = version => accept?.split(',').some(entry => {
    const [type, ...parameters] = entry.toLowerCase().split(';').map(part => part.trim());
    if (type !== 'application/vnd.shoppy.room-modules.v' + version + '+json') return false;
    if (!parameters.length) return true;
    // A positive HTTP quality weight opts in. Do not upgrade a refusal or a malformed range.
    const weight = parameters[0].match(/^q=(1(?:\.0{0,3})?|0\.[0-9]{1,3})$/);
    return parameters.length === 1 && weight && Number(weight[1]) > 0;
  });
  const response = await readRoomPublished(fetcher, backendOrigin, signal, roomModulesPublishedPath, body => {
    const layout = projectRoomModules(body, shopOf(env));
    if (!layout || supports(5) || !['room-modules-v4', 'room-modules-v5'].includes(layout.schemaVersion)) return layout;
    const {installationId, document, revision, labels} = layout;
    const blocks = layout.blocks.filter(block => roomModulesVersion([block]) <= 3).slice(0, roomBlockLimit);
    const legacy = {schemaVersion:'room-modules-v3', installationId, document, revision, blocks};
    return labels && supports(4) ? {...legacy, schemaVersion:'room-modules-v4', labels} : legacy;
  }, modulesProjectionLimit, requestOrigin, env);
  response.headers.append('Vary', 'Accept');
  return response;
}

const mediaUnavailable = () => new CmsProblem('platform_unavailable', 503);

// Shoppy owns the buy box. Only this public product can supply the locked context around a private draft.
// The two calls to the shop never carry the editor's session, request body, or any draft text.
const roomShopApi = env => new URL('/api/shop/' + shopOf(env).page.site + '/', roomShopOrigin(env));
const shopUrl = (path, env) => new URL(path, roomShopApi(env));
const productKey = key => typeof key === 'string' && hex.test(key);
const productImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const positive = value => Number.isSafeInteger(value) && value > 0;
const words = value => typeof value === 'string' ? value.trim() : '';

function productSummary(shop, site, sku, locale = 'da') {
  if (shop?.site !== site || shop.currency !== 'DKK' || !Array.isArray(shop.catalogue)) return null;
  const offers = shop.catalogue.filter(item => item?.sku === sku);
  if (offers.length !== 1) return null;
  const {name, priceMinor, sale, available, productId, version, media, imageKey, mediaAlt} = offers[0];
  if (!uuid(productId) || !positive(version) || !words(name) || !positive(priceMinor) ||
      !Number.isSafeInteger(available) || available < 0) return null;
  // Match Shoppy's unitNow. A multi-buy offer does not change the price of one blender.
  const reduced = sale?.units === 1 && positive(sale.priceMinor) && positive(sale.beforeMinor) &&
    sale.beforeMinor > sale.priceMinor && positive(sale.percentBp) && sale.percentBp <= 10_000 &&
    sale.payQuantity === null && typeof sale.introductory === 'boolean' &&
    typeof sale.endsOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sale.endsOn) &&
    Number.isFinite(Date.parse(sale.endsOn)) && new Date(sale.endsOn).toISOString().startsWith(sale.endsOn);
  const images = [];
  if (Array.isArray(media) && media.length) {
    for (const item of media.slice(0, 12)) {
      if (!['image', 'video'].includes(item?.kind) || !productKey(item.key)) continue;
      const key = item.kind === 'video' ? item.poster : item.key;
      if (productKey(key)) images.push({key, alt: words(item.alt) || name, source: 'media'});
    }
  } else if (productKey(imageKey)) images.push({key: imageKey, alt: words(mediaAlt) || name, source: 'pictures'});
  const product = shop.product?.sku === sku ? shop.product : null;
  return {name, priceMinor: reduced ? sale.priceMinor : priceMinor, available, images,
    canBuy: shop.payment === 'stripe' && shop.paymentMode === 'live',
    description: locale === 'en' && product?.language !== 'en' ? '' : words(product?.description), specifications: words(product?.specifications), deliveryNote: words(product?.deliveryNote)};
}

async function readPublicShopJson(fetcher, url, signal) {
  const response = await fetcher(url, { method: 'GET', redirect: 'manual', credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), headers: { Accept: 'application/json' } });
  if (response.status !== 200 || response.redirected ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    await response.body?.cancel().catch(() => {});
    throw mediaUnavailable();
  }
  return readJson(response, { limit: 1_048_576 });
}

// Prefer the configured storefront. During the move the previous host may still be the one that answers.
async function publicShopJson(fetcher, url, signal, env) {
  let failure;
  for (const origin of roomShopOrigins(env)) {
    try { return await readPublicShopJson(fetcher, new URL(url.pathname + url.search, origin), signal); }
    catch (error) { failure = error; }
  }
  throw failure ?? mediaUnavailable();
}

function articleImage({heroAssetId, heroAlt}, site) {
  const alt = words(heroAlt);
  if (productKey(heroAssetId)) return {source:'media', key:heroAssetId, alt};
  if (site && siteKey(heroAssetId) && Object.hasOwn(site.presets, heroAssetId)) return {preset:heroAssetId, alt};
}

// Keep Shoppy's related articles in their storefront order. The editor needs no links, authors or identifiers.
function relatedArticles(feed, locale, productId, site) {
  if (!Array.isArray(feed?.items)) return [];
  const matches = item => Array.isArray(item.relatedProductIds) &&
    item.relatedProductIds.some(id => words(id).toLowerCase() === productId.toLowerCase());
  return feed.items.filter(item => item?.locale === locale && words(item.title) && Number.isFinite(Date.parse(item.publishedAt)))
    .sort((a, b) => Number(matches(b)) - Number(matches(a)) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 3).map(item => ({title: words(item.title), intro: words(item.intro), image: articleImage(item, site)}));
}

// The storefront's description of its own pages. A shop that writes only Danish shows no English here either.
function shopProfile(profile, env) {
  const { danishOnly, site } = shopOf(env).page;
  const read = danishOnly ? danishTwice(profile) : profile;
  return validSiteProfile(read, site) ? read : null;
}

// Fixed public reads only. The site binding above owns both the API origin and the
// installation. A private draft is never transmitted to the storefront.
async function sitePreview(fetcher, body, signal, env) {
  if (!exactKeys(body, ['context', 'document'])) return error('invalid_request', 400);
  const get = path => publicShopJson(fetcher, shopUrl(path, env), signal, env).catch(() => null);
  const [site, feed, catalogue, english, promos, flags, club] = await Promise.all([
    get('cms/site').then(profile => shopProfile(profile, env)), get('editorial'), get('storefront'),
    shopLocales(shopOf(env)).includes('en') ? get('storefront?locale=en') : null, get('banner'),
    get('/api/room-newsletter-enabled'), get('/api/room-club-enabled'),
  ]);
  if (!site) throw mediaUnavailable();
  const productsFor = shop => shop?.site === site.site && Array.isArray(shop.catalogue)
    ? shop.catalogue.slice(0, 100).flatMap(item => {
      if (!words(item?.sku)) return [];
      const offer = productSummary({...shop, catalogue:[item]}, site.site, item.sku);
      if (!offer) return [];
      return [{featured:item.sku === site.featuredSku, name:offer.name, priceMinor:offer.priceMinor,
        image:offer.images[0], canBuy:offer.canBuy && offer.available > 0}];
    }) : [];
  const articles = (Array.isArray(feed?.items) ? feed.items : []).filter(card =>
    site.locales.includes(card?.locale) && articleSlug(card.slug) && words(card.title) &&
    Number.isFinite(Date.parse(card.publishedAt))).sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 200).map(card => ({
      slug:card.slug, locale:card.locale, title:words(card.title), intro:words(card.intro),
      image:articleImage(card, site),
    }));
  const banner = promos?.banner;
  const destination = banner?.options?.hrefEn || banner?.options?.href || '';
  const fallback = /^\/(?:en\/products|produkter)\/[a-z0-9-]+\/?$/.test(destination) ? 'See product'
    : /^\/(?:en\/products|produkter)\/?$/.test(destination) ? 'See all products' : '';
  const promotion = banner?.options?.enabled === true && words(banner.text?.da) &&
    (banner.endsAt === null || Date.parse(banner.endsAt) > Date.now()) ? {
      da:words(banner.text.da), en:words(banner.text.en), endsAt:banner.endsAt,
      link:banner.options.link ? {da:words(banner.options.link.da), en:words(banner.options.link.en) || fallback} : null,
    } : null;
  const {version, brand, featuredSku, locales, theme, defaults, presets, pages} = site;
  const answer = {profile:{version, brand, featuredSku, site:site.site, locales, theme, defaults, heroImage:site.heroImage,
    productVideos:site.productVideos, shopOrigin: roomShopOrigin(env), presets:Object.fromEntries(Object.keys(presets).map(key => [key, true])),
    pages:pages.map(({id, title, sections, locales, standalone}) => ({id, title, sections, locales, standalone:standalone === true}))},
    products:{da:productsFor(catalogue), en:productsFor(english)}, articles, promotion,
    newsletter:flags?.enabled === true, club:club?.enabled === true};
  return json(shopOf(env).page.danishOnly ? danishAlone(answer) : answer);
}

const articleSlug = value => typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
async function articlePreview(fetcher, body, signal, env) {
  if (!exactKeys(body, ['context', 'document', 'slug', 'locale']) || !articleSlug(body.slug) ||
      !shopLocales(shopOf(env)).includes(body.locale)) return error('invalid_request', 400);
  const url = shopUrl('editorial/articles/' + body.slug, env);
  if (body.locale === 'en') url.searchParams.set('locale', body.locale);
  const {article} = await publicShopJson(fetcher, url, signal, env);
  const input = article?.input;
  if (input?.slug !== body.slug || input.locale !== body.locale || !Array.isArray(input.body)) throw mediaUnavailable();
  return json({paragraphs:input.body.slice(0,100).map(block => ({
    heading:block?.type === 'heading2', text:words(block?.text) || words(block?.label) || words(block?.caption),
    items:Array.isArray(block?.items) ? block.items.slice(0,100).map(words) : [],
  }))});
}

async function roomProductPreview(fetcher, body, signal, env) {
  const useProfile = body.useProfile === true;
  const bound = shopOf(env);
  if (!exactKeys(body, ['context', 'document', 'locale', ...(useProfile ? ['useProfile'] : [])]) || !shopLocales(bound).includes(body.locale))
    return error('invalid_request', 400);
  // Existing editors still use their original bound SKU. Current editors select no SKU or host.
  const site = useProfile ? shopProfile(await publicShopJson(fetcher, shopUrl('cms/site', env), signal, env), env) : null;
  if (useProfile && !site?.locales.includes(body.locale)) throw mediaUnavailable();
  const sku = site?.featuredSku ?? bound.page.blender?.sku;
  if (!sku) throw mediaUnavailable();
  const url = shopUrl('storefront', env);
  if (body.locale === 'en') url.searchParams.set('locale', 'en');
  url.searchParams.set('productSku', sku);
  const shop = await publicShopJson(fetcher, url, signal, env).catch(() => null);
  const summary = productSummary(shop, bound.page.site, sku, body.locale);
  if (!summary) throw mediaUnavailable();
  const feed = await publicShopJson(fetcher, shopUrl('editorial', env), signal, env).catch(() => null);
  return json({...summary, shopOrigin: roomShopOrigin(env),
    articles: relatedArticles(feed, body.locale, shop.catalogue.find(item => item?.sku === sku).productId, site)});
}

async function roomProductPicture(fetcher, body, signal, env) {
  if (!exactKeys(body, ['context', 'document', 'source', 'key']) ||
      !['media', 'pictures'].includes(body.source) || !productKey(body.key)) return error('invalid_request', 400);
  return shopMedia(fetcher, shopUrl(body.source + '/' + body.key, env),
    { method: 'GET', credentials: 'omit', headers: { Accept: productImageTypes.join(', ') } },
    signal, { types: productImageTypes, limit: 12 * 1024 * 1024 }, env);
}

// Only a picture or clip of an approved type leaves here, with the headers a player needs and no others.
async function roomMedia(fetcher, url, init, signal, { types = mediaTypes, limit = mediaLimit } = {}) {
  let response;
  try {
    response = await fetcher(url, { ...init, redirect: 'manual',
      signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(15_000)]) });
  } catch { throw mediaUnavailable(); }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const sent = [200, 206].includes(response.status) && !response.redirected && types.includes(type);
  if (!sent && response.status !== 416) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401) throw new CmsProblem('sign_in_required', 401);
    if (response.status === 403) throw new CmsProblem('forbidden', 403);
    if (response.status === 404) throw new CmsProblem('not_found', 404);
    throw mediaUnavailable();
  }
  const bytes = sent ? await readLimited(response, limit) : new Uint8Array();
  if (!bytes) throw mediaUnavailable();
  if (!sent) await response.body?.cancel().catch(() => {});
  const kept = new Headers({ 'Content-Length': String(bytes.byteLength), 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff' });
  if (sent) kept.set('Content-Type', type);
  for (const name of ['Accept-Ranges', 'Content-Range']) if (response.headers.has(name)) kept.set(name, response.headers.get(name));
  return new Response(bytes, { status: response.status, headers: kept });
}

async function shopMedia(fetcher, url, init, signal, options, env) {
  let failure;
  for (const origin of roomShopOrigins(env)) {
    try { return await roomMedia(fetcher, new URL(url.pathname + url.search, origin), init, signal, options); }
    catch (error) { failure = error; }
  }
  throw failure ?? mediaUnavailable();
}

// Anonymous like the projection. The CMS answers only for media the published layout uses.
// Safari plays a clip only when its Range request is honoured.
export async function readRoomMedia(fetcher = (...args) => globalThis.fetch(...args), backendOrigin, assetId, range, signal) {
  if (!isRoomAsset(assetId)) return error('not_found', 404);
  const wanted = /^bytes=(?:\d+-\d*|-\d+)$/.test(range ?? '') ? { Range: range } : {};
  try {
    return await roomMedia(fetcher, new URL(roomMediaPath + assetId, backendOrigin), { method: 'GET', credentials: 'omit',
      headers: { Accept: mediaTypes.join(', '), 'Accept-Encoding': 'identity', ...wanted } }, signal);
  } catch (failure) {
    return failure instanceof CmsProblem && failure.status === 404 ? error('not_found', 404) : error('platform_unavailable', 503);
  }
}

async function readLimited(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch { return null; }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

// Anonymous on purpose. The shop reads this from the visitor's browser, so the
// answer is checked and written again. A draft, an extra field, or a credential
// is not forwarded.
export async function readRoomPublished(fetcher = (...args) => globalThis.fetch(...args), backendOrigin, signal, path = roomPublishedPath, validate = projectRoomPublished, limit = projectionLimit, requestOrigin, env) {
  const unavailable = () => projectJson({ error: { code: 'platform_unavailable' } }, 503, requestOrigin, env);
  const notPublished = () => projectJson({ error: { code: 'not_published' } }, 404, requestOrigin, env);
  let endpoint;
  try { endpoint = new URL(path, backendOrigin); }
  catch { return unavailable(); }
  if (endpoint.protocol !== 'https:' || endpoint.pathname !== path || endpoint.search || endpoint.username || endpoint.password)
    return unavailable();
  let response;
  try {
    response = await fetcher(endpoint, {
      method: 'GET', redirect: 'manual', credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000),
      headers: { Accept: 'application/json' },
    });
  } catch { return unavailable(); }
  if (response.status === 404) {
    await response.body?.cancel().catch(() => {});
    return notPublished();
  }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || response.redirected || type !== 'application/json') {
    await response.body?.cancel().catch(() => {});
    return unavailable();
  }
  const bytes = await readLimited(response, limit);
  if (!bytes) return notPublished();
  let payload;
  try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { return notPublished(); }
  const projected = validate(payload, shopOf(env));
  return projected ? projectJson(projected, 200, requestOrigin, env) : notPublished();
}

// The website's pictures and films. They belong to the site and not to one of its documents, so no document is read first.
// The CMS may have to start before it answers, and a film takes its time on a slow line.
async function siteMedia(operation, request, { fetcher, backendOrigin, token, type }) {
  const target = siteMediaOperation(operation);
  const call = (input, options) => sendOperation(fetcher, backendOrigin, target, input, token, request.signal,
    { timeout: 20_000, admitted: siteMediaCodes, ...options });
  const answer = body => (body ? json(body) : error('platform_unavailable', 503));
  if (operation === 'media-upload') {
    if (Number(request.headers.get('Content-Length')) > mediaUploadLimits[type]) return error('file_too_large', 413);
    if (!request.body) return error('unsupported_file', 400);
    return answer(siteMediaUploaded(await call(null, { timeout: 90_000, upload: { type, body: request.body } }), type));
  }
  const input = siteMediaInput(operation, await readJson(request, { oversizeStatus: 413 }));
  if (!input) return error('invalid_request', 400);
  if (operation !== 'media-file') return answer(siteMediaView(await call(input)));
  const expected = mediaFileType(input.file);
  return roomMedia(fetcher, new URL('/api/cms/v2/' + target, backendOrigin), { method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: expected },
    body: JSON.stringify(input) }, request.signal, { types: [expected], limit: mediaUploadLimits[expected] });
}

export function withPlatformCms(next, options = {}) {
  return withScopedCms(next, websiteBrowser, options);
}

// Only a separately provisioned Azure origin may opt in. Never call this from
// the MR Software Worker, its editor origin, or the public Shoppy storefront.
export function withRoomTextCms(next, { authy = defaultAuthy, backendOrigin, fetcher, shop = theRoom, privateArticles = false, articlePreviewTickets = null } = {}) {
  if (typeof backendOrigin !== 'string' || !roomPrivateBackendPattern(shop).test(backendOrigin))
    throw new Error('The Room editor requires a dedicated private Azure CMS origin.');
  const handle = withScopedCms(next, roomBrowser(shop), { origin: shop.cmsOrigin, backendOrigin, fetcher, authy, privateArticles, articlePreviewTickets });
  return (request, env, context) => handle(request, { ...env, ROOM_SHOP: shop }, context);
}

function withScopedCms(next, browser, { authy = defaultAuthy, fetcher = (...args) => globalThis.fetch(...args),
  origin = privateOrigin, backendOrigin = platformOrigin, suggest, verifyPublication, homepageLayout = false, privateArticles = false, articlePreviewTickets = null } = {}) {
  // Only the shop editor has a shop.
  const { shop } = browser;
  const scopedSignIn = createAuthySite({
    name: browser.name, home: browser.page, returnPattern: shop ? /^\/cms\/$/ : /^\/backoffice\/cms\/platform\/$/,
    settings: browser.settings, cookies: browser.cookies, pathPrefix: browser.auth, allowIdentity: browser.allowIdentity,
  });
  return async (request, env, context) => {
    const started = Date.now();
    const url = new URL(request.url);
    const page = [browser.page, browser.page.slice(0, -1), browser.page + 'index.html'].includes(url.pathname);
    const api = url.pathname.startsWith(browser.api);
    const signIn = url.pathname.startsWith(browser.auth + '/');
    if (!page && !api && !signIn) return next(request, env, context);
    if (url.origin !== origin || env?.BACKOFFICE_HOST !== url.host) return error('unknown_operation', 404);
    if (env.PLATFORM_CMS_ENABLED !== 'true') return error('unknown_operation', 404);
    const config = browser.settings(env);
    if (!config) return error('platform_cms_unavailable', 503);
    if (signIn) return scopedSignIn.handleAuthRoute(request, url, url.pathname, env, authy);
    if ((page && request.method !== 'GET' && request.method !== 'HEAD') || (api && request.method !== 'POST'))
      return error('method_not_allowed', 405);
    const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    const upload = browser === websiteBrowser && url.pathname === browser.api + 'media-upload' && Object.hasOwn(mediaUploadLimits, type);
    if (api && (url.search || request.headers.get('Origin') !== origin ||
      request.headers.get('X-Requested-With') !== 'MRSoftware' || (type !== 'application/json' && !upload)))
      return error('forbidden', 403);

    // Article authoring is a separate private collection. No production config currently supplies this option.
    const articleOperation = api && url.pathname.slice(browser.api.length).startsWith('room-articles-');
    if (articleOperation && (privateArticles !== true || !shop)) return error('unknown_operation', 404);

    const ticketRequest = articleOperation && [browser.api + 'room-articles-launch', browser.api + 'room-articles-authorize'].includes(url.pathname);
    if (ticketRequest && request.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
    const token = readCookie(request, browser.cookies.session);
    try {
      const identity = token && await authy.validate(token, config);
      if (!identity || (browser.allowIdentity && !browser.allowIdentity(identity, config)) || !await authy.active(token, config))
        return page && wantsSignInPage(request, url.pathname) ? scopedSignIn.signInRedirect(url) : error('sign_in_required', 401);
      if (page) {
        const asset = await env.ASSETS?.fetch(new Request(new URL(browser.page, origin), { method: request.method }));
        if (!asset?.ok) return error('platform_cms_unavailable', 503);
        const privateHeaders = new Headers(headers);
        privateHeaders.set('Content-Type', 'text/html; charset=utf-8');
        privateHeaders.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; " +
          // Both editors show a draft's pictures from memory, because a draft picture has no address of its own.
          "img-src 'self' blob:; media-src blob:; " +
          (shop?.quoteOnly ? "frame-src 'none'; " : shop ? "frame-src " + roomDraftFrameSource(roomShopOrigin(env), shop.page) + "; " : homepageLayout ? "frame-src 'self' about: https://mrsoftware.dk/cms-preview/; " : "") + "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
        return new Response(request.method === 'HEAD' ? null : asset.body, { headers: privateHeaders });
      }

      const operation = url.pathname.slice(browser.api.length);
      if (articleOperation) {
        // Loaded only by the explicitly enabled local fixture. No production image packages this module yet.
        const { articleOperations, reviewedArticleShop, reviewedArticleDomain, reviewedArticleOrigin, articleRole, articleInput, articleScope, mayCallArticle, articleOutput } = await import('./room-article-gateway.mjs');
        if (!reviewedArticleShop(shop, config)) return error('unknown_operation', 404);
        const ticketOperation = operation === 'room-articles-launch' || operation === 'room-articles-authorize';
        if ((!ticketOperation && !articleOperations.includes(operation)) || (ticketOperation && !articlePreviewTickets)) return error('unknown_operation', 404);
        // Article authoring accepts only the existing reviewed portless storefront origins; a configured override is not authority.
        if(!reviewedArticleOrigin(roomShopOrigin(env)))return error('forbidden',403);
        const ticketProtocol = ticketOperation ? await import('./room-article-preview-tickets.mjs') : null;
        const role = articleRole(identity, config.target.organizationId);
        if (!role) return error('forbidden', 403);
        const body = await readJson(request, { oversizeStatus: 413, limit: 72 * 1024 });
        const input = ticketProtocol ? ticketProtocol.articleLaunchInput(operation, body) : articleInput(operation, body);
        if (!input) return error('invalid_request', 400);
        // The current signed browser session is the only credential forwarded to the private CMS.
        const directory = await sendOperation(fetcher, backendOrigin, 'sites', {}, token, request.signal);
        if (!Array.isArray(directory?.sites)) return error('platform_unavailable', 503);
        const matching = directory.sites.filter(site => exact(site?.target, config.target) && reviewedArticleDomain(site, roomShopOrigins(env).map(roomShopHost)));
        if (matching.length !== 1) return error('forbidden', 403);
        if (matching[0].catalogueVersion !== config.catalogueVersion) return error('stale_catalogue', 409);
        let scope = articleScope(role, matching[0].permissions);
        if (!mayCallArticle(input, scope)) return error('forbidden', 403);
        // Global CMS edit authority alone is insufficient: this collection has its own authoring gate.
        // Re-read its private capabilities for each mutation; Platformy repeats the check atomically at the write.
        if (input.mutation) {
          const listInput = { binding: input.binding };
          const capabilities = await sendOperation(fetcher, backendOrigin, 'room-articles-list', listInput, token, request.signal, { admitted: articleCodes });
          const privateList = articleOutput('room-articles-list', capabilities, listInput, scope);
          if (!privateList) return error('platform_unavailable', 503);
          scope = privateList.scope;
          if (!mayCallArticle(input, scope)) return error('forbidden', 403);
        }
        if (ticketProtocol) {
          // Both launch and final body authorization independently re-read the exact saved revision through the private CMS.
          const revision = {binding:input.binding,id:input.id,editToken:input.editToken,version:input.version};
          const answer = await sendOperation(fetcher, backendOrigin, 'room-articles-preview', revision, token, request.signal, {admitted:articleCodes});
          const projected = articleOutput('room-articles-preview', answer, revision, scope);
          if (!projected) return error('stale_version', 409);
          const context = {shop,config,identity,token,scope,signal:request.signal};
          try {
            const ticketAnswer = operation === 'room-articles-launch' ? await articlePreviewTickets.issue(context,input,projected) : await articlePreviewTickets.authorize(context,input,projected);
            if (request.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
            return json(ticketAnswer);
          } catch (failure) {
            if (request.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
            if (failure instanceof ticketProtocol.ArticleTicketError) return error(failure.code,failure.status);
            throw failure;
          }
        }
        const answer = await sendOperation(fetcher, backendOrigin, operation, input, token, request.signal, { admitted: articleCodes });
        const projected = articleOutput(operation, answer, input, scope);
        return projected ? json(projected) : error('platform_unavailable', 503);
      }
      const role = shop ? roomRole(identity, config, shop) : null;
      if (shop && (!role || (role !== 'owner' && !roomStaffOperations[role].includes(operation)))) return error('forbidden', 403);
      if (browser === websiteBrowser && siteMediaOperation(operation) && upload === (operation === 'media-upload'))
        return await siteMedia(operation, request, { fetcher, backendOrigin, token, type });
      if (shop?.quoteOnly && !['open','draft','preview'].includes(operation)) return error('unknown_operation',404);
      const roomRelease = shop && (operation === 'publish-room' || operation === 'rollback-room');
      const translation = Boolean(browser.translation) && operation === 'translate';
      const roomModules = shop && moduleOperations.includes(operation);
      const twoLanguages = shop && !shop.page.danishOnly;
      const roomProposal = twoLanguages && operation === 'locale-proposal';
      const roomReview = twoLanguages && roomReviewOperations.includes(operation);
      if (!['open', 'draft', 'preview'].includes(operation) && !(operation === 'suggest' && suggest) &&
          !(['publish-preview', 'publish-status'].includes(operation) && verifyPublication) && !roomRelease && !translation &&
          !roomModules && !roomProposal && !roomReview)
        return error('unknown_operation', 404);
      const body = await readJson(request, { oversizeStatus: 413, limit: roomModules ? projectionLimit
        : translation ? translationBodyLimit(browser.translation) : 64 * 1024 });
      // Never rebind a page posted from an earlier org, installation, or release catalogue.
      // Resolve an explicit mismatch before even calling the Platform API.
      if (operation !== 'open' && (!exact(body?.context, config.target) || body.context.catalogueVersion !== config.catalogueVersion))
        return error('stale_installation', 409);
      if (shop?.quoteOnly && (operation === 'open' ? !exactKeys(body,[]) : body?.document !== browser.document)) return error('invalid_request',400);
      const call = (op, input) => sendOperation(fetcher, backendOrigin, op, input, token, request.signal);
      const directory = await call('sites', {});
      if (!Array.isArray(directory?.sites)) return error('platform_unavailable', 503);
      const matching = directory.sites.filter(site => exact(site?.target, config.target) &&
        (shop ? roomSiteBound(site, env) : site?.domains?.includes(browser.domain)));
      if (matching.length !== 1 || !matching[0].permissions?.includes('read')) return error('forbidden', 403);
      const site = matching[0];
      if (site.catalogueVersion !== config.catalogueVersion) return error('stale_catalogue', 409);
      // Only a browser with a page pattern may pick its document; The Room stays bound to its one page.
      // API calls that carry a query string are refused above, so the document comes from the body.
      const requested = !browser.documents ? browser.document : (body?.document || browser.document);
      const document = typeof requested === 'string' && (requested === browser.document || browser.documents?.test(requested)) ? requested : null;
      if (!document) return error('invalid_request', 400);
      // The suggester writes homepage modules and publication is verified against the public homepage.
      const homepage = document === browser.document;
      if (!homepage && ['suggest', 'publish-preview', 'publish-status'].includes(operation)) return error('unknown_operation', 404);
      const bound = { target: config.target, document };
      if (roomModules) {
        if (body.document !== browser.document) return error('invalid_request', 400);
        const reads = moduleReads.includes(operation);
        if (!reads && !site.permissions.includes('edit')) return error('forbidden', 403);
        if (['room-modules-publish', 'room-modules-rollback'].includes(operation) && !site.permissions.includes('publish'))
          return error('forbidden', 403);
        if (operation === 'room-article-preview') return await articlePreview(fetcher, body, request.signal, env);
        if (operation === 'room-site-preview') return await sitePreview(fetcher, body, request.signal, env);
        if (operation === 'room-site-picture') {
          if (!exactKeys(body, ['context', 'document', 'preset']) || !siteKey(body.preset)) return error('invalid_request', 400);
          return await shopMedia(fetcher, shopUrl('cms/images/' + body.preset, env),
            {method:'GET', credentials:'omit', headers:{Accept:'image/webp'}}, request.signal, {types:['image/webp'], limit:mediaLimit}, env);
        }
        if (operation === 'room-product-preview') return await roomProductPreview(fetcher, body, request.signal, env);
        if (operation === 'room-product-picture') return await roomProductPicture(fetcher, body, request.signal, env);
        if (operation === 'room-media-list') {
          const { assets } = await call(operation, {}) ?? {};
          return Array.isArray(assets) && assets.every(asset => isRoomAsset(asset?.assetId) && mediaTypes.includes(asset.type))
            ? json({ assets: assets.map(({ assetId, type }) => ({ assetId, type })) }) : error('platform_unavailable', 503);
        }
        if (operation === 'room-media-preview') {
          if (!isRoomAsset(body.assetId)) return error('invalid_request', 400);
          return await roomMedia(fetcher, new URL('/api/cms/v2/' + operation, backendOrigin), { method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: mediaTypes.join(', ') },
            body: JSON.stringify({ assetId: body.assetId }) }, request.signal);
        }
        const input = {};
        if (!reads) {
          if (body.expectedVersion !== null && !uuid(body.expectedVersion)) return error('invalid_request', 400);
          input.expectedVersion = body.expectedVersion;
          if (body.includesV5 === true) input.includesV5 = true;
        }
        if (operation === 'room-modules-draft') {
          const draft = inBothLanguages(shop, { blocks: body.blocks, labels: body.labels, groups: body.groups });
          // A save that leaves the groups out would take the menu away, so the CMS refuses it from a shop that has them.
          if (!draft || Object.hasOwn(body, 'groups') !== Boolean(shop.page.groups)) return error('invalid_request', 400);
          if (!validRoomBlocks(draft.blocks) || roomModulesVersion(draft.blocks) === 5 && !input.includesV5) return error('invalid_content', 400);
          if (Object.hasOwn(body, 'labels')) {
            if (!shop.page.labels || !validRoomLabels(draft.labels)) return error('invalid_content', 400);
            input.labels = body.labels;
          }
          if (shop.page.groups) {
            if (!validRoomGroups(draft.groups)) return error('invalid_content', 400);
            input.groups = body.groups;
          }
          input.blocks = body.blocks;
        }
        if (operation === 'room-modules-publish' || operation === 'room-modules-rollback') {
          if (!uuid(body.revision) || body.confirmed !== true) return error('invalid_request', 400);
          if (body.includesLabels === true) input.includesLabels = true;
          input.revision = body.revision;
          input.confirmed = true;
        }
        // The rollback revision names the current publication. Review the previous layout from
        // the same version, then let Platformy compare the version and revision again on write.
        if (input.includesV5) {
          let blocks = input.blocks;
          if (operation === 'room-modules-rollback') {
            const review = await call('room-modules-read', {reviewRollback: true});
            if (!uuid(input.expectedVersion) || review?.version !== input.expectedVersion ||
                review.publishedRevision !== input.revision) return error('stale_version', 409);
            if (review.previous === null) blocks = []; // Undo the first publication.
            else {
              if (!uuid(review.previous?.revision)) return error('stale_version', 409);
              input.reviewedRevision = review.previous.revision;
              blocks = review.previous.blocks;
            }
          } else if (operation === 'room-modules-publish') {
            blocks = (await call('room-modules-read', {}))?.draft?.blocks;
          }
          blocks = inBothLanguages(shop, blocks);
          if (!validRoomBlocks(blocks)) return error('stale_version', 409);
          if (roomModulesVersion(blocks) === 5) {
            const profile = shopProfile(await publicShopJson(fetcher, shopUrl('cms/site', env), request.signal, env), env);
            if (!profile) throw mediaUnavailable();
            if (!validSiteBlocks(profile, blocks)) return error('invalid_content', 400);
          }
        }
        const answer = await call(operation, input);
        // The CMS and this editor must know the same shop. Otherwise a save could lose a language or the menu.
        if (operation === 'room-modules-read' && (Boolean(answer?.danishOnly) !== Boolean(shop.page.danishOnly) ||
            Boolean(answer?.groupKeys) !== Boolean(shop.page.groups))) return error('stale_installation', 409);
        return json(answer);
      }
      if (operation === 'open') {
        const record = await call('read', bound);
        if (record?.catalogueVersion !== config.catalogueVersion) return error('stale_catalogue', 409);
        return json({
          context: { ...config.target, catalogueVersion: config.catalogueVersion },
          domain: shop ? roomShopHost(roomShopOrigin(env)) : browser.domain,
          canEdit: site.permissions.includes('edit'),
          ...(shop && { canReviewLocales: role === 'owner' && twoLanguages && site.permissions.includes('edit') }),
          canPublish: shop?.quoteOnly ? false : shop ? role !== 'employee' && site.permissions.includes('publish')
            : homepage && Boolean(verifyPublication) && site.permissions.includes('publish'),
          ...(shop?.quoteOnly && { catalogue: await quoteCatalog(fetcher, shop.page.origin, request.signal) }),
          canSuggest: homepage && Boolean(suggest) && site.permissions.includes('edit'), record, document,
        });
      }
      if (operation === 'publish-preview' || operation === 'publish-status') {
        if (!site.permissions.includes('publish')) return error('forbidden', 403);
        if (!uuid(body.revision)) return error('invalid_request', 400);
        if (operation === 'publish-status') {
          const record = await call('read', bound);
          if (record?.catalogueVersion !== config.catalogueVersion) return error('stale_catalogue', 409);
          if (record.publishedRevision !== body.revision) return error('stale_revision', 409);
          return json({revision: body.revision, live: await verifyPublication(body.revision)});
        }
        if (body.confirmed !== true || !uuid(body.expectedVersion) || typeof body.idempotencyKey !== 'string' ||
          !/^[-_a-zA-Z0-9]{8,100}$/.test(body.idempotencyKey)) return error('invalid_request', 400);
        const result = await call('publish-preview', { ...bound, catalogueVersion: config.catalogueVersion,
          revision: body.revision, expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey, confirmed: true });
        if (result?.revision !== body.revision || result.publishedRevision !== body.revision || !uuid(result.version))
          return error('platform_unavailable', 503);
        return json({revision: result.revision, version: result.version});
      }
      if (operation === 'suggest') {
        if (!site.permissions.includes('edit')) return error('forbidden', 403);
        if (!Object.hasOwn(body, 'expectedVersion') ||
          (body.expectedVersion !== null && !uuid(body.expectedVersion))) return error('invalid_request', 400);
        const record = await call('read', bound);
        if (record?.catalogueVersion !== config.catalogueVersion) return error('stale_catalogue', 409);
        if (record.version !== body.expectedVersion) return error('stale_version', 409);
        const input = homepageSuggestionInput(body, record);
        if (!input) return error('invalid_request', 400);
        try {
          const result = await suggest(input, request.signal);
          return json({version: record.version, locale: input.locale, changes: validatedHomepageSuggestion(result, input)});
        } catch { return error('suggestion_unavailable', 503); }
      }
      if (operation === 'draft') {
        if (!site.permissions.includes('edit')) return error('forbidden', 403);
        if ((body.expectedVersion !== null && !uuid(body.expectedVersion)) || typeof body.idempotencyKey !== 'string' ||
          !/^[-_a-zA-Z0-9]{8,100}$/.test(body.idempotencyKey) || body.content?.catalogueVersion !== config.catalogueVersion)
          return error('invalid_request', 400);
        if (shop?.quoteOnly && (!exactKeys(body,['context','document','expectedVersion','idempotencyKey','content']) ||
            !quoteDraft(body.content,config.catalogueVersion))) return error('invalid_content',400);
        return json(await call('draft', { ...bound, catalogueVersion: config.catalogueVersion,
          expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey, content: body.content }));
      }
      if (operation === 'publish-room' || operation === 'rollback-room') {
        if (!site.permissions.includes('publish')) return error('forbidden', 403);
        if (body.confirmed !== true || !uuid(body.revision) || !uuid(body.expectedVersion) || typeof body.idempotencyKey !== 'string' ||
          !/^[-_a-zA-Z0-9]{8,100}$/.test(body.idempotencyKey)) return error('invalid_request', 400);
        if (operation === 'rollback-room' && (!uuid(body.expectedPublishedRevision) || body.expectedPublishedRevision === body.revision))
          return error('invalid_request', 400);
        const input = { ...bound, catalogueVersion: config.catalogueVersion, revision: body.revision,
          expectedVersion: body.expectedVersion, idempotencyKey: body.idempotencyKey, confirmed: true };
        if (operation === 'rollback-room') input.expectedPublishedRevision = body.expectedPublishedRevision;
        const result = await call(operation, input);
        if (!uuid(result?.version) || result.revision !== body.revision || result.publishedRevision !== body.revision)
          return error('platform_unavailable', 503);
        return json({ version: result.version, revision: result.revision, publishedRevision: result.publishedRevision });
      }
      if (roomReview) {
        if (!site.permissions.includes('edit')) return error('forbidden', 403);
        const common = ['context', 'locale'];
        const keys = operation === 'locale-review-read' ? common : operation === 'locale-review-record'
          ? [...common, 'expectedVersion', 'revision', 'expectedReviewVersion', 'key']
          : [...common, 'expectedReviewVersion', 'reviewRevision', 'key', 'edited'];
        if (!exactKeys(body, keys) || !exactKeys(body.context, ['organizationId', 'applicationId', 'installationId', 'catalogueVersion']) ||
            !roomReviewLocales.includes(body.locale)) return error('invalid_request', 400);
        const input = { ...bound, catalogueVersion: config.catalogueVersion, locale: body.locale };
        if (operation === 'locale-review-record') {
          if (!uuid(body.expectedVersion) || !uuid(body.revision) ||
              (body.expectedReviewVersion !== null && !uuid(body.expectedReviewVersion)) || !reviewKey(body.key))
            return error('invalid_request', 400);
          Object.assign(input, { expectedVersion: body.expectedVersion, revision: body.revision,
            expectedReviewVersion: body.expectedReviewVersion, key: body.key });
        } else if (operation === 'locale-review-edit') {
          if (!uuid(body.expectedReviewVersion) || !uuid(body.reviewRevision) || !reviewKey(body.key) ||
              !exactKeys(body.edited, textFields(shop)) || !Object.values(body.edited).every(reviewText))
            return error('invalid_request', 400);
          Object.assign(input, { expectedReviewVersion: body.expectedReviewVersion, reviewRevision: body.reviewRevision,
            key: body.key, edited: body.edited });
        }
        const remaining = started + translationDeadlineMs - Date.now();
        if (remaining < 1000) return error('translation_timeout', 504);
        let result;
        try {
          result = await sendOperation(fetcher, backendOrigin, 'room-' + operation, input, token, request.signal,
            { timeout: remaining, admitted: roomReviewCodes });
        } catch (failure) {
          if (failure?.name === 'TimeoutError') return error('translation_timeout', 504);
          throw failure;
        }
        const reviewed = operation === 'locale-review-read' ? roomReviewResult(result, input, textFields(shop))
          : roomReviewReceipt(result, input.revision ?? null);
        return reviewed ? json(reviewed) : error('platform_unavailable', 503);
      }
      if (roomProposal) {
        if (!site.permissions.includes('edit')) return error('forbidden', 403);
        if (!exactKeys(body, ['context', 'locale', 'expectedVersion', 'revision']) ||
            !exactKeys(body.context, ['organizationId', 'applicationId', 'installationId', 'catalogueVersion']) ||
            !roomReviewLocales.includes(body.locale) || !uuid(body.expectedVersion) || !uuid(body.revision))
          return error('invalid_request', 400);
        const input = { ...bound, catalogueVersion: config.catalogueVersion, expectedVersion: body.expectedVersion,
          revision: body.revision, locale: body.locale };
        const remaining = started + translationDeadlineMs - Date.now();
        if (remaining < 1000) return error('translation_timeout', 504);
        let result;
        try {
          result = await sendOperation(fetcher, backendOrigin, 'room-locale-proposal', input, token, request.signal,
            { timeout: remaining, admitted: roomProposalCodes });
        } catch (failure) {
          if (failure?.name === 'TimeoutError') return error('translation_timeout', 504);
          throw failure;
        }
        const proposed = roomLocaleProposalResult(result, input, textFields(shop));
        return proposed ? json(proposed) : error('translation_unavailable', 503);
      }
      if (operation === 'translate') {
        // Translating writes nothing. The editor saves the answer as an ordinary draft.
        if (!site.permissions.includes('edit')) return error('forbidden', 403);
        const input = translationInput(body, browser.translation);
        if (!input) return error('invalid_request', 400);
        const remaining = started + translationDeadlineMs - Date.now();
        if (remaining < 1000) return error('translation_timeout', 504);
        let result;
        try {
          result = await sendOperation(fetcher, backendOrigin, 'translate', input, token, request.signal,
            { timeout: remaining, admitted: translationCodes });
        } catch (failure) {
          if (failure?.name === 'TimeoutError') return error('translation_timeout', 504);
          throw failure;
        }
        const translations = result?.translations;
        if (result?.from !== input.from || result?.to !== input.to || !Array.isArray(translations) ||
            translations.length !== input.texts.length ||
            translations.some(text => typeof text !== 'string' || !text.trim() || text.length > 2400))
          return error('translation_unavailable', 503);
        return json({ from: input.from, to: input.to, translations });
      }
      if (!uuid(body.revision)) return error('invalid_request', 400);
      if (shop?.quoteOnly) {
        if (!exactKeys(body,['context','document','revision'])) return error('invalid_request',400);
        const result = await call('preview', { ...bound, revision: body.revision });
        if (result?.revision !== body.revision || result.catalogueVersion !== config.catalogueVersion)
          return error('platform_unavailable',503);
        return json({ ...bound, result });
      }
      return json(await call('preview', { ...bound, revision: body.revision }));
    } catch (failure) {
      if (ticketRequest && request.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
      if (failure instanceof CmsProblem) return error(failure.code, failure.status);
      if (failure instanceof AuthyUnavailable) return error('authy_unavailable', 503);
      if (failure instanceof HttpError) return error(failure.status === 413 ? 'request_too_large' : 'invalid_request', failure.status);
      return error('platform_unavailable', 503);
    }
  };
}
