import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { commercialAccount, commercialSettings, commercialWorker, salesVoiceLedgerWorker, UUID } from './commercial-release-config.mjs';
import { createCommercialDeployment, wrangler } from './deploy-commercial.mjs';
import { waitForWorkerVersion, confirmWorkerDeployment } from './cloudflare-visibility.mjs';
import { verifyRelease } from './release-eligibility.mjs';
import { secondSessionBinding, secondSessionEligible, secondSessionSql } from '../commercial/server/sales-voice-retry.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = `https://api.cloudflare.com/client/v4/accounts/${commercialAccount}/workers`;
const script = name => `/scripts/${name}`;
const namespaces = '/durable_objects/namespaces';

async function envelope(env, request, endpoint, body) {
  const response = await request(api + endpoint, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'Cache-Control': 'no-cache', ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok || result.success !== true || result.result == null) throw Error(`The voice ledger evidence is unavailable (HTTP ${response.status})`);
  return result;
}

function servingVersion(deployments) {
  const deployment = deployments?.[0];
  const version = deployment?.versions?.[0];
  if (!UUID.test(deployment?.id ?? '') || !Array.isArray(deployment.versions) ||
      deployment.versions.length !== 1 || version.percentage !== 100 || !UUID.test(version.version_id)) {
    throw Error('A single serving version is required for each voice Worker');
  }
  return { deploymentId: deployment.id, versionId: version.version_id };
}

function verifyBindings(version, versionId, voiceVars) {
  const bindings = version.resources?.bindings;
  if (version.id !== versionId || !Array.isArray(bindings) ||
      !Object.entries(voiceVars).every(([name, text]) => bindings.some(b => b.name === name && b.type === 'plain_text' && b.text === text))) {
    throw Error('Keep the same reviewed agent, version, expiry, budget, operator and demo opportunity');
  }
  const ledger = bindings.find(b => b.name === 'SALES_VOICE_BUDGET' && b.type === 'durable_object_namespace' && b.class_name === 'SalesVoiceBudget');
  if (!/^[a-f0-9]{32}$/.test(ledger?.namespace_id ?? '')) throw Error('Cannot verify the existing voice SQLite namespace');
  return { bindings, ledger };
}

function verifyPrivateLedger(bindings, ledger) {
  if (ledger.script_name && ledger.script_name !== salesVoiceLedgerWorker ||
      !bindings.some(b => b.name === 'SALES_VOICE_AI' && b.type === 'ai') ||
      !['SALES_VOICE_API_KEY', 'SALES_VOICE_CALLBACK_SECRET'].every(name => bindings.some(b => b.name === name && b.type === 'secret_text'))) {
    throw Error('The isolated voice ledger bindings are incomplete');
  }
}

async function verifyPreviousSession(read, namespaceId, voiceVars) {
  const listPath = `${namespaces}/${namespaceId}/objects?limit=10`;
  const { result: objects, result_info: info } = await read(listPath);
  if (!Array.isArray(objects) || objects.length !== 1 || !objects[0].hasStoredData ||
      !/^[a-f0-9]{64}$/.test(objects[0].id ?? '')) throw Error('Cannot identify the existing voice ledger object');
  if (info?.cursor) {
    const next = await read(listPath + '&cursor=' + encodeURIComponent(info.cursor));
    if (!Array.isArray(next.result) || next.result.length || next.result_info?.cursor) throw Error('More than one object was found in the voice namespace');
  }
  const { result } = await read(`${namespaces}/${namespaceId}/query/v2`, {
    durable_object_id: objects[0].id,
    queries: [{ sql: secondSessionSql, params: [voiceVars.SALES_VOICE_AGENT_ID, voiceVars.SALES_VOICE_AGENT_VERSION, Date.now()] }],
  });
  const summary = result.results?.[0];
  if (result.results?.length !== 1 || summary?.meta?.rows_written !== 0 || summary.rows?.length !== 1 ||
      !Array.isArray(summary.columns) || !Array.isArray(summary.rows[0])) throw Error('Cannot verify the prior session from the live ledger');
  const evidence = Object.fromEntries(summary.columns.map((name, index) => [name, summary.rows[0][index]]));
  if (!secondSessionEligible(evidence)) throw Error('The approved retry requires exactly one ended controlled session and no active or uncertain holds');
  return objects[0].id;
}

export async function allowSecondSalesVoiceSession(env = process.env, {
  request = fetch, authorize = verifyRelease, run = wrangler,
  waitForVersion = versionId => waitForWorkerVersion(env, salesVoiceLedgerWorker, versionId, { request }),
  deploy = versionId => createCommercialDeployment(env, versionId, { worker: salesVoiceLedgerWorker, request }),
  log = console.log,
} = {}) {
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_ACTOR_ID !== '31623093' ||
      env.COMMERCIAL_RELEASE_MODE !== 'update' || env.COMMERCIAL_VOICE_MODE !== 'configured' ||
      env.SALES_VOICE_ALLOW_SECOND_SESSION !== 'true' || env.SALES_VOICE_PROVISION === 'true') {
    throw Error('Use the explicit owner-approved sales voice retry update');
  }
  await authorize();
  const { voiceVars } = commercialSettings(env);
  const read = (endpoint, body) => envelope(env, request, endpoint, body);
  const deployments = async worker => (await read(script(worker) + '/deployments')).result.deployments;
  const active = async worker => servingVersion(await deployments(worker));
  const metadata = async (worker, versionId) => (await read(script(worker) + '/versions/' + versionId)).result;
  const [previous, commercial] = await Promise.all([active(salesVoiceLedgerWorker), active(commercialWorker)]);
  const [ledgerVersion, commercialVersion, list, host] = await Promise.all([
    metadata(salesVoiceLedgerWorker, previous.versionId), metadata(commercialWorker, commercial.versionId),
    read(namespaces), read(script(salesVoiceLedgerWorker) + '/subdomain'),
  ]);
  if (host.result.enabled !== false || host.result.previews_enabled !== false) throw Error('The voice ledger must stay route-less');
  const { bindings, ledger } = verifyBindings(ledgerVersion, previous.versionId, voiceVars);
  verifyPrivateLedger(bindings, ledger);
  const namespaceId = ledger.namespace_id;
  const namespace = Array.isArray(list.result) && list.result.filter(n => n.script === salesVoiceLedgerWorker && n.class === 'SalesVoiceBudget');
  if (!namespace || namespace.length !== 1 || namespace[0].id !== namespaceId || namespace[0].use_sqlite !== true) {
    throw Error('The installed SQLite namespace must match the serving voice ledger');
  }
  const peer = verifyBindings(commercialVersion, commercial.versionId, voiceVars).ledger;
  if (peer.script_name !== salesVoiceLedgerWorker || peer.namespace_id !== namespaceId) throw Error('The commercial Worker must use the same voice ledger namespace');
  if (bindings.some(b => b.name === secondSessionBinding)) throw Error('The serving ledger already has an explicit retry setting. Inspect the prior release before retrying.');
  const objectId = await verifyPreviousSession(read, namespaceId, voiceVars);

  const template = JSON.parse(await readFile(path.join(root, 'wrangler.sales-voice-ledger.jsonc'), 'utf8'));
  if (template.name !== salesVoiceLedgerWorker || template.main !== 'commercial/sales-voice-ledger.mjs' ||
      template.workers_dev !== false || template.preview_urls !== false ||
      template.routes || template.route || template.assets ||
      JSON.stringify(template.durable_objects?.bindings) !== JSON.stringify([{ name: 'SALES_VOICE_BUDGET', class_name: 'SalesVoiceBudget' }])) {
    throw Error('The reviewed route-less voice ledger template is required');
  }
  const config = {
    name: template.name, main: path.join(root, template.main),
    compatibility_date: template.compatibility_date, compatibility_flags: template.compatibility_flags,
    workers_dev: false, preview_urls: false, account_id: commercialAccount,
    durable_objects: template.durable_objects,
    exports: { SalesVoiceBudget: { type: 'durable-object', storage: 'sqlite' } },
    ai: { binding: 'SALES_VOICE_AI' },
    vars: { ...voiceVars, [secondSessionBinding]: 'true' },
  };
  const directory = await mkdtemp(path.join(env.RUNNER_TEMP || tmpdir(), 'sales-voice-retry-'));
  try {
    const filename = path.join(directory, 'release.json');
    await writeFile(filename, JSON.stringify(config), { mode: 0o600, flag: 'wx' });
    const versions = (await run(['versions', 'upload', '--config', filename, '--experimental-provision=false',
      '--tag', env.GITHUB_SHA, '--message', 'Reviewed sales voice retry'], { quiet: true }))
      .filter(item => item.type === 'version-upload' && item.worker_name === salesVoiceLedgerWorker && UUID.test(item.version_id));
    if (versions.length !== 1) throw Error('Wrangler did not confirm one voice ledger version');
    const versionId = versions[0].version_id;
    const uploaded = verifyBindings(await waitForVersion(versionId), versionId, config.vars);
    verifyPrivateLedger(uploaded.bindings, uploaded.ledger);
    if (uploaded.ledger.namespace_id !== namespaceId) throw Error('The uploaded version would change the voice SQLite namespace');
    const [current, currentCommercial] = await Promise.all([active(salesVoiceLedgerWorker), active(commercialWorker)]);
    if (current.deploymentId !== previous.deploymentId || current.versionId !== previous.versionId ||
        currentCommercial.deploymentId !== commercial.deploymentId || currentCommercial.versionId !== commercial.versionId ||
        await verifyPreviousSession(read, namespaceId, voiceVars) !== objectId) throw Error('The serving voice setup changed during upload');
    commercialSettings(env);
    await authorize();
    log(`Voice ledger candidate ${versionId}, rollback version ${previous.versionId}`);
    try {
      const deployment = await deploy(versionId);
      await confirmWorkerDeployment({ read: () => deployments(salesVoiceLedgerWorker), previousId: previous.deploymentId, deploymentId: deployment.id, versionId });
    } catch (error) {
      throw Error('Voice ledger promotion is uncertain. Check the serving version and the logged rollback version before another release.', { cause: error });
    }
    log(`Verified reviewed sales voice retry ${versionId}`);
    return { previousVersion: previous.versionId, versionId };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  allowSecondSalesVoiceSession().catch(error => { console.error(error.message); process.exitCode = 1; });
}
