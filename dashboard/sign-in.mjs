import { AuthyUnavailable, authyAdapter, requestToken } from '../commercial/server/identity.mjs';
import { authPrefix, createAuthySite, wantsSignInPage } from '../commercial/server/authy-session.mjs';

// dashboard.mrsoftware.dk signs people in through Authy, as backoffice does, with its
// own Authy client and its own cookies. Who may sign in is decided in Authy: the
// dashboard client starts in managed mode and admits only the people granted access
// there. The Worker checks every request on the dashboard host, not only the private
// development views, because no Cloudflare Access application sits in front any more.
export const dashboardHost = 'dashboard.mrsoftware.dk';
export const dashboardCookies = {
  session: '__Host-mr-dashboard',
  refresh: '__Host-mr-dashboard-refresh',
  login: '__Host-mr-dashboard-login',
};

const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const signInRequired = 'Dashboard sign-in required. Reload the dashboard to sign in.';

// DASHBOARD_AUTHY_CLIENT_ID is the client ID Authy gave the dashboard. It is public
// metadata, not a credential: there is no client secret.
export function dashboardSettings(env) {
  const clientId = typeof env?.DASHBOARD_AUTHY_CLIENT_ID === 'string' ? env.DASHBOARD_AUTHY_CLIENT_ID.trim().toLowerCase() : '';
  return guidPattern.test(clientId) && !/^[0-]+$/.test(clientId) ? { clientId, sessionCookie: dashboardCookies.session } : null;
}

// Authy names a kind on a public account's and a machine's token, and none on a staff member's. Its introspection
// calls all three active, so the dashboard has to tell them apart.
const isStaff = identity => !Object.hasOwn(identity, 'authy_kind');

export const dashboardSite = createAuthySite({
  name: 'the dashboard', home: '/', returnPattern: /^\/(?!auth(?:\/|$))/, settings: dashboardSettings, cookies: dashboardCookies,
  allowIdentity: isStaff,
});

const privateHeaders = {
  'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain; charset=utf-8',
  'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'Cross-Origin-Resource-Policy': 'same-origin',
};
const refuse = (status, text) => new Response(text, { status, headers: privateHeaders });

// One check per request, shared by the host gate and the development views, so a
// request reaches Authy's introspection once.
export function dashboardVerifier(authy = authyAdapter()) {
  const checked = new WeakMap();
  const check = async (request, settings) => {
    const token = settings && requestToken(request, settings.sessionCookie);
    const identity = token ? await authy.validate(token, settings) : null;
    return identity && isStaff(identity) && await authy.active(token, settings) ? { sub: identity.sub } : null;
  };
  const verify = (request, env) => {
    if (!checked.has(request)) checked.set(request, check(request, dashboardSettings(env)));
    return checked.get(request);
  };
  verify.authy = authy;
  return verify;
}

export function withDashboardSignIn(handler, verify = dashboardVerifier()) {
  return async (request, env, context) => {
    const url = new URL(request.url);
    if (url.hostname !== dashboardHost) return handler(request, env, context);
    if (url.pathname.startsWith(authPrefix)) return dashboardSite.handleAuthRoute(request, url, url.pathname, env, verify.authy);
    if (!dashboardSettings(env)) return refuse(503, 'Dashboard sign-in is not configured.');
    let signedIn;
    try { signedIn = await verify(request, env); } catch (error) {
      if (error instanceof AuthyUnavailable) return refuse(503, 'Sign-in could not be checked right now. Try again shortly.');
      throw error;
    }
    if (!signedIn) return wantsSignInPage(request, url.pathname) ? dashboardSite.signInRedirect(url) : refuse(401, signInRequired);
    return handler(request, env, context);
  };
}
