import { authyIssuer, identitySettings, loginCookie, readCookie, refreshCookie, sessionCookie } from './identity.mjs';

// Backoffice and the development dashboard are Authy relying parties. The Worker runs
// the authorization-code flow with PKCE itself and keeps the tokens in host-only
// HttpOnly cookies. Each site has its own Authy client, cookies and home page:
//
//   /auth/sign-in    starts sign-in and sends the browser to Authy
//   /auth/callback   the registered callback; exchanges the code
//   /auth/refresh    renews an expired access token for a script (same-origin POST)
//   /auth/sign-out   clears the cookies and signs out of Authy (POST)
//   /auth/signed-out confirms the sign-out
//
// There is no client secret. Authy also returns here after its own sign-out.
export const authPrefix = '/auth/';
export const signInPath = '/auth/sign-in';
export const callbackPath = '/auth/callback';
export const refreshPath = '/auth/refresh';
export const signOutPath = '/auth/sign-out';
export const signedOutPath = '/auth/signed-out';

const loginSeconds = 600;
const refreshSeconds = 12 * 60 * 60;
const codePattern = /^[A-Za-z0-9_-]{16,512}$/;
const statePattern = /^[A-Za-z0-9_-]{43}$/;
const verifierPattern = /^[A-Za-z0-9_-]{64}$/;
const refreshPattern = /^[A-Za-z0-9._~+/=-]{16,2048}$/;

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = length => base64url(crypto.getRandomValues(new Uint8Array(length)));
const encodeText = text => base64url(new TextEncoder().encode(text));
const decodeText = text => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0)));
const challenge = async verifier => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));

const privateHeaders = {
  'Cache-Control': 'private, no-store', Pragma: 'no-cache', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'same-origin',
};

const cookie = (name, value, { maxAge, sameSite = 'Lax' }) =>
  `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}`;
const clear = name => cookie(name, '', { maxAge: 0 });

function respond(status, { location, cookies = [], body, type } = {}) {
  const headers = new Headers(privateHeaders);
  if (location) headers.set('Location', location);
  for (const value of cookies) headers.append('Set-Cookie', value);
  if (type) headers.set('Content-Type', type);
  return new Response(body ?? null, { status, headers });
}

const json = (status, body, cookies) => respond(status, { body: JSON.stringify(body), type: 'application/json; charset=utf-8', cookies });

const escape = text => text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

// Small pages that need no session. They load nothing but their own inline style.
// `action` is a link ({ href, label }) or a same-origin POST button ({ post, label }).
// Sign-out answers its POST with a redirect to Authy, which form-action must allow.
function page(status, title, message, action, cookies = [], authyServer = authyIssuer) {
  const control = action.post
    ? `<form method="post" action="${escape(action.post)}"><button type="submit">${escape(action.label)}</button></form>`
    : `<a href="${escape(action.href)}">${escape(action.label)}</a>`;
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow, noarchive"><title>${escape(title)} | MR Software</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#fffcf7;color:#1d1b18}main{max-width:28rem;padding:2rem}h1{font-size:1.5rem;margin:0 0 .5rem}form{margin:0}a,button{display:inline-block;margin-top:1rem;padding:.75rem 1.25rem;border:0;border-radius:999px;background:#d2542a;color:#fff;text-decoration:none;font:inherit;font-weight:600;cursor:pointer}a:focus-visible,button:focus-visible{outline:3px solid #1d1b18;outline-offset:2px}</style></head><body><main><h1>${escape(title)}</h1><p>${escape(message)}</p>${control}</main></body></html>`;
  const response = respond(status, { body, type: 'text/html; charset=utf-8', cookies });
  response.headers.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action ${action.post ? `'self' ${new URL(authyServer).origin}` : "'none'"}; frame-ancestors 'none'`);
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  // A same-origin POST from this page must carry its Origin, which the browser
  // replaces with "null" under no-referrer. Redirects keep no-referrer.
  response.headers.set('Referrer-Policy', 'same-origin');
  return response;
}

export const callbackUrl = url => new URL(callbackPath, url.origin).href;

// A top-level page load without a session goes to sign-in. Scripts, frames and API
// clients get 401 instead, so a redirect never lands inside a frame or a fetch.
export function wantsSignInPage(request, path) {
  if (!['GET', 'HEAD'].includes(request.method) || /^\/(?:api|mcp)(?:\/|$)/i.test(path)) return false;
  const destination = request.headers.get('Sec-Fetch-Dest');
  if (destination) return destination === 'document';
  return (request.headers.get('Accept') ?? '').includes('text/html');
}

// Authy's answer to a code or refresh grant. Anything but a complete Bearer answer with
// a valid access token is treated as unavailable.
async function readGrant(response, settings, adapter, allowIdentity) {
  if (response.status === 400 || response.status === 401) return 'invalid';
  if (!response.ok) return null;
  let body;
  try { body = await response.json(); } catch { return null; }
  if (body?.token_type !== 'Bearer' || typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string' || !refreshPattern.test(body.refresh_token)
      || !Number.isInteger(body.expires_in) || body.expires_in < 1 || body.expires_in > 900) return null;
  const payload = await adapter.validate(body.access_token, settings);
  if (payload && allowIdentity && !allowIdentity(payload, settings)) return 'forbidden';
  return payload ? { payload, ...body } : null;
}

// One signed-in site: `name` is how its pages refer to it, `home` the default return
// page, `returnPattern` the paths a sign-in may return to, `settings(env)` its Authy
// client ({ clientId }) or null, and `cookies` its cookie names.
export function createAuthySite({ name, home, returnPattern, settings: readSettings, cookies, pathPrefix = '/auth', allowIdentity }) {
  const signInPath = pathPrefix + '/sign-in', callbackPath = pathPrefix + '/callback', refreshPath = pathPrefix + '/refresh';
  const signOutPath = pathPrefix + '/sign-out', signedOutPath = pathPrefix + '/signed-out';
  const callbackUrl = url => new URL(callbackPath, url.origin).href;
  // Only a matching path on this host is a valid place to return to.
  function safeReturn(value) {
    if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') || value.startsWith('//') || /[\\\s\u0000-\u001f]/.test(value)) return home;
    try {
      const target = new URL(value, 'https://return.invalid');
      return target.origin === 'https://return.invalid' && returnPattern.test(target.pathname) ? target.pathname + target.search : home;
    } catch { return home; }
  }

  // A valid sign-in for someone who may not use this page.
  const noAccessPage = (clearCookies = [], authyServer) => page(403, `No access to ${name}`,
    'You are signed in, but this account cannot use this page. Ask an administrator for access.',
    { post: signOutPath, label: 'Sign out' }, clearCookies, authyServer);

  function signInRedirect(url) {
    const target = new URL(signInPath, url.origin);
    target.searchParams.set('return', safeReturn(url.pathname + url.search));
    return respond(303, { location: target.pathname + target.search });
  }

  async function startSignIn(url, settings, adapter) {
    const state = randomText(32), verifier = randomText(48);
    const target = new URL('/authorize', adapter.server);
    target.search = new URLSearchParams({
      response_type: 'code', client_id: settings.clientId, redirect_uri: callbackUrl(url),
      code_challenge: await challenge(verifier), code_challenge_method: 'S256', state,
    });
    const pending = `${state}.${verifier}.${encodeText(safeReturn(url.searchParams.get('return')))}`;
    return respond(303, { location: target.href, cookies: [cookie(cookies.login, pending, { maxAge: loginSeconds })] });
  }

  function readPending(request) {
    const value = readCookie(request, cookies.login);
    const [state, verifier, encoded, extra] = value?.split('.') ?? [];
    if (extra !== undefined || !statePattern.test(state ?? '') || !verifierPattern.test(verifier ?? '') || !/^[A-Za-z0-9_-]{1,2800}$/.test(encoded ?? '')) return null;
    try { return { state, verifier, returnTo: safeReturn(decodeText(encoded)) }; } catch { return null; }
  }

  const sessionCookies = grant => [
    cookie(cookies.session, grant.access_token, { maxAge: grant.expires_in }),
    cookie(cookies.refresh, grant.refresh_token, { maxAge: refreshSeconds, sameSite: 'Strict' }),
  ];
  const clearSession = () => [clear(cookies.session), clear(cookies.refresh)];
  const signInAgain = returnTo => ({ href: `${signInPath}?return=${encodeURIComponent(returnTo)}`, label: 'Sign in again' });
  const unavailable = returnTo => page(503, 'Sign-in is unavailable', 'Authy could not be reached. Try again in a moment.', signInAgain(returnTo), [clear(cookies.login)]);

  async function finishSignIn(request, url, settings, adapter) {
    const code = url.searchParams.get('code'), state = url.searchParams.get('state');
    // Authy also sends the browser here after its own sign-out, without a code.
    if (code === null && state === null && !url.searchParams.has('error')) return respond(303, { location: signedOutPath, cookies: [clear(cookies.login)] });
    const pending = readPending(request);
    const returnTo = pending?.returnTo ?? home;
    // Authy answers with an error when, for example, the person has no access to the app.
    if (url.searchParams.has('error')) {
      return page(403, 'Sign-in was refused', `Authy did not sign you in to ${name}. Ask an administrator for access, or try again.`, signInAgain(returnTo), [clear(cookies.login)]);
    }
    if (!pending || state !== pending.state || !codePattern.test(code ?? '')) {
      return page(400, 'Sign-in did not finish', 'The sign-in expired or was started in another tab.', signInAgain(returnTo), [clear(cookies.login)]);
    }
    let response;
    try {
      response = await adapter.redeem({ grant_type: 'authorization_code', client_id: settings.clientId, code, redirect_uri: callbackUrl(url), code_verifier: pending.verifier });
    } catch { return unavailable(returnTo); }
    const grant = await readGrant(response, settings, adapter, allowIdentity);
    // A verified account switch must not leave the previous account active on this site.
    if (grant === 'forbidden') return noAccessPage([clear(cookies.login), ...clearSession()], adapter.server);
    if (grant === 'invalid') return page(400, 'Sign-in did not finish', 'The sign-in expired. Start it again.', signInAgain(returnTo), [clear(cookies.login)]);
    if (!grant) return unavailable(returnTo);
    return respond(303, { location: returnTo, cookies: [clear(cookies.login), ...sessionCookies(grant)] });
  }

  async function refresh(request, url, settings, adapter) {
    if (request.method !== 'POST') return json(405, { error: 'This request method is not supported.' });
    if (request.headers.get('Origin') !== url.origin || request.headers.get('X-Requested-With') !== 'MRSoftware') return json(403, { error: 'Use a same-origin request.' });
    const token = readCookie(request, cookies.refresh);
    if (!token || !refreshPattern.test(token)) return json(401, { error: 'Sign in with an authorized account.' });
    let response;
    try { response = await adapter.redeem({ grant_type: 'refresh_token', client_id: settings.clientId, refresh_token: token }); }
    catch { return json(503, { error: 'Sign-in could not be checked right now. Try again shortly.' }); }
    const grant = await readGrant(response, settings, adapter, allowIdentity);
    if (grant === 'forbidden') return json(403, { error: 'This account cannot use this page.' }, clearSession());
    // A rejected refresh token keeps the cookies: another tab may already hold the
    // renewed pair. The next page load signs in again through Authy.
    if (grant === 'invalid') return json(401, { error: 'Sign in with an authorized account.' });
    if (!grant) return json(503, { error: 'Sign-in could not be checked right now. Try again shortly.' });
    return respond(204, { cookies: sessionCookies(grant) });
  }

  // Sign-out changes state, so it is a same-origin POST: a prefetch or a link from
  // another site cannot sign anybody out. A GET shows the button.
  function signOut(request, url, settings, adapter) {
    if (['GET', 'HEAD'].includes(request.method)) return page(200, `Sign out of ${name}`, 'You will also be signed out of Authy.', { post: signOutPath, label: 'Sign out' }, [], adapter.server);
    if (request.method !== 'POST') return json(405, { error: 'This request method is not supported.' });
    if (request.headers.get('Origin') !== url.origin) return json(403, { error: 'Use a same-origin request.' });
    const cleared = [...clearSession(), clear(cookies.login)];
    if (!settings) return respond(303, { location: signedOutPath, cookies: cleared });
    const target = new URL('/logout', adapter.server);
    target.search = new URLSearchParams({ client_id: settings.clientId, post_logout_redirect_uri: callbackUrl(url) });
    return respond(303, { location: target.href, cookies: cleared });
  }

  async function handleAuthRoute(request, url, path, env, adapter) {
    const settings = readSettings(env);
    // Speculative prefetches (Cloudflare Speed Brain) never start or finish a sign-in.
    if (/prefetch/i.test(request.headers.get('Sec-Purpose') ?? '')) return respond(403);
    if (path === signedOutPath) {
      if (!['GET', 'HEAD'].includes(request.method)) return json(405, { error: 'This request method is not supported.' });
      return page(200, 'You are signed out', `You have left ${name} and Authy.`, { href: signInPath, label: 'Sign in again' });
    }
    if (path === signOutPath) return signOut(request, url, settings, adapter);
    if (path === refreshPath) {
      if (!settings) return json(503, { error: 'Sign-in is not configured.' });
      return refresh(request, url, settings, adapter);
    }
    if (path !== signInPath && path !== callbackPath) return respond(404);
    if (!['GET', 'HEAD'].includes(request.method)) return json(405, { error: 'This request method is not supported.' });
    if (!settings) return page(503, 'Sign-in is unavailable', `Sign-in to ${name} is not configured.`, { href: signInPath, label: 'Try again' });
    return path === signInPath ? startSignIn(url, settings, adapter) : finishSignIn(request, url, settings, adapter);
  }

  return { handleAuthRoute, noAccessPage, safeReturn, signInRedirect };
}

export const backofficeSite = createAuthySite({
  name: 'backoffice', home: '/backoffice/', returnPattern: /^\/backoffice(?:\/|$)/, settings: identitySettings,
  cookies: { session: sessionCookie, refresh: refreshCookie, login: loginCookie },
});
export const { handleAuthRoute, noAccessPage, safeReturn, signInRedirect } = backofficeSite;
