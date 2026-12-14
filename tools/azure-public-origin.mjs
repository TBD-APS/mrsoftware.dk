import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDashboardHandler } from '../dashboard/handler.mjs';
import { publicWebsiteEntry } from '../website-entry.mjs';

const origin = 'https://mrsoftware.dk';
const legacyPolicyPages = new Map([
  ['/privacy', '/privacy-policy/'],
  ['/security', '/sikkerhed-og-dataprivatliv/'],
]);
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const notFound = () => new Response('Not found', { status: 404 });

export function createAzurePublicOrigin(bundle) {
  const root = resolve(bundle) + sep;
  // Reuse public 404, asset and media behavior, never a private sign-in or fixture.
  const publicAssets = createDashboardHandler({ files: {}, verifyAccess: async () => false });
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
      const bytes = request.method === 'HEAD' ? null : await readFile(filename);
      return new Response(bytes, { headers: { 'Content-Type': type, 'Content-Length': String(file.size) } });
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return notFound();
      throw error;
    }
  }

  return createServer(async (req, res) => {
    let result;
    try {
      // A backslash would turn into a slash in the URL parser, so /\admin/x would be read as host
      // "admin" with path /x and skip the blocked-prefix check below. Refuse it before parsing.
      if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) throw new URIError();
      const url = new URL(req.url, origin);
      const decoded = decodeURIComponent(url.pathname).toLowerCase();
      const publicPath = decoded.replace(/^\/da(?=\/)/, '');
      const policyPage = legacyPolicyPages.get(url.pathname.replace(/\/$/, ''));
      const blocked = /^\/(?:api|admin|_development|dashboard|backoffice|cms)(?:\/|$)/.test(publicPath)
        || decoded.split('/').some(part => part.startsWith('.'));
      if (blocked) result = notFound();
      else if (!['GET', 'HEAD'].includes(req.method)) result = new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      else if (policyPage) result = Response.redirect(new URL(policyPage + url.search, origin), 301);
      else if (decoded === '/health') result = Response.json({ status: 'ok', site: 'mrsoftware', mode: 'azure-public-candidate' });
      else if (decoded === '/robots.txt') result = new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      else {
        const request = new Request(url, { method: req.method, headers: req.headers });
        result = publicWebsiteEntry(request) ?? await publicAssets(request, { ASSETS: { fetch: asset } });
      }
    } catch (error) {
      result = new Response(error instanceof URIError ? 'Bad request' : 'Website unavailable', { status: error instanceof URIError ? 400 : 500 });
    }
    const headers = Object.fromEntries(result.headers);
    delete headers['content-length'];
    res.writeHead(result.status, {
      'Cache-Control': 'no-store', ...headers, 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
    });
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer()));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bundle = process.env.MR_PUBLIC_BUNDLE;
  if (!bundle) throw new Error('Set MR_PUBLIC_BUNDLE to the built public asset directory.');
  const port = Number(process.env.PORT ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid public port.');
  createAzurePublicOrigin(bundle).listen(port, process.env.HOST ?? '127.0.0.1');
}
