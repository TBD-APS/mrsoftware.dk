import { createRemoteJWKSet, jwtVerify } from 'jose';

// Backoffice signs people in through Authy, MR Software's issuer. The issuer is fixed:
// no deployment setting can point sign-in at another server.
export const authyIssuer = 'https://authy.mrsoftware.dk';

// The Worker keeps the Authy access token in a host-only HttpOnly cookie, so pages,
// the CMS preview frame, private media and downloads are signed in the same way as
// API requests. Scripts never see the token.
export const sessionCookie = '__Host-mr-backoffice';
export const refreshCookie = '__Host-mr-backoffice-refresh';
export const loginCookie = '__Host-mr-backoffice-login';

const remoteKeySets = new Map();
const emailPattern = /^[^\s@,=]+@[^\s@,=]+\.[^\s@,=]+$/;
const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export class AuthyUnavailable extends Error {
  constructor() { super('Authy could not confirm the sign-in.'); this.name = 'AuthyUnavailable'; }
}

// BACKOFFICE_PEOPLE lists every approved person as `<Authy subject>=<work email>`,
// separated by commas. The subject is the person's Microsoft Entra object ID, which
// Authy puts in `sub`. Backoffice takes the email from this list, never from the token.
export function peopleSettings(env) {
  if (typeof env.BACKOFFICE_PEOPLE !== 'string') return null;
  const entries = env.BACKOFFICE_PEOPLE.split(',');
  if (!entries.length || entries.length > 50) return null;
  const people = new Map(), emails = new Set();
  for (const entry of entries) {
    const parts = entry.split('=');
    if (parts.length !== 2) return null;
    const subject = parts[0].trim().toLowerCase(), email = parts[1].trim().toLowerCase();
    if (!guidPattern.test(subject) || email.length > 254 || !emailPattern.test(email) || people.has(subject) || emails.has(email)) return null;
    people.set(subject, email);
    emails.add(email);
  }
  return { people, allowedEmails: emails };
}

export function identitySettings(env) {
  const people = peopleSettings(env);
  const clientId = typeof env.AUTHY_CLIENT_ID === 'string' ? env.AUTHY_CLIENT_ID.trim().toLowerCase() : '';
  if (!people || !guidPattern.test(clientId)) return null;
  return { ...people, clientId };
}

export function validIdentity(identity) {
  return Boolean(identity) && typeof identity.sub === 'string' && guidPattern.test(identity.sub.toLowerCase());
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie');
  if (!header || header.length > 16384) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

// A programmatic client, such as an MCP client, sends the access token as a Bearer
// header; a browser sends the session cookie.
export function requestToken(request, cookieName = sessionCookie) {
  const header = request.headers.get('Authorization');
  if (header) {
    if (header.length > 16400 || !header.startsWith('Bearer ')) return null;
    const token = header.slice(7);
    return tokenPattern.test(token) ? token : null;
  }
  const token = readCookie(request, cookieName);
  return token && token.length <= 16384 && tokenPattern.test(token) ? token : null;
}

// Mirrors Boney.App's Authy host: RS256 only, the fixed issuer, the registered client
// as audience, and a live introspection on every request so a revoked sign-in stops
// at once. An unreachable Authy refuses the request; it never lets it through.
// Tests pass their own server address, keys and fetch; the token must still name the
// fixed issuer.
export function authyAdapter({ server = authyIssuer, keys, fetch: send = (...args) => globalThis.fetch(...args), timeoutMs = 3000 } = {}) {
  const keySet = () => {
    if (keys) return keys;
    if (!remoteKeySets.has(server)) remoteKeySets.set(server, createRemoteJWKSet(new URL('/.well-known/jwks.json', server)));
    return remoteKeySets.get(server);
  };
  // A redirect is never followed: it arrives as a non-2xx answer and is refused.
  const post = (path, fields, timeout) => send(new URL(path, server), {
    method: 'POST', body: new URLSearchParams(fields), redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    signal: AbortSignal.timeout(timeout),
  });
  const adapter = {
    server,
    async validate(token, settings) {
      if (!settings || typeof token !== 'string' || token.length > 16384 || !tokenPattern.test(token)) return null;
      try {
        const { payload } = await jwtVerify(token, keySet(), {
          issuer: authyIssuer, audience: settings.resource ?? settings.clientId, algorithms: ['RS256'], requiredClaims: ['exp', 'iat', 'sub'],
        });
        if (settings.resource && (payload.aud !== settings.resource || payload.client_id !== settings.clientId || Object.hasOwn(payload, 'authy_kind'))) return null;
        const sub = typeof payload.sub === 'string' ? payload.sub.toLowerCase() : '';
        if (!guidPattern.test(sub) || payload.iat > Math.floor(Date.now() / 1000) + 5) return null;
        return { ...payload, sub };
      } catch {
        return null;
      }
    },
    async active(token, settings) {
      let response;
      try { response = await post('/introspect', { client_id: settings.clientId, token }, timeoutMs); } catch { throw new AuthyUnavailable(); }
      if (!response.ok) throw new AuthyUnavailable();
      let body;
      try { body = await response.json(); } catch { throw new AuthyUnavailable(); }
      return body?.active === true;
    },
    async verify(request, settings) {
      if (settings?.resource && !request.headers.get('Authorization')) return null;
      const token = requestToken(request, settings?.sessionCookie);
      if (!settings || !token) return null;
      const payload = await adapter.validate(token, settings);
      if (!payload || !await adapter.active(token, settings)) return null;
      return { sub: payload.sub };
    },
    redeem(fields) { return post('/token', fields, 10_000); },
  };
  return adapter;
}

// Returns the signed-in person as { sub, email }, or null when nobody is signed in.
// `email` is null when a valid sign-in belongs to someone who is not on
// BACKOFFICE_PEOPLE; the CMS can still admit such a person by subject. An unreachable
// Authy throws AuthyUnavailable.
export async function signedInPerson(request, env, verifyIdentity) {
  const settings = identitySettings(env);
  if (!settings) return null;
  let identity;
  try { identity = await verifyIdentity(request, env); } catch (error) {
    if (error instanceof AuthyUnavailable) throw error;
    identity = null;
  }
  if (!validIdentity(identity)) return null;
  const sub = identity.sub.toLowerCase();
  return { sub, email: settings.people.get(sub) ?? null };
}
