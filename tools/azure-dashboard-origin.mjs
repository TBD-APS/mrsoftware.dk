import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { authyAdapter } from '../commercial/server/identity.mjs';
import { createDashboardHandler, prefix } from '../dashboard/handler.mjs';
import { privateFiles, viewFiles } from '../dashboard/private-files.mjs';
import { dashboardHost, dashboardVerifier, withDashboardSignIn } from '../dashboard/sign-in.mjs';
import { withSecurityHeaders } from '../security-headers.mjs';
import { createDashboardSnapshot } from './azure-dashboard-snapshot.mjs';

const origin = 'https://' + dashboardHost;
const assetFiles = [
  'assets/fonts/fragment-mono.woff2',
  'assets/fonts/geist-variable.woff2',
  'assets/fonts/newsreader.woff2',
  'assets/images/brand/favicon.svg',
  'assets/images/brand/mr-logo.svg',
  'css/brand-tokens.css',
  'css/development-overview.css',
  'css/site.css',
  'js/development-overview.js',
];
const types = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const html = 'text/html; charset=utf-8';
const policy = "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors ";
const privateHeaders = { 'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
const plain = (status, body, headers) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
const notFound = () => plain(404, 'Not found');

// Shown inside the frame, so it must be allowed there. It names no cause: that goes to the log.
const noData = (title, text) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | MR Software</title><link rel="stylesheet" href="/css/site.css"></head><body><main class="page-width page-body"><h1>${title}</h1><p>${text}</p></main></body></html>`, {
  status: 503, headers: { 'Content-Type': html, 'Content-Security-Policy': policy + "'self'" },
});

/** Every page and asset the dashboard serves, read once at start. No request path ever becomes a file path. */
export async function loadDashboardSite(root) {
  const text = file => readFile(join(root, file), 'utf8');
  const [home, views, assets] = await Promise.all([
    text('dashboard/home.html'),
    Promise.all(viewFiles.map(async name => [name, await text('dashboard/' + name)])),
    Promise.all(assetFiles.map(async file => ['/' + file, { body: await readFile(join(root, file)), type: types[extname(file)] }])),
  ]);
  return { home, views: Object.fromEntries(views), assets: new Map(assets) };
}

export function createAzureDashboardHandler({ site, readSnapshot, env = {}, authy = authyAdapter(), revision = null, log = console.error }) {
  const verify = dashboardVerifier(authy);
  let shown;
  async function views(request) {
    let snapshot;
    try { snapshot = await readSnapshot(); } catch (error) {
      log('Dashboard snapshot: ' + error.message);
      return noData('The snapshot could not be read', 'Try again in a moment.');
    }
    if (!snapshot) return noData('No snapshot has been added yet', 'The dashboard shows tasks, code, delivery and errors once a reviewed snapshot is added.');
    if (shown?.snapshot !== snapshot) {
      shown = { snapshot, handle: createDashboardHandler({ files: privateFiles(site.views, snapshot), verifyAccess: verify, errors: snapshot.errors }) };
    }
    return shown.handle(request, env);
  }

  const signedIn = withDashboardSignIn(async request => {
    const { pathname } = new URL(request.url);
    if (pathname === prefix.slice(0, -1) || pathname.startsWith(prefix)) return views(request);
    const asset = site.assets.get(pathname);
    if (!asset && pathname !== '/') return notFound();
    if (!['GET', 'HEAD'].includes(request.method)) return plain(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (asset) return new Response(asset.body, { headers: { 'Content-Type': asset.type } });
    return new Response(site.home, { headers: { 'Content-Type': html, 'X-Frame-Options': 'DENY', 'Content-Security-Policy': policy + "'none'" } });
  }, verify);

  return withSecurityHeaders(async request => {
    const url = new URL(request.url);
    // The sign-in wrapper lets other hostnames through unchecked, so they stop here. Only the health check is open.
    const response = url.pathname === '/health' ? Response.json({ status: 'ok', mode: 'azure-dashboard', revision })
      : url.origin === origin ? await signedIn(request, env) : notFound();
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
    return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers });
  });
}

export function createAzureDashboardServer(options) {
  const handle = createAzureDashboardHandler(options);
  return createServer(async (req, res) => {
    let result;
    try {
      // ACA ends TLS, and its health probe names the replica's own address. Every other request must name the exact host;
      // forwarded host and protocol headers never decide the sign-in callback.
      const known = req.headers.host === dashboardHost || req.url === '/health';
      if (!known) result = await handle(new Request('https://unknown.invalid/'));
      else if (!req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) result = plain(400, 'Bad request');
      else if (['CONNECT', 'TRACE', 'TRACK'].includes(req.method)) result = plain(405, 'Method not allowed', { Allow: 'GET, HEAD, POST' });
      // No route needs a request body, including refresh and sign-out.
      else result = await handle(new Request(origin + req.url, { method: req.method, headers: req.headers }));
    } catch (error) {
      console.error('Dashboard request failed: ' + error.name);
      result = plain(500, 'Dashboard unavailable');
    }
    const headers = Object.fromEntries(result.headers);
    const cookies = result.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    res.writeHead(result.status, headers);
    res.end(Buffer.from(await result.arrayBuffer()));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid dashboard port.');
  const readSnapshot = createDashboardSnapshot({ container: process.env.MR_DASHBOARD_SNAPSHOT_CONTAINER, clientId: process.env.MR_DASHBOARD_IDENTITY_CLIENT_ID });
  const site = await loadDashboardSite(resolve(process.env.MR_DASHBOARD_SITE ?? '.'));
  // Only the client ID reaches the request handler, not the identity endpoint or its header.
  createAzureDashboardServer({
    site, readSnapshot, env: { DASHBOARD_AUTHY_CLIENT_ID: process.env.DASHBOARD_AUTHY_CLIENT_ID }, revision: process.env.MR_DASHBOARD_REVISION || null,
  }).listen(port, process.env.HOST ?? '127.0.0.1');
}
