import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { createDashboardHandler } from '../dashboard/handler.mjs';
import { readDelivery } from './dashboard-snapshot.mjs';
import { dashboardEnv, sessionCookie, testToken, verifyTestAccess } from '../tests/ux/sign-in-fixture.mjs';
import { data as sampleData, graphs as sampleGraphs } from '../tests/ux/snapshot-fixture.mjs';
import { publicWebsiteEntry } from '../website-entry.mjs';
import { mobilityApi } from '../mobility/api.mjs';

const brotli = promisify(brotliCompress);
const compressible = new Set(['.html', '.js', '.css', '.json', '.svg']);

// compress: send text files in Brotli, as Cloudflare does for the live site. Speed measurements need it.
export async function startSite({
  roadmapHtml, host = '127.0.0.1', port = 0, publicRoot, syntheticErrors, syntheticDelivery,
  snapshotDir = process.env.DASHBOARD_SNAPSHOT_DIR, compress = false,
} = {}) {
  const root = path.resolve(publicRoot ?? fileURLToPath(new URL('../', import.meta.url))) + path.sep;
  const data = snapshotDir ? JSON.parse(await readFile(path.join(snapshotDir, 'data.json'), 'utf8')) : sampleData;
  const graphs = snapshotDir ? JSON.parse(await readFile(path.join(snapshotDir, 'graphs.json'), 'utf8')) : sampleGraphs;
  // Newer dashboard views are optional so an older baseline checkout (e.g. the SEO base) still starts.
  const optional = new Set(['errors.html', 'errors.js', 'delivery.html', 'delivery.css', 'delivery-model.js', 'delivery.js']);
  const files = Object.fromEntries((await Promise.all(['index.html', 'app.js', 'code-graph.js', 'styles.css', ...optional].map(async name => {
    try { return [name, await readFile(path.join(root, 'dashboard', name), 'utf8')]; }
    catch (error) { if (optional.has(name) && error.code === 'ENOENT') return null; throw error; }
  }))).filter(Boolean));
  files['data.js'] = 'window.MR_SOFTWARE_DATA = ' + JSON.stringify(data) + ';';
  files['graphs.js'] = 'window.MR_SOFTWARE_GRAPHS = ' + JSON.stringify(graphs) + ';';
  // Synthetic error data is only accepted on a loopback listener; elsewhere it fails closed.
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
  // Explicit null simulates an older snapshot, even during private QA.
  let delivery = null;
  if (loopback) {
    if (syntheticDelivery !== undefined) delivery = syntheticDelivery;
    else if (snapshotDir) delivery = await readDelivery(snapshotDir);
  }
  files['delivery.json'] = JSON.stringify(delivery);
  const handle = createDashboardHandler({ files, verifyAccess: verifyTestAccess, errors: syntheticErrors, allowSyntheticErrors: loopback });
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.avif': 'image/avif', '.webp': 'image/webp', '.png': 'image/png', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.csv': 'text/csv; charset=utf-8', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const server = createServer(async (request, response) => {
    let url = new URL('/not-found', 'http://localhost');
    try {
      url = new URL(request.url, 'http://localhost');
      if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
        const result = await handle(new Request('https://mrsoftware.dk' + url.pathname, { method: request.method }), {
          ASSETS: { fetch: async () => new Response(await readFile(path.join(root, 'data/links.json'))) },
        });
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      if (url.pathname.startsWith('/_development')) {
        const headers = new Headers();
        if (request.headers['x-test-access'] !== 'deny') headers.set('Cookie', sessionCookie(await testToken()));
        const result = await handle(new Request('https://' + (request.headers['x-test-host'] || 'dashboard.mrsoftware.dk') + url.pathname + url.search, { headers }), dashboardEnv);
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      const siteRequest = new Request('https://' + (request.headers['x-test-host'] || 'mrsoftware.dk') + url.pathname + url.search, { method: request.method });
      if (url.pathname.startsWith('/api/mobility/')) {
        let result;
        let body;
        try {
          result = await mobilityApi(siteRequest);
          // Read the body before any header is sent, so a failing read is still a clean 500.
          if (result) body = Buffer.from(await result.arrayBuffer());
        } catch (error) {
          // A mobility failure is a server error, not a missing page; keep the cause in the log.
          console.error('Mobility API failed for %s:', url.pathname, error);
          response.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ error: 'mobility_unavailable' }));
          return;
        }
        if (result) {
          response.writeHead(result.status, Object.fromEntries(result.headers));
          response.end(body);
          return;
        }
      }
      const entry = publicWebsiteEntry(siteRequest);
      if (entry) { response.writeHead(entry.status, Object.fromEntries(entry.headers)); response.end(); return; }
      const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const filename = path.resolve(root, relative + (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (!filename.startsWith(root) || relative.split('/').some(part => part.startsWith('.'))) { response.writeHead(403); response.end(); return; }
      const body = url.pathname === '/roadmap/' && roadmapHtml !== undefined ? roadmapHtml : await readFile(filename);
      const headers = { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
      if (compress && compressible.has(path.extname(filename)) && /\bbr\b/.test(request.headers['accept-encoding'] ?? '')) {
        // Quality 4 gives the same sizes as the live site, within 3%.
        const packed = await brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
        response.writeHead(200, { ...headers, 'Content-Encoding': 'br' });
        response.end(packed);
        return;
      }
      response.writeHead(200, headers);
      response.end(body);
    } catch {
      const name = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
      const document = !name.includes('.') && url.pathname !== '/404.html' && ['GET', 'HEAD'].includes(request.method);
      if (document) {
        try {
          const missing = await readFile(path.join(root, url.pathname.startsWith('/da/') ? 'da/404.html' : '404.html'));
          response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
          response.end(request.method === 'HEAD' ? undefined : missing);
          return;
        } catch { /* The styled page is unavailable, so the plain 404 remains. */ }
      }
      response.writeHead(404);
      response.end('Not found');
    }
  });
  await new Promise(resolve => server.listen(port, host, resolve));
  return {
    base: `http://dashboard.mrsoftware.dk:${server.address().port}/`,
    expected: { data, graphs },
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }),
  };
}
