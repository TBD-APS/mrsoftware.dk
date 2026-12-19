// Lightweight Application Insights sender for the Azure public origin.
// No SDK, no automatic instrumentation, and no payloads, cookies, query strings or client IPs.
import { randomBytes } from 'node:crypto';

const defaultRole = 'ca-mrsoftware-public-prod';
const probes = new Set(['/health', '/ready', '/healthz', '/livez', '/ping', '/ping.json', '/favicon.ico']);
const staticExt = /\.(?:css|js|mjs|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|mp4|webm)$/i;
const staticPrefix = /^\/(?:css|js|assets|images|fonts)\//;
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']);
const azureHosts = hostname => hostname === 'dc.applicationinsights.azure.com'
  || hostname === 'dc.services.visualstudio.com'
  || hostname.endsWith('.in.applicationinsights.azure.com');
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function parseConnectionString(value) {
  if (!value || typeof value !== 'string') return;
  const parts = {};
  for (const part of value.split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    parts[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  const iKey = parts.InstrumentationKey;
  if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(iKey ?? '')) return;
  try {
    const url = new URL(parts.IngestionEndpoint || 'https://dc.applicationinsights.azure.com/');
    const local = localHosts.has(url.hostname) && ['http:', 'https:'].includes(url.protocol);
    const azure = url.protocol === 'https:' && azureHosts(url.hostname);
    if ((!local && !azure) || url.username || url.password || url.search || url.hash) return;
    return { iKey, endpoint: url.origin + '/v2/track' };
  } catch { return; }
}

export function cloudRoleName(env = process.env) {
  const named = env.APPLICATIONINSIGHTS_CLOUD_ROLE_NAME || env.CONTAINER_APP_NAME || defaultRole;
  return /^[a-zA-Z0-9._-]{1,90}$/.test(named) ? named : defaultRole;
}

export function requestPath(url = '/') {
  try {
    const path = decodeURIComponent(String(url).split('?', 1)[0] || '/');
    return path.startsWith('/') && !path.includes('\\') ? path.slice(0, 200) : '/';
  } catch { return '/'; }
}

export function skipRequestTelemetry(pathname, status) {
  const path = requestPath(pathname).toLowerCase();
  if (probes.has(path) || path.endsWith('/favicon.ico') || path.endsWith('/favicon.svg')) return true;
  const chatter = staticExt.test(path) || staticPrefix.test(path) || path === '/robots.txt' || path === '/sitemap.xml';
  return chatter && status < 400;
}

function duration(ms) {
  const total = Math.max(0, ms);
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor(total % 3_600_000 / 60_000);
  const seconds = Math.floor(total % 60_000 / 1000);
  const millis = Math.floor(total % 1000);
  const pad = (n, size = 2) => String(n).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(millis, 3)}`;
}

function envelope(iKey, role, instance, name, baseType, baseData) {
  return {
    name: 'Microsoft.ApplicationInsights.' + name,
    time: new Date().toISOString(),
    iKey,
    tags: {
      'ai.cloud.role': role,
      ...(instance ? { 'ai.cloud.roleInstance': instance } : {}),
    },
    data: { baseType, baseData },
  };
}

function clip(value, size = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
}

export function createAppInsights(env = process.env, { send } = {}) {
  const parsed = parseConnectionString(env.APPLICATIONINSIGHTS_CONNECTION_STRING);
  if (!parsed) return null;
  const role = cloudRoleName(env);
  const instance = typeof env.CONTAINER_APP_REPLICA_NAME === 'string' && /^[a-zA-Z0-9._-]{1,90}$/.test(env.CONTAINER_APP_REPLICA_NAME)
    ? env.CONTAINER_APP_REPLICA_NAME : '';
  const queue = [];
  let flushing = Promise.resolve();
  let timer;

  const post = send ?? (async body => {
    const response = await fetch(parsed.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error('telemetry');
  });

  function flush() {
    if (!queue.length) return flushing;
    const batch = queue.splice(0, queue.length);
    flushing = flushing.then(() => post(JSON.stringify(batch))).catch(() => {});
    return flushing;
  }

  function enqueue(item) {
    if (queue.length >= 64) queue.shift();
    queue.push(item);
    if (queue.length >= 8) void flush();
    else if (!timer) {
      timer = setTimeout(() => { timer = undefined; void flush(); }, 400);
      timer.unref?.();
    }
  }

  return {
    role,
    trackRequest({ method, path, status, durationMs }) {
      const verb = methods.has(method) ? method : 'OTHER';
      const safePath = requestPath(path);
      enqueue(envelope(parsed.iKey, role, instance, 'Request', 'RequestData', {
        ver: 2,
        id: randomBytes(8).toString('hex'),
        name: verb + ' ' + safePath,
        duration: duration(durationMs),
        success: status < 400,
        responseCode: String(status),
        url: 'https://mrsoftware.dk' + safePath,
        properties: { method: verb },
      }));
    },
    trackTrace(message, severityLevel) {
      enqueue(envelope(parsed.iKey, role, instance, 'Message', 'MessageData', {
        ver: 2, message: clip(message), severityLevel,
      }));
    },
    trackException(error) {
      const err = error instanceof Error ? error : new Error(clip(error, 200) || 'Error');
      enqueue(envelope(parsed.iKey, role, instance, 'Exception', 'ExceptionData', {
        ver: 2,
        exceptions: [{
          typeName: clip(err.name, 100) || 'Error',
          message: clip(err.message, 200) || 'Error',
          hasFullStack: Boolean(err.stack),
          stack: clip(err.stack, 1000),
        }],
      }));
    },
    flush,
  };
}

let processHooks;

function installProcessHooks(insights) {
  if (processHooks) {
    processHooks.insights = insights;
    return processHooks;
  }
  const warn = console.warn.bind(console);
  const error = console.error.bind(console);
  const current = () => processHooks.insights;
  console.warn = (...args) => { current()?.trackTrace(args.map(String).join(' '), 2); warn(...args); };
  console.error = (...args) => { current()?.trackTrace(args.map(String).join(' '), 3); error(...args); };
  process.on('uncaughtExceptionMonitor', err => current()?.trackException(err));
  // A SIGTERM listener disables Node's default exit. Flush, then re-raise so
  // Container Apps can still stop the replica during the termination grace.
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => {
      void Promise.resolve(current()?.flush()).finally(() => process.kill(process.pid, signal));
    });
  }
  processHooks = { insights, warn, error };
  return processHooks;
}

export function observeAppInsights(server, env = process.env, options) {
  const insights = createAppInsights(env, options);
  if (!insights) return server;
  installProcessHooks(insights);

  server.prependListener('request', (req, res) => {
    const start = process.hrtime.bigint();
    res.once('close', () => {
      const status = res.writableFinished ? res.statusCode : 500;
      if (skipRequestTelemetry(req.url, status)) return;
      insights.trackRequest({
        method: req.method,
        path: req.url,
        status,
        durationMs: Number(process.hrtime.bigint() - start) / 1e6,
      });
    });
  });
  server.once('close', () => { void insights.flush(); });
  server.appInsights = insights;
  return server;
}
