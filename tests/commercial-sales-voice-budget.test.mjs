import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { SalesVoiceBudget } from '../commercial/server/sales-voice-budget.mjs';
import standalone from '../commercial/sales-voice-ledger.mjs';
import { createFollowUpAction } from '../commercial/src/scripts/sales/assistant-follow-up.mjs';

test('standalone voice ledger has no public route and its migration stays isolated', async () => {
  const root = new URL('../', import.meta.url);
  const config = JSON.parse(await readFile(new URL('wrangler.sales-voice-ledger.jsonc', root)));
  const app = JSON.parse(await readFile(new URL('wrangler.commercial.jsonc', root)));
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.routes, undefined);
  assert.deepEqual(config.migrations, [{ tag: 'sales-voice-sqlite-v1', new_sqlite_classes: ['SalesVoiceBudget'] }]);
  assert.equal(app.migrations, undefined);
  assert.equal(standalone.fetch(new Request('https://public.example/session', { method: 'POST' })).status, 404);
});

test('sales voice uses the pinned, release-eligible Boney artifact', async () => {
  const base = new URL('../vendor/boney/', import.meta.url);
  const receipt = JSON.parse(await readFile(new URL('voice-manifest.json', base)));
  assert.equal(receipt.source.commit, '2e57547e11bd6d633baf6620c60d448bdd4a6e26');
  assert.equal(receipt.source.releaseEligible, true);
  const [artifact] = receipt.artifacts;
  const digest = createHash('sha512').update(await readFile(new URL(artifact.file, base))).digest('base64');
  assert.equal(artifact.integrity, 'sha512-' + digest);
});

function testStorage(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    sql: { exec(query, ...params) {
      const rows = db.prepare(query).all(...params);
      return { one: () => rows[0], toArray: () => rows };
    } },
    transactionSync(callback) {
      db.exec('BEGIN');
      try { const result = callback(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { db, storage };
}

test('the SQLite ledger reserves before provider admission and stops at the reviewed cap', async t => {
  const now = new Date('2030-12-02T10:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const { db, storage } = testStorage(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++;
    assert.equal(url.hostname, 'api.elevenlabs.io');
    assert.equal(url.searchParams.get('agent_id'), 'agent_test');
    assert.equal(url.searchParams.get('version_id'), 'version_test');
    assert.equal(init.redirect, 'manual');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM voice_budget_reservations WHERE conversation_id IS NULL').get().count, 1);
    const payload = Buffer.from(JSON.stringify({ exp: +now / 1000 + 60 })).toString('base64url');
    return Response.json({ token: 'head.' + payload + '.sig', conversation_id: 'conv_example' });
  });
  const env = {
    SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_BUDGET: {},
    SALES_VOICE_AGENT_ID: 'agent_test', SALES_VOICE_AGENT_VERSION: 'version_test',
    SALES_VOICE_API_KEY: 'synthetic', SALES_VOICE_MONTHLY_USD: '0.50',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      agentId: 'agent_test', versionId: 'version_test',
      openingBalanceUsd: '0', openingMonth: '2030-12',
      maxSessionUsd: '0.50', evidenceUrl: 'https://example.test/policy', validUntil: '2030-12-03T00:00:00Z',
    }),
  };
  const ledger = new SalesVoiceBudget({ storage }, env);
  const open = (version = 'version_test') => ledger.fetch(new Request('https://sales-voice.internal/session', {
    method: 'POST', headers: { 'x-sales-voice-agent': 'agent_test', 'x-sales-voice-version': version },
  }));
  assert.equal((await open('wrong-version')).status, 503);
  assert.equal(calls, 0);
  const admitted = await open();
  assert.equal(admitted.status, 200);
  assert.deepEqual(Object.keys(await admitted.json()).sort(), ['maxSeconds', 'token']);
  assert.equal((await open()).status, 429);
  assert.equal(calls, 1);
});

test('a metered sales tool proposal and its response share the SQLite voice cap', async t => {
  const now = new Date('2030-12-02T10:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const { db, storage } = testStorage(t);
  const secret = 'test-secret-not-a-production-key-example';
  let providerCalls = 0, inferenceCalls = 0;
  const payload = Buffer.from(JSON.stringify({ exp: +now / 1000 + 60 })).toString('base64url');
  t.mock.method(globalThis, 'fetch', async () => {
    providerCalls++;
    return Response.json({ token: 'head.' + payload + '.sig', conversation_id: 'conv_example' });
  });
  const env = {
    SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_BUDGET: {},
    SALES_VOICE_AGENT_ID: 'agent_test', SALES_VOICE_AGENT_VERSION: 'version_test',
    SALES_VOICE_API_KEY: 'synthetic', SALES_VOICE_MONTHLY_USD: '0.27',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      mode: 'workers-ai-v1', agentId: 'agent_test', versionId: 'version_test',
      openingBalanceUsd: '0', openingMonth: '2030-12',
      maxSessionUsd: '0.25', evidenceUrl: 'https://example.test/policy', validUntil: '2030-12-03T00:00:00Z',
    }),
    SALES_VOICE_CALLBACK_SECRET: secret,
    SALES_VOICE_AI: { async run(model, args) {
      inferenceCalls++;
      assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
      assert.equal(args.max_tokens, 180);
      assert.equal(args.stream, false);
      assert.deepEqual(args.tools.map(x => x.name), ['set_follow_up']);
      assert.equal(db.prepare('SELECT COUNT(*) AS count FROM voice_budget_llm_calls WHERE finished_at IS NULL').get().count, 1);
      assert.ok(!JSON.stringify(args).includes('PROVIDER_INSTRUCTIONS'));
      if (inferenceCalls > 1) {
        assert.equal(args.messages.at(-1).role, 'tool');
        assert.match(args.messages.at(-1).content, /Intet er gemt/);
        return { response: 'Bekræft datoen på skærmen.' };
      }
      return { tool_calls: [{ name: 'set_follow_up', arguments: { date: 'på torsdag' } }] };
    } },
  };
  const ledger = new SalesVoiceBudget({ storage }, env);
  const req = (over = {}) => {
    const { conversationId = 'conv_example', auth = secret, ...body } = over;
    return new Request('https://sales-voice.internal/model/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth, 'x-sales-voice-conversation': conversationId },
      body: JSON.stringify({
        messages: [{ role: 'system', content: 'PROVIDER_INSTRUCTIONS' }, { role: 'user', content: 'Sæt opfølgning til på torsdag' }],
        model: 'not-allowed', tools: [{ name: 'not-allowed' }],
        ...body,
      }),
    });
  };
  assert.equal((await ledger.fetch(req({ auth: 'invalid' }))).status, 401);
  assert.match(await (await ledger.fetch(req())).text(), /Intet er gemt/);
  assert.equal(inferenceCalls, 0);
  const session = await ledger.fetch(new Request('https://sales-voice.internal/session', {
    method: 'POST', headers: { 'x-sales-voice-agent': 'agent_test', 'x-sales-voice-version': 'version_test' },
  }));
  assert.equal(session.status, 200);
  assert.equal(providerCalls, 1);
  assert.equal((await ledger.fetch(new Request('https://sales-voice.internal/session', {
    method: 'POST', headers: { 'x-sales-voice-agent': 'agent_test', 'x-sales-voice-version': 'version_test' },
  }))).status, 429);
  assert.equal(providerCalls, 1);
  assert.match(await (await ledger.fetch(req({ conversationId: 'conv_unrelated' }))).text(), /Intet er gemt/);
  assert.equal(inferenceCalls, 0);
  const first = (await (await ledger.fetch(req())).json()).choices[0];
  assert.equal(first.finish_reason, 'tool_calls');
  assert.deepEqual(JSON.parse(first.message.tool_calls[0].function.arguments), { date: 'på torsdag' });
  let proposal, writes = 0;
  const action = createFollowUpAction({
    opportunity: { id: 'demo-opportunity', title: 'Demo', revision: 1, stage: 'new' },
    now: () => now,
    showProposal: value => { proposal = value; },
    api: async (path, options) => {
      writes++;
      assert.equal(path, '/api/backoffice/opportunities/demo-opportunity/assistant-follow-up');
      assert.deepEqual(options.body, { revision: 1, nextFollowUp: '2030-12-05' });
      return { item: { id: 'demo-opportunity', nextFollowUp: '2030-12-05' } };
    },
  });
  const toolResult = action.propose(JSON.parse(first.message.tool_calls[0].function.arguments));
  assert.match(toolResult, /Intet er gemt/);
  assert.deepEqual(proposal, { title: 'Demo', date: '2030-12-05' });
  assert.equal(writes, 0);
  assert.equal((await action.confirm(proposal)).nextFollowUp, '2030-12-05');
  assert.equal(writes, 1);
  const history = [{ role: 'user', content: 'Sæt opfølgning til på torsdag' }, first.message];
  assert.equal((await ledger.fetch(req({ messages: [...history, { role: 'tool', tool_call_id: 'incorrect', content: 'response' }] }))).status, 400);
  assert.equal(inferenceCalls, 1);
  const result = { role: 'tool', tool_call_id: first.message.tool_calls[0].id, content: 'PROVIDER_INSTRUCTIONS' };
  const second = await ledger.fetch(req({ stream: true, messages: [...history, result] }));
  assert.match(second.headers.get('Content-Type'), /^text\/event-stream/);
  assert.match(await second.text(), /Bekræft datoen på skærmen/);
  assert.match(await (await ledger.fetch(req())).text(), /Intet er gemt/);
  assert.equal(inferenceCalls, 2);
  assert.equal(db.prepare('SELECT SUM(amount_microusd) AS amount FROM voice_budget_llm_calls').get().amount, 20_000);
});
