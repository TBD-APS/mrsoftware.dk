import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  cloudRoleName, createAppInsights, observeAppInsights, parseConnectionString, skipRequestTelemetry,
} from '../tools/app-insights.mjs';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const iKey = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

async function ingestion(t) {
  const received = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      received.push({ url: req.url, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"itemsReceived":1,"itemsAccepted":1}');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return {
    received,
    connection: `InstrumentationKey=${iKey};IngestionEndpoint=http://127.0.0.1:${server.address().port}/`,
  };
}

function items(received) {
  return received.flatMap(entry => entry.body);
}

test('telemetry stays off without a usable connection string', () => {
  assert.equal(parseConnectionString(''), undefined);
  assert.equal(parseConnectionString('InstrumentationKey=not-a-key;IngestionEndpoint=https://swedencentral-0.in.applicationinsights.azure.com/'), undefined);
  assert.equal(parseConnectionString(`InstrumentationKey=${iKey};IngestionEndpoint=https://evil.example/`), undefined);
  assert.equal(createAppInsights({}), null);
  const server = createServer();
  assert.equal(observeAppInsights(server, {}), server);
  assert.equal(server.appInsights, undefined);
});

test('the public role name defaults to the production Container App', () => {
  assert.equal(cloudRoleName({}), 'ca-mrsoftware-public-prod');
  assert.equal(cloudRoleName({ CONTAINER_APP_NAME: 'ca-mrsoftware-public-prod' }), 'ca-mrsoftware-public-prod');
  assert.equal(cloudRoleName({ APPLICATIONINSIGHTS_CLOUD_ROLE_NAME: 'ca-custom-role' }), 'ca-custom-role');
  assert.equal(cloudRoleName({ APPLICATIONINSIGHTS_CLOUD_ROLE_NAME: 'bad role' }), 'ca-mrsoftware-public-prod');
});

test('health probes and successful static assets are not worth sending', () => {
  for (const path of ['/health', '/ping.json', '/favicon.ico', '/css/site.css', '/js/site.js', '/assets/images/brand/favicon.svg', '/robots.txt']) {
    assert.equal(skipRequestTelemetry(path, 200), true, path);
  }
  assert.equal(skipRequestTelemetry('/css/site.css', 404), false);
  assert.equal(skipRequestTelemetry('/', 200), false);
  assert.equal(skipRequestTelemetry('/privacy-policy/?utm=1', 200), false);
  assert.equal(skipRequestTelemetry('/unknown/', 404), false);
  assert.equal(skipRequestTelemetry('/contact/', 405), false);
});

test('the public origin sends filtered request telemetry with the configured role', async t => {
  const sink = await ingestion(t);
  const temp = await mkdtemp(join(tmpdir(), 'public-insights-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  const env = {
    APPLICATIONINSIGHTS_CONNECTION_STRING: sink.connection,
    APPLICATIONINSIGHTS_CLOUD_ROLE_NAME: 'ca-mrsoftware-public-prod',
  };
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', env });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(origin + '/health')).status, 200);
  assert.equal((await fetch(origin + '/')).status, 200);
  assert.equal((await fetch(origin + '/css/azure-minimum.css')).status, 200);
  assert.equal((await fetch(origin + '/missing.css')).status, 404);
  assert.equal((await fetch(origin + '/unknown/?secret=1', { headers: { Accept: 'text/html', Cookie: 'session=secret' } })).status, 404);
  await server.appInsights.flush();
  const sent = items(sink.received);
  const names = sent.filter(item => item.data.baseType === 'RequestData').map(item => item.data.baseData.name);
  assert.deepEqual(names.sort(), ['GET /', 'GET /missing.css', 'GET /unknown/']);
  for (const item of sent) {
    assert.equal(item.iKey, iKey);
    assert.equal(item.tags['ai.cloud.role'], 'ca-mrsoftware-public-prod');
    const payload = JSON.stringify(item);
    assert.doesNotMatch(payload, /secret=1|session=secret|APPLICATIONINSIGHTS_CONNECTION_STRING/);
    if (item.data.baseType === 'RequestData') {
      assert.equal(item.data.baseData.url.includes('?'), false);
      assert.equal(item.data.baseData.source, undefined);
    }
  }
  assert.equal(sink.received.every(entry => entry.url === '/v2/track'), true);
});

test('warnings, errors and the public image include the telemetry module', async () => {
  const sent = [];
  const insights = createAppInsights({
    APPLICATIONINSIGHTS_CONNECTION_STRING: `InstrumentationKey=${iKey};IngestionEndpoint=https://swedencentral-0.in.applicationinsights.azure.com/`,
  }, { send: async body => { sent.push(JSON.parse(body)); } });
  insights.trackTrace('disk almost full', 2);
  insights.trackException(new Error('homepage failed'));
  await insights.flush();
  assert.equal(sent[0][0].data.baseData.severityLevel, 2);
  assert.equal(sent[0][1].data.baseType, 'ExceptionData');
  const docker = await readFile(new URL('../Dockerfile.azure-public', import.meta.url), 'utf8');
  const ignore = await readFile(new URL('../Dockerfile.azure-public.dockerignore', import.meta.url), 'utf8');
  assert.match(docker, /tools\/app-insights\.mjs/);
  assert.match(ignore, /!tools\/app-insights\.mjs/);
});

test('enabling telemetry still lets SIGTERM stop the process', async t => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { createServer } from 'node:http';
    import { observeAppInsights } from ${JSON.stringify(fileURLToPath(new URL('../tools/app-insights.mjs', import.meta.url)))};
    const server = observeAppInsights(createServer((req, res) => res.end('ok')), process.env);
    server.listen(0, '127.0.0.1', () => process.stdout.write('ready\\n'));
  `], {
    env: {
      ...process.env,
      APPLICATIONINSIGHTS_CONNECTION_STRING: `InstrumentationKey=${iKey};IngestionEndpoint=https://swedencentral-0.in.applicationinsights.azure.com/`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  await once(child.stdout, 'data');
  child.kill('SIGTERM');
  const [code, signal] = await Promise.race([
    once(child, 'exit'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('SIGTERM did not stop the telemetry process')), 4000)),
  ]);
  assert.equal(signal, 'SIGTERM');
  assert.equal(code, null);
});
