import { createParcelProxy } from './parcel-proxy.mjs';
import { offerTracking, parcelPath, trackingPage, trackingPath, trackingPolicy } from './azure-parcel.mjs';
import { createPublicHomeReader, homeRevisionHeader, PublicHomeUnavailable } from './azure-home-publication.mjs';
import { observeAppInsights } from './app-insights.mjs';
import { observeHttp } from './boney-telemetry.mjs';
import { createA2aHandler } from './azure-a2a.mjs';
import { createMcpHandler } from './azure-mcp.mjs';
import { publicKnowledgeManifest, publicKnowledgePath, maxPublicKnowledgeBytes, validatePublicKnowledgeManifest } from './azure-public-knowledge.mjs';
import bundledHome from './azure-homepage-content.json' with { type: 'json' };
import { agentCatalogue, agentProductIds, openAiAds, publicContentSignal, renderAzureHomepage, renderAzureHomepagePreview } from './azure-minimum-pages.mjs';
import { renderAzureProductPage, renderAzureProductMarkdown } from './azure-product-pages.mjs';
import { createPublicMedia, publicMediaPath } from './azure-public-media.mjs';
import {
  localeFromPath, localeHome, localePrefix as prefixOf, prefixedLocales, publicLocales, stripLocalePrefix,
} from './azure-locales.mjs';
import { corporateEditorOrigin, corporatePreviewPath, corporatePreviewScript } from '../cms/corporate-home-preview.mjs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants as zlib, gzipSync } from 'node:zlib';
import { createDashboardHandler } from '../dashboard/handler.mjs';
import { securityHeaders } from '../security-headers.mjs';
import { publicWebsiteEntry } from '../website-entry.mjs';

const origin = 'https://mrsoftware.dk';
const previewPolicy = "default-src 'none'; script-src https://mrsoftware.dk/cms-preview/bridge.js; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors " + corporateEditorOrigin;
const previewHeaders = {'strict-transport-security':'max-age=31536000', 'cache-control':'private, no-store', 'x-robots-tag':'noindex, nofollow, noarchive', 'referrer-policy':'no-referrer', 'content-security-policy':previewPolicy, 'x-content-type-options':'nosniff', 'permissions-policy':'camera=(), geolocation=(), payment=(), usb=()'};
const previewStyle = `<style>[data-cms-id]{cursor:pointer;outline:1px dashed transparent;outline-offset:3px;border-radius:4px}[data-cms-id]:hover,[data-cms-id]:focus-visible,[data-cms-id][aria-pressed=true]{outline:2px solid #0064c8;outline-offset:4px;box-shadow:0 0 0 4px #0064c81a}[data-cms-id]:empty::after{content:'…';color:#0064c8}</style>`;
// The minimum site runs only its own scripts, plus our statistics and ad tags once the visitor allows them in js/consent.js.
// The Meta Pixel: its loader from connect.facebook.net and its reports to www.facebook.com.
// Google Tag Manager and Google Ads: the hosts Google lists for them, without the ones our tags do not use. Inline
// scripts stay blocked, so a Custom HTML tag in the container does not run.
// Google Analytics: its script comes from www.googletagmanager.com, and it reports to the google-analytics.com and
// analytics.google.com hosts Google lists for it, which differ by region. A host with *. in front covers the names
// under it and not the name itself, so analytics.google.com, which also takes reports, is named too.
// The LinkedIn Insight Tag: its loader from snap.licdn.com and its page view, an image from px.ads.linkedin.com that
// LinkedIn redirects through px4.ads.linkedin.com and www.linkedin.com. No LinkedIn host is in connect-src, on
// purpose: the tag reports clicks and time on the page that way, and the visitor allowed page views and sent forms only.
// The contact form (js/contact.js) sends the enquiry to Saley, our own sales system. Nothing else may load or send.
export const minimumContentSecurityPolicy = securityHeaders['Content-Security-Policy'] +
  "; script-src 'self' https://connect.facebook.net https://www.googletagmanager.com https://googleads.g.doubleclick.net https://snap.licdn.com; img-src 'self' https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.dk https://*.google-analytics.com https://px.ads.linkedin.com https://px4.ads.linkedin.com https://www.linkedin.com; connect-src 'self' https://saley.mrsoftware.dk https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://www.google.com https://www.google.dk https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com";
// With openAiAds on, the OpenAI pixel too: its loader from bzrcdn.openai.com and its reports to bzr.openai.com, which
// OpenAI lists for images too, as the pixel's fallback. The loader's host is not in connect-src, on purpose: the pixel
// reads there whether to look for the visitor's email address, phone number and name on the page. That is a second lock;
// the first is the setting at OpenAI, which must be off.
export const openAiContentSecurityPolicy = minimumContentSecurityPolicy
  .replace('; img-src ', ' https://bzrcdn.openai.com; img-src ').replace('; connect-src ', ' https://bzr.openai.com; connect-src ')
  + ' https://bzr.openai.com';
const legacyPolicyPages = new Map([
  ['/privacy', '/privacy-policy/'],
  ['/security', '/sikkerhed-og-dataprivatliv/'],
]);
// The front page and the product pages, in every public language: /, /da/, /sv/, /products/tradey/, and /…/index.md for Markdown.
const contentPage = new RegExp(`^(?:/(?:${prefixedLocales.join('|')}))?/(?:products/(${agentProductIds.join('|')})/)?(index\\.md)?$`);
// The www name only leads to the canonical name, with the same path and query. 308 keeps the method, also for /mcp and /a2a.
const wwwHost = /^www\.mrsoftware\.dk(?::[0-9]{1,5})?$/i;
// Former website addresses lead to the product they were about, otherwise to the product list.
const formerPage = /^\/(?:cases|demos?|features|foodtrader|integrations|products|research|roadmap|stories|status)(?:\/[a-z0-9-]+)*\/?$/;
const formerProducts = new Map([
  ['tradey', 'tradey'], ['the-offer', 'tradey'], ['the-choices', 'tradey'],
  ['producey', 'producey'],
  ['shippy', 'shippy'], ['the-shipment', 'shippy'],
  ['roady', 'roady'], ['roady-live', 'roady'], ['dansk-auto-logik', 'roady'],
]);
function formerPageTarget(path) {
  if (/^\/sikkerhed-og-dataprivatliv\/saadan-validerer-vi-os-selv\/?$/.test(path)) return '/sikkerhed-og-dataprivatliv/';
  // Both pages were only about the closed foodtrader desk. The policy says how to ask for deletion.
  if (/^\/(?:terms-of-service|data-deletion)\/?$/.test(path)) return '/privacy-policy/';
  if (!formerPage.test(path)) return null;
  return '/#' + (path.split('/').map(part => formerProducts.get(part)).find(Boolean) ?? 'products');
}
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const notFound = () => new Response('Not found', { status: 404 });
// Discovery files for agents: the address, the bundle file, and its type. Only these files under a dot path are served.
const agentFiles = new Map([
  ['/.well-known/agent-skills/index.json', ['.well-known/agent-skills/index.json', 'application/json']],
  ['/.well-known/agent-skills/mr-software/SKILL.md', ['.well-known/agent-skills/mr-software/SKILL.md', 'text/markdown; charset=utf-8']],
  ['/.well-known/ai-catalog.json', ['.well-known/ai-catalog.json', 'application/ai-catalog+json']],
  ['/.well-known/agent-card.json', ['.well-known/agent-card.json', 'application/json']],
  ['/.well-known/api-catalog', ['.agent/api-catalog.json', 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"']],
  ['/mcp/server-card', ['.agent/mcp-server-card.json', 'application/mcp-server-card+json']],
]);
const maxRequestBody = 64 * 1024;
// The body of a POST, up to the limit; one byte more says it was too large.
async function requestBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxRequestBody) return Buffer.alloc(maxRequestBody + 1);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// An agent that asks for Markdown at least as much as HTML gets the front page as Markdown. Browsers never ask for it.
export function prefersMarkdown(accept = '') {
  let markdown = 0, html = 0;
  for (const part of accept.toLowerCase().split(',')) {
    const [range, ...params] = part.split(';').map(value => value.trim());
    const q = Number(params.find(param => param.startsWith('q='))?.slice(2) ?? 1);
    if (!Number.isFinite(q)) continue;
    if (range === 'text/markdown') markdown = Math.max(markdown, q);
    else if (range === 'text/html') html = Math.max(html, q);
  }
  return markdown > 0 && markdown >= html;
}
// Text is worth compressing. Pictures, films, fonts and Office files are compressed already.
const compressibleType = /^(?:text\/|image\/svg\+xml|application\/(?:[\w.-]+\+)?(?:json|xml)(?:;|$))/;
// Compressing a shorter answer saves a few hundred bytes and no waiting.
const minimumCompressedBytes = 1024;
const compressors = {
  // Quality 5 is within 15% of the best one, 11, and takes 2 ms instead of 76 for the largest style sheet.
  br: body => brotliCompressSync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 5, [zlib.BROTLI_PARAM_SIZE_HINT]: body.length } }),
  gzip: body => gzipSync(body),
};
// The encoding the client likes best, Brotli first when it likes both the same; undefined sends the text as it is.
export function preferredEncoding(acceptEncoding = '') {
  const weights = new Map(acceptEncoding.toLowerCase().split(',').map(part => {
    const [name, ...params] = part.split(';').map(value => value.trim());
    return [name, Number(params.find(param => param.startsWith('q='))?.slice(2) ?? 1)];
  }));
  const weight = name => weights.get(name) ?? weights.get('*') ?? 0;
  const best = weight('br') >= weight('gzip') ? 'br' : 'gzip';
  return weight(best) > 0 && weight(best) >= (weights.get('identity') ?? 0) ? best : undefined;
}
// Each text is compressed once and kept under its own digest, so a newly published text can never get an old copy.
// The site has about 125 texts; the limit only stops old published texts from piling up.
const maxCompressedCopies = 500;
function createCompressor() {
  const copies = new Map();
  return (body, encoding) => {
    const key = encoding + createHash('sha256').update(body).digest('base64');
    let copy = copies.get(key);
    if (!copy) {
      copy = compressors[encoding](body);
      if (copies.size >= maxCompressedCopies) copies.delete(copies.keys().next().value);
      copies.set(key, copy);
    }
    return copy;
  };
}
// The HTML front page names its Markdown copy, so an agent can find it without negotiating, and the two catalogs
// of what agents can use: the RFC 9727 API catalog and the AI Catalog.
const markdownLink = path => `<${path}index.md>; rel="alternate"; type="text/markdown", <${path}index.md>; rel="describedby"; type="text/markdown"`
  + ', </.well-known/api-catalog>; rel="api-catalog", </.well-known/ai-catalog.json>; rel="ai-catalog"';

const minimumSitemap = publicLocales.flatMap(locale => {
  const home = localeHome(locale);
  return [home, ...agentProductIds.map(id => home + 'products/' + id + '/'),
    home + 'contact/', home + 'privacy-policy/', home + 'sikkerhed-og-dataprivatliv/'];
}).map(path => '<url><loc>' + origin + path + '</loc></url>').join('');
const minimumSitemapXml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + minimumSitemap + '</urlset>\n';

export function createAzurePublicOrigin(bundle, { profile = 'candidate', indexPublic = false, revision, homepage, media, parcelFetcher, env = process.env, openAi = openAiAds } = {}) {
  if (!['candidate', 'minimum'].includes(profile)) throw new Error('Unknown public origin profile.');
  if (revision !== undefined && !/^[0-9a-f]{40}$/.test(revision)) throw new Error('Invalid public image revision.');
  const minimum = profile === 'minimum';
  const parcels = minimum ? createParcelProxy({env, fetcher:parcelFetcher}) : null;
  const root = resolve(bundle) + sep;
  // Reuse public 404, asset and media behavior, never a private sign-in or fixture.
  const publicAssets = createDashboardHandler({ files: {}, verifyAccess: async () => false });
  // The MCP tools read the published homepage when there is one, else the bundled copy, like the front page.
  let bundledCatalogue;
  const readBundledCatalogue = async () => bundledCatalogue ??= JSON.parse(await readFile(resolve(root, '.agent/catalogue.json'), 'utf8'));
  const catalogue = async locale => {
    try {
      const published = homepage && await homepage(locale);
      if (published) return published.catalogue;
    } catch (error) {
      if (!(error instanceof PublicHomeUnavailable)) throw error;
    }
    return (await readBundledCatalogue())[locale];
  };
  const mcp = createMcpHandler({ read: catalogue, productIds: agentProductIds });
  // One accepted bilingual public snapshot drives the manifest and A2A. No draft
  // endpoint, private credential, crawler or model provider participates in it.
  let knowledgeCache, bundledKnowledge;
  const knowledge = async locale => {
    let published;
    try { published = homepage && await homepage('da'); }
    catch (error) { if (!(error instanceof PublicHomeUnavailable)) throw error; }
    if (published?.snapshot) {
      const snapshot=published.snapshot;
      if (knowledgeCache?.snapshot!==snapshot) knowledgeCache={snapshot,manifest:publicKnowledgeManifest(snapshot),catalogue:agentCatalogue(snapshot)};
      return {manifest:knowledgeCache.manifest,page:knowledgeCache.catalogue[locale]};
    }
    if(!bundledKnowledge){
      const file=resolve(root,'.agent/public-knowledge.json');
      if((await stat(file)).size>maxPublicKnowledgeBytes)throw new Error('Public knowledge bundle too large');
      bundledKnowledge=validatePublicKnowledgeManifest(JSON.parse(await readFile(file,'utf8')));
    }
    return {manifest:bundledKnowledge,page:(await readBundledCatalogue())[locale]};
  };
  const a2a = createA2aHandler({ read: catalogue, readKnowledge: knowledge });
  const agentEndpoints = { '/mcp': mcp, '/a2a': a2a };
  const compress = createCompressor();
  async function asset(request) {
    const pathname = new URL(request.url).pathname;
    const relative = decodeURIComponent(pathname).replace(/^\/+/, '');
    if (relative.split('/').some(part => part.startsWith('.')) || /[\\\u0000]/.test(relative)) return notFound();
    const filename = resolve(root, relative + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!filename.startsWith(root)) return notFound();
    try {
      const file = await stat(filename);
      if (file.isDirectory() && !pathname.endsWith('/')) {
        return new Response(null, { status: 308, headers: { Location: pathname + '/' + new URL(request.url).search } });
      }
      if (!file.isFile()) return notFound();
      const type = mime[extname(filename).toLowerCase()];
      if (!type) return notFound();
      return new Response(await readFile(filename), { headers: { 'Content-Type': type } });
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return notFound();
      throw error;
    }
  }

  return observeAppInsights(observeHttp(createServer(async (req, res) => {
    let result, tracking = false, forAgents = false, moved = false, mediaFile = false, endpoint;
    // Index only the canonical domain after the explicit production switch; the Azure alias remains noindex.
    const indexable = minimum && indexPublic && /^mrsoftware\.dk(?::[0-9]{1,5})?$/i.test(req.headers.host ?? '');
    try {
      // A backslash would turn into a slash in the URL parser, so /\admin/x would be read as host
      // "admin" with path /x and skip the blocked-prefix check below. Refuse it before parsing.
      if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) throw new URIError();
      const url = new URL(req.url, origin);
      const decoded = decodeURIComponent(url.pathname).toLowerCase();
      const locale = localeFromPath(decoded);
      const publicPath = stripLocalePrefix(decoded);
      const localePrefix = prefixOf(locale);
      const policyPage = legacyPolicyPages.get((minimum ? publicPath : url.pathname).replace(/\/$/, ''));
      const agentFile = minimum ? agentFiles.get(url.pathname) : undefined;
      const knowledgeRoute = minimum && url.pathname === publicKnowledgePath;
      endpoint = minimum && Object.hasOwn(agentEndpoints, url.pathname) ? agentEndpoints[url.pathname] : undefined;
      forAgents = Boolean(agentFile || endpoint || knowledgeRoute);
      const blocked = !agentFile && !knowledgeRoute && (/^\/(?:api|admin|_development|dashboard|backoffice|cms)(?:\/|$)/.test(publicPath)
        || (minimum && publicPath === '/404.html')
        || decoded.split('/').some(part => part.startsWith('.')));
      const content = minimum ? contentPage.exec(url.pathname) : null;
      const former = minimum && !content && !contentPage.test(url.pathname + '/') ? formerPageTarget(publicPath) : null;
      moved = minimum && wwwHost.test(req.headers.host ?? '');
      const canonical = /^mrsoftware\.dk(?::443)?$/i.test(req.headers.host ?? '');
      // This route serves only current public copy. Draft text is sent exclusively by the authenticated editor via postMessage.
      // Do not let the normal site's ad/network CSP or X-Frame-Options leak into the isolated frame.
      if (url.pathname.startsWith(corporatePreviewPath)) {
        let answer;
        // Unlike visitor links, the preview is a protocol endpoint: refuse other
        // hosts rather than redirecting a frame, script or query to another origin.
        const allowed = minimum && canonical && req.url === url.pathname && ['GET','HEAD'].includes(req.method);
        const previewLocale = /^\/cms-preview\/(da|en)\/$/.exec(url.pathname)?.[1];
        if (allowed && url.pathname === corporatePreviewPath + 'bridge.js')
          answer = new Response(corporatePreviewScript(), {headers:{'Content-Type':'text/javascript; charset=utf-8'}});
        else if (allowed && previewLocale) {
          let published, previewSource = 'bundled';
          try {
            published = homepage && await homepage(previewLocale);
            if (published) previewSource = published.source === 'published' ? 'published' : 'stale';
          } catch (error) {
            if (!(error instanceof PublicHomeUnavailable)) throw error;
            previewSource = 'unavailable';
          }
          const places = media ? await media.places() : null;
          const markup = renderAzureHomepagePreview(previewLocale, published?.snapshot ?? bundledHome, path=>path, {media:places ?? {},livePreview:true})
            .replace('</head>', `<meta name="mr-preview-source" content="${previewSource}">` + previewStyle + '<script defer src="/cms-preview/bridge.js"></script></head>');
          answer = new Response(markup,{headers:{'Content-Type':mime['.html']}});
        } else answer = new Response(null,{status:404});
        res.writeHead(answer.status,{...Object.fromEntries(answer.headers),...previewHeaders});
        res.end(req.method==='HEAD'?undefined:Buffer.from(await answer.arrayBuffer()));
        return;
      }
      if (knowledgeRoute) {
        moved = false;
        if (!canonical || req.url !== url.pathname) result = notFound();
        else if (!['GET','HEAD'].includes(req.method)) result = new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
        else result = Response.json((await knowledge('da')).manifest, {headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'}});
      }
      tracking = minimum && (url.pathname === parcelPath || url.pathname === trackingPath(locale));
      // Canonicalize a clean page link only. Never replay a lookup POST or
      // forward a query string which might contain a private number.
      if (knowledgeRoute) { /* response already set above */ }
      else if (tracking && moved && url.pathname === trackingPath(locale) && req.url === url.pathname
          && ['GET', 'HEAD'].includes(req.method)) {
        result = new Response(null, {status:308, headers:{Location:origin + url.pathname}});
      }
      else if (tracking) {
        moved = false;
        if (!parcels || !canonical || req.url !== url.pathname) result = notFound();
        else if (url.pathname === parcelPath) {
          result = await parcels({ method: req.method, headers: req.headers, body: req.method === 'POST' ? await requestBody(req) : Buffer.alloc(0) });
        } else if (['GET', 'HEAD'].includes(req.method)) result = trackingPage(locale);
        else result = new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      else if (moved) result = new Response(null, { status: 308, headers: { Location: origin + req.url } });
      else if (blocked) result = notFound();
      else if (endpoint) {
        result = await endpoint({ method: req.method, headers: req.headers, url, body: req.method === 'POST' ? await requestBody(req) : Buffer.alloc(0) });
      }
      else if (!['GET', 'HEAD'].includes(req.method)) result = new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      else if (agentFile) {
        result = new Response(await readFile(resolve(root, agentFile[0])), { headers: {
          'Content-Type': agentFile[1], 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*',
        } });
      }
      else if (policyPage) result = Response.redirect(new URL((minimum ? localePrefix : '') + policyPage + url.search, origin), 301);
      else if (decoded === '/health') result = Response.json({
        status: 'ok', site: 'mrsoftware', mode: minimum ? 'azure-public-minimum' : 'azure-public-candidate',
        ...(revision ? { revision } : {}),
      });
      else if (decoded === '/robots.txt') result = new Response(indexable
        ? `User-agent: *\n${publicContentSignal}\nDisallow:\nSitemap: ${origin}/sitemap.xml\n`
        : 'User-agent: *\nDisallow: /\n',
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      else if (content) {
        const [, product, markdownCopy] = content;
        const path = url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1);
        const markdown = Boolean(markdownCopy) || prefersMarkdown(req.headers.accept);
        let published;
        try {
          published = homepage && await homepage(locale);
        } catch (error) {
          // A cold or prolonged CMS outage must not take the public homepage offline.
          // The bundled page gets no revision receipt and cannot satisfy a publish check.
          if (!(error instanceof PublicHomeUnavailable)) throw error;
        }
        // The owner's own pictures. Without them, or without an answer, the page keeps the ones in the image.
        const places = media && !markdown ? await media.places() : null;
        if (places) {
          const snapshot = published?.snapshot ?? bundledHome;
          result = new Response(product ? renderAzureProductPage(locale, product, snapshot, { media: places, openAi })
            : renderAzureHomepage(locale, snapshot, { media: places, openAi }),
          { headers: { 'Content-Type': mime['.html'], ...(published ? { [homeRevisionHeader]: published.revision } : {}) } });
        } else result = published
          ? new Response(product
            ? (markdown ? renderAzureProductMarkdown : renderAzureProductPage)(locale, product, published.snapshot)
            : markdown ? published.markdown : published.html, {headers: {
            'Content-Type': mime[markdown ? '.md' : '.html'], [homeRevisionHeader]: published.revision,
          }})
          : await asset(new Request(new URL(path + (markdown ? 'index.md' : ''), origin)));
        if (result.ok) {
          if (parcels && canonical && product === 'shippy') result = await offerTracking(result, locale, markdown);
          result.headers.set('Vary', 'Accept');
          if (!markdown) result.headers.set('Link', markdownLink(path));
        }
      }
      else if (media && url.pathname.startsWith(publicMediaPath)) {
        const closed = new AbortController();
        res.on('close', () => closed.abort());
        result = await media.file(url.pathname.slice(publicMediaPath.length), { range: req.headers.range, signal: closed.signal });
        mediaFile = result.ok;
      }
      else if (minimum && decoded === '/sitemap.xml') result = new Response(minimumSitemapXml, { headers: { 'Content-Type': mime['.xml'] } });
      else if (minimum && /^\/pricing(?:\/(?:shippy|tradey|workslip))?\/?$/.test(publicPath)) {
        result = new Response(null, { status: 307, headers: { Location: localeHome(locale) + '#pricing' } });
      } else if (former) {
        const target = new URL(localePrefix + former, origin);
        result = new Response(null, { status: 301, headers: { Location: target.pathname + url.search + target.hash } });
      } else {
        // HEAD is answered as GET, and the body is left out at the end, so both say the same. Range is for GET only.
        const request = new Request(url, { headers: req.headers });
        if (req.method === 'HEAD') request.headers.delete('Range');
        result = minimum ? await asset(request) : publicWebsiteEntry(request) ?? await publicAssets(request, { ASSETS: { fetch: asset } });
      }
      // People get a page with a way back; pictures and API calls keep the short answer.
      if (minimum && !tracking && result.status === 404 && req.headers.accept?.includes('text/html')) {
        result = new Response(await readFile(resolve(root, '.' + localePrefix, '404.html')), { status: 404, headers: { 'Content-Type': mime['.html'] } });
      }
    } catch (error) {
      result = new Response(error instanceof URIError ? 'Bad request' : 'Website unavailable', { status: error instanceof URIError ? 400 : 500 });
    }
    const headers = Object.fromEntries(result.headers);
    // The owner's files are compressed already. They go straight through with the length the store gave, never held whole here.
    let body;
    if (!mediaFile) {
      body = Buffer.from(await result.arrayBuffer());
      // The agent endpoints answer in short JSON made for one question, so they are sent as they are.
      if (!tracking && !endpoint && [200, 404].includes(result.status) && body.length >= minimumCompressedBytes && compressibleType.test(headers['content-type'])) {
        headers.vary = [headers.vary, 'Accept-Encoding'].filter(Boolean).join(', ');
        const encoding = preferredEncoding(req.headers['accept-encoding']);
        if (encoding) {
          body = compress(body, encoding);
          headers['content-encoding'] = encoding;
        }
      }
      // The length is that of the bytes sent. A 204 has no body and may not name a length.
      delete headers['content-length'];
      if (result.status !== 204) headers['content-length'] = String(body.length);
    }
    res.writeHead(result.status, {
      ...Object.fromEntries(new Headers(securityHeaders)),
      'cache-control': 'no-store', ...headers,
      // The minimum site's policy wins over any policy a response brought with it.
      ...(minimum ? { 'content-security-policy': tracking ? trackingPolicy : openAi ? openAiContentSecurityPolicy : minimumContentSecurityPolicy } : {}),
      ...(tracking ? { 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store', 'x-frame-options': 'DENY' } : {}),
      // The www redirect carries no index rule of its own; the page it leads to does.
      // Markdown copies and agent files stay out of search results; the HTML page is the one to index.
      ...(!moved && (tracking || !indexable || forAgents || result.status >= 400 || req.url === '/health' || headers['content-type']?.startsWith('text/markdown'))
        ? { 'x-robots-tag': 'noindex, nofollow' } : {}),
    });
    // A visitor who leaves in the middle of a film is not an error.
    if (mediaFile && req.method === 'GET') await pipeline(Readable.fromWeb(result.body), res).catch(() => res.destroy());
    else {
      if (mediaFile) await result.body?.cancel();
      res.end(req.method === 'HEAD' ? undefined : body);
    }
  }), env), env);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = process.env.MR_PUBLIC_BUNDLE;
  if (!bundle) throw new Error('Set MR_PUBLIC_BUNDLE to the built public asset directory.');
  const port = Number(process.env.PORT ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid public port.');
  createAzurePublicOrigin(bundle, {
    profile: process.env.MR_PUBLIC_PROFILE ?? 'candidate',
    indexPublic: process.env.MR_PUBLIC_INDEXING === 'true',
    revision: process.env.MR_PUBLIC_REVISION || undefined,
    homepage: process.env.MR_PUBLIC_HOME_ENABLED === 'true'
      ? createPublicHomeReader(process.env.MR_PUBLIC_HOME_CATALOGUE_VERSION) : undefined,
    media: process.env.MR_PUBLIC_MEDIA_CONTAINER
      ? createPublicMedia({ container: process.env.MR_PUBLIC_MEDIA_CONTAINER, clientId: process.env.MR_PUBLIC_MEDIA_IDENTITY_CLIENT_ID,
        approvedFilms: process.env.MR_PUBLIC_APPROVED_FILMS }) : undefined,
  }).listen(port, process.env.HOST ?? '127.0.0.1');
}
