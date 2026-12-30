import { observeHttp } from './boney-telemetry.mjs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { pilotPage, platformCmsBindings, readRoomMedia, readRoomModulesPublished, readRoomPublished, roomCmsOrigin, roomKeptFile, roomMediaPath, roomPreviewPage, roomPrivateBackendPattern, roomModulesPublishedPath, roomPublishedPath, withPlatformCms, withRoomTextCms } from '../cms/platform-cms.mjs';
import { createPublicHomeRelay, publishedHomeVisible, publicHomeProjectionPath } from './azure-home-publication.mjs';
import { createHomepageSuggester } from '../cms/platform-cms-suggestion.mjs';
import { authyAdapter } from '../commercial/server/identity.mjs';

// Keep the Azure editor separate from the public website and legacy backoffice.
const origin = new URL('https://cms.mrsoftware.dk');
// Authy's workforce subject for the closed MR Software pilot. No email or proxy header grants access.
const cmsPilotOwner = '98a546a2-9df6-4dc9-8099-43c68de799e3';
const rebuiltPrivateBackend = 'https://ca-platform-cms-prod.internal.livelyground-7b7407c4.swedencentral.azurecontainerapps.io';
// Reviewed separately from the allowed URL so a URL-only edit fails closed.
const privateBackendFingerprint = '7d78614e5ffe8c48fd842dec3e0391847eae79a48136434c88002dbcabcaf0fe';
const safeAsset = /^(?:_astro\/[A-Za-z0-9._-]+\.(?:css|js|mjs)|assets\/fonts\/[A-Za-z0-9._-]+\.woff2)$/;
const homepageAsset = /^homepage-preview\/(?:css\/(?:site|homepage-design-v05|azure-minimum|homepage|brand-tokens|mappy-order)\.css|assets\/fonts\/[A-Za-z0-9._-]+\.woff2|assets\/hero\/editorial\/workslip-wide\.6c8cadfa56e8\.webp|assets\/images\/(?:brand\/(?:mr-mark|favicon)\.svg|home\/(?:rasmus|mahad)\.jpg|stories\/shipment\/(?:ready|ramp|transit|received)(?:-mobile)?\.webp|stories\/workslip\/(?:filey-frame|sagsdetaljer)\.webp))$/;
// The Room's editor, and the shop page it frames (vendor/shoppy/room-preview-v1).
const roomAsset = /^(?:_astro\/[A-Za-z0-9._-]+\.(?:css|js|woff2|webp)|preview\/[A-Za-z0-9._-]+\.(?:css|js|woff2|webp|svg|mp4))$/;
const types = Object.freeze({ '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' });
const privateHeaders = Object.freeze({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow, noarchive',
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
const missing = () => new Response(null, { status: 404, headers: privateHeaders });
// The two values a Room answer may keep instead: the shop page is framed by the editor beside it, and a file named by its
// content never changes.
const roomExceptions = Object.entries({ 'x-frame-options': 'SAMEORIGIN', 'cache-control': roomKeptFile });

// Safari plays a clip only when its Range request is honoured.
function clip(bytes, range, headers) {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  const whole = { ...headers, 'Accept-Ranges': 'bytes' };
  if (!first && !last) return new Response(bytes, { headers: whole });
  const start = first ? Number(first) : Math.max(0, bytes.length - Number(last));
  const end = first && last ? Math.min(Number(last), bytes.length - 1) : bytes.length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...whole, 'Content-Range': 'bytes */' + bytes.length } });
  return new Response(bytes.subarray(start, end + 1), { status: 206,
    headers: { ...whole, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } });
}

export async function createAzurePlatformCmsOrigin(bundle, settings, { backendFingerprint = privateBackendFingerprint,
  authy = authyAdapter(), ownerSubject = cmsPilotOwner, ...dependencies } = {}) {
  const room = settings.ROOM_CMS_BROWSER === 'true';
  const siteOrigin = room ? new URL(roomCmsOrigin) : origin;
  const editorPage = room ? '/cms/' : pilotPage;
  const assetBase = editorPage + 'assets/';
  const page = await readFile(resolve(bundle, 'index.html'));
  const previewPage = room ? await readFile(resolve(bundle, 'preview.html')).catch(absent => {
    if (absent.code !== 'ENOENT') throw absent;
  }) : undefined;
  const roomBundle = page.includes('data-room-cms-bundle="text-v1"');
  // The unconfigured image only exposes health. Never activate a Room bundle as a company editor.
  if (roomBundle && !room && settings.PLATFORM_CMS_ENABLED === 'true')
    throw new Error('The Room bundle requires the Room editor.');
  if (room && !roomBundle)
    throw new Error('The Room editor requires its own bundle, not the MR Software editor.');
  const manifest = JSON.parse(await readFile(resolve(bundle, 'assets.json'), 'utf8'));
  if (!Array.isArray(manifest) || manifest.some(name => typeof name !== 'string' || !(roomBundle ? roomAsset.test(name) : safeAsset.test(name) || homepageAsset.test(name))))
    throw new Error('Invalid Platform CMS bundle.');
  const assets = new Set(manifest);
  const env = {
    ...Object.fromEntries(platformCmsBindings.map(name => [name, settings[name]])),
    AUTHY_CLIENT_ID: settings.AUTHY_CLIENT_ID,
    BACKOFFICE_HOST: siteOrigin.host,
    ROOM_CMS_BROWSER: settings.ROOM_CMS_BROWSER,
    ROOM_CMS_OWNER_OBJECT_ID: settings.ROOM_CMS_OWNER_OBJECT_ID,
    ROOM_PUBLIC_ORIGIN: settings.ROOM_PUBLIC_ORIGIN,
    ASSETS: { fetch: async request => {
      const { pathname } = new URL(request.url);
      const file = pathname === editorPage ? page : pathname === roomPreviewPage ? previewPage : undefined;
      return file ? new Response(request.method === 'HEAD' ? null : file) : missing();
    } },
  };
  const backend = settings.PLATFORM_CMS_PRIVATE_BACKEND;
  // The new corporate host is an exact internal origin, not a broader .internal wildcard.
  // The older host shape is supported by dependency-injected fingerprints in tests only.
  const allowedBackend = room ? roomPrivateBackendPattern.test(backend) : backend === rebuiltPrivateBackend ||
    /^https:\/\/ca-platform-cms-prod\.[a-z][a-z0-9-]+\.swedencentral\.azurecontainerapps\.io$/.test(backend);
  const expectedFingerprint = room ? settings.ROOM_CMS_PRIVATE_BACKEND_SHA256 : backendFingerprint;
  if ((room || env.PLATFORM_CMS_ENABLED === 'true') && (typeof backend !== 'string' ||
      !allowedBackend || createHash('sha256').update(backend).digest('hex') !== expectedFingerprint))
    throw new Error('The Azure editor requires the exact private CMS origin.');
  // The same adapter is used for callback, refresh, and every editor/API request.
  // Active token and bound-installation checks still happen in the CMS gateway.
  const ownerAuthy = {
    get server() { return authy.server; },
    active(...args) { return authy.active(...args); },
    redeem(...args) { return authy.redeem(...args); },
    verify(...args) { return authy.verify(...args); },
    async validate(token, authSettings) {
      const identity = await authy.validate(token, authSettings);
      return identity?.sub === ownerSubject ? identity : null;
    },
  };
  if (room && (settings.MR_CMS_PUBLIC_HOME_RELAY === 'true' || settings.MR_CMS_BROWSER_PUBLISH === 'true' ||
      settings.MR_CMS_SUGGEST_ENABLED === 'true')) throw new Error('Room text preview must not enable release or suggestion controls.');
  const relay = !room && env.PLATFORM_CMS_ENABLED === 'true' && settings.MR_CMS_PUBLIC_HOME_RELAY === 'true'
    ? createPublicHomeRelay(backend, env.PLATFORM_CMS_CATALOGUE_VERSION, dependencies.fetcher) : undefined;
  const verifyPublication = relay && settings.MR_CMS_BROWSER_PUBLISH === 'true' ? publishedHomeVisible : undefined;
  const handleCms = room
    ? withRoomTextCms(missing, { ...dependencies, authy, backendOrigin: backend })
    : withPlatformCms(missing,
      { verifyPublication, suggest: createHomepageSuggester(settings), ...dependencies, authy: ownerAuthy, origin: siteOrigin.origin, backendOrigin: backend, homepageLayout: true });
  async function handle(request) {
    const { pathname, search } = new URL(request.url);
    if (room && (pathname === roomPublishedPath || pathname === roomModulesPublishedPath)) {
      if (search || !['GET', 'HEAD'].includes(request.method)) return missing();
      return pathname === roomPublishedPath
        ? readRoomPublished(dependencies.fetcher, backend, request.signal, undefined, undefined, undefined, request.headers.get('origin'), env)
        : readRoomModulesPublished(dependencies.fetcher, backend, request.signal, request.headers.get('accept'), request.headers.get('origin'), env);
    }
    if (room && pathname.startsWith(roomMediaPath)) {
      if (search || !['GET', 'HEAD'].includes(request.method)) return missing();
      return readRoomMedia(dependencies.fetcher, backend, pathname.slice(roomMediaPath.length), request.headers.get('range'), request.signal);
    }
    if (pathname === publicHomeProjectionPath) {
      if (!relay || search || request.method !== 'GET') return missing();
      return relay();
    }
    if (env.PLATFORM_CMS_ENABLED === 'true' && !search && ['GET', 'HEAD'].includes(request.method) &&
        (room ? ['/'] : ['/', '/backoffice/cms/live/']).includes(pathname))
      return new Response(null, { status: 303, headers: { ...privateHeaders, location: editorPage } });
    if (pathname.startsWith(assetBase) && !search) {
      if (env.PLATFORM_CMS_ENABLED !== 'true' || !['GET', 'HEAD'].includes(request.method)) return missing();
      const name = pathname.slice(assetBase.length);
      if (!assets.has(name)) return missing();
      const headers = { ...privateHeaders, 'Content-Type': types[extname(name)],
        ...(name.startsWith('preview/') ? { 'cache-control': roomKeptFile } : {}) };
      if (request.method === 'HEAD') return new Response(null, { headers });
      const bytes = await readFile(resolve(bundle, name));
      return extname(name) === '.mp4' ? clip(bytes, request.headers.get('range'), headers) : new Response(bytes, { headers });
    }
    return handleCms(request, env);
  }

  // The website editor takes a film of up to 24 MB, which is slow on a phone.
  return observeHttp(createServer({ headersTimeout: 10_000, requestTimeout: room ? 20_000 : 150_000 }, async (req, res) => {
    let result;
    try {
      if (req.url === '/health' && ['GET', 'HEAD'].includes(req.method)) {
        result = Response.json({ status: 'ok', component: 'platform-cms-browser' }, { headers: privateHeaders });
      } else if (room && req.headers.host === 'cms.theroom.mrsoftware.dk') {
        // Old bookmarks inherit their fragment. Never forward a session, callback, query or write.
        const path = req.url;
        if (!['GET', 'HEAD'].includes(req.method)) result = missing();
        else if (['/', '/cms', '/cms/'].includes(path))
          result = new Response(null, { status: 302, headers: { ...privateHeaders, location: siteOrigin.origin + editorPage } });
        else if ([roomPublishedPath, roomModulesPublishedPath].includes(path) ||
          (path.startsWith(roomMediaPath) && !path.includes('?') && !path.includes('#') &&
            new URL(path, siteOrigin).pathname === path)) {
          // Existing storefront bundles still pin the old origin in their content security policy.
          const headers = new Headers();
          for (const name of ['accept', 'origin', 'range'])
            if (req.headers[name]) headers.set(name, req.headers[name]);
          result = await handle(new Request(new URL(path, siteOrigin), { method: req.method, headers }));
        } else result = missing();
      } else if (req.headers.host !== siteOrigin.host || !req.url?.startsWith('/') ||
        req.url.startsWith('//') || req.url.includes('\\')) {
        result = missing();
      } else {
        const url = new URL(req.url, siteOrigin);
        // Keep both the incoming canonical host and exact path. Never trust a forwarded host.
        if (url.origin !== siteOrigin.origin || url.pathname !== req.url.split('?', 1)[0]) result = missing();
        else {
          const controller = new AbortController();
          res.on('close', () => controller.abort());
          const options = { method: req.method, headers: req.headers, signal: controller.signal };
          if (!['GET', 'HEAD'].includes(req.method)) Object.assign(options, { body: Readable.toWeb(req), duplex: 'half' });
          result = await handle(new Request(url, options));
        }
      }
    } catch {
      result = new Response(null, { status: 503, headers: privateHeaders });
    }
    // The CMS host is never the indexed site. Even the credentialless snapshot
    // is a transport to the public HTML renderer, not a cacheable public page.
    // Apply this policy last, preserving the route's type, CSP and separate Authy cookies.
    const headers = { ...Object.fromEntries(result.headers), ...privateHeaders,
      ...(room ? Object.fromEntries(roomExceptions.filter(([name, value]) => result.headers.get(name) === value)) : {}) };
    const cookies = result.headers.getSetCookie();
    delete headers['set-cookie'];
    if (cookies.length) headers['set-cookie'] = cookies;
    res.writeHead(result.status, headers);
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer()));
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = process.env.MR_CMS_BROWSER_BUNDLE;
  const port = Number(process.env.PORT ?? '8080');
  if (!bundle || !Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Set the CMS browser bundle and valid port.');
  (await createAzurePlatformCmsOrigin(bundle, process.env)).listen(port, process.env.HOST ?? '127.0.0.1');
}
