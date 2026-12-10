import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { authyAdapter, authyIssuer } from '../../commercial/server/identity.mjs';
import { dashboardCookies, dashboardVerifier } from '../../dashboard/sign-in.mjs';

// A synthetic Authy for the dashboard, used only by isolated loopback tests: real RS256
// tokens with the fixed issuer, a local key set and an introspection the test controls.
export const dashboardClientId = '99999999-8888-4777-8666-555555555555';
export const dashboardEnv = { DASHBOARD_AUTHY_CLIENT_ID: dashboardClientId };
export const testSubject = '00000000-0000-4000-8000-0000000000d1';

const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(publicKey), kid: 'synthetic-authy', alg: 'RS256' };
const revoked = new Set();
let available = true;
export const introspections = [];

export const testAuthy = authyAdapter({
  server: 'https://authy.example.test',
  keys: createLocalJWKSet({ keys: [jwk] }),
  fetch: async (url, init) => {
    const form = new URLSearchParams(init.body);
    introspections.push(form.get('token'));
    if (!available) throw new TypeError('fetch failed');
    if (new URL(url).pathname !== '/introspect') return new Response('Not found', { status: 404 });
    return Response.json({ active: !revoked.has(form.get('token')) && form.get('client_id') === dashboardClientId });
  },
});

export const verifyTestAccess = dashboardVerifier(testAuthy);
export const revokeToken = token => revoked.add(token);
export const setAuthyAvailable = value => { available = value; };
export const sessionCookie = token => `${dashboardCookies.session}=${token}`;

export function testToken(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ iss: authyIssuer, aud: dashboardClientId, sub: testSubject, iat: now, exp: now + 900, jti: crypto.randomUUID(), ...overrides })
    .setProtectedHeader({ alg: 'RS256', kid: 'synthetic-authy' }).sign(privateKey);
}
