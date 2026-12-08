import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createArgosQueue, decodeArgosReply, encodeArgosJob } from '../cms/argos-queue.mjs';
import { translationJobs } from '../cms/translation-jobs.mjs';

const client = '22222222-3333-4444-5555-666666666666';
const id = '11111111-2222-4333-8444-555555555555';
const msg = '33333333-4444-4555-8666-777777777777';
const env = { CMS_ARGOS_QUEUE_ENABLED: 'true', CMS_ARGOS_CLIENT_ID: client, CMS_ARGOS_CLIENT_SECRET: 'test-secret' };
const base = 'https://stargoscmsp103ca4.queue.core.windows.net';
const payload = translations => Buffer.from(JSON.stringify({ version: 1, jobId: id, result: { translations } })).toString('base64');

test('only the dedicated Entra endpoint receives the secret; queue transport preserves Unicode and receipt', async () => {
  const calls = [];
  const queue = createArgosQueue(env, async (url, opts) => {
    calls.push([url, opts]);
    if (url.startsWith('https://login.microsoftonline.com/')) return Response.json({ access_token: 'fixture-token', token_type: 'Bearer' });
    if (opts.method === 'POST') return new Response(null, { status: 201 });
    if (opts.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response('<QueueMessagesList><QueueMessage><MessageId>' + msg +
      '</MessageId><PopReceipt>YQ==</PopReceipt><MessageText>' + payload(['Æble, blåbær og øl']) + '</MessageText></QueueMessage></QueueMessagesList>');
  });
  const job = encodeArgosJob(id, { from: 'en', to: 'da', texts: ['Æble, blåbær og øl'] });
  assert.equal(JSON.parse(Buffer.from(job, 'base64')).request.texts[0], 'Æble, blåbær og øl');
  await queue.submit(job);
  const received = await queue.receive();
  assert.deepEqual(received, { id: msg, receipt: 'YQ==', reply: { jobId: id, translations: ['Æble, blåbær og øl'] } });
  await queue.acknowledge(received);
  assert.deepEqual(calls.map(([url]) => url), [
    'https://login.microsoftonline.com/d700dfea-febb-4673-8587-fa4e57c66ad1/oauth2/v2.0/token',
    base + '/cms-translate-request/messages?messagettl=900',
    base + '/cms-translate-result/messages?numofmessages=1&visibilitytimeout=30',
    base + '/cms-translate-result/messages/' + msg + '?popreceipt=YQ%3D%3D',
  ]);
  assert.equal(calls[0][1].body.get('scope'), 'https://storage.azure.com/.default');
  assert.equal(calls[0][1].body.get('client_secret'), 'test-secret');
  assert.ok(calls.every(([, options]) => options.redirect === 'manual'));
  assert.ok(calls.slice(1).every(([, options]) => !JSON.stringify(options).includes('test-secret') &&
    options.headers.Authorization === 'Bearer fixture-token'));
});

test('queue replies are strict and errors do not reveal provider details', async () => {
  assert.equal(decodeArgosReply(Buffer.from('not json').toString('base64')), null);
  const known = Buffer.from(JSON.stringify({ version: 1, jobId: id, error: { code: 'invalid_request' } })).toString('base64');
  assert.deepEqual(decodeArgosReply(known), { jobId: id, error: 'invalid_request' });
  assert.throws(() => encodeArgosJob(id, { texts: ['ø'.repeat(26000)] }), { code: 'invalid_request' });
  assert.throws(() => createArgosQueue({}, async () => assert.fail()), { code: 'feature_disabled' });
  const queue = createArgosQueue(env, async () => new Response('private failure', { status: 401 }));
  await assert.rejects(queue.receive(), { code: 'translation_unavailable' });
});

test('D1 job is actor- and version-bound, retries safely, and acknowledges only after settlement', async t => {
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [{ modules: true, script: 'export default { fetch() { return new Response(null); } }', d1Databases: { EDITORIAL_CMS: 'argos-job-tests' } }] }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('EDITORIAL_CMS');
  const sql = await readFile(new URL('../cms/migrations/0002_editorial_translation_jobs.sql', import.meta.url), 'utf8');
  for (const statement of sql.split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
  const actual = { EDITORIAL_CMS: db };
  const entry = 'home-hero';
  let version = 'v1';
  let sends = 0;
  let acks = 0;
  let next;
  let failSend = false;
  const fixture = { readVersion: async () => version, validateResult: async () => true, queue: () => ({
    async submit() { sends++; if (failSend) throw Error('uncertain send'); },
    async receive() { return next; },
    async acknowledge() { acks++; },
  }) };
  const jobs = translationJobs(actual, { subject: 'editor-a', ...fixture });
  const other = translationJobs(actual, { subject: 'editor-b', ...fixture });
  const start = { document: { entry }, jobId: id, version, locale: 'en', sourceLocale: 'da', fields: [{ id: 'heading', text: 'Hej' }] };
  failSend = true;
  await assert.rejects(jobs.submit(start), /uncertain send/);
  failSend = false;
  assert.equal((await jobs.submit(start)).status, 'queued');
  assert.equal((await jobs.submit(start)).status, 'queued');
  assert.equal(sends, 2);
  await assert.rejects(jobs.submit({ ...start, fields: [{ id: 'heading', text: 'Andet' }] }), { code: 'idempotency_key_reused' });
  await assert.rejects(other.status(id), { code: 'translation_job_not_found' });
  next = { id: msg, receipt: 'YQ==', reply: { jobId: id, translations: ['Hello'] } };
  assert.deepEqual((await jobs.collect(id)).fields, [{ id: 'heading', text: 'Hello' }]);
  assert.equal(acks, 1);
  next.reply.translations = ['Changed'];
  assert.equal((await jobs.collect(id)).fields[0].text, 'Hello');
  version = 'v2';
  await assert.rejects(jobs.status(id), { code: 'stale_version' });
});
