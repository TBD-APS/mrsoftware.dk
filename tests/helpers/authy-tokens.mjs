import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { authyAdapter, authyIssuer } from '../../commercial/server/identity.mjs';
import { commercialSettings, ownerSubject } from './commercial.mjs';

// A synthetic Authy for tests: real RS256 tokens with the fixed issuer, a local key set,
// and introspection and token endpoints the test controls. Nothing here is reachable
// from production.
export async function syntheticAuthy({ clientId = commercialSettings.AUTHY_CLIENT_ID } = {}) {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...await exportJWK(publicKey), kid: 'synthetic-authy', alg: 'RS256', use: 'sig' };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const revoked = new Set();
  const calls = [];
  let available = true;
  let serial = 0;
  const token = (claims = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: authyIssuer, aud: clientId, sub: ownerSubject, iat: now, exp: now + 900, jti: crypto.randomUUID(), authy_access_version: 1, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(privateKey);
  };
  const defaultGrant = async () => ({ access_token: await token(), token_type: 'Bearer', expires_in: 900, refresh_token: `synthetic-refresh-token-${String(++serial).padStart(4, '0')}` });
  let tokenResponse = async () => Response.json(await defaultGrant());
  const send = async (url, init) => {
    const path = new URL(url).pathname;
    const form = Object.fromEntries(new URLSearchParams(init.body));
    calls.push({ path, form });
    if (!available) throw new TypeError('fetch failed');
    if (path === '/introspect') return Response.json({ active: !revoked.has(form.token) && form.client_id === clientId });
    if (path === '/token') return tokenResponse(form);
    return new Response('Not found', { status: 404 });
  };
  return {
    adapter: authyAdapter({ server: 'https://authy.example.test', keys, fetch: send }),
    token, privateKey, keys, calls, defaultGrant,
    revoke: value => revoked.add(value),
    setAvailable: value => { available = value; },
    // The handler returns a Response for POST /token.
    respondToToken: handler => { tokenResponse = handler; },
  };
}
