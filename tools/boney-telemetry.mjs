// Boney, contracts/observability/v2. No automatic instrumentation or payloads.
import { randomBytes } from 'node:crypto';
import { connect } from 'node:http2';

const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']);
const probes = new Set(['/health', '/ready', '/healthz', '/livez']);
const path = '/opentelemetry.proto.collector.trace.v1.TraceService/Export';

function destination(env, role) {
  if (!role || !/^[a-zA-Z0-9-]{1,90}$/.test(role)) return;
  if (env.OTEL_EXPORTER_OTLP_PROTOCOL && env.OTEL_EXPORTER_OTLP_PROTOCOL !== 'grpc') return;
  try {
    const url = new URL(env.OTEL_EXPORTER_OTLP_ENDPOINT || env.CONTAINERAPP_OTEL_TRACING_GRPC_ENDPOINT);
    const clusterAgent = url.hostname === 'k8se-otel.k8se-apps.svc.cluster.local' && url.port === '4317';
    if ((!clusterAgent && !['otel.service.k8se-apps', '127.0.0.1', '[::1]'].includes(url.hostname)) ||
        !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash || !['/', '/v1/traces', '/v1/traces/'].includes(url.pathname)) return;
    return url.origin;
  } catch { return; }
}

// The standalone images contain only the Node runtime. Encode just the OTLP
// v1 ExportTraceServiceRequest fields below. All field numbers are below 16.
function integer(n) {
  const bytes = [];
  while (n >= 128) { bytes.push((n & 127) | 128); n >>>= 7; }
  return Buffer.from([...bytes, n]);
}
function bytes(field, ...parts) {
  const data = Buffer.concat(parts.map(p => typeof p === 'string' ? Buffer.from(p) : p));
  return Buffer.concat([Buffer.from([field * 8 + 2]), integer(data.length), data]);
}
function number(field, n) {
  return Buffer.concat([Buffer.from([field * 8]), integer(n)]);
}
function timestamp(field, ns) {
  const data = Buffer.alloc(9);
  data[0] = field * 8 + 1;
  data.writeBigUInt64LE(ns, 1);
  return data;
}
function attribute(field, name, value) {
  return bytes(field, bytes(1, name), bytes(2, typeof value === 'string' ? bytes(1, value) : number(3, value)));
}
function frame(role, start, method, status) {
  const span = bytes(2, bytes(1, randomBytes(16)), bytes(2, randomBytes(8)),
    bytes(5, method ? 'request' : 'job.run'), number(6, method ? 2 : 5),
    timestamp(7, start.wall), timestamp(8, start.wall + process.hrtime.bigint() - start.tick),
    ...(method ? [
      attribute(9, 'http.request.method', method),
      attribute(9, 'http.method', method),
      attribute(9, 'http.response.status_code', status),
      attribute(9, 'http.status_code', status),
    ] : []),
    ...(status >= 500 ? [bytes(15, number(3, 2))] : []));
  const scope = bytes(2, bytes(1, bytes(1, 'Boney.Observability')), span);
  const message = bytes(1, bytes(1, attribute(1, 'service.name', role)), scope);
  const header = Buffer.alloc(5);
  header.writeUInt32BE(message.length, 1);
  return Buffer.concat([header, message]);
}

function startTime() {
  return { wall: BigInt(Date.now()) * 1000000n, tick: process.hrtime.bigint() };
}

// Reuse the HTTP/2 session, bound in-flight work, and never retry on the
// request path. A broken or slow agent must not take down a product.
function exporter(origin, role) {
  let session;
  let active = 0;
  return function emit(start, method, status) {
    if (active >= 32) return Promise.resolve();
    active++;
    return new Promise(resolve => {
      let stream;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(deadline);
        active--;
        resolve();
      };
      const deadline = setTimeout(() => { stream?.destroy(); finish(); }, 1500);
      try {
        if (!session || session.closed || session.destroyed) {
          const client = connect(origin);
          client.on('error', () => client.destroy());
          client.setTimeout(3000, () => client.destroy());
          client.unref();
          session = client;
        }
        stream = session.request({ ':method': 'POST', ':path': path, 'content-type': 'application/grpc', te: 'trailers' });
        stream.on('error', finish).once('close', finish).once('end', finish);
        stream.resume();
        stream.end(frame(role, start, method, status));
      } catch { stream?.destroy(); finish(); }
    });
  };
}

export function observeHttp(server, env = process.env) {
  const origin = destination(env, env.CONTAINER_APP_NAME);
  if (!origin) return server;
  const emit = exporter(origin, env.CONTAINER_APP_NAME);
  server.prependListener('request', (req, res) => {
    if (probes.has(req.url?.split('?', 1)[0])) return;
    const start = startTime();
    const method = methods.has(req.method) ? req.method : 'OTHER';
    res.once('close', () => { void emit(start, method, res.writableFinished ? res.statusCode : 500); });
  });
  return server;
}

export async function observeJob(role, run, env = process.env) {
  const origin = destination(env, role);
  if (!origin) return run();
  const start = startTime();
  let status = 500;
  try {
    const result = await run();
    status = 200;
    return result;
  } finally { await exporter(origin, role)(start, null, status); }
}
