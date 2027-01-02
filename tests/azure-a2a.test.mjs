import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { agentCatalogue } from '../tools/azure-minimum-pages.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const page = agentCatalogue(snapshot);

async function start(t) {
  const temp = await mkdtemp(join(tmpdir(), 'public-a2a-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const rpc = async (method, params, headers = { 'A2A-Version': '1.0' }, path = '/a2a') => {
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'r1', method, params }),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  const send = (text, extra = {}) => rpc('SendMessage', { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ text }], ...extra } });
  return { base, rpc, send };
}

test('the A2A agent answers a message with the products or the contact details, in the asker\'s language', async t => {
  const { send } = await start(t);
  const products = await send('What does MR Software make?');
  assert.equal(products.status, 200);
  assert.equal(products.headers.get('content-type'), 'application/json');
  assert.equal(products.headers.get('access-control-allow-origin'), '*');
  const message = products.body.result.message;
  assert.equal(message.role, 'ROLE_AGENT');
  assert.match(message.messageId, /^[0-9a-f-]{36}$/);
  assert.equal(message.metadata.skill, 'products');
  assert.deepEqual(message.parts[1], { data: { language: 'en', products: page.en.products }, mediaType: 'application/json' });
  assert.equal(message.parts[0].mediaType, 'text/plain');
  for (const product of page.en.products) assert.ok(message.parts[0].text.includes(`${product.name}: ${product.summary} ${product.url}`));
  assert.match(message.parts[0].text, /wp@mrsoftware\.dk/);

  const contact = (await send('Hvordan booker jeg en demo?')).body.result.message;
  assert.equal(contact.metadata.skill, 'contact');
  assert.deepEqual(contact.parts[1].data, { language: 'da', ...page.da.contact });
  assert.match(contact.parts[0].text, /med emnet "Roady-demo"/);
  // The context is kept when the asker gives one, and the language can be asked for.
  const kept = (await send('price', { contextId: 'ctx-1' })).body.result.message;
  assert.deepEqual([kept.contextId, kept.metadata.skill, kept.parts[1].data.language], ['ctx-1', 'contact', 'en']);
  const asked = (await (await start(t)).rpc('SendMessage', {
    message: { messageId: 'm2', role: 'ROLE_USER', parts: [{ text: 'products' }] }, metadata: { language: 'da' },
  })).body.result.message;
  assert.equal(asked.parts[1].data.language, 'da');
  const swedish = (await (await start(t)).rpc('SendMessage', {
    message: { messageId: 'm3', role: 'ROLE_USER', parts: [{ text: 'products' }] }, metadata: { language: 'sv' },
  })).body.result.message;
  assert.equal(swedish.parts[1].data.language, 'sv');
  assert.deepEqual(swedish.parts[1].data.products, page.sv.products);
  for (const [text, language] of [
    ['Mitä tuotteita MR Software tekee?', 'fi'],
    ['Können Sie mir helfen?', 'de'],
    ['Hva lager MR Software?', 'nb'],
    ['Vilka produkter gör MR Software?', 'sv'],
  ]) {
    assert.equal((await send(text)).body.result.message.parts[1].data.language, language, text);
  }
  // No question means no evidence, not an arbitrary catalogue response.
  assert.equal((await send('', { parts: [{ data: { q: 1 }, mediaType: 'application/json' }] })).body.result.message.parts[1].data.status, 'insufficient');
});

test('the A2A agent speaks A2A 1.0 only, keeps no tasks and refuses what it does not do', async t => {
  const { base, rpc, send } = await start(t);
  const code = async (...args) => (await rpc(...args)).body.error?.code;
  for (const headers of [{}, { 'A2A-Version': '' }, { 'A2A-Version': '0.3' }, { 'A2A-Version': '2.0' }]) {
    const response = await rpc('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ text: 'hi' }] } }, headers);
    assert.equal(response.body.error.code, -32009, JSON.stringify(headers));
    assert.equal(response.body.error.data[0].reason, 'VERSION_NOT_SUPPORTED');
  }
  assert.equal((await rpc('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ text: 'hi' }] } }, {}, '/a2a?A2A-Version=1.0')).body.result.message.role, 'ROLE_AGENT');
  assert.equal((await rpc('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ text: 'hi' }] } }, { 'A2A-Version': '1.0.2' })).status, 200);
  assert.equal(await code('GetTask', { id: 't1' }), -32001);
  assert.equal(await code('CancelTask', { id: 't1' }), -32001);
  assert.deepEqual((await rpc('ListTasks', {})).body.result, { tasks: [], nextPageToken: '', pageSize: 0, totalSize: 0 });
  assert.equal(await code('SendStreamingMessage', {}), -32004);
  assert.equal(await code('CreateTaskPushNotificationConfig', {}), -32003);
  assert.equal(await code('GetExtendedAgentCard', {}), -32007);
  assert.equal(await code('message/send', {}), -32601);
  assert.equal((await send('hi', { taskId: 't1' })).body.error.code, -32001);
  // ProtoJSON clients may send empty defaults; an empty taskId is no task.
  assert.equal((await send('hi', { taskId: '', contextId: '' })).body.result.message.role, 'ROLE_AGENT');
  assert.equal((await send('hi', { parts: [{ url: 'https://example.com/a.pdf' }] })).body.error.code, -32005);
  for (const message of [{ role: 'ROLE_USER', parts: [{ text: 'x' }] }, { messageId: 'm', role: 'ROLE_AGENT', parts: [{ text: 'x' }] }, { messageId: 'm', role: 'ROLE_USER', parts: [] }]) {
    assert.equal((await rpc('SendMessage', { message })).body.error.code, -32602, JSON.stringify(message));
  }
  assert.equal((await rpc('SendMessage', { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ text: 'x' }] }, configuration: { taskPushNotificationConfig: { url: 'https://x' } } })).body.error.code, -32003);

  const post = (body, type = 'application/json') => fetch(base + '/a2a', { method: 'POST', headers: { 'Content-Type': type, 'A2A-Version': '1.0' }, body });
  assert.equal((await post('{"jsonrpc":')).status, 400);
  assert.equal((await post('[]')).status, 400);
  assert.equal((await post('{"jsonrpc":"2.0","method":"SendMessage"}')).status, 400);
  assert.equal((await post('{}', 'text/plain')).status, 415);
  assert.equal((await post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ListTasks', params: { pad: 'x'.repeat(70 * 1024) } }))).status, 413);
  assert.equal((await post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ListTasks' }), 'application/a2a+json')).status, 200);
  const get = await fetch(base + '/a2a');
  assert.deepEqual([get.status, get.headers.get('allow')], [405, 'POST, OPTIONS']);
  const preflight = await fetch(base + '/a2a', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /A2A-Version/);
});

test('the A2A Agent Card names the agent, its interface and its three skills', async t => {
  const { base } = await start(t);
  const response = await fetch(base + '/.well-known/agent-card.json');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(response.headers.get('cache-control'), 'public, max-age=3600');
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  const card = await response.json();
  for (const key of ['name', 'description', 'version', 'supportedInterfaces', 'capabilities', 'defaultInputModes', 'defaultOutputModes', 'skills']) {
    assert.ok(card[key], key);
  }
  assert.deepEqual(card.supportedInterfaces, [{ url: 'https://mrsoftware.dk/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }]);
  assert.deepEqual(card.capabilities, { streaming: false, pushNotifications: false, extendedAgentCard: false });
  assert.deepEqual(card.skills.map(skill => skill.id), ['public-knowledge', 'products', 'contact']);
  for (const skill of card.skills) for (const key of ['id', 'name', 'description', 'tags']) assert.ok(skill[key], skill.id + '.' + key);
  assert.equal((await fetch(base + '/.well-known/agent.json')).status, 404);
});
