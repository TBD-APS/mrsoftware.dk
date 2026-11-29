import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseVoiceBudgetPolicy } from '@mr-software/voice/server';
import { commercialSettings, cloudflareRead, commercialAccount, salesVoiceLedgerWorker } from './commercial-release-config.mjs';
import { assertMeteredSalesAgent, assertUnroutedSalesBranch } from './sales-voice-agent-verify.mjs';
import { verifyRelease } from './release-eligibility.mjs';

// Invoked only in the protected Action. Never put the provider key in Worker vars.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.COMMERCIAL_VOICE_MODE !== 'configured') {
  throw Error('Use the protected sales voice ledger provisioning workflow');
}
await verifyRelease();
const { voiceVars } = commercialSettings(process.env);
const key = process.env.SALES_VOICE_API_KEY?.trim();
if (!voiceVars || !key) throw Error('The reviewed voice policy and dedicated Key Vault credential are required');
const agentUrl = new URL(`https://api.elevenlabs.io/v1/convai/agents/${voiceVars.SALES_VOICE_AGENT_ID}`);
agentUrl.searchParams.set('version_id', voiceVars.SALES_VOICE_AGENT_VERSION);
const providerReadOptions = {
  headers: { 'xi-api-key': key, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000),
};
const response = await fetch(agentUrl, providerReadOptions);
if (!response.ok) throw Error(`Cannot verify the pinned private sales agent (HTTP ${response.status})`);
const agent = await response.json();
const policy = parseVoiceBudgetPolicy({
  agentId: voiceVars.SALES_VOICE_AGENT_ID, versionId: voiceVars.SALES_VOICE_AGENT_VERSION,
  monthlyBudgetUsd: voiceVars.SALES_VOICE_MONTHLY_USD, policy: voiceVars.SALES_VOICE_REVIEWED_POLICY,
});
assertMeteredSalesAgent(agent, voiceVars.SALES_VOICE_AGENT_ID, voiceVars.SALES_VOICE_AGENT_VERSION, process.env.SALES_VOICE_PROVIDER_SECRET_ID, policy?.sessionMicrousd);
const branchResponse = await fetch(new URL(agentUrl.pathname + '/branches/' + agent.branch_id, agentUrl.origin), providerReadOptions);
if (!branchResponse.ok) throw Error('Cannot verify zero-traffic sales agent branch (HTTP ' + branchResponse.status + ')');
assertUnroutedSalesBranch(await branchResponse.json(), voiceVars.SALES_VOICE_AGENT_ID, agent.branch_id);
if (process.argv.includes('--verify-only')) process.exit(0);

const callbackSecret = process.env.SALES_VOICE_CALLBACK_SECRET?.trim();
if (!callbackSecret || !/^[0-9A-Za-z_-]{32,128}$/.test(callbackSecret) || callbackSecret === key) {
  throw Error('The isolated broker needs its own protected callback secret');
}
if (JSON.parse(voiceVars.SALES_VOICE_REVIEWED_POLICY).openingMonth !== new Date().toISOString().slice(0, 7)) {
  throw Error('An empty sales ledger must open in the current UTC month');
}
const existing = await cloudflareRead(process.env, `/accounts/${commercialAccount}/workers/scripts/${salesVoiceLedgerWorker}/settings`, { missingWorker: true });
if (existing) throw Error('The sales ledger already exists; do not reprovision or replace its SQLite state');

const config = JSON.parse(await readFile('wrangler.sales-voice-ledger.jsonc', 'utf8'));
if (config.name !== salesVoiceLedgerWorker || config.main !== 'commercial/sales-voice-ledger.mjs' ||
    config.workers_dev !== false || config.preview_urls !== false || config.routes || config.route || config.assets ||
    config.migrations?.length !== 1 || config.migrations[0]?.tag !== 'sales-voice-sqlite-v1' ||
    config.migrations[0]?.new_sqlite_classes?.join() !== 'SalesVoiceBudget' ||
    config.durable_objects?.bindings?.length !== 1 ||
    config.durable_objects.bindings[0]?.name !== 'SALES_VOICE_BUDGET' ||
    config.durable_objects.bindings[0]?.class_name !== 'SalesVoiceBudget' ||
    config.durable_objects.bindings[0]?.script_name) throw Error('The dedicated ledger must remain private and isolated');
delete config.$schema;
config.main = resolve(config.main);
config.account_id = commercialAccount;
config.vars = voiceVars;
config.ai = { binding: 'SALES_VOICE_AI' };
await mkdir('.local', { mode: 0o700, recursive: true });
await writeFile('.local/sales-voice-ledger-release.json', JSON.stringify(config), { mode: 0o600, flag: 'wx' });
await writeFile('.local/sales-voice-ledger-secrets.json', JSON.stringify({ SALES_VOICE_API_KEY: key, SALES_VOICE_CALLBACK_SECRET: callbackSecret }), { mode: 0o600, flag: 'wx' });
