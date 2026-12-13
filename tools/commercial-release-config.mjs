import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { authyIssuer, peopleSettings } from '../commercial/server/identity.mjs';
import { SALES_VOICE_PILOT_MAX_MS } from '../commercial/server/sales-voice-contract.mjs';
import { parseVoiceBudgetPolicy } from '@mr-software/voice/server';
import { customerReaderFields, customerReaderSettings } from '../commercial/server/customer-modules.mjs';
import { configureEditorialRelease } from './editorial-release-config.mjs';
import { editorialMcpClientSetting, editorialMcpPath } from '../cms/editorial-mcp.mjs';
import { platformCmsBindings, platformCmsSettings } from '../cms/platform-cms.mjs';

export const commercialWorker = 'mrsoftware-commercial';
export const salesVoiceLedgerWorker = 'mrsoftware-sales-voice-ledger';
export const commercialAccount = '9dd0c66615faab3122f01b14ebe3bbdd';
export const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const root = fileURLToPath(new URL('../', import.meta.url));
// Every table from the approved commercial migrations; a release stops until all exist.
const tables = ['sales_catalog', 'sales_customers', 'sales_events', 'sales_enquiries', 'sales_enquiry_limits', 'sales_opportunities', 'sales_quotes', 'sales_quote_receipts', 'sales_shop_orders', 'sales_website_checks', 'sales_firecrawl_usage', 'sales_youtube_drafts', 'newsletter_campaigns', 'newsletter_subscribers', 'seo_search_metrics'];
const isMediaBinding = name => ['YOUTUBE_MEDIA', 'ELEVEN_CREATIVE_API_KEY'].includes(name);
const isVoiceBinding = name => name === 'SALES_ASSISTANT_ACTIONS_ENABLED' || name.startsWith('SALES_VOICE_');
// Public workforce profile pinned in Authy.Core/CmsChatGpt.cs. Discovery only
// verifies this choice. It cannot select a client on behalf of the owner.
const chatGptClient = '3964e196-8c8c-438b-894f-fa73c6d2da69';

function cmsConnector(env, serving) {
  const mode = env.COMMERCIAL_CMS_MCP_MODE || 'preserve';
  const configured = (env[editorialMcpClientSetting] ?? '').trim().toLowerCase();
  if (configured && (!UUID.test(configured) || /^0+-0+-0+-0+-0+$/.test(configured)))
    throw Error('A valid registered CMS connector ID is required');
  if (!['preserve', 'chatgpt', 'disable'].includes(mode) || (mode !== 'preserve' && env.COMMERCIAL_RELEASE_MODE !== 'update'))
    throw Error('Choose a supported CMS connector mode on a reviewed update');
  const clients = serving.map(bindings => {
    const matches = bindings.filter(binding => binding.name === editorialMcpClientSetting);
    if (!matches.length) return null;
    if (matches.length !== 1 || matches[0].type !== 'plain_text' || !UUID.test(matches[0].text))
      throw Error('Cannot verify the serving CMS connector');
    return matches[0].text;
  });
  // Never expand a partial rollout in preserve mode. Only an explicit owner
  // choice can resolve a split between this profile and an unconfigured version.
  const present = new Set(clients.filter(Boolean));
  if (present.size > 1 || (mode === 'preserve' && present.size && clients.includes(null)))
    throw Error('Serving versions disagree on the CMS connector');
  const [live] = present;
  if (mode === 'disable') {
    if (configured || (live && live !== chatGptClient)) throw Error('Cannot disable a separately configured CMS connector');
    return '';
  }
  if (mode === 'chatgpt' || live === chatGptClient || configured === chatGptClient) {
    if ((configured && configured !== chatGptClient) || (live && live !== chatGptClient))
      throw Error('ChatGPT would conflict with a separately configured CMS connector');
    return chatGptClient;
  }
  return configured;
}

export function commercialSettings(env) {
  const customerReader = customerReaderSettings(env);
  const value = name => (env[name] ?? '').trim();
  const databaseId = value('COMMERCIAL_D1_DATABASE_ID');
  // Authy signs people in to backoffice: its registered client ID and the approved
  // people (`<Entra object ID>=<work email>`), which replace the Cloudflare Access settings.
  const clientId = value('COMMERCIAL_AUTHY_CLIENT_ID').toLowerCase();
  const people = peopleSettings({ BACKOFFICE_PEOPLE: value('COMMERCIAL_BACKOFFICE_PEOPLE') });
  const emails = people ? [...people.allowedEmails] : [];
  if (env.CLOUDFLARE_ACCOUNT_ID !== commercialAccount || !env.CLOUDFLARE_API_TOKEN?.trim()) throw Error('The approved Cloudflare account and release credentials are required');
  if (!UUID.test(databaseId) || /^0+-0+-0+-0+-0+$/.test(databaseId)) throw Error('The approved dedicated D1 database id is required');
  if (!UUID.test(clientId) || /^0+-0+-0+-0+-0+$/.test(clientId)) throw Error('The registered backoffice Authy client ID is required');
  if (!emails.length || emails.some(email => !/^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/.test(email) || /\.(?:test|invalid|example)$|@example\.(?:com|net|org)$/.test(email))) throw Error('Configure 1–50 unique confirmed backoffice people as <Entra object ID>=<work email> in deployment settings');
  if (!['initial', 'update'].includes(env.COMMERCIAL_RELEASE_MODE)) throw Error('Choose an explicit initial or update commercial release');
  const mediaMode = value('COMMERCIAL_MEDIA_MODE') || 'configured';
  if (!['configured', 'base-only'].includes(mediaMode)) throw Error('Choose a supported commercial media release mode');
  if (mediaMode === 'base-only' && env.COMMERCIAL_RELEASE_MODE !== 'update') throw Error('Base-only mode requires an existing commercial deployment');
  const configuredMediaBucket = value('COMMERCIAL_YOUTUBE_MEDIA_BUCKET');
  if (configuredMediaBucket && configuredMediaBucket !== 'mrsoftware-youtube-media') throw Error('Use the dedicated private YouTube media bucket');
  const mediaBucket = mediaMode === 'base-only' ? '' : configuredMediaBucket;
  const voiceMode = value('COMMERCIAL_VOICE_MODE') || 'preserve';
  if (!['preserve', 'configured', 'disable'].includes(voiceMode)) throw Error('Choose a supported sales voice release mode');
  let voiceVars = null;
  if (voiceMode === 'configured') {
    const agentId = value('SALES_VOICE_AGENT_ID'), versionId = value('SALES_VOICE_AGENT_VERSION');
    const policy = value('SALES_VOICE_REVIEWED_POLICY');
    const monthlyBudgetUsd = value('SALES_VOICE_MONTHLY_USD');
    const pilotEmail = value('SALES_VOICE_PILOT_EMAIL').toLowerCase();
    const pilotOpportunity = value('SALES_VOICE_PILOT_OPPORTUNITY');
    const parsed = parseVoiceBudgetPolicy({ agentId, versionId, policy, monthlyBudgetUsd });
    if (env.COMMERCIAL_RELEASE_MODE !== 'update' || !/^agent_[a-zA-Z0-9]+$/.test(agentId) ||
        !/^agtvrsn_[a-zA-Z0-9]+$/.test(versionId) || parsed?.mode !== 'workers-ai-v1' ||
        parsed.validUntil > Date.now() + SALES_VOICE_PILOT_MAX_MS || !emails.includes(pilotEmail) ||
        !/^[-a-zA-Z0-9_]{1,180}$/.test(pilotOpportunity) ||
        parsed.monthlyMicrousd !== 50_000_000 || parsed.openingMicrousd + parsed.sessionMicrousd > parsed.monthlyMicrousd) {
      throw Error('Sales voice requires a metered private pilot (one operator, one demo record, maximum 12 hours) and the approved USD 50 cap');
    }
    voiceVars = {
      SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_AGENT_ID: agentId, SALES_VOICE_AGENT_VERSION: versionId,
      SALES_VOICE_MONTHLY_USD: monthlyBudgetUsd, SALES_VOICE_REVIEWED_POLICY: policy,
      SALES_VOICE_PILOT_EMAIL: pilotEmail, SALES_VOICE_PILOT_OPPORTUNITY: pilotOpportunity,
    };
  }
  const platformMode = value('PLATFORM_CMS_ENABLED');
  if (platformMode && !['true', 'false'].includes(platformMode)) throw Error('Use an explicit Platform CMS pilot flag');
  let platformVars = null;
  if (platformMode === 'true') {
    platformVars = Object.fromEntries(platformCmsBindings.map(name => [name, name.endsWith('_ID') ? value(name).toLowerCase() : value(name)]));
    if (env.COMMERCIAL_RELEASE_MODE !== 'update' || !platformCmsSettings({ ...platformVars, AUTHY_CLIENT_ID: clientId }))
      throw Error('Platform CMS needs the exact installation, catalogue, and a distinct Authy client on a reviewed update');
  }
  return { databaseId, clientId, platformMode, platformVars, people: value('COMMERCIAL_BACKOFFICE_PEOPLE'), emails, mediaBucket, mediaMode, voiceMode, voiceVars, customerReader };
}

export async function cloudflareRead(env, endpoint, { request = fetch, query, missingWorker = false } = {}) {
  const response = await request(`https://api.cloudflare.com/client/v4${endpoint}`, {
    method: query ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, ...(query ? { 'Content-Type': 'application/json' } : {}) },
    ...(query ? { body: JSON.stringify({ sql: query }) } : {}),
  });
  const body = await response.json();
  if (missingWorker && response.status === 404 && body.success === false && body.errors?.length === 1 && body.errors[0].code === 10007) return null;
  if (!response.ok || body.success !== true || body.result == null) throw Error(`Commercial provider evidence is unavailable (HTTP ${response.status})`);
  return body.result;
}

// Backoffice trusts exactly one issuer. Its published discovery must name it and offer
// the authorization-code flow with PKCE before a release depends on it.
export async function verifyAuthyIssuer(request = fetch, { oauth = false, clientId } = {}) {
  let discovery;
  try {
    const metadata = oauth ? 'oauth-authorization-server' : 'openid-configuration';
    const response = await request(`${authyIssuer}/.well-known/${metadata}`, { method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    discovery = response.ok ? await response.json() : null;
  } catch { discovery = null; }
  if (discovery?.issuer !== authyIssuer || discovery.authorization_endpoint !== `${authyIssuer}/authorize` || discovery.token_endpoint !== `${authyIssuer}/token` ||
      discovery.jwks_uri !== `${authyIssuer}/.well-known/jwks.json` || !discovery.code_challenge_methods_supported?.includes('S256')) {
    throw Error(oauth ? 'Authy MCP OAuth metadata is unavailable or does not match the Backoffice contract' : 'Authy sign-in is unavailable or does not match the backoffice contract');
  }
  if (oauth && !discovery.token_endpoint_auth_methods_supported?.includes('none')) throw Error('Authy must accept a public MCP OAuth client');
  if (oauth && clientId === chatGptClient) {
    const profile = discovery.mrsoftware_cms_client;
    if (discovery.authorization_response_iss_parameter_supported !== true ||
        discovery.registration_endpoint !== `${authyIssuer}/oauth/register/cms-chatgpt` ||
        profile?.client_id !== chatGptClient || profile.resource !== `https://backoffice.mrsoftware.dk${editorialMcpPath}` ||
        profile.redirect_uri !== 'https://chatgpt.com/connector_platform_oauth_redirect') {
      throw Error('Authy did not confirm the reviewed ChatGPT CMS connector');
    }
  }
}

export async function readCommercialDeployments(env, request = fetch) {
  const result = await cloudflareRead(env, `/accounts/${commercialAccount}/workers/scripts/${commercialWorker}/deployments`, { request });
  if (!Array.isArray(result.deployments)) throw Error('Commercial deployment evidence is incomplete');
  return result.deployments;
}

export async function commercialPreflight(env = process.env, { request = fetch } = {}) {
  const settings = commercialSettings(env);
  const config = JSON.parse(await readFile(path.join(root, 'wrangler.commercial.jsonc'), 'utf8'));
  if (config.name !== commercialWorker || config.main !== 'commercial/worker.mjs' || config.assets?.directory !== '.commercial-dist' || config.assets.run_worker_first !== true || config.workers_dev !== false || config.preview_urls !== false || config.routes?.length !== 2 || !config.routes.every(route => route.custom_domain === true && ['demos.mrsoftware.dk', 'backoffice.mrsoftware.dk'].includes(route.pattern)) || new Set(config.routes.map(route => route.pattern)).size !== 2 || config.d1_databases?.length !== 1 || config.d1_databases[0].binding !== 'DB') throw Error('Commercial release configuration does not match the isolated application');
  const base = `/accounts/${commercialAccount}`;
  const read = (endpoint, options) => cloudflareRead(env, endpoint, { request, ...options });
  const database = await read(`${base}/d1/database/${settings.databaseId}`);
  if (database.uuid !== settings.databaseId || database.name !== 'mrsoftware-sales') throw Error('The approved dedicated sales database is required');
  const requiredTables = settings.mediaBucket ? [...tables, 'sales_youtube_media'] : tables;
  if (settings.mediaBucket) {
    if (!env.ELEVEN_CREATIVE_API_KEY?.trim()) throw Error('The protected ElevenLabs Image & Video key is required');
    for (const kind of ['image', 'video']) {
      const response = await request(`https://api.elevenlabs.io/v1/flows/${kind}?page_size=1`, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
        headers: { 'xi-api-key': env.ELEVEN_CREATIVE_API_KEY.trim() },
      });
      await response.body?.cancel();
      if (!response.ok) throw Error(`ElevenLabs did not authorize the ${kind} API read (HTTP ${response.status})`);
    }
    const bucket = await read(`${base}/r2/buckets/${settings.mediaBucket}`);
    if (bucket.name !== settings.mediaBucket) throw Error('The dedicated private media bucket is unavailable');
    config.r2_buckets = [{ binding: 'YOUTUBE_MEDIA', bucket_name: settings.mediaBucket }];
  }
  const schema = await read(`${base}/d1/database/${settings.databaseId}/query`, { query: `SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN (${requiredTables.map(name => `'${name}'`).join(', ')})` });
  if (!Array.isArray(schema) || schema.length !== 1 || schema[0].success !== true || !Array.isArray(schema[0].results) || requiredTables.some(name => !schema[0].results.some(row => row.name === name))) throw Error('Apply the approved sales migrations (commercial/migrations) before releasing');
  await verifyAuthyIssuer(request);
  const existing = await read(`${base}/workers/scripts/${commercialWorker}/settings`, { missingWorker: true });
  const initial = env.COMMERCIAL_RELEASE_MODE === 'initial';
  if (initial && existing) throw Error('The commercial Worker already exists; inspect the collision before changing release mode');
  if (initial && env.CMS_BACKOFFICE_ENABLED === 'true') throw Error('Enable CMS through the versioned update of the existing commercial Worker');
  let previous = null;
  let serving = [];
  if (!initial) {
    if (existing?.bindings?.some(binding => binding.name === 'PLATFORM_CMS_ENABLED' && binding.text === 'true') && !settings.platformMode)
      throw Error('The update would remove Platform CMS; disable the pilot explicitly or preserve its exact configuration');
    if (existing?.bindings?.some(binding => customerReaderFields.includes(binding.name)) && !settings.customerReader) throw Error('The update would remove the configured Authy customer reader');
    if (!existing || !Array.isArray(existing.bindings) || !existing.bindings.some(binding => binding.name === 'DB' && binding.type === 'd1' && binding.id === settings.databaseId) || !existing.bindings.some(binding => binding.name === 'DEMO_HOST' && binding.text === 'demos.mrsoftware.dk') || !existing.bindings.some(binding => binding.name === 'BACKOFFICE_HOST' && binding.text === 'backoffice.mrsoftware.dk')) throw Error('The existing Worker is not the approved commercial application');
    if (!settings.mediaBucket && existing.bindings.some(binding => isMediaBinding(binding?.name))) throw Error('The update would remove existing YouTube media bindings; use a configured media release');
    previous = (await readCommercialDeployments(env, request))[0];
    if (!previous?.id || !previous.versions?.length || !previous.versions.every(v => UUID.test(v.version_id) && Number.isFinite(v.percentage) && v.percentage >= 0 && v.percentage <= 100) || previous.versions.reduce((sum, v) => sum + v.percentage, 0) !== 100) throw Error('A concrete commercial rollback version is required for an update');
    const checkMedia = settings.mediaMode === 'base-only';
    const preserveVoice = settings.voiceMode === 'preserve';
    const preservePlatform = !settings.platformMode;
    const active = previous.versions.filter(version => version.percentage > 0);
    serving = await Promise.all(active.map(async ({ version_id: versionId }) => {
      const version = await read(`${base}/workers/scripts/${commercialWorker}/versions/${versionId}`);
      if (version.id !== versionId || !Array.isArray(version.resources?.bindings) ||
          !version.resources.bindings.every(binding => typeof binding?.name === 'string' && binding.name.length > 0)) {
        const scope = checkMedia ? 'media' : preserveVoice ? 'sales voice' : preservePlatform ? 'Platform CMS' : 'CMS connector';
        throw Error(`Cannot verify ${scope} bindings for the serving commercial version`);
      }
      return version.resources.bindings;
    }));
    const servingBindings = serving.flat();
    if (preservePlatform && servingBindings.some(binding => binding.name === 'PLATFORM_CMS_ENABLED' && binding.text !== 'false')) {
      throw Error('The update would remove Platform CMS from a serving commercial version; disable the pilot explicitly or preserve its exact configuration');
    }
    if (!settings.mediaBucket && servingBindings.some(({ name }) => isMediaBinding(name))) {
      throw Error('The update would remove existing YouTube media bindings; use a configured media release');
    }
    if (preserveVoice && servingBindings.some(({ name }) => isVoiceBinding(name))) {
      throw Error('The update would remove sales voice bindings from a serving commercial version. Choose voice_mode=configured to verify the pilot again or voice_mode=disable to remove it explicitly.');
    }
  }
  const mcpClient = cmsConnector(env, serving);
  if (mcpClient) await verifyAuthyIssuer(request, { oauth: true, clientId: mcpClient });
  config.account_id = commercialAccount;
  config.d1_databases[0].database_id = settings.databaseId;
  config.vars = { DEMO_HOST: 'demos.mrsoftware.dk', BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', AUTHY_CLIENT_ID: settings.clientId, BACKOFFICE_PEOPLE: settings.people };
  if (settings.platformVars) Object.assign(config.vars, settings.platformVars);
  if (settings.customerReader) for (const name of customerReaderFields.filter(name => name !== 'AUTHY_FEATURE_PRIVATE_JWK')) config.vars[name] = env[name];
  if (settings.voiceVars) {
    const ledger = await read(`${base}/workers/scripts/${salesVoiceLedgerWorker}/settings`);
    const bindings = Array.isArray(ledger.bindings) ? ledger.bindings : [];
    if (!bindings.some(b => b.name === 'SALES_VOICE_BUDGET' && b.type === 'durable_object_namespace' && b.class_name === 'SalesVoiceBudget' && (!b.script_name || b.script_name === salesVoiceLedgerWorker)) ||
        !['SALES_VOICE_API_KEY', 'SALES_VOICE_CALLBACK_SECRET'].every(name => bindings.some(b => b.name === name && b.type === 'secret_text')) ||
        !bindings.some(b => b.name === 'SALES_VOICE_AI' && b.type === 'ai') ||
        Object.entries(settings.voiceVars).some(([name, text]) => !bindings.some(b => b.name === name && b.type === 'plain_text' && b.text === text))) {
      throw Error('The private sales voice ledger has not been provisioned with the exact reviewed settings');
    }
    config.vars = { ...config.vars, ...settings.voiceVars };
    config.durable_objects = { bindings: [{ name: 'SALES_VOICE_BUDGET', class_name: 'SalesVoiceBudget', script_name: salesVoiceLedgerWorker }] };
  }
  await configureEditorialRelease(config, env, { request, currentBindings: existing?.bindings, mcpClient });
  return { config, initial, previous };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  commercialPreflight().then(() => console.log('Commercial resource preflight verified; no resources changed')).catch(error => { console.error(error.message); process.exitCode = 1; });
}
