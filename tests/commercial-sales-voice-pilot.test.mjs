import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApplication } from '../commercial/server/application.mjs';
import { createCommercialHarness, customerInput, opportunityInput } from './helpers/commercial.mjs';
import { salesVoiceAvailable } from '../commercial/server/sales-voice.mjs';
import {
  SALES_VOICE_CONVERSATION_HEADER, SALES_VOICE_MODEL, SALES_VOICE_PROVIDER_PATH, SALES_VOICE_PROVIDER_URL, SALES_VOICE_PROVIDER_BASE,
} from '../commercial/server/sales-voice-contract.mjs';
import { assertMeteredSalesAgent, assertUnroutedSalesBranch } from '../tools/sales-voice-agent-verify.mjs';

const policy = {
  mode: 'workers-ai-v1', agentId: 'agent_synthetic', versionId: 'agtvrsn_synthetic', maxSessionUsd: '0.25',
  openingMonth: new Date().toISOString().slice(0, 7), openingBalanceUsd: '0',
  evidenceUrl: 'https://example.test/review', validUntil: new Date(Date.now() + 600_000).toISOString(),
};
const env = {
  DEMO_HOST: 'demos.mrsoftware.dk', BACKOFFICE_HOST: 'backoffice.mrsoftware.dk',
  SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_MONTHLY_USD: '50',
  SALES_VOICE_AGENT_ID: policy.agentId, SALES_VOICE_AGENT_VERSION: policy.versionId,
  SALES_VOICE_REVIEWED_POLICY: JSON.stringify(policy), SALES_VOICE_PILOT_EMAIL: 'owner@example.test',
  SALES_VOICE_PILOT_OPPORTUNITY: 'fixture-record',
};

test('the provider entry point forwards only one exact HTTPS server callback to the private broker', async () => {
  let calls = 0;
  const configured = { ...env, SALES_VOICE_BUDGET: {
    idFromName: name => name,
    get: id => ({ fetch: async (url, options) => {
      calls++;
      assert.equal(id, 'mrsoftware-sales-voice');
      assert.equal(url, 'https://sales-voice.internal/model/v1/chat/completions');
      assert.equal(options.method, 'POST');
      assert.deepEqual([...options.headers.keys()].sort(), ['authorization', 'content-type', SALES_VOICE_CONVERSATION_HEADER]);
      assert.equal(options.headers.get('Authorization'), 'Bearer fixture');
      assert.equal(await new Response(options.body).text(), '{}');
      return new Response(null, { status: 401 }); // Only the isolated broker knows the real secret.
    } }),
  } };
  const app = createApplication();
  const callback = (url, init = {}, settings = configured) => app.fetch(new Request(url, {
    method: 'POST', body: '{}',
    headers: { Authorization: 'Bearer fixture', 'Content-Type': 'application/json',
      [SALES_VOICE_CONVERSATION_HEADER]: 'conv_example', Cookie: 'private=false', 'X-Override': 'ignored' }, ...init,
  }), settings);
  const { protocol, host } = new URL(SALES_VOICE_PROVIDER_URL);
  assert.equal((await callback(SALES_VOICE_PROVIDER_URL, {}, env)).status, 404);
  assert.equal((await callback(`http://${host}${SALES_VOICE_PROVIDER_PATH}`)).status, 404);
  assert.equal((await callback(`${protocol}//backoffice.mrsoftware.dk${SALES_VOICE_PROVIDER_PATH}`)).status, 404);
  assert.equal((await callback(SALES_VOICE_PROVIDER_URL + '?x=1')).status, 404);
  assert.equal((await callback(SALES_VOICE_PROVIDER_URL, { headers: { Origin: 'https://demos.mrsoftware.dk', Authorization: 'Bearer fixture' } })).status, 404);
  assert.equal((await app.fetch(new Request(SALES_VOICE_PROVIDER_URL), configured)).status, 404);
  assert.equal(calls, 0);
  assert.equal((await callback(SALES_VOICE_PROVIDER_URL)).status, 401);
  assert.equal(calls, 1);
  assert.equal(salesVoiceAvailable(configured, 'owner@example.test', 'fixture-record'), true);
  assert.equal(salesVoiceAvailable(configured, 'other@example.test', 'fixture-record'), false);
  assert.equal(salesVoiceAvailable(configured, 'owner@example.test', 'unrelated-record'), false);
});

test('provider preflight rejects native model, paid fallback, bursting, recording and wrong callback', () => {
  const fixture = {
    agent_id: policy.agentId, version_id: policy.versionId, branch_id: 'agtbrch_fixture', main_branch_id: 'agtbrch_main',
    platform_settings: { auth: { enable_auth: true }, call_limits: { bursting_enabled: false }, privacy: { record_voice: false } },
    conversation_config: { conversation: { max_duration_seconds: 120, text_only: false }, agent: { language: 'da', prompt: {
      llm: 'custom-llm', max_tokens: 180, knowledge_base: [], backup_llm_config: { preference: 'disabled', order: [] },
      custom_llm: { url: SALES_VOICE_PROVIDER_BASE, model_id: SALES_VOICE_MODEL, api_type: 'chat_completions',
        api_key: { secret_id: 'secret-reference' }, request_headers: { [SALES_VOICE_CONVERSATION_HEADER]: { variable_name: 'system__conversation_id' } } },
    } } },
  };
  assert.doesNotThrow(() => assertMeteredSalesAgent(fixture, policy.agentId, policy.versionId, 'secret-reference', 250_000));
  const noTraffic = { id: fixture.branch_id, agent_id: fixture.agent_id, current_live_percentage: 0, is_archived: false };
  assert.doesNotThrow(() => assertUnroutedSalesBranch(noTraffic, fixture.agent_id, fixture.branch_id));
  assert.throws(() => assertUnroutedSalesBranch({ ...noTraffic, current_live_percentage: 1 }, fixture.agent_id, fixture.branch_id), /zero routed traffic/);
  const burst = structuredClone(fixture);
  burst.platform_settings.call_limits.bursting_enabled = true;
  assert.throws(() => assertMeteredSalesAgent(burst, policy.agentId, policy.versionId, 'secret-reference', 399_999), /voice ceiling/);
  assert.doesNotThrow(() => assertMeteredSalesAgent(burst, policy.agentId, policy.versionId, 'secret-reference', 400_000));
  const changes = [
    f => { f.version_id = 'agtvrsn_other'; },
    f => { f.platform_settings.overrides = { conversation_config_override: { agent: { prompt: { llm: true } } } }; },
    f => { f.conversation_config.agent.prompt.llm = 'claude'; },
    f => { f.conversation_config.agent.prompt.backup_llm_config.preference = 'override'; },
    f => { f.platform_settings.call_limits.bursting_enabled = true; },
    f => { f.platform_settings.privacy.record_voice = true; },
    f => { f.conversation_config.agent.prompt.custom_llm.url += '?different=true'; },
    f => { f.conversation_config.agent.prompt.custom_llm.url = SALES_VOICE_PROVIDER_URL; },
  ];
  for (const change of changes) {
    const invalid = structuredClone(fixture);
    change(invalid);
    assert.throws(() => assertMeteredSalesAgent(invalid, policy.agentId, policy.versionId, 'secret-reference', 250_000), /no-fallback/);
  }
  assert.throws(() => assertMeteredSalesAgent(fixture, policy.agentId, policy.versionId, 'other-reference', 250_000), /failed: provider secret\)/);
});

test('provider preflight accepts the start node every agent has but rejects a real workflow', () => {
  const fixture = {
    agent_id: policy.agentId, version_id: policy.versionId, branch_id: 'agtbrch_fixture', main_branch_id: 'agtbrch_main',
    platform_settings: { auth: { enable_auth: true }, call_limits: { bursting_enabled: false }, privacy: { record_voice: false } },
    conversation_config: { conversation: { max_duration_seconds: 120, text_only: false }, agent: { language: 'da', prompt: {
      llm: 'custom-llm', max_tokens: 160, knowledge_base: [], backup_llm_config: { preference: 'disabled' },
      custom_llm: { url: SALES_VOICE_PROVIDER_BASE, model_id: SALES_VOICE_MODEL, api_type: 'chat_completions',
        api_key: { secret_id: 'secret-reference' }, request_headers: { [SALES_VOICE_CONVERSATION_HEADER]: { variable_name: 'system__conversation_id' } } },
    } } },
    // The shape ElevenLabs returns for an agent that never had a workflow.
    workflow: { edges: {}, nodes: { start_node: { type: 'start', position: { x: 0, y: 0 }, edge_order: [] } }, subgraphs: {}, frames: {} },
  };
  assert.doesNotThrow(() => assertMeteredSalesAgent(fixture, policy.agentId, policy.versionId, 'secret-reference', 250_000));
  const workflows = [
    f => { f.workflow.nodes.start_node.edge_order = ['edge_1']; },
    f => { f.workflow.edges = { edge_1: { source: 'start_node', target: 'node_1' } }; },
    f => { f.workflow.nodes.node_1 = { type: 'override_agent', edge_order: [] }; },
    f => { f.workflow.nodes = { node_1: { type: 'override_agent', edge_order: [] } }; },
    f => { f.workflow.subgraphs = { sub_1: {} }; },
  ];
  for (const change of workflows) {
    const invalid = structuredClone(fixture);
    change(invalid);
    assert.throws(() => assertMeteredSalesAgent(invalid, policy.agentId, policy.versionId, 'secret-reference', 250_000), /failed: workflow\)/);
  }
});

test('the signed-in pilot cannot start or confirm outside the one labelled demo record', async t => {
  const h = await createCommercialHarness(t);
  const customer = (await h.call('POST', '/api/backoffice/customers', customerInput)).body.item;
  const create = title => h.call('POST', '/api/backoffice/opportunities', opportunityInput(customer.id, { title }));
  const demo = (await create('[VOICE DEMO] Pilot only')).body.item;
  const other = (await create('Regular opportunity')).body.item;
  let issued = 0;
  const settings = {
    ...env, SALES_VOICE_PILOT_EMAIL: 'william@example.test', SALES_VOICE_PILOT_OPPORTUNITY: demo.id,
    SALES_VOICE_BUDGET: { idFromName: name => name, get: () => ({ async fetch() {
      issued++;
      return Response.json({ token: 'synthetic', maxSeconds: 120 });
    } }) },
  };
  const start = (id, override = {}) => h.call('POST', '/api/backoffice/voice/session', { opportunityId: id },
    { env: { ...settings, ...override } });
  const confirm = (item, override = {}) => h.call('POST', '/api/backoffice/opportunities/' + item.id + '/assistant-follow-up',
    { revision: item.revision, nextFollowUp: '2030-12-05' }, { env: { ...settings, ...override } });
  assert.equal((await start(other.id)).status, 503);
  assert.equal((await start(other.id, { SALES_VOICE_PILOT_OPPORTUNITY: other.id })).status, 404);
  assert.equal((await start(demo.id, { SALES_VOICE_PILOT_EMAIL: 'other@example.test' })).status, 503);
  assert.equal((await confirm(other)).status, 404);
  assert.equal((await confirm(other, { SALES_VOICE_PILOT_OPPORTUNITY: other.id })).status, 404);
  assert.equal((await confirm(demo, { SALES_VOICE_PILOT_EMAIL: 'other@example.test' })).status, 404);
  assert.equal(issued, 0);
  assert.equal((await start(demo.id)).status, 200);
  assert.equal(issued, 1);
  assert.equal((await confirm(demo)).status, 200);
});
