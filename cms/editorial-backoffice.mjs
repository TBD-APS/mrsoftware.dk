import { AuthyUnavailable, authyAdapter, authyIssuer, identitySettings, signedInPerson } from '../commercial/server/identity.mjs';
import { noAccessPage, signInRedirect, wantsSignInPage } from '../commercial/server/authy-session.mjs';
import { HttpError, readJson } from '../commercial/server/validation.mjs';
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { canQueueEditorial, canTranslateEditorial, editorialOperations, editorialPermissions } from './editorial-operations.mjs';
import { editorialMcpClientId, editorialMcpClientSetting, editorialMcpMetadataPath, editorialMcpPath, handleEditorialMcp } from './editorial-mcp.mjs';
import { liveFramePath, livePreviewPath, liveStylePrefix, liveTemplatePrefix, serveEditorialFrame } from './editorial-live-preview.mjs';
import { canAskForPictures, picturePreviewPath, showPicture } from './filey-pictures.mjs';
import { privateMediaPath, readEditorialMedia, uploadEditorialMedia } from './editorial-media.mjs';

const apiPrefix = '/api/cms/v1/';
const uiPath = '/backoffice/cms/';
const activityPath = uiPath + 'activity/';
const languagesPath = uiPath + 'languages/';
const backofficeOrigin = 'https://backoffice.mrsoftware.dk';
const bodyLimit = 16 * 1024;
const draftBodyLimit = 64 * 1024;
const productionAuthy = authyAdapter();
const verifyAuthy = (request, env, settings = identitySettings(env)) => productionAuthy.verify(request, settings);
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' };
const statuses = new Map([
  ['forbidden', 403], ['feature_disabled', 403], ['confirmation_invalid', 403], ['confirmation_expired', 403],
  ['unknown_entry', 404], ['translation_job_not_found', 404], ['revision_not_found', 404], ['unknown_operation', 404],
  ['stale_version', 409], ['stale_revision', 409], ['approval_required', 409], ['invalid_transition', 409],
  ['idempotency_key_reused', 409], ['withdrawn_revision', 409], ['write_conflict', 409], ['store_unavailable', 503],
  ['confirmation_unavailable', 503],
  ['translation_rate_limited', 429], ['translation_unavailable', 503], ['invalid_translation', 422],
  ['brief_limit_reached', 409],
  ['pictures_not_connected', 503], ['pictures_unavailable', 503], ['picture_not_found', 404],
  ['media_unavailable', 503], ['media_unsupported', 415], ['media_too_large', 413],
]);

function respond(result, status = 200, extra = {}) {
  const headers = { ...privateHeaders, ...extra };
  return result === null ? new Response(null, { status, headers }) : Response.json(result, { status, headers });
}

const refuse = (code, status, headers) => respond({ error: { code } }, status, headers);

function parseEditorialJson(source, size, isMcp) {
  const value = JSON.parse(source);
  // MCP multiplexes all operations on one route. Only a draft may carry the
  // full bilingual field catalogue, so keep the smaller cap for other tools.
  if (isMcp && size > bodyLimit && !(value?.method === 'tools/call' && value.params?.name === 'cms_v1_draft')) {
    throw new HttpError(413, 'Request body is too large.');
  }
  // With valid JSON, a string followed by a colon is an object key. Decode it
  // before comparing so escaped spellings of the same member are duplicates.
  const scopes = [];
  for (const [token, string, colon] of source.matchAll(/("(?:[^"\\]|\\.)*")\s*(:)?|[{}\[\]]/g)) {
    if (token === '{' || token === '[') {
      scopes.push(token === '{' ? new Set() : null);
      if (scopes.length > 24) throw new SyntaxError('JSON is too deeply nested');
    } else if (token === '}' || token === ']') {
      scopes.pop();
    } else if (colon) {
      const keys = scopes.at(-1);
      const key = JSON.parse(string);
      if (keys.has(key)) throw new SyntaxError('Duplicate JSON member');
      keys.add(key);
    }
  }
  return value;
}

async function serveEditorialUi(request, env, actor, permissions, path, pagePath) {
  if (!['GET', 'HEAD'].includes(request.method)) return refuse('method_not_allowed', 405, { Allow: 'GET, HEAD' });
  if (pagePath && path !== pagePath) {
    const url = new URL(request.url);
    url.pathname = pagePath;
    return respond(null, 308, { Location: url.href });
  }
  const assetHeaders = new Headers(request.headers);
  if (pagePath) {
    for (const header of ['If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) assetHeaders.delete(header);
  }
  const response = await env.ASSETS?.fetch(new Request(request, { headers: assetHeaders }));
  if (!response) return refuse('store_unavailable', 503);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'same-origin');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  const isHtml = pagePath && response.ok && headers.get('Content-Type')?.startsWith('text/html');
  if (isHtml) {
    headers.delete('Content-Length');
    headers.delete('ETag');
    headers.delete('Last-Modified');
    const frameSource = pagePath === livePreviewPath ? "'self'" : "'none'";
    headers.set('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; frame-src ${frameSource}`);
  }
  const asset = new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers });
  if (!isHtml || request.method === 'HEAD' || typeof HTMLRewriter === 'undefined') return asset;
  return new HTMLRewriter().on('[data-editorial]', {
    element(element) {
      if (env.CMS_PUBLISH_ENABLED === 'true' && permissions.includes('publish')) element.setAttribute('data-can-publish', 'true');
      if (env.CMS_AUTHORING_ENABLED === 'true' && permissions.includes('edit')) {
        element.setAttribute('data-can-edit', 'true');
        if (env.EDITORIAL_CMS_MEDIA) element.setAttribute('data-can-upload', 'true');
        if (canTranslateEditorial(env, permissions) || canQueueEditorial(env, permissions)) element.setAttribute('data-can-translate', 'true');
        if (canQueueEditorial(env, permissions)) element.setAttribute('data-can-queue-translation', 'true');
      }
    },
  }).on('[data-backoffice-link]', {
    element(element) {
      if (actor.email) element.removeAttribute('hidden');
    },
  }).transform(asset);
}

export function withEditorialBackoffice(next, { editorialAssets = new Set(), siteOrigin = backofficeOrigin, authenticate = verifyAuthy } = {}) {
  return async (request, env, context) => {
    const url = new URL(request.url);
    const isMcp = url.pathname === editorialMcpPath;
    const isMcpMetadata = url.pathname === editorialMcpMetadataPath;
    const isApi = url.pathname.startsWith(apiPrefix);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
    const normalized = path.toLowerCase();
    const pagePath = [uiPath, livePreviewPath, activityPath, languagesPath].find(page => [page, page.slice(0, -1), page + 'index.html'].includes(normalized));
    const isFrame = normalized === liveFramePath;
    if (normalized.startsWith(liveTemplatePrefix)) return refuse('unknown_operation', 404);
    const enabled = env.CMS_BACKOFFICE_ENABLED === 'true' && url.origin === siteOrigin && url.host === env.BACKOFFICE_HOST;
    const isAsset = enabled && (editorialAssets.has(path) || path.startsWith(liveStylePrefix));
    if (!isMcp && !isMcpMetadata && !isApi && !pagePath && !isFrame && !isAsset) return next(request, env, context);
    if (!enabled) return refuse('unknown_operation', 404);
    const resource = siteOrigin + editorialMcpPath;
    const mcpClient = editorialMcpClientId(env);
    if (isMcpMetadata) {
      if (!mcpClient) return refuse('unknown_operation', 404);
      if (request.method !== 'GET') return refuse('method_not_allowed', 405, { Allow: 'GET' });
      return respond({ resource, authorization_servers: [authyIssuer], bearer_methods_supported: ['header'] });
    }
    if (isMcp && env[editorialMcpClientSetting] && !mcpClient) return refuse('sign_in_unavailable', 503);
    const oauth = isMcp && mcpClient ? { clientId: mcpClient, resource } : undefined;
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== siteOrigin) return refuse('forbidden', 403);
    let person;
    try { person = await signedInPerson(request, env, (input, config) => authenticate(input, config, oauth)); } catch (error) {
      if (error instanceof AuthyUnavailable) return refuse('sign_in_unavailable', 503);
      throw error;
    }
    const actor = person;
    const permissions = actor ? editorialPermissions(env, actor.sub) : [];
    // Shared layout assets still use the standard backoffice access check.
    if (isAsset && !permissions.length) return next(request, env, context);
    const page = pagePath && wantsSignInPage(request, path);
    if (!actor) {
      const challenge = oauth ? { 'WWW-Authenticate': `Bearer resource_metadata="${siteOrigin}${editorialMcpMetadataPath}"` } : undefined;
      return page ? signInRedirect(url) : refuse('sign_in_required', 401, challenge);
    }
    if (!permissions.length) return page ? noAccessPage() : refuse('forbidden', 403);
    if (pagePath || isAsset) return serveEditorialUi(request, env, actor, permissions, path, pagePath);

    try {
      if (isFrame) {
        if (request.method !== 'GET') return refuse('method_not_allowed', 405, { Allow: 'GET' });
        return await serveEditorialFrame(url, env, actor, permissions);
      }
      if (url.pathname.startsWith(privateMediaPath)) {
        const path = url.pathname.slice(privateMediaPath.length);
        if (request.method !== 'POST') return await readEditorialMedia(env.EDITORIAL_CMS_MEDIA, request, path, 'private');
        if (!permissions.includes('edit') || env.CMS_AUTHORING_ENABLED !== 'true' || request.headers.get('X-Requested-With') !== 'MRSoftware') {
          return refuse('forbidden', 403);
        }
        const [entry, kind, extra] = path.split('/');
        if (extra !== undefined) return refuse('unknown_operation', 404);
        return respond(await uploadEditorialMedia(env.EDITORIAL_CMS_MEDIA, request, entry, kind), 201);
      }
      const preview = picturePreviewPath.exec(url.pathname);
      if (preview) {
        if (request.method !== 'GET') return refuse('method_not_allowed', 405, { Allow: 'GET' });
        if (!canAskForPictures(env, permissions)) return refuse('forbidden', 403);
        return await showPicture(env, preview[1]);
      }
      if (request.method !== 'POST') return refuse('method_not_allowed', 405, { Allow: 'POST' });
      if (!isMcp && request.headers.get('X-Requested-With') !== 'MRSoftware') return refuse('forbidden', 403);
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return refuse('invalid_request', 415);
      const limit = isMcp || url.pathname === apiPrefix + 'draft' ? draftBodyLimit : bodyLimit;
      const input = await readJson(request, { limit, parse: (source, size) => parseEditorialJson(source, size, isMcp), oversizeStatus: 413 });
      const { clientId } = oauth ?? identitySettings(env);
      const call = editorialOperations(env, { origin: siteOrigin, issuer: authyIssuer, audience: clientId, subject: actor.sub, permissions });
      if (isMcp) return await handleEditorialMcp(input, call, request.headers.get('MCP-Protocol-Version'), respond,
        { canTranslate: canTranslateEditorial(env, permissions), canQueue: canQueueEditorial(env, permissions), canAskForPictures: canAskForPictures(env, permissions) });
      return respond(await call('api', url.pathname.slice(apiPrefix.length), input));
    } catch (error) {
      if (error instanceof HttpError) return refuse('invalid_request', error.status);
      if (error instanceof CmsError) return refuse(error.code, statuses.get(error.code) ?? 400);
      return refuse('internal_error', 500);
    }
  };
}
