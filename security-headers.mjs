// Security headers for every response the public Worker sends. A header that an
// inner handler already set wins, so the dashboard keeps its stricter private
// headers and an API keeps its own Content-Type options.
//
// The policy leaves script, style, image and connect sources open on purpose:
// the traffic atlas, the map tiles and the demo assistant load from other hosts.
// It closes what needs no inventory: framing by other sites, <base> and plugin
// injection, form posts to other hosts and mixed content.
export const securityHeaders = Object.freeze({
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; upgrade-insecure-requests",
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), payment=(), usb=()',
});

export function withSecurityHeaders(handler) {
  return async (request, env, context) => {
    const response = await handler(request, env, context);
    if (response.status === 101 || response.webSocket) return response;
    const missing = Object.entries(securityHeaders).filter(([name]) => !response.headers.has(name));
    if (!missing.length) return response;
    // Responses from fetch() and Response.redirect() have immutable headers.
    const headers = new Headers(response.headers);
    for (const [name, value] of missing) headers.set(name, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
