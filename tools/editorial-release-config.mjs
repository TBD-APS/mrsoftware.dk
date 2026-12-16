import { translationEndpoint } from '../vendor/argos-translation/v1/translation.mjs';
import { editorialMcpClientId, editorialMcpClientSetting } from '../cms/editorial-mcp.mjs';
import { pictureRegistration, pictureSecret, pictureSettings } from '../cms/filey-pictures.mjs';

const bindingName = 'EDITORIAL_CMS';
const databaseName = 'mrsoftware-editorial';
const secretName = 'CMS_CONFIRMATION_KEY';
const website = 'mrsoftware';
const commercial = 'mrsoftware-commercial';
const databaseSetting = 'EDITORIAL_CMS_D1_DATABASE_ID';
const mediaBinding = 'EDITORIAL_CMS_MEDIA';
const mediaBucket = 'mrsoftware-editorial-media';
const translationOriginVar = 'CMS_TRANSLATION_ORIGIN';
const translationSecret = 'CMS_TRANSLATION_TOKEN';
const queueFlag = 'CMS_ARGOS_QUEUE_ENABLED';
const queueClient = 'CMS_ARGOS_CLIENT_ID';
const queueSecret = 'CMS_ARGOS_CLIENT_SECRET';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function flag(env, name) {
  const value = env[name] ?? '';
  if (value === '' || value === 'false') return 'false';
  if (value === 'true') return value;
  throw Error(`${name} must be true or false`);
}

// CMS editors and publishers are Authy subjects: Microsoft Entra object IDs (GUIDs).
// The runtime compares them without case, so duplicates are checked the same way.
function subjects(env, name) {
  const value = (env[name] ?? '').trim();
  if (!value) return '';
  const entries = value.split(',').map(entry => entry.trim().toLowerCase());
  if (entries.some(entry => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(entry)) || new Set(entries).size !== entries.length) {
    throw Error(`${name} must list distinct Authy subjects (Microsoft Entra object IDs)`);
  }
  return entries.join(',');
}

async function readCloudflare(env, request, check, endpoint, sql) {
  const response = await request(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/${endpoint}`, {
    method: sql ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'Cache-Control': 'no-cache', ...(sql && { 'Content-Type': 'application/json' }) },
    ...(sql && { body: JSON.stringify({ sql }) }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true || body.result == null) {
    const errors = Array.isArray(body?.errors) ? body.errors : [];
    const code = errors.find(error => Number.isSafeInteger(error?.code))?.code;
    const detail = code === undefined ? '' : `, Cloudflare code ${code}`;
    throw Error(`Editorial ${check} check failed (HTTP ${response.status}${detail})`);
  }
  return body.result;
}

const named = (bindings, name) => bindings.filter(binding => binding?.name === name);
const matchingDatabase = (bindings, id) => bindings.length === 1 && bindings[0].type === 'd1' && bindings[0].id === id;
const matchingMedia = bindings => bindings.length === 1 && bindings[0].type === 'r2_bucket' && bindings[0].bucket_name === mediaBucket;

function hasSecretBinding(bindings, name) {
  const secrets = Array.isArray(bindings) ? named(bindings, name) : [];
  return secrets.length === 1 && secrets[0].type === 'secret_text';
}

async function verifyPeer(read, worker, id, required, media) {
  const endpoint = `workers/scripts/${worker}`;
  const { deployments } = await read(`${worker} deployments`, `${endpoint}/deployments`);
  const versions = deployments?.[0]?.versions;
  if (!Array.isArray(versions) || versions.some(item => !uuid.test(item?.version_id) || !Number.isFinite(item.percentage) || item.percentage < 0)
      || versions.reduce((sum, item) => sum + item.percentage, 0) !== 100) throw Error('Editorial peer deployment evidence is incomplete');
  for (const { version_id: versionId, percentage } of versions) {
    if (percentage === 0) continue;
    const version = await read(`${worker} deployed version`, `${endpoint}/versions/${versionId}`);
    if (version.id !== versionId || !Array.isArray(version.resources?.bindings)) throw Error('Editorial peer binding evidence is incomplete');
    const bindings = named(version.resources.bindings, bindingName);
    if ((required || bindings.length) && !matchingDatabase(bindings, id)) throw Error(`The serving ${worker} version must bind the same EDITORIAL_CMS database`);
    const buckets = named(version.resources.bindings, mediaBinding);
    if (buckets.length && (!media || !matchingMedia(buckets))) throw Error(`The serving ${worker} version must keep the approved editorial media bucket`);
    if (media && worker === website && (!matchingMedia(buckets) || !version.resources.bindings.some(binding => binding.name === 'CMS_PUBLIC_ENABLED' && binding.type === 'plain_text' && binding.text === 'true'))) {
      throw Error('Release the public editorial media route before enabling Backoffice uploads');
    }
  }
}

export async function configureEditorialRelease(config, env, { request = fetch, currentBindings, mcpClient } = {}) {
  const isPublic = config.name === website;
  if (!isPublic && config.name !== commercial) throw Error('Editorial release requires the website or commercial Worker');
  const vars = isPublic ? { CMS_PUBLIC_ENABLED: flag(env, 'CMS_PUBLIC_ENABLED') } : {
    CMS_BACKOFFICE_ENABLED: flag(env, 'CMS_BACKOFFICE_ENABLED'),
    CMS_AUTHORING_ENABLED: flag(env, 'CMS_AUTHORING_ENABLED'),
    CMS_PUBLISH_ENABLED: flag(env, 'CMS_PUBLISH_ENABLED'),
    CMS_EDITOR_SUBJECTS: subjects(env, 'CMS_EDITOR_SUBJECTS'),
    CMS_PUBLISHER_SUBJECTS: subjects(env, 'CMS_PUBLISHER_SUBJECTS'),
  };
  const authoring = vars.CMS_AUTHORING_ENABLED === 'true';
  const publishing = vars.CMS_PUBLISH_ENABLED === 'true';
  const id = (env[databaseSetting] ?? '').trim();
  const media = (env.EDITORIAL_CMS_MEDIA_BUCKET ?? '').trim();
  const translation = isPublic ? '' : (env[translationOriginVar] ?? '').trim();
  const enabled = publishing || authoring || vars.CMS_PUBLIC_ENABLED === 'true' || vars.CMS_BACKOFFICE_ENABLED === 'true';
  if ((enabled && !id) || (id && (!uuid.test(id) || /^0+(?:-0+)+$/.test(id)))) throw Error(`CMS requires a valid dedicated ${databaseSetting}`);
  if ((authoring || publishing) && vars.CMS_BACKOFFICE_ENABLED !== 'true') throw Error('CMS write switches require CMS_BACKOFFICE_ENABLED');
  if (authoring && !vars.CMS_EDITOR_SUBJECTS) throw Error('CMS authoring requires CMS_EDITOR_SUBJECTS');
  if (publishing && !vars.CMS_PUBLISHER_SUBJECTS) throw Error('CMS publication requires CMS_PUBLISHER_SUBJECTS');
  const connector = isPublic ? '' : mcpClient ?? env[editorialMcpClientSetting];
  if (connector) {
    const clientId = editorialMcpClientId({ [editorialMcpClientSetting]: connector, AUTHY_CLIENT_ID: config.vars?.AUTHY_CLIENT_ID, PLATFORM_CMS_AUTHY_CLIENT_ID: env.PLATFORM_CMS_AUTHY_CLIENT_ID });
    if (!clientId || vars.CMS_BACKOFFICE_ENABLED !== 'true' || env.COMMERCIAL_RELEASE_MODE !== 'update') {
      throw Error('CMS MCP OAuth requires a distinct registered Authy client on a reviewed Backoffice update');
    }
    vars[editorialMcpClientSetting] = clientId;
  }
  const queueEnabled = !isPublic && flag(env, queueFlag) === 'true';
  if (queueEnabled && (!authoring || !uuid.test(env[queueClient] ?? '') || /^0+(?:-0+)+$/.test(env[queueClient]))) throw Error('Argos queue requires CMS authoring and the approved Entra client ID');
  if (queueEnabled) {
    vars[queueFlag] = 'true';
    vars[queueClient] = env[queueClient];
  }
  const requiredSecrets = authoring || publishing ? [secretName] : [];
  if (queueEnabled) requiredSecrets.push(queueSecret);
  if (translation) {
    if (!authoring) throw Error('Editorial translation requires CMS authoring');
    try {
      translationEndpoint(translation);
    } catch {
      throw Error(`${translationOriginVar} must be an HTTPS origin`);
    }
    vars[translationOriginVar] = translation;
    requiredSecrets.push(translationSecret);
  }
  if (media && (media !== mediaBucket || !id || (isPublic ? vars.CMS_PUBLIC_ENABLED !== 'true' : vars.CMS_BACKOFFICE_ENABLED !== 'true'))) {
    throw Error(`Editorial media requires the dedicated ${mediaBucket} bucket and an enabled CMS`);
  }
  let pictures = null;
  try { pictures = isPublic ? null : pictureRegistration(env); } catch { throw Error(`${Object.values(pictureSettings).join(', ')} must all name the approved Filey connection in Authy`); }
  if (pictures) {
    if (!authoring || !media) throw Error('Pictures from Filey require CMS authoring and the editorial media bucket');
    for (const [key, name] of Object.entries(pictureSettings)) vars[name] = pictures[key];
    requiredSecrets.push(pictureSecret);
  }
  if (config.r2_buckets?.some(binding => binding.binding === mediaBinding || binding.bucket_name === mediaBucket)) {
    throw Error('Editorial media must use a separate release-owned R2 binding');
  }
  for (const name of requiredSecrets) {
    if (!hasSecretBinding(currentBindings, name)) throw Error(`The commercial Worker must already have the ${name} secret binding`);
  }
  if (config.d1_databases.some(binding => binding.binding === bindingName || (id && binding.database_id === id))) {
    throw Error('EDITORIAL_CMS must use a separate release-owned D1 binding');
  }

  if (id) {
    const read = (check, endpoint, sql) => readCloudflare(env, request, check, endpoint, sql);
    // The commercial release verifies the database before serving its editorial binding.
    if (!isPublic) {
      const path = `d1/database/${id}`;
      const database = await read('D1 database metadata', path);
      if (database.uuid !== id || database.name !== databaseName) throw Error(`EDITORIAL_CMS must refer to the dedicated ${databaseName} database`);
      const schema = await read('D1 schema', `${path}/query`, "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'editorial_documents_v1'");
      if (queueEnabled) {
        const tables = ['editorial_translation_jobs_v1', 'editorial_translation_languages_v1', 'editorial_locale_drafts_v1'];
        const ledger = await read('Argos job and locale draft tables', `${path}/query`,
          "SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('" + tables.join("', '") + "')");
        if (!Array.isArray(ledger) || ledger.length !== 1 || ledger[0]?.success !== true ||
            !tables.every(name => ledger[0].results?.some(row => row.name === name))) {
          throw Error('Apply the approved Argos CMS migrations before enabling the queue');
        }
        const scheduled = await read('Argos draft schedule', `workers/scripts/${commercial}/schedules`);
        if (!scheduled?.schedules?.some(item => item.cron === '* * * * *')) {
          throw Error('Configure the commercial Worker minute schedule before enabling Argos locale drafts');
        }
      }
      if (!Array.isArray(schema) || schema.length !== 1 || schema[0]?.success !== true || !Array.isArray(schema[0].results)
          || schema[0].results[0]?.name !== 'editorial_documents_v1') throw Error('Apply the approved CMS migration before configuring EDITORIAL_CMS');
    }
    await verifyPeer(read, isPublic ? commercial : website, id, isPublic || publishing, media);
    config.d1_databases.push({ binding: bindingName, database_id: id, database_name: databaseName, migrations_dir: 'cms/migrations' });
  }
  if (media) (config.r2_buckets ??= []).push({ binding: mediaBinding, bucket_name: media });
  config.vars = { ...config.vars, ...vars };
  if (requiredSecrets.length) config.secrets = { ...config.secrets, required: [...new Set([...(config.secrets?.required ?? []), ...requiredSecrets])] };
  return config;
}

export function verifyEditorialUpload(config, version) {
  const vars = Object.entries(config.vars ?? {}).filter(([name]) => name.startsWith('CMS_'));
  const database = config.d1_databases.find(binding => binding.binding === bindingName);
  if (!vars.length && !database) return;
  const bindings = version?.resources?.bindings;
  if (!Array.isArray(bindings)) throw Error('Uploaded CMS binding evidence is missing');
  if (!config.vars?.[editorialMcpClientSetting] && named(bindings, editorialMcpClientSetting).length)
    throw Error('Uploaded CMS connector was expected to be disabled');
  if (vars.some(([name, value]) => {
    const matches = named(bindings, name);
    return matches.length !== 1 || matches[0].type !== 'plain_text' || matches[0].text !== value;
  })) throw Error('Uploaded CMS flags or subject mappings do not match the release configuration');
  const editorial = named(bindings, bindingName);
  if (database ? !matchingDatabase(editorial, database.database_id) : editorial.length) throw Error('Uploaded EDITORIAL_CMS binding does not match the release configuration');
  const media = config.r2_buckets?.some(bucket => bucket.binding === mediaBinding);
  const buckets = named(bindings, mediaBinding);
  if (media ? !matchingMedia(buckets) : buckets.length) throw Error('Uploaded editorial media binding does not match the release configuration');
  for (const name of [secretName, translationSecret, queueSecret, pictureSecret]) {
    if (config.secrets?.required?.includes(name) && !hasSecretBinding(bindings, name)) {
      throw Error(`Uploaded Worker is missing its ${name} secret binding`);
    }
  }
  if (config.name === website && bindings.some(binding => binding?.name?.startsWith('CMS_') && binding.name !== 'CMS_PUBLIC_ENABLED')) {
    throw Error('Uploaded website version has private CMS settings');
  }
}
