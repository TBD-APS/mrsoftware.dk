import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFollowUpAction } from '../commercial/src/scripts/sales/assistant-follow-up.mjs';
import { createCommercialHarness, customerInput, opportunityInput } from './helpers/commercial.mjs';

const enabled = { SALES_ASSISTANT_ACTIONS_ENABLED: 'true' };

test('an assistant proposal is inert until the exact selection is confirmed; duplicate confirmations write once', async t => {
  const h = await createCommercialHarness(t);
  const customer = (await h.call('POST', '/api/backoffice/customers', customerInput)).body.item;
  const op = (await h.call('POST', '/api/backoffice/opportunities', opportunityInput(customer.id))).body.item;
  const before = await h.count('sales_events');
  let shown;
  const action = createFollowUpAction({
    opportunity: op, now: () => new Date('2030-12-02T23:30:00Z'), showProposal: value => { shown = value; },
    api: async (url, { method, body }) => {
      const response = await h.call(method, url, body, { env: enabled });
      assert.equal(response.status, 200);
      return response.body;
    },
  });
  assert.match(action.propose({ date: 'snart' }), /Intet er gemt/);
  assert.match(action.propose({ date: 'på torsdag' }), /2030-12-05/);
  action.cancel();
  assert.match(action.propose({ date: '2030-02-30' }), /Intet er gemt/);
  assert.match(action.propose({ date: '2030-12-05', id: 'other' }), /Intet er gemt/);
  action.propose({ date: '2030-12-05' });
  const cancelled = shown;
  assert.equal(await action.confirm({ ...cancelled }), null);
  action.cancel();
  assert.equal(await action.confirm(cancelled), null);
  assert.deepEqual((await h.call('GET', '/api/backoffice/opportunities/' + op.id)).body.item, op);
  action.propose({ date: '2030-12-05' });
  const replaced = shown;
  assert.match(action.propose({ date: '2030-12-06' }), /annulleret/);
  assert.equal(await action.confirm(replaced), null);
  assert.equal(await h.count('sales_events'), before);
  action.propose({ date: '2030-12-05' });
  const proposal = shown;
  assert.deepEqual(proposal, { title: op.title, date: '2030-12-05' });
  const [saved, duplicate] = await Promise.all([action.confirm(proposal), action.confirm(proposal)]);
  assert.deepEqual(saved, { id: op.id, revision: 2, nextFollowUp: '2030-12-05' });
  assert.equal(duplicate, null);
  const persisted = (await h.call('GET', '/api/backoffice/opportunities/' + op.id)).body.item;
  assert.deepEqual({ ...persisted, updatedAt: op.updatedAt }, { ...op, revision: 2, nextFollowUp: '2030-12-05' });
  assert.equal(await h.count('sales_events'), before + 1);
  const event = await h.db.prepare("SELECT document FROM sales_events WHERE json_extract(document, '$.details.source') = 'assistant'").first();
  const audit = JSON.parse(event.document);
  assert.deepEqual(audit.actor, { sub: 'synthetic-owner', email: 'william@example.test' });
  assert.equal(audit.details.action, 'set_follow_up');
  const queue = await h.call('GET', '/api/backoffice/today?date=2030-12-05');
  assert.match(JSON.stringify(queue.body.followUps), new RegExp(op.id));
});

test('assistant follow-up refuses public, unsigned, cross-origin, unrelated, closed and stale changes', async t => {
  const h = await createCommercialHarness(t);
  const customer = (await h.call('POST', '/api/backoffice/customers', customerInput)).body.item;
  const op = (await h.call('POST', '/api/backoffice/opportunities', opportunityInput(customer.id))).body.item;
  const path = '/api/backoffice/opportunities/' + op.id + '/assistant-follow-up';
  const payload = { revision: 1, nextFollowUp: '2030-12-05' };
  assert.equal((await h.call('POST', path, payload)).status, 404);
  for (const [options, expected] of [
    [{ host: h.env.DEMO_HOST }, 404],
    [{ omitHeaders: ['Cf-Access-Jwt-Assertion'] }, 401],
    [{ headers: { Origin: 'https://another.example' } }, 403],
  ]) assert.equal((await h.call('POST', path, payload, { ...options, env: enabled })).status, expected);
  assert.equal((await h.call('GET', path, undefined, { env: enabled })).status, 405);
  assert.equal((await h.call('POST', path, { ...payload, notes: 'unexpected' }, { env: enabled })).status, 400);
  assert.equal((await h.call('POST', path, { ...payload, nextFollowUp: '2030-02-29' }, { env: enabled })).status, 400);
  const ordinary = await h.call('PUT', '/api/backoffice/opportunities/' + op.id, { ...opportunityInput(customer.id, { notes: 'New operator note', stage: 'won' }), revision: 1 });
  assert.equal(ordinary.status, 200);
  const before = await h.count('sales_events');
  assert.equal((await h.call('POST', path, payload, { env: enabled })).status, 409);
  assert.equal((await h.call('POST', path, { ...payload, revision: 2 }, { env: enabled })).status, 409);
  assert.equal(await h.count('sales_events'), before);
  assert.deepEqual((await h.call('GET', '/api/backoffice/opportunities/' + op.id)).body.item, ordinary.body.item);
});

test('private sessions are default-off and require a selected open opportunity and a matching budget policy', async t => {
  const h = await createCommercialHarness(t);
  const customer = (await h.call('POST', '/api/backoffice/customers', customerInput)).body.item;
  const op = (await h.call('POST', '/api/backoffice/opportunities', opportunityInput(customer.id))).body.item;
  const path = '/api/backoffice/voice/session', body = { opportunityId: op.id };
  let calls = 0, capped = false;
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const env = {
    ...enabled,
    SALES_VOICE_AGENT_ID: 'agent_example', SALES_VOICE_AGENT_VERSION: 'version_example',
    SALES_VOICE_MONTHLY_USD: '15.00',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({ agentId: 'agent_example', versionId: 'version_example',
      maxSessionUsd: '0.50', openingBalanceUsd: '0', openingMonth: new Date().toISOString().slice(0, 7),
      evidenceUrl: 'https://example.test/policy', validUntil: future }),
    SALES_VOICE_BUDGET: {
      idFromName: name => name,
      get: id => ({ fetch: async (url, options) => {
        assert.equal(id, 'mrsoftware-sales-voice');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['x-sales-voice-agent'], 'agent_example');
        assert.equal(options.headers['x-sales-voice-version'], 'version_example');
        assert.equal(url, 'https://sales-voice.internal/session');
        calls++;
        return capped ? new Response(null, { status: 429 }) : Response.json({ token: 'synthetic-token', maxSeconds: 120 });
      } }),
    },
  };
  assert.deepEqual((await h.call('GET', '/api/backoffice/session')).body, { email: 'william@example.test', customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null } });
  assert.equal((await h.call('POST', path, body)).status, 503);
  assert.equal((await h.call('POST', path, body, { env, host: h.env.DEMO_HOST })).status, 404);
  assert.equal((await h.call('POST', path, body, { env, omitHeaders: ['Cf-Access-Jwt-Assertion'] })).status, 401);
  assert.equal((await h.call('POST', path, body, { env: { ...env, SALES_VOICE_AGENT_VERSION: 'other' } })).status, 503);
  assert.equal((await h.call('POST', path, { ...body, agentId: 'other' }, { env })).status, 400);
  assert.equal(calls, 0);
  const available = await h.call('GET', '/api/backoffice/session', undefined, { env });
  assert.deepEqual(available.body, { email: 'william@example.test', customerWorkspace: { applicationId: 'mrsoftware-website', organization: null, registeredClient: null }, salesVoice: true });
  const session = await h.call('POST', path, body, { env });
  assert.equal(session.status, 200);
  assert.equal(session.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(session.body, { token: 'synthetic-token', maxSeconds: 120 });
  capped = true;
  assert.equal((await h.call('POST', path, body, { env })).status, 429);
  assert.equal(calls, 2);
});
