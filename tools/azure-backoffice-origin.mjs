import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { authyAdapter, AuthyUnavailable, identitySettings, signedInPerson } from '../commercial/server/identity.mjs';
import { authPrefix, handleAuthRoute, noAccessPage, signInRedirect, wantsSignInPage } from '../commercial/server/authy-session.mjs';

export const backofficeHost = 'backoffice.mrsoftware.dk';
const origin = 'https://' + backofficeHost;
export const shellAssets = [
  'assets/brand/favicon.svg',
  'assets/brand/mr-mark.svg',
  'assets/fonts/fragment-mono.woff2',
  'assets/fonts/geist-variable.woff2',
  'assets/fonts/newsreader-italic.woff2',
  'assets/fonts/newsreader.woff2',
];
const assetTypes = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const html = 'text/html; charset=utf-8';
const privateHeaders = {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
const plain = (status, body) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
const methodNotAllowed = () => new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
const notFound = () => plain(404, 'Not found');
const jsonError = (status, error) => Response.json({ error }, { status });

function protectedResponse(result, method) {
  const headers = new Headers(result.headers);
  for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
  if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'same-origin');
  return new Response(method === 'HEAD' ? null : result.body, { status: result.status, headers });
}

// This directory is the dedicated shell build, not the commercial build, a Worker
// asset binding or the repository. No request path is used as a filesystem path.
export async function loadAzureBackofficeShell(bundle) {
  const root = resolve(bundle);
  const known = new Map(shellAssets.map(file => ['/' + file, file]));
  for (const entry of await readdir(join(root, '_astro'), { withFileTypes: true })) {
    if (!entry.isFile() || !/^[\w.-]+\.(?:css|js|woff2)$/.test(entry.name)) continue;
    known.set('/_astro/' + entry.name, '_astro/' + entry.name);
  }
  const [home, unavailable] = await Promise.all(['backoffice/index.html', 'unavailable/index.html'].map(file => readFile(join(root, file))));
  // Read only packaged shell files, at startup. A missing required asset prevents
  // starting the candidate instead of exposing an incomplete login workspace.
  const assets = new Map(await Promise.all([...known].map(async ([route, file]) => [
    route, { body: await readFile(join(root, file)), type: assetTypes[extname(file)] },
  ])));
  return { home, unavailable, assets };
}

export function createAzureBackofficeHandler({ shell, env = {}, authy = authyAdapter() }) {
  // Other deployment variables, Worker bindings and feature overrides are not read.
  const settings = { AUTHY_CLIENT_ID: env.AUTHY_CLIENT_ID, BACKOFFICE_PEOPLE: env.BACKOFFICE_PEOPLE };
  const verify = request => authy.verify(request, identitySettings(settings));

  async function route(request) {
    const url = new URL(request.url);
    if (url.origin !== origin || url.username || url.password) return notFound();
    const path = url.pathname;
    const mayRead = ['GET', 'HEAD'].includes(request.method);
    if (path === '/health') {
      return mayRead ? Response.json({ status: 'ok', mode: 'azure-backoffice-shell-only' }) : methodNotAllowed();
    }
    if (path.startsWith(authPrefix)) return handleAuthRoute(request, url, path, settings, authy);
    const asset = shell.assets.get(path);
    if (asset) return mayRead ? new Response(asset.body, { headers: { 'Content-Type': asset.type } }) : methodNotAllowed();

    const inBackoffice = path === '/' || /^\/backoffice(?:\/|$)/.test(path);
    const isDataPath = /^\/(?:api|mcp)(?:\/|$)/.test(path);
    if (!inBackoffice && !isDataPath) return notFound();

    // Do not call the incumbent composite application: it mounts live data
    // routes and integrations. Only its proven Authy identity boundary is reused.
    if (!identitySettings(settings)) return jsonError(503, 'Sign-in is not configured.');
    let person;
    try { person = await signedInPerson(request, settings, verify); } catch (error) {
      if (!(error instanceof AuthyUnavailable)) throw error;
      return jsonError(503, 'Sign-in could not be checked right now. Try again shortly.');
    }
    if (!person) return wantsSignInPage(request, path)
      ? signInRedirect(url) : jsonError(401, 'Sign in with an authorized account.');
    if (!person.email) return wantsSignInPage(request, path)
      ? noAccessPage() : jsonError(403, 'This account cannot access backoffice.');

    if (path === '/api/backoffice/session') {
      if (!mayRead) return methodNotAllowed();
      return Response.json({ email: person.email });
    }
    if (isDataPath) return jsonError(503, 'This module is not connected to the Azure Backoffice.');
    if (!mayRead) return methodNotAllowed();
    if (!url.search && (path === '/' || path === '/backoffice')) {
      return new Response(null, { status: 307, headers: { Location: '/backoffice/' } });
    }
    // Old /backoffice/?page=… and deep links must not look like a connection to
    // CMS or return a successful but empty dataset during the migration.
    const shellOnly = path === '/backoffice/' && !url.search;
    return new Response(shellOnly ? shell.home : shell.unavailable, {
      status: shellOnly ? 200 : 503, headers: { 'Content-Type': html },
    });
  }

  return async request => protectedResponse(await route(request), request.method);
}

export function createAzureBackofficeServer(options) {
  const handle = createAzureBackofficeHandler(options);
  return createServer(async (req, res) => {
    let result;
    try {
      // ACA terminates TLS. Use the exact Host and fixed https origin; forwarded
      // host/protocol headers cannot change the auth callback or site scope.
      if (req.headers.host !== backofficeHost) result = protectedResponse(notFound(), req.method);
      else if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) result = protectedResponse(plain(400, 'Bad request'), req.method);
      else if (['CONNECT', 'TRACE', 'TRACK'].includes(req.method)) result = protectedResponse(methodNotAllowed(), req.method);
      // These routes do not need a body, including refresh/sign-out. Do not retain
      // or forward browser data to this credential boundary.
      else result = await handle(new Request(origin + req.url, { method: req.method, headers: req.headers }));
    } catch {
      result = protectedResponse(plain(500, 'Backoffice unavailable'), req.method);
    }
    const { status, headers } = result;
    const responseHeaders = Object.fromEntries(headers);
    const cookies = headers.getSetCookie();
    if (cookies.length) responseHeaders['set-cookie'] = cookies;
    res.writeHead(status, responseHeaders);
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer()));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = process.env.MR_BACKOFFICE_BUNDLE;
  if (!bundle) throw new Error('Set MR_BACKOFFICE_BUNDLE to the built private shell directory.');
  const port = Number(process.env.PORT ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid backoffice port.');
  const shell = await loadAzureBackofficeShell(bundle);
  createAzureBackofficeServer({ shell, env: process.env }).listen(port, process.env.HOST ?? '127.0.0.1');
}
