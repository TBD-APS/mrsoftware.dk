const VERSION = /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
const REVISION = /^[a-f0-9]{40}$/;

// Only the public company host exposes release identity. Dashboard and commercial
// requests keep their existing authentication and routing.
export function withAppVersion(next) {
  return (request, env, context) => {
    const url = new URL(request.url);
    if (url.hostname !== 'mrsoftware.dk' || url.pathname !== '/api/version') return next(request, env, context);
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' };
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    if (!env.APP_VERSION || VERSION.exec(env.APP_VERSION)?.[0] !== env.APP_VERSION
      || !env.APP_REVISION || REVISION.exec(env.APP_REVISION)?.[0] !== env.APP_REVISION) {
      return new Response(null, { status: 503, headers });
    }
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ version: env.APP_VERSION, revision: env.APP_REVISION }), { headers });
  };
}
