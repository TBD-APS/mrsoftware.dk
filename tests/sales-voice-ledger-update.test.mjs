import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { allowSecondSalesVoiceSession } from '../tools/update-sales-voice-ledger.mjs';
import { commercialAccount, commercialSettings, commercialWorker, salesVoiceLedgerWorker } from '../tools/commercial-release-config.mjs';
import { secondSessionBinding, secondSessionSql } from '../commercial/server/sales-voice-retry.mjs';

const prior = '11111111-1111-4111-8111-111111111111';
const candidate = '22222222-2222-4222-8222-222222222222';
const commercial = '33333333-3333-4333-8333-333333333333';
const oldDeployment = '44444444-4444-4444-8444-444444444444';
const newDeployment = '55555555-5555-4555-8555-555555555555';
const commercialDeployment = '66666666-6666-4666-8666-666666666666';
const namespaceId = 'c'.repeat(32);
const objectId = 'd'.repeat(64);

function fixture({ rows = [[1, 1, 0]], secondRows = rows, namespace = namespaceId, uploadedNamespace = namespaceId } = {}) {
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_ACTOR_ID: '31623093', GITHUB_SHA: 'b'.repeat(40),
    CLOUDFLARE_ACCOUNT_ID: commercialAccount, CLOUDFLARE_API_TOKEN: 'synthetic-token',
    COMMERCIAL_D1_DATABASE_ID: '77777777-7777-4777-8777-777777777777',
    COMMERCIAL_ACCESS_APP_ID: '88888888-8888-4888-8888-888888888888',
    COMMERCIAL_ACCESS_ISSUER: 'https://fixture.cloudflareaccess.com', COMMERCIAL_ACCESS_AUDIENCE: 'a'.repeat(64),
    COMMERCIAL_ALLOWED_EMAILS: 'operator@synthetic-company.dk',
    COMMERCIAL_RELEASE_MODE: 'update', COMMERCIAL_VOICE_MODE: 'configured',
    SALES_VOICE_PROVISION: 'false', SALES_VOICE_ALLOW_SECOND_SESSION: 'true',
    SALES_VOICE_AGENT_ID: 'agent_reviewed', SALES_VOICE_AGENT_VERSION: 'agtvrsn_reviewed',
    SALES_VOICE_PILOT_EMAIL: 'operator@synthetic-company.dk', SALES_VOICE_PILOT_OPPORTUNITY: 'approved-demo',
    SALES_VOICE_MONTHLY_USD: '50',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      mode: 'workers-ai-v1', agentId: 'agent_reviewed', versionId: 'agtvrsn_reviewed', maxSessionUsd: '0.40',
      openingBalanceUsd: '0', openingMonth: new Date().toISOString().slice(0, 7),
      evidenceUrl: 'https://example.test/review', validUntil: new Date(Date.now() + 1800_000).toISOString(),
    }),
  };
  const { voiceVars } = commercialSettings(env);
  const plain = Object.entries(voiceVars).map(([name, text]) => ({ name, type: 'plain_text', text }));
  const ledger = { name: 'SALES_VOICE_BUDGET', type: 'durable_object_namespace', class_name: 'SalesVoiceBudget', namespace_id: namespaceId };
  const privateBindings = [
    { name: 'SALES_VOICE_API_KEY', type: 'secret_text' },
    { name: 'SALES_VOICE_CALLBACK_SECRET', type: 'secret_text' },
    { name: 'SALES_VOICE_AI', type: 'ai' },
  ];
  const depsLog = [];
  let queries = 0;
  let promoted = false;
  const bindings = { resources: { bindings: [...plain, ledger, ...privateBindings] } };
  const snapshot = (id, version_id) => ({ deployments: [{ id, versions: [{ version_id, percentage: 100 }] }] });
  const request = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.cloudflare.com');
    let result, result_info;
    if (url.pathname.endsWith('/' + salesVoiceLedgerWorker + '/deployments')) result = promoted ? snapshot(newDeployment, candidate) : snapshot(oldDeployment, prior);
    else if (url.pathname.endsWith('/' + commercialWorker + '/deployments')) result = snapshot(commercialDeployment, commercial);
    else if (url.pathname.endsWith('/versions/' + prior)) result = { id: prior, ...bindings };
    else if (url.pathname.endsWith('/versions/' + commercial)) result = { id: commercial, resources: { bindings: [...plain, { ...ledger, script_name: salesVoiceLedgerWorker }] } };
    else if (url.pathname.endsWith('/subdomain')) result = { enabled: false, previews_enabled: false };
    else if (url.pathname.endsWith('/namespaces')) result = [{ id: namespace, script: salesVoiceLedgerWorker, class: 'SalesVoiceBudget', use_sqlite: true }];
    else if (url.pathname.endsWith('/' + namespaceId + '/objects')) {
      result = url.searchParams.has('cursor') ? [] : [{ id: objectId, hasStoredData: true }];
      if (result.length) result_info = { cursor: 'synthetic-cursor' };
    } else if (url.pathname.endsWith('/' + namespaceId + '/query/v2')) {
      assert.equal(options.method, 'POST');
      const body = JSON.parse(options.body);
      assert.equal(body.durable_object_id, objectId);
      assert.equal(body.queries[0].sql, secondSessionSql);
      assert.deepEqual(body.queries[0].params.slice(0, 2), [env.SALES_VOICE_AGENT_ID, env.SALES_VOICE_AGENT_VERSION]);
      result = { results: [{ columns: ['prior_sessions', 'ended_sessions', 'uncertain'], rows: queries++ ? secondRows : rows, meta: { rows_written: 0 } }] };
    } else assert.fail('Unexpected provider request');
    return Response.json({ success: true, result, result_info });
  };
  const dependencies = {
    request, log: message => depsLog.push(message),
    authorize: async () => { depsLog.push('authorize'); return { pullRequest: 12 }; },
    run: async (args, opts) => {
      depsLog.push('upload');
      assert.deepEqual(args.slice(0, 3), ['versions', 'upload', '--config']);
      assert.ok(args.includes('--experimental-provision=false'));
      assert.equal(opts.quiet, true);
      const config = JSON.parse(await readFile(args[3], 'utf8'));
      assert.equal(config.name, salesVoiceLedgerWorker);
      assert.deepEqual(config.durable_objects.bindings, [{ name: 'SALES_VOICE_BUDGET', class_name: 'SalesVoiceBudget' }]);
      assert.deepEqual(config.exports, { SalesVoiceBudget: { type: 'durable-object', storage: 'sqlite' } });
      assert.equal(config.migrations, undefined);
      assert.equal(config.routes, undefined);
      assert.equal(config.workers_dev, false);
      assert.equal(config.preview_urls, false);
      assert.deepEqual(config.vars, { ...voiceVars, [secondSessionBinding]: 'true' });
      assert.equal(args.includes('--secrets-file'), false);
      return [{ type: 'version-upload', worker_name: salesVoiceLedgerWorker, version_id: candidate }];
    },
    waitForVersion: async versionId => {
      assert.equal(versionId, candidate);
      return { id: candidate, resources: { bindings: [...plain, { ...ledger, namespace_id: uploadedNamespace },
        ...privateBindings, { name: secondSessionBinding, type: 'plain_text', text: 'true' }] } };
    },
    deploy: async versionId => {
      assert.equal(versionId, candidate);
      promoted = true;
      depsLog.push('promote');
      return { id: newDeployment };
    },
  };
  return { env, dependencies, depsLog, queries: () => queries };
}

test('the explicit owner release uploads, checks and activates one ledger version using the original SQLite namespace', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-commercial.yml', import.meta.url), 'utf8');
  assert.match(workflow, /allow_second_voice_session:\n[^\n]+\n\s+type: boolean\n\s+default: false/);
  assert.match(workflow, /release the commercial Worker and run GET-only smoke\n\s+if: \$\{\{ !inputs\.allow_second_voice_session \}\}/);
  const { env, dependencies, depsLog, queries } = fixture();
  assert.deepEqual(await allowSecondSalesVoiceSession(env, dependencies), { previousVersion: prior, versionId: candidate });
  assert.deepEqual(depsLog.filter(line => ['authorize', 'upload', 'promote'].includes(line)), ['authorize', 'upload', 'authorize', 'promote']);
  assert.equal(queries(), 2);
  assert.match(depsLog.join(' '), new RegExp(prior));
  assert.doesNotMatch(depsLog.join(' '), /synthetic-token|operator@|agent_reviewed/);
});

test('voice retry release refuses missing owner approval, mismatched namespaces and unresolved session evidence', async () => {
  for (const [options, message] of [
    [{ rows: [[1, 0, 1]] }, /one ended controlled session/],
    [{ rows: [[1, 1, 1]] }, /no active or uncertain holds/],
    [{ rows: [[2, 2, 0]] }, /exactly one ended/],
    [{ secondRows: [[1, 1, 1]] }, /no active or uncertain holds/],
    [{ namespace: 'e'.repeat(32) }, /installed SQLite namespace/],
    [{ uploadedNamespace: 'e'.repeat(32) }, /uploaded version would change the voice SQLite namespace/],
  ]) {
    const { env, dependencies, depsLog } = fixture(options);
    await assert.rejects(allowSecondSalesVoiceSession(env, dependencies), message);
    assert.equal(depsLog.includes('promote'), false);
  }
  const { env, dependencies, depsLog } = fixture();
  await assert.rejects(allowSecondSalesVoiceSession({ ...env, SALES_VOICE_ALLOW_SECOND_SESSION: 'false' }, dependencies), /explicit owner-approved/);
  await assert.rejects(allowSecondSalesVoiceSession({ ...env, SALES_VOICE_PROVISION: 'true' }, dependencies), /explicit owner-approved/);
  await assert.rejects(allowSecondSalesVoiceSession({ ...env, GITHUB_ACTOR_ID: '123' }, dependencies), /explicit owner-approved/);
  assert.deepEqual(depsLog, []);
});

test('an expired pilot stops the retry before it reads serving ledger metadata', async () => {
  const { env, dependencies, depsLog } = fixture();
  const policy = JSON.parse(env.SALES_VOICE_REVIEWED_POLICY);
  policy.validUntil = new Date(Date.now() - 1).toISOString();
  await assert.rejects(allowSecondSalesVoiceSession({
    ...env, SALES_VOICE_REVIEWED_POLICY: JSON.stringify(policy),
  }, { ...dependencies, request: async () => assert.fail('An expired policy must stop before any provider request') }),
  /requires a metered private pilot/);
  assert.deepEqual(depsLog, ['authorize']);
});

test('the retry rechecks expiry after the final owner authorization', async t => {
  const { env, dependencies, depsLog } = fixture();
  const expiry = Date.parse(JSON.parse(env.SALES_VOICE_REVIEWED_POLICY).validUntil);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const authorize = async () => {
    const evidence = await dependencies.authorize();
    if (depsLog.includes('upload')) now = expiry;
    return evidence;
  };
  await assert.rejects(allowSecondSalesVoiceSession(env, { ...dependencies, authorize }), /requires a metered private pilot/);
  assert.deepEqual(depsLog, ['authorize', 'upload', 'authorize']);
});
