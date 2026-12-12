export const storageyHost = 'storagey.mrsoftware.dk';
const demoPath = '/storagey/';
const assets = new Set(['/storagey/demo.css', '/storagey/demo.mjs', '/storagey/favicon.svg']);
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'",
  "connect-src 'none'", "form-action 'none'", "frame-ancestors 'none'", "base-uri 'none'",
].join('; ');
const fixedHeaders = {
  'Cache-Control': 'no-store, no-transform',
  'Content-Security-Policy': policy,
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export function withStorageyDemo(next) {
  return async (request, env, context) => {
    const url = new URL(request.url);
    const dedicatedHost = url.host === storageyHost;
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
    const demoNamespace = /^\/+storagey(?:\/|$)/i.test(path);
    if (!dedicatedHost && !demoNamespace) return next(request, env, context);

    // Every request to the dedicated hostname ends here. It cannot reach the
    // shared commercial, Authy, CMS, sales or vendor routes.
    const onIndexHost = url.host === env.DEMO_HOST && url.host !== env.BACKOFFICE_HOST;
    if (!dedicatedHost && !onIndexHost) return new Response(null, { status: 404, headers: fixedHeaders });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...fixedHeaders, Allow: 'GET, HEAD' } });
    }
    const pathname = url.pathname;
    if (onIndexHost && !dedicatedHost && pathname === '/storagey' && !url.search) {
      return new Response(null, { status: 308, headers: { ...fixedHeaders, Location: demoPath } });
    }
    const page = pathname === (dedicatedHost ? '/' : demoPath);
    if (url.search || (!page && !assets.has(pathname))) return new Response(null, { status: 404, headers: fixedHeaders });
    if (!env.ASSETS) return new Response(null, { status: 503, headers: fixedHeaders });

    const target = new URL(page ? demoPath : pathname, url.origin);
    const asset = await env.ASSETS.fetch(new Request(target, { method: request.method }));
    if (!asset.ok || asset.redirected) return new Response(null, { status: asset.status === 404 ? 404 : 503, headers: fixedHeaders });
    const headers = new Headers(fixedHeaders);
    const contentType = asset.headers.get('Content-Type');
    if (contentType) headers.set('Content-Type', contentType);
    return new Response(request.method === 'HEAD' ? null : asset.body, { headers });
  };
}
