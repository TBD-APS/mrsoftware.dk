import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { readCustomerFeatures } from '../../commercial/server/customer-modules.mjs';

export const customerWorkspace = Object.freeze({ applicationId: 'mrsoftware-website', organization: '11111111-1111-4111-8111-111111111111', registeredClient: '44444444-4444-4444-8444-444444444444' });
export const moduleMetadata = (enabled = true) => ({ schemaVersion: 1, workspace: customerWorkspace, mode: 'authy',
  managementUrl: `https://authy.mrsoftware.dk/apps/${customerWorkspace.registeredClient}/organizations/${customerWorkspace.organization}/features`,
  availability: { scope: { applicationId: 'mrsoftware-website', tenantId: customerWorkspace.organization }, version: 0,
    features: [{ key: 'newsletter-delivery', name: 'Newsletter delivery', description: 'Send explicitly approved newsletters to subscribers with documented consent.', group: 'Newsletter',
      configuredEnabled: enabled, enabled, reason: null, dependencies: [], customImplementation: false }] } });

// Signed synthetic transport for the original SDK; never a deployment identity.
export function authyCustomerFixture() {
  const machine = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const authority = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const issuer = 'https://authy.mrsoftware.dk', nonces = new Set(), tokens = new Set();
  const state = { enabled: true, unavailable: false, revoked: false, foreign: false, wrongConnection: false, badCatalogue: false, exchanges: 0, reads: 0, onRead: null };
  const settings = { AUTHY_FEATURE_CLIENT_ID: customerWorkspace.registeredClient, AUTHY_FEATURE_CUSTOMER_ORGANIZATION: customerWorkspace.organization,
    AUTHY_FEATURE_MACHINE_CLIENT_ID: 'mc_website_metadata', AUTHY_FEATURE_AUDIENCE: '77777777-7777-4777-8777-777777777777',
    AUTHY_FEATURE_CONNECTION_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', AUTHY_FEATURE_PRIVATE_JWK: JSON.stringify(machine.privateKey.export({ format: 'jwk' })) };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const decode = value => JSON.parse(Buffer.from(value, 'base64url').toString());
  const tokenFetcher = async (url, init) => {
    assert.equal(String(url), issuer + '/token'); state.exchanges++;
    const form = new URLSearchParams(init.body), assertion = form.get('client_assertion').split('.'), claims = decode(assertion[1]);
    assert.equal(claims.iss, settings.AUTHY_FEATURE_MACHINE_CLIENT_ID); assert.equal(claims.sub, claims.iss); assert.equal(claims.aud, issuer + '/token');
    assert.equal(claims.exp - claims.iat, 90); assert.equal(nonces.has(claims.jti), false); nonces.add(claims.jti);
    assert.ok(verify('sha256', Buffer.from(assertion.slice(0, 2).join('.')), { key: machine.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(assertion[2], 'base64url')));
    if (state.revoked) return new Response('synthetic-private-connection-detail', { status: 401 });
    const now = Math.floor(Date.now() / 1000);
    const raw = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: issuer, sub: claims.iss, aud: settings.AUTHY_FEATURE_AUDIENCE,
      authy_kind: 'machine', authy_connection: state.wrongConnection ? customerWorkspace.organization : settings.AUTHY_FEATURE_CONNECTION_ID,
      authy_machine_version: 1, authy_security_epoch: 'a'.repeat(43), iat: now, exp: now + 120 });
    const token = raw + '.' + sign('sha256', Buffer.from(raw), authority.privateKey).toString('base64url'); tokens.add(token);
    return Response.json({ access_token: token, token_type: 'Bearer', expires_in: 120 });
  };
  const featureFetcher = async (url, init) => {
    assert.equal(String(url), `${issuer}/api/v1/apps/${customerWorkspace.registeredClient}/organizations/${customerWorkspace.organization}/features`);
    const bearer = new Headers(init.headers).get('Authorization'); assert.ok(bearer?.startsWith('Bearer ')); const token = bearer.slice(7); assert.ok(tokens.has(token));
    const parts = token.split('.'); assert.ok(verify('sha256', Buffer.from(parts.slice(0, 2).join('.')), authority.publicKey, Buffer.from(parts[2], 'base64url')));
    state.reads++; state.onRead?.();
    if (state.unavailable) return new Response('synthetic-private-upstream-detail', { status: 503 });
    const metadata = moduleMetadata(state.enabled);
    return Response.json({ schemaVersion: 1, scope: { applicationId: customerWorkspace.registeredClient,
      tenantId: state.foreign ? '66666666-6666-4666-8666-666666666666' : customerWorkspace.organization }, version: 0,
      features: metadata.availability.features.map(feature => ({ ...feature, dependencies: state.badCatalogue ? ['foreign-module'] : [] })) });
  };
  const reader = (env = settings, signal) => readCustomerFeatures(env, signal, { tokenFetcher, featureFetcher });
  const transport = async request => {
    if (request.url === issuer + '/token') return tokenFetcher(request.url, { body: await request.text(), headers: request.headers });
    if (request.url.startsWith(issuer + '/api/v1/apps/')) return featureFetcher(request.url, { headers: request.headers });
    throw new Error('Unexpected synthetic Authy transport target.');
  };
  return { state, settings, reader, transport };
}
