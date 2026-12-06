const bindingName = 'EDITORIAL_CMS';
const databaseName = 'mrsoftware-editorial';
const secretName = 'CMS_CONFIRMATION_KEY';
const website = 'mrsoftware';
const commercial = 'mrsoftware-commercial';
const databaseSetting = 'EDITORIAL_CMS_D1_DATABASE_ID';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function flag(env, name) {
  const value = env[name] ?? '';
  if (value === '' || value === 'false') return 'false';
  if (value === 'true') return value;
  throw Error(`${name} must be true or false`);
}

function subjects(env, name) {
  const value = (env[name] ?? '').trim();
  if (!value) return '';
  const entries = value.split(',').map(entry => entry.trim());
  if (entries.some(entry => !/^[A-Za-z0-9_.:-]{1,255}$/.test(entry)) || new Set(entries).size !== entries.length) {
    throw Error(`${name} must list distinct Access subjects`);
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

function hasSigningSecret(bindings) {
  const secrets = Array.isArray(bindings) ? named(bindings, secretName) : [];
  return secrets.length === 1 && secrets[0].type === 'secret_text';
}

async function verifyPeer(read, worker, id, required) {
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
  }
}

export async function configureEditorialRelease(config, env, { request = fetch, currentBindings } = {}) {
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
  const enabled = publishing || authoring || vars.CMS_PUBLIC_ENABLED === 'true' || vars.CMS_BACKOFFICE_ENABLED === 'true';
  if ((enabled && !id) || (id && (!uuid.test(id) || /^0+(?:-0+)+$/.test(id)))) throw Error(`CMS requires a valid dedicated ${databaseSetting}`);
  if ((authoring || publishing) && vars.CMS_BACKOFFICE_ENABLED !== 'true') throw Error('CMS write switches require CMS_BACKOFFICE_ENABLED');
  if (authoring && !vars.CMS_EDITOR_SUBJECTS) throw Error('CMS authoring requires CMS_EDITOR_SUBJECTS');
  if (publishing && !vars.CMS_PUBLISHER_SUBJECTS) throw Error('CMS publication requires CMS_PUBLISHER_SUBJECTS');
  if ((authoring || publishing) && !hasSigningSecret(currentBindings)) throw Error(`The commercial Worker must already have the ${secretName} secret binding`);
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
      if (!Array.isArray(schema) || schema.length !== 1 || schema[0]?.success !== true || !Array.isArray(schema[0].results)
          || schema[0].results[0]?.name !== 'editorial_documents_v1') throw Error('Apply the approved CMS migration before configuring EDITORIAL_CMS');
    }
    await verifyPeer(read, isPublic ? commercial : website, id, isPublic || publishing);
    config.d1_databases.push({ binding: bindingName, database_id: id, database_name: databaseName, migrations_dir: 'cms/migrations' });
  }
  config.vars = { ...config.vars, ...vars };
  if (authoring || publishing) config.secrets = { ...config.secrets, required: [...new Set([...(config.secrets?.required ?? []), secretName])] };
  return config;
}

export function verifyEditorialUpload(config, version) {
  const vars = Object.entries(config.vars ?? {}).filter(([name]) => name.startsWith('CMS_'));
  const database = config.d1_databases.find(binding => binding.binding === bindingName);
  if (!vars.length && !database) return;
  const bindings = version?.resources?.bindings;
  if (!Array.isArray(bindings)) throw Error('Uploaded CMS binding evidence is missing');
  if (vars.some(([name, value]) => {
    const matches = named(bindings, name);
    return matches.length !== 1 || matches[0].type !== 'plain_text' || matches[0].text !== value;
  })) throw Error('Uploaded CMS flags or subject mappings do not match the release configuration');
  const editorial = named(bindings, bindingName);
  if (database ? !matchingDatabase(editorial, database.database_id) : editorial.length) throw Error('Uploaded EDITORIAL_CMS binding does not match the release configuration');
  if (config.secrets?.required?.includes(secretName) && !hasSigningSecret(bindings)) throw Error('Uploaded Worker is missing its CMS confirmation secret binding');
  if (config.name === website && bindings.some(binding => binding?.name?.startsWith('CMS_') && binding.name !== 'CMS_PUBLIC_ENABLED')) {
    throw Error('Uploaded website version has private CMS settings');
  }
}
