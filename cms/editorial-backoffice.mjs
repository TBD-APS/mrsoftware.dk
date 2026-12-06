import { accessVerifier, identitySettings } from '../commercial/server/identity.mjs';
import { HttpError, readJson } from '../commercial/server/validation.mjs';
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { editorialOperations, editorialPermissions } from './editorial-operations.mjs';
import { handleEditorialMcp } from './editorial-mcp.mjs';

const apiPrefix = '/api/cms/v1/';
const mcpPath = '/mcp/cms';
const backofficeOrigin = 'https://backoffice.mrsoftware.dk';
const bodyLimit = 16_384;
const verifyAccess = accessVerifier();
const statuses = new Map([
  ['forbidden', 403], ['feature_disabled', 403], ['confirmation_invalid', 403], ['confirmation_expired', 403],
  ['unknown_entry', 404], ['revision_not_found', 404], ['unknown_operation', 404],
  ['stale_version', 409], ['stale_revision', 409], ['approval_required', 409], ['invalid_transition', 409],
  ['idempotency_key_reused', 409], ['withdrawn_revision', 409], ['write_conflict', 409], ['store_unavailable', 503],
  ['confirmation_unavailable', 503],
]);

function respond(result, status = 200, extra = {}) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', ...extra };
  return result === null ? new Response(null, { status, headers }) : Response.json(result, { status, headers });
}

const refuse = (code, status, headers) => respond({ error: { code } }, status, headers);

function parseEditorialJson(source) {
  const value = JSON.parse(source);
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

export function withEditorialBackoffice(next, { siteOrigin = backofficeOrigin, authenticate = verifyAccess } = {}) {
  return async (request, env, context) => {
    const url = new URL(request.url);
    const isMcp = url.pathname === mcpPath;
    if (!isMcp && !url.pathname.startsWith(apiPrefix)) return next(request, env, context);
    if (env.CMS_BACKOFFICE_ENABLED !== 'true' || url.origin !== siteOrigin || url.host !== env.BACKOFFICE_HOST) {
      return refuse('unknown_operation', 404);
    }
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== siteOrigin) return refuse('forbidden', 403);
    const actor = await authenticate(request, env);
    if (!actor) return refuse('sign_in_required', 401);
    const permissions = editorialPermissions(env, actor.sub);
    if (!permissions.length) return refuse('forbidden', 403);
    if (request.method !== 'POST') return refuse('method_not_allowed', 405, { Allow: 'POST' });
    if (!isMcp && request.headers.get('X-Requested-With') !== 'MRSoftware') return refuse('forbidden', 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return refuse('invalid_request', 415);

    try {
      const input = await readJson(request, { limit: bodyLimit, parse: parseEditorialJson, oversizeStatus: 413 });
      const { issuer, audience } = identitySettings(env);
      const call = editorialOperations(env, { origin: siteOrigin, issuer, audience, subject: actor.sub, permissions });
      if (isMcp) return await handleEditorialMcp(input, call, request.headers.get('MCP-Protocol-Version'), respond);
      return respond(await call('api', url.pathname.slice(apiPrefix.length), input));
    } catch (error) {
      if (error instanceof HttpError) return refuse('invalid_request', error.status);
      if (error instanceof CmsError) return refuse(error.code, statuses.get(error.code) ?? 400);
      return refuse('internal_error', 500);
    }
  };
}
