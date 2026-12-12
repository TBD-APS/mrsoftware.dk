import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { storageyHost, withStorageyDemo } from '../commercial/server/storagey-demo.mjs';

const dist = new URL('../.commercial-dist/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

export async function startStorageyPreview({ host = '127.0.0.1', port = 0 } = {}) {
  await readFile(new URL('storagey/index.html', dist));
  const worker = withStorageyDemo(() => new Response(null, { status: 404 }));
  const env = { ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const name = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
      const file = new URL('.' + name, dist);
      try {
        const bytes = await readFile(file);
        return new Response(request.method === 'HEAD' ? null : bytes, { headers: { 'Content-Type': types[extname(name)] } });
      } catch (error) {
        if (error.code === 'ENOENT') return new Response(null, { status: 404 });
        throw error;
      }
    },
  } };
  const server = createServer(async (incoming, outgoing) => {
    try {
      const origin = 'https://' + storageyHost;
      const target = new URL(incoming.url, origin);
      if (target.origin !== origin) { outgoing.writeHead(404).end(); return; }
      const response = await worker(new Request(target, { method: incoming.method, headers: incoming.headers }), env);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (!response.body) outgoing.end();
      else await pipeline(response.body, outgoing);
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(503);
      outgoing.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return { base: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '0' }, host: { type: 'string', default: '127.0.0.1' } } });
  const port = Number(values.port);
  if (!['127.0.0.1', '0.0.0.0'].includes(values.host) || !Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid preview address');
  const server = await startStorageyPreview({ host: values.host, port });
  console.log('Storagey · Eksempeldata · ' + server.base);
  process.once('SIGTERM', () => void server.close());
  process.once('SIGINT', () => void server.close());
}
