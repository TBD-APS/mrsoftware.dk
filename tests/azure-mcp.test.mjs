import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { agentCatalogue } from '../tools/azure-minimum-pages.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const modern = '2026-07-28';

async function start(t, options = {}) {
  const temp = await mkdtemp(join(tmpdir(), 'public-mcp-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (message, headers = {}) => {
    const response = await fetch(base + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
      body: typeof message === 'string' ? message : JSON.stringify(message),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  };
  // A 2026-07-28 request: the version in _meta, mirrored with the method and tool name in headers.
  const call = (method, params = {}, headers = {}) => post(
    { jsonrpc: '2.0', id: 7, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': modern, 'io.modelcontextprotocol/clientCapabilities': {} } } },
    { 'MCP-Protocol-Version': modern, 'Mcp-Method': method, ...(params.name ? { 'Mcp-Name': params.name } : {}), ...headers },
  );
  return { base, post, call };
}

test('the MCP server answers a client that starts with initialize, with the content of the page', async t => {
  const { post } = await start(t);
  const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  assert.equal(init.status, 200);
  assert.equal(init.headers.get('content-type'), 'application/json');
  assert.equal(init.headers.get('mcp-session-id'), null);
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.body.result.capabilities, { tools: { listChanged: false } });
  assert.equal(init.body.result.serverInfo.name, 'mr-software');
  // An older or unknown version gets the newest version that starts with initialize.
  assert.equal((await post({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2024-11-05' } })).body.result.protocolVersion, '2025-11-25');
  const notice = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { 'MCP-Protocol-Version': '2025-06-18' });
  assert.deepEqual([notice.status, notice.body], [202, null]);

  const legacy = { 'MCP-Protocol-Version': '2025-06-18' };
  const list = await post({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, legacy);
  assert.deepEqual(list.body.result.tools.map(tool => tool.name), ['list_products', 'get_product', 'get_contact']);
  assert.equal(list.body.result.resultType, undefined);
  for (const tool of list.body.result.tools) {
    assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }, tool.name);
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
  }
  assert.deepEqual(list.body.result.tools[1].inputSchema.properties.id.enum, ['tradey', 'producey', 'shippy', 'roady']);

  const page = agentCatalogue(snapshot);
  const tool = async (name, args) => (await post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name, arguments: args } }, legacy)).body.result;
  const products = await tool('list_products', {});
  assert.equal(products.isError, false);
  assert.deepEqual(products.structuredContent, { language: 'en', products: page.en.products });
  assert.deepEqual(JSON.parse(products.content[0].text), products.structuredContent);
  assert.deepEqual((await tool('get_product', { id: 'roady', language: 'da' })).structuredContent,
    { language: 'da', id: 'roady', name: 'Roady', summary: page.da.products[3].summary, url: 'https://mrsoftware.dk/da/products/roady/' });
  const contact = (await tool('get_contact', { language: 'da' })).structuredContent;
  assert.deepEqual(contact, { language: 'da', ...page.da.contact });
  assert.equal(contact.email, 'wp@mrsoftware.dk');
  assert.equal(contact.demoLink, 'mailto:wp@mrsoftware.dk?subject=Roady-demo');
  // The page text is the same as on the front page, plain text in both languages.
  assert.equal(page.en.products[0].summary, snapshot.locales.en.products.tradey);
  assert.equal(page.en.contact.pricing, snapshot.locales.en.pricing.intro);

  assert.equal((await tool('list_products', { language: 'sv' })).structuredContent.language, 'sv');
  for (const [name, args] of [['get_product', { id: 'workslip' }], ['get_product', {}], ['list_products', { language: 'fr' }], ['get_contact', { email: 'x' }], ['list_products', []]]) {
    const result = await tool(name, args);
    assert.equal(result.isError, true, JSON.stringify(args));
    assert.equal(result.structuredContent, undefined);
  }
  assert.equal((await post({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'send_email', arguments: {} } }, legacy)).body.error.code, -32602);
  assert.deepEqual((await post({ jsonrpc: '2.0', id: 6, method: 'ping' }, legacy)).body.result, {});
  const missing = await post({ jsonrpc: '2.0', id: 8, method: 'resources/list' }, legacy);
  assert.deepEqual([missing.status, missing.body.error.code], [200, -32601]);
  // Before 2025-06-18 there was no version header; an unknown header version is refused.
  assert.equal((await post({ jsonrpc: '2.0', id: 9, method: 'tools/list' })).body.result.tools.length, 3);
  const old = await post({ jsonrpc: '2.0', id: 10, method: 'tools/list' }, { 'MCP-Protocol-Version': '2024-11-05' });
  assert.deepEqual([old.status, old.body.error.code, old.body.error.data.requested], [400, -32022, '2024-11-05']);
});

test('the MCP server answers 2026-07-28 requests and checks that the headers mirror the body', async t => {
  const { call, post } = await start(t);
  const discover = await call('server/discover');
  assert.equal(discover.status, 200);
  assert.deepEqual(discover.body.result.supportedVersions, ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26']);
  assert.deepEqual([discover.body.result.resultType, discover.body.result.cacheScope], ['complete', 'public']);
  assert.equal(discover.body.result._meta['io.modelcontextprotocol/serverInfo'].name, 'mr-software');
  const list = (await call('tools/list')).body.result;
  assert.deepEqual([list.tools.length, list.resultType, list.ttlMs, list.cacheScope], [3, 'complete', 3_600_000, 'public']);
  const contact = (await call('tools/call', { name: 'get_contact', arguments: {} })).body.result;
  assert.deepEqual([contact.resultType, contact.isError, contact.structuredContent.email], ['complete', false, 'wp@mrsoftware.dk']);
  // Mcp-Name may come Base64 encoded.
  const encoded = '=?base64?' + Buffer.from('get_contact').toString('base64') + '?=';
  assert.equal((await call('tools/call', { name: 'get_contact', arguments: {} }, { 'Mcp-Name': encoded })).body.result.isError, false);

  for (const [method, params, headers] of [
    ['tools/list', {}, { 'Mcp-Method': 'tools/call' }],
    ['tools/list', {}, { 'Mcp-Method': '' }],
    ['tools/call', { name: 'get_contact', arguments: {} }, { 'Mcp-Name': 'list_products' }],
    ['tools/list', {}, { 'MCP-Protocol-Version': '2025-11-25' }],
  ]) {
    const response = await call(method, params, headers);
    assert.deepEqual([response.status, response.body.error.code], [400, -32020], JSON.stringify(headers));
  }
  const unknown = await call('tools/list', {}, { 'MCP-Protocol-Version': '2027-01-01' });
  assert.equal(unknown.body.error.code, -32020);
  const newer = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2027-01-01' } } },
    { 'MCP-Protocol-Version': '2027-01-01', 'Mcp-Method': 'tools/list' });
  assert.deepEqual([newer.status, newer.body.error.code, newer.body.error.data.supported[0]], [400, -32022, '2026-07-28']);
  // A modern header without the _meta version is refused, so the body cannot hide another version.
  const bare = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'MCP-Protocol-Version': modern, 'Mcp-Method': 'tools/list' });
  assert.deepEqual([bare.status, bare.body.error.code], [400, -32020]);
  const missing = await call('resources/list');
  assert.deepEqual([missing.status, missing.body.error.code], [404, -32601]);
  assert.equal((await call('initialize', { protocolVersion: modern })).status, 404);
});

test('the MCP endpoint takes only small JSON POSTs and answers browsers with CORS', async t => {
  const { base, post } = await start(t);
  const get = await fetch(base + '/mcp');
  assert.deepEqual([get.status, get.headers.get('allow')], [405, 'POST, OPTIONS']);
  const preflight = await fetch(base + '/mcp', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.match(preflight.headers.get('access-control-allow-headers'), /MCP-Protocol-Version/);
  assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await post('{"jsonrpc":')).body.error.code, -32700);
  assert.equal((await post([{ jsonrpc: '2.0', id: 1, method: 'tools/list' }])).body.error.code, -32600);
  assert.equal((await post({ jsonrpc: '1.0', id: 1, method: 'tools/list' })).status, 400);
  assert.equal((await post({ jsonrpc: '2.0', id: { x: 1 }, method: 'tools/list' })).status, 400);
  assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: [] })).status, 400);
  const large = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { pad: 'x'.repeat(70 * 1024) } });
  assert.equal(large.status, 413);
  const answer = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'https://agent.example' });
  assert.equal(answer.headers.get('access-control-allow-origin'), '*');
  assert.equal(answer.headers.get('cache-control'), 'no-store');
  // Only the exact address is the MCP endpoint.
  for (const path of ['/mcp/', '/da/mcp', '/MCP']) assert.equal((await fetch(base + path, { method: 'POST', body: '{}' })).status, 405, path);
});

test('the MCP Server Card and the AI Catalog point agents at the server, and the tool data file stays private', async t => {
  const { base } = await start(t);
  const card = await fetch(base + '/mcp/server-card');
  assert.equal(card.status, 200);
  assert.equal(card.headers.get('content-type'), 'application/mcp-server-card+json');
  assert.equal(card.headers.get('access-control-allow-origin'), '*');
  assert.equal(card.headers.get('cache-control'), 'public, max-age=3600');
  const body = await card.json();
  assert.equal(body.$schema, 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json');
  assert.match(body.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
  assert.ok(body.description.length <= 100);
  assert.deepEqual(body.remotes.map(remote => [remote.type, remote.url]), [['streamable-http', 'https://mrsoftware.dk/mcp']]);
  assert.equal(body.tools, undefined);
  const catalog = await fetch(base + '/.well-known/ai-catalog.json');
  assert.equal(catalog.headers.get('content-type'), 'application/ai-catalog+json');
  assert.equal(catalog.headers.get('access-control-allow-origin'), '*');
  const entries = (await catalog.json()).entries;
  assert.deepEqual(entries.map(entry => [entry.type, entry.url]), [['application/mcp-server-card+json', 'https://mrsoftware.dk/mcp/server-card'],
    ['application/a2a-agent-card+json', 'https://mrsoftware.dk/.well-known/agent-card.json'],
    ['application/json', 'https://mrsoftware.dk/.well-known/mrsoftware-public-knowledge.json'],
    ['application/agent-skills+md', 'https://mrsoftware.dk/.well-known/agent-skills/mr-software/SKILL.md']]);
  for (const entry of entries) assert.match(entry.identifier, /^urn:air:mrsoftware\.dk:[a-z0-9/-]+(?::[a-z0-9-]+)?$/);
  // Agent files are for agents, not for search results.
  const robots = await new Promise((resolve, reject) => request(base + '/mcp/server-card', { headers: { Host: 'mrsoftware.dk' } }, res => {
    res.resume();
    res.on('end', () => resolve(res.headers['x-robots-tag']));
  }).on('error', reject).end());
  assert.match(robots, /noindex/);
  // The RFC 9727 API catalog lists both agent endpoints, with their description, documentation and status.
  const api = await fetch(base + '/.well-known/api-catalog');
  assert.equal(api.headers.get('content-type'), 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"');
  assert.equal(api.headers.get('access-control-allow-origin'), '*');
  const { linkset } = await api.json();
  assert.deepEqual(linkset.map(item => [item.anchor, item['service-desc'][0].href]), [
    ['https://mrsoftware.dk/mcp', 'https://mrsoftware.dk/mcp/server-card'],
    ['https://mrsoftware.dk/a2a', 'https://mrsoftware.dk/.well-known/agent-card.json'],
    ['https://mrsoftware.dk/.well-known/mrsoftware-public-knowledge.json','https://mrsoftware.dk/.well-known/mrsoftware-public-knowledge.json'],
  ]);
  for (const item of linkset) {
    assert.deepEqual(item['service-doc'], [{ href: 'https://mrsoftware.dk/.well-known/agent-skills/mr-software/SKILL.md', type: 'text/markdown' }]);
    assert.deepEqual(item.status, [{ href: 'https://mrsoftware.dk/health', type: 'application/json' }]);
  }
  const head = await fetch(base + '/.well-known/api-catalog', { method: 'HEAD' });
  assert.deepEqual([head.status, await head.text()], [200, '']);
  // Every address the catalogs name on this site answers.
  for (const href of [...linkset.flatMap(item => [item['service-desc'][0].href, item['service-doc'][0].href, item.status[0].href]), ...entries.map(entry => entry.url)]) {
    const status=await new Promise((resolve,reject)=>request(base+new URL(href).pathname,{headers:{Host:'mrsoftware.dk'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));}).on('error',reject).end());
    assert.equal(status,200,href);
  }
  for (const path of ['/.agent/catalogue.json', '/.agent/public-knowledge.json', '/.agent/mcp-server-card.json', '/.agent/api-catalog.json', '/mcp/server-card.json', '/.well-known/api-catalog.json']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});

test('the MCP tools read the published homepage when the CMS has one', async t => {
  const published = structuredClone(snapshot);
  published.locales.en.products.shippy = 'Published Shippy summary.';
  const page = agentCatalogue(published);
  const { post } = await start(t, { homepage: async locale => ({ revision: 'r', html: '', markdown: '', catalogue: page[locale] }) });
  const result = (await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_product', arguments: { id: 'shippy' } } },
    { 'MCP-Protocol-Version': '2025-11-25' })).body.result;
  assert.equal(result.structuredContent.summary, 'Published Shippy summary.');
});
