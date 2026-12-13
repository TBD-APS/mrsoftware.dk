import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deployProduction } from '../tools/deploy-production.mjs';
import { identitySettings, peopleSettings } from '../commercial/server/identity.mjs';

const databaseId = '33333333-3333-4333-8333-333333333333';
// Synthetic Authy client and Entra object IDs; they exist only in tests.
const clientId = '44444444-4444-4444-8444-444444444444';
const ownerSubject = '55555555-5555-4555-8555-555555555555';
const salesSubject = '66666666-6666-4666-8666-666666666666';
const next = '22222222-2222-4222-8222-222222222222';
const previous = '11111111-1111-4111-8111-111111111111';
const releaseEnv = { GITHUB_ACTIONS: 'true', GITHUB_SHA: 'b'.repeat(40), CLOUDFLARE_ACCOUNT_ID: '9dd0c66615faab3122f01b14ebe3bbdd', CLOUDFLARE_API_TOKEN: 'synthetic-token', COMMERCIAL_D1_DATABASE_ID: databaseId, COMMERCIAL_AUTHY_CLIENT_ID: clientId, COMMERCIAL_BACKOFFICE_PEOPLE: `${ownerSubject}=owner@synthetic-company.dk`, COMMERCIAL_RELEASE_MODE: 'initial' };
const firstMigration = ['sales_catalog', 'sales_customers', 'sales_events', 'sales_enquiries', 'sales_enquiry_limits', 'sales_opportunities', 'sales_quotes'];
const tables = [...firstMigration, 'sales_quote_receipts', 'sales_shop_orders', 'sales_website_checks', 'sales_firecrawl_usage', 'sales_youtube_drafts', 'newsletter_campaigns', 'newsletter_subscribers', 'seo_search_metrics'];
const authy = 'https://authy.mrsoftware.dk';
const discoveryUrl = `${authy}/.well-known/openid-configuration`;
const authyDiscovery = {
  issuer: authy, authorization_endpoint: `${authy}/authorize`, token_endpoint: `${authy}/token`, jwks_uri: `${authy}/.well-known/jwks.json`,
  response_types_supported: ['code'], code_challenge_methods_supported: ['S256'],
};
async function implementation(name, file = 'deploy-commercial.mjs') {
  const module = await import('../tools/' + file).catch(() => ({}));
  assert.equal(typeof module[name], 'function', `${name} must guard the commercial release`);
  return module[name];
}

// Answers the release's provider reads: Cloudflare's API and Authy's public discovery.
// The Cloudflare token must never travel to Authy, and Access is never read.
function cloudflareRead(env, patch = {}) {
  return async (url, options) => {
    if (url === discoveryUrl) {
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      assert.equal(new Headers(options.headers).get('Authorization'), null);
      if (patch.discovery instanceof Response || patch.discovery instanceof Error) {
        if (patch.discovery instanceof Error) throw patch.discovery;
        return patch.discovery;
      }
      return Response.json(patch.discovery ?? authyDiscovery);
    }
    assert.equal(new URL(url).origin, 'https://api.cloudflare.com');
    const endpoint = new URL(url).pathname;
    let result;
    if (endpoint.endsWith(`/d1/database/${databaseId}`)) result = { uuid: databaseId, name: 'mrsoftware-sales' };
    else if (endpoint.endsWith('/query')) {
      assert.equal(options.method, 'POST');
      assert.match(JSON.parse(options.body).sql, /^SELECT /);
      result = [{ success: true, results: tables.map(name => ({ name })) }];
    } else if (endpoint.endsWith('/r2/buckets/mrsoftware-youtube-media')) result = { name: 'mrsoftware-youtube-media' };
    else if (endpoint.endsWith('/settings')) return Response.json({ success: false, errors: [{ code: 10007 }] }, { status: 404 });
    else assert.fail(`Unexpected preflight endpoint ${endpoint}`);
    return Response.json({ success: true, result: patch[endpoint.split('/').at(-1)] ?? result });
  };
}

test('commercial preflight requires deployment-owned real settings, the dedicated D1 and the fixed Authy issuer', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  for (const [key, value] of [
    ['CLOUDFLARE_ACCOUNT_ID', ''], ['COMMERCIAL_D1_DATABASE_ID', ''], ['COMMERCIAL_AUTHY_CLIENT_ID', ''], ['COMMERCIAL_BACKOFFICE_PEOPLE', ''],
    ['COMMERCIAL_AUTHY_CLIENT_ID', 'synthetic-client'], ['COMMERCIAL_AUTHY_CLIENT_ID', '00000000-0000-0000-0000-000000000000'],
    ['COMMERCIAL_AUTHY_CLIENT_ID', `${clientId}0`], ['COMMERCIAL_AUTHY_CLIENT_ID', authy], ['COMMERCIAL_BACKOFFICE_PEOPLE', 'owner@synthetic-company.dk'],
  ]) {
    let requests = 0;
    await assert.rejects(preflight({ ...releaseEnv, [key]: value }, { request: async () => { requests++; assert.fail('No provider request with missing settings'); } }), `${key}=${value}`);
    assert.equal(requests, 0);
  }
  const prepared = await preflight(releaseEnv, { request: cloudflareRead(releaseEnv) });
  assert.equal(prepared.config.name, 'mrsoftware-commercial');
  assert.equal(prepared.config.d1_databases[0].database_id, databaseId);
  assert.equal(prepared.config.vars.AUTHY_CLIENT_ID, clientId);
  assert.equal(prepared.config.vars.BACKOFFICE_PEOPLE, `${ownerSubject}=owner@synthetic-company.dk`);
  assert.deepEqual(Object.keys(prepared.config.vars).filter(name => /^ACCESS_|ALLOWED_EMAILS/.test(name)), []);
  assert.ok(identitySettings(prepared.config.vars), 'the released vars must sign people in');
  assert.equal(prepared.initial, true);
  assert.equal(prepared.previous, null);
  for (const patch of [
    { query: [{ success: true, results: [] }] },
    { [databaseId]: { uuid: databaseId, name: 'another-product' } },
  ]) await assert.rejects(preflight(releaseEnv, { request: cloudflareRead(releaseEnv, patch) }));
  await assert.rejects(preflight(releaseEnv, { request: async (url, options) => url.endsWith('/settings') ? Response.json({ success: true, result: { bindings: [] } }) : cloudflareRead(releaseEnv)(url, options) }), /already exists/);
});

test('commercial preflight refuses a database without the website-check migration', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  await assert.rejects(preflight(releaseEnv, { request: cloudflareRead(releaseEnv, { query: [{ success: true, results: firstMigration.map(name => ({ name })) }] }) }), /Apply the approved sales migrations/);
});

test('commercial preflight refuses incomplete channel migrations', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  for (const missing of ['sales_quote_receipts', 'sales_youtube_drafts', 'newsletter_campaigns', 'newsletter_subscribers', 'seo_search_metrics']) {
    const schema = tables.filter(name => name !== missing).map(name => ({ name }));
    await assert.rejects(preflight(releaseEnv, { request: cloudflareRead(releaseEnv, { query: [{ success: true, results: schema }] }) }), /Apply the approved sales migrations/);
  }
});

test('commercial preflight releases every confirmed backoffice person and normalizes the client ID', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const env = { ...releaseEnv, COMMERCIAL_AUTHY_CLIENT_ID: ` ${clientId.toUpperCase()} `, COMMERCIAL_BACKOFFICE_PEOPLE: ` ${ownerSubject.toUpperCase()}=Owner@Synthetic-Company.dk, ${salesSubject}=SALES@synthetic-company.dk ` };
  const prepared = await preflight(env, { request: cloudflareRead(env) });
  assert.equal(prepared.config.vars.AUTHY_CLIENT_ID, clientId);
  const released = identitySettings(prepared.config.vars);
  assert.equal(released.clientId, clientId);
  assert.deepEqual([...released.people], [[ownerSubject, 'owner@synthetic-company.dk'], [salesSubject, 'sales@synthetic-company.dk']]);
});

test('the release depends on the fixed Authy issuer offering PKCE sign-in and never reads Cloudflare Access', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const urls = [];
  const recorded = patch => async (url, options) => { urls.push(url); return cloudflareRead(releaseEnv, patch)(url, options); };
  await preflight(releaseEnv, { request: recorded() });
  assert.equal(urls.filter(url => url === discoveryUrl).length, 1);
  assert.deepEqual(urls.filter(url => /\/access\/|cloudflareaccess/.test(url)), []);
  for (const discovery of [
    new Response(null, { status: 503 }),
    new Response('<html>Maintenance</html>', { headers: { 'Content-Type': 'text/html' } }),
    new TypeError('fetch failed'),
    { ...authyDiscovery, issuer: 'https://authy.example.test' },
    { ...authyDiscovery, issuer: `${authy}/` },
    { ...authyDiscovery, authorization_endpoint: 'https://login.example.test/authorize' },
    { ...authyDiscovery, token_endpoint: 'http://authy.mrsoftware.dk/token' },
    { ...authyDiscovery, jwks_uri: 'https://keys.example.test/.well-known/jwks.json' },
    { ...authyDiscovery, code_challenge_methods_supported: ['plain'] },
    { ...authyDiscovery, code_challenge_methods_supported: undefined },
  ]) await assert.rejects(preflight(releaseEnv, { request: cloudflareRead(releaseEnv, { discovery }) }), /Authy sign-in is unavailable or does not match/);
});

test('multi-person release refuses malformed people entries before provider reads', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const sales = `${salesSubject}=sales@synthetic-company.dk`;
  for (const owner of [
    ownerSubject,
    'owner@synthetic-company.dk',
    `=owner@synthetic-company.dk`,
    `${ownerSubject}=`,
    `${ownerSubject}=owner@synthetic-company.dk=extra`,
    `synthetic-owner=owner@synthetic-company.dk`,
    `*=owner@synthetic-company.dk`,
    `${ownerSubject}=*@synthetic-company.dk;${sales}`,
    `${ownerSubject}=@synthetic-company.dk`,
    `${ownerSubject}=synthetic-company.dk`,
    `{${ownerSubject}}=owner@synthetic-company.dk`,
  ]) {
    let reads = 0;
    await assert.rejects(preflight({ ...releaseEnv, COMMERCIAL_BACKOFFICE_PEOPLE: `${owner},${sales}` }, { request: async () => { reads++; throw Error('No provider request with invalid people'); } }), /backoffice people/, owner);
    assert.equal(reads, 0);
  }
});

test('release people configuration rejects duplicate, empty, oversized and synthetic lists before provider reads', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const owner = `${ownerSubject}=owner@synthetic-company.dk`;
  for (const people of [
    `${owner},${ownerSubject.toUpperCase()}=sales@synthetic-company.dk`,
    `${owner},${salesSubject}=OWNER@synthetic-company.dk`,
    `${owner},`,
    `,${owner}`,
    `${owner},,${salesSubject}=sales@synthetic-company.dk`,
    `${owner},${salesSubject}=invalid`,
    `${owner},${salesSubject}=unknown@example.test`,
    `${owner},${salesSubject}=unknown@example.com`,
    `${owner},${salesSubject}=unknown@synthetic-company.invalid`,
    `${ownerSubject}=${'x'.repeat(245)}@synthetic-company.dk`,
    Array.from({ length: 51 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}=user${index}@synthetic-company.dk`).join(','),
  ]) {
    let reads = 0;
    await assert.rejects(preflight({ ...releaseEnv, COMMERCIAL_BACKOFFICE_PEOPLE: people }, { request: async () => { reads++; throw Error('No provider request with invalid people'); } }), /backoffice people/, people.slice(0, 120));
    assert.equal(reads, 0);
  }
  const fifty = Array.from({ length: 50 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}=user${index}@synthetic-company.dk`).join(',');
  const env = { ...releaseEnv, COMMERCIAL_BACKOFFICE_PEOPLE: fifty };
  assert.equal(peopleSettings((await preflight(env, { request: cloudflareRead(env) })).config.vars).people.size, 50);
});

async function commercialFixture(t, changes = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'commercial-release-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const writes = []; let deployments = 0;
  const deps = {
    authorize: async () => ({ pullRequest: 12, sha: releaseEnv.GITHUB_SHA }),
    preflight: async () => ({ config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [{ migrations_dir: 'commercial/migrations' }] }, initial: true, previous: null }),
    run: async args => {
      writes.push(args);
      if (args[0] === 'deploy') return [{ type: 'deploy', worker_name: 'mrsoftware-commercial', version_id: next }];
      if (args[1] === 'upload') return [{ type: 'version-upload', worker_name: 'mrsoftware-commercial', version_id: next }];
      return [{ type: 'version-deploy', worker_name: 'mrsoftware-commercial', deployment_id: 'new' }];
    },
    deployVersion: async id => { writes.push(['api-deploy', id]); return { id: 'new' }; },
    readDeployments: async () => { deployments++; return [{ id: 'new', versions: [{ version_id: next, percentage: 100 }] }]; },
    waitForVersion: async () => {},
    sleep: async () => {},
    smoke: async () => [{ url: 'https://demos.mrsoftware.dk/api/catalog', status: 200 }],
    receiptPath: join(dir, 'receipt.json'), configPath: join(dir, 'config.json'), ...changes,
  };
  return { writes, deps, deploymentReads: () => deployments };
}

test('initial commercial release is explicit and never borrows the company rollback version', async t => {
  const deploy = await implementation('deployCommercial');
  const f = await commercialFixture(t);
  const receipt = await deploy(releaseEnv, f.deps);
  assert.equal(receipt.repository, 'TBD-APS/mrsoftware.dk');
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0][0], 'deploy');
  assert.equal(receipt.rollback, 'unavailable-initial-release');
  assert.equal(receipt.previousVersions, null);
  assert.equal(receipt.versionId, next);
  assert.equal(receipt.state, 'verified');
  assert.doesNotMatch(await readFile(f.deps.receiptPath, 'utf8'), /synthetic-token|owner@/);
  await assert.rejects(readFile(f.deps.configPath), /ENOENT/);
});

test('an update deploys only the exact uploaded commercial version after a second owner/main check', async t => {
  const deploy = await implementation('deployCommercial');
  const calls = [];
  const f = await commercialFixture(t, {
    authorize: async () => { calls.push('authorize'); return { pullRequest: 12 }; },
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
  });
  const receipt = await deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps);
  assert.equal(receipt.previousVersions[0].version_id, previous);
  assert.equal(f.writes[0][1], 'upload');
  assert.deepEqual(f.writes[1], ['api-deploy', next]);
  assert.equal(calls.length, 2);
});

test('commercial release waits for its uploaded version before rechecking main and moving traffic once', async t => {
  const deploy = await implementation('deployCommercial');
  const order = [];
  const f = await commercialFixture(t, {
    authorize: async () => { order.push('authorize'); return { pullRequest: 12 }; },
    waitForVersion: async id => { assert.equal(id, next); order.push('visible'); },
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
  });
  const run = f.deps.run;
  f.deps.run = async args => { order.push(args[1]); return run(args); };
  const promote = f.deps.deployVersion;
  f.deps.deployVersion = async id => { order.push('deploy'); return promote(id); };
  await deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps);
  assert.deepEqual(order, ['authorize', 'upload', 'visible', 'authorize', 'deploy']);
});

test('shared delivery matches the admitted asset digest on the uploaded version before promotion', async t => {
  const deploy = await implementation('deployCommercial');
  const artifactDigest = 'b'.repeat(64);
  const env = { ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' };
  const message = `GitHub main ${env.GITHUB_SHA} assets sha256:${artifactDigest}`;
  const f = await commercialFixture(t, {
    artifactDigest,
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] },
      config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
    waitForVersion: async () => ({ annotations: { 'workers/message': 'Wrong publication archive' } }),
  });
  await assert.rejects(deploy(env, f.deps), /did not confirm the admitted asset digest/);
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].at(-1), message);
  f.deps.waitForVersion = async () => ({ annotations: { 'workers/message': message } });
  const receipt = await deploy(env, f.deps);
  assert.equal(receipt.artifactDigest, artifactDigest);
  assert.deepEqual(f.writes.at(-1), ['api-deploy', next]);
});

test('commercial release rechecks stale provider reads without repeating an upload or deployment', async t => {
  const deploy = await implementation('deployCommercial');
  let reads = 0;
  const f = await commercialFixture(t, {
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
    readDeployments: async () => [{ id: ++reads < 3 ? 'old' : 'new', versions: [{ version_id: reads < 3 ? previous : next, percentage: 100 }] }],
  });
  const receipt = await deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps);
  assert.equal(receipt.state, 'verified');
  assert.equal(reads, 3);
  assert.equal(f.writes.length, 2);
});

test('a deployment acknowledgement cannot verify wrong, split or unrelated provider traffic', async t => {
  const deploy = await implementation('deployCommercial');
  for (const current of [
    { id: 'new', versions: [{ version_id: previous, percentage: 100 }] },
    { id: 'new', versions: [{ version_id: next, percentage: 50 }, { version_id: previous, percentage: 50 }] },
    { id: 'other', versions: [{ version_id: next, percentage: 100 }] },
  ]) {
    const f = await commercialFixture(t, {
      preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
      readDeployments: async () => [current],
    });
    await assert.rejects(deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps), /unexpected deployment or traffic split/);
    assert.equal(f.writes.length, 2);
    const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(receipt.state, 'uncertain');
    assert.equal(receipt.deploymentId, 'new');
    assert.equal(receipt.versionId, next);
  }
});

test('an ambiguous commercial API promotion leaves rollback evidence and never retries traffic or uploads', async t => {
  const deploy = await implementation('deployCommercial');
  let promotions = 0;
  const f = await commercialFixture(t, {
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
    deployVersion: async id => { assert.equal(id, next); promotions++; throw Error('Synthetic response lost'); },
  });
  await assert.rejects(deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps), /No automatic retry or rollback/);
  assert.equal(promotions, 1);
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0][1], 'upload');
  const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
  assert.equal(receipt.state, 'uncertain');
  assert.equal(receipt.versionId, next);
  assert.equal(receipt.previousVersions[0].version_id, previous);
  assert.equal(receipt.deploymentId, undefined);
});

test('main moving while the uploaded version becomes visible prevents the commercial deployment POST', async t => {
  const deploy = await implementation('deployCommercial');
  let authorizations = 0, promotions = 0, visible = false;
  const f = await commercialFixture(t, {
    authorize: async () => { if (++authorizations === 2) { assert.equal(visible, true); throw Error('Main moved'); } return { pullRequest: 12 }; },
    preflight: async () => ({ initial: false, previous: { id: 'old', versions: [{ version_id: previous, percentage: 100 }] }, config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] } }),
    waitForVersion: async () => { visible = true; },
    deployVersion: async () => { promotions++; throw Error('No traffic change after main moves'); },
  });
  await assert.rejects(deploy({ ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' }, f.deps), /Main moved/);
  assert.equal(promotions, 0);
  assert.equal(f.writes.length, 1);
  assert.equal(JSON.parse(await readFile(f.deps.receiptPath, 'utf8')).versionId, next);
});

test('commercial release refuses failed eligibility/preflight and never retries an uncertain write', async t => {
  const deploy = await implementation('deployCommercial');
  for (const failing of ['authorize', 'preflight', 'run']) {
    const f = await commercialFixture(t);
    let attempts = 0;
    f.deps[failing] = async () => { attempts++; throw Error('Synthetic failure'); };
    await assert.rejects(deploy(releaseEnv, f.deps));
    assert.equal(attempts, 1);
    assert.equal(f.writes.length, 0);
    if (failing === 'run') assert.equal(JSON.parse(await readFile(f.deps.receiptPath, 'utf8')).state, 'uncertain');
  }
});

test('website release checks commercial readiness before any website upload', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'website-readiness-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let writes = 0;
  const env = { GITHUB_ACTIONS: 'true', CLOUDFLARE_API_TOKEN: 'synthetic-token', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), DASHBOARD_SNAPSHOT_DIR: '/synthetic/private', DASHBOARD_AUTHY_CLIENT_ID: '99999999-8888-4777-8666-555555555555', GITHUB_SHA: 'b'.repeat(40), APP_VERSION: '1.0.0' };
  await assert.rejects(deployProduction(env, {
    authorize: async () => ({ pullRequest: 12 }),
    readiness: async () => { throw Error('Commercial app is not ready'); },
    readDeployments: async () => [{ id: 'old', versions: [{ version_id: '11111111-1111-4111-8111-111111111111', percentage: 100 }] }],
    run: async () => { writes++; throw Error('An upload must not be attempted'); },
    receiptPath: join(dir, 'receipt.json'),
  }), /Commercial app is not ready/);
  assert.equal(writes, 0);
});

test('media activation verifies scoped read-only API access before configuring its private binding', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const media = { ...releaseEnv, COMMERCIAL_YOUTUBE_MEDIA_BUCKET: 'mrsoftware-youtube-media', ELEVEN_CREATIVE_API_KEY: 'synthetic-media' };
  const reads = [];
  const response = code => async (url, options) => {
    const target = new URL(url);
    if (target.hostname === 'api.elevenlabs.io') {
      assert.equal(options.method, 'GET');
      assert.equal(options.headers['xi-api-key'], 'synthetic-media');
      reads.push(target.pathname);
      return Response.json({}, { status: code });
    }
    assert.equal(options.headers?.['xi-api-key'], undefined);
    return cloudflareRead(media, {
      'mrsoftware-youtube-media': { name: 'mrsoftware-youtube-media' },
      query: [{ success: true, results: [...tables, 'sales_youtube_media'].map(name => ({ name })) }],
    })(url, options);
  };
  await assert.rejects(preflight(media, { request: response(401) }), /image API read \(HTTP 401\)/);
  assert.deepEqual(reads.splice(0), ['/v1/flows/image']);
  const prepared = await preflight(media, { request: response(200) });
  assert.deepEqual(reads, ['/v1/flows/image', '/v1/flows/video']);
  assert.deepEqual(prepared.config.r2_buckets, [{ binding: 'YOUTUBE_MEDIA', bucket_name: 'mrsoftware-youtube-media' }]);
  assert.doesNotMatch(JSON.stringify(prepared), /synthetic-media/);
});

test('base-only commercial releases do not access ElevenLabs and never remove an existing media binding', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const env = { ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update', COMMERCIAL_MEDIA_MODE: 'base-only', COMMERCIAL_YOUTUBE_MEDIA_BUCKET: 'mrsoftware-youtube-media' };
  const bindings = [
    { name: 'DB', type: 'd1', id: databaseId },
    { name: 'DEMO_HOST', text: 'demos.mrsoftware.dk' },
    { name: 'BACKOFFICE_HOST', text: 'backoffice.mrsoftware.dk' },
  ];
  const attempt = (existing, active = existing, input = {}) => preflight({ ...env, ...input }, { request: async (url, options) => {
    assert.notEqual(new URL(url).hostname, 'api.elevenlabs.io');
    if (url.endsWith('/settings')) return Response.json({ success: true, result: { bindings: existing } });
    if (url.endsWith('/deployments')) return Response.json({ success: true, result: { deployments: [{ id: 'old', versions: [{ version_id: previous, percentage: 100 }] }] } });
    if (url.endsWith('/versions/' + previous)) return Response.json({ success: true, result: { id: previous, resources: { bindings: active } } });
    return cloudflareRead(env)(url, options);
  } });
  const prepared = await attempt(bindings);
  assert.ok(!prepared.config.r2_buckets?.length);
  assert.equal(prepared.previous.id, 'old');
  await assert.rejects(attempt([...bindings, { name: 'YOUTUBE_MEDIA', type: 'r2_bucket' }]), /would remove existing YouTube media/);
  await assert.rejects(attempt([...bindings, { name: 'ELEVEN_CREATIVE_API_KEY', type: 'secret_text' }]), /would remove existing YouTube media/);
  await assert.rejects(attempt(bindings, [...bindings, { name: 'YOUTUBE_MEDIA', type: 'r2_bucket' }]), /would remove existing YouTube media/);
  await assert.rejects(attempt(bindings, null), /Cannot verify media bindings/);
  await assert.rejects(attempt(bindings, [...bindings, { name: 'YOUTUBE_MEDIA', type: 'r2_bucket' }],
    { COMMERCIAL_MEDIA_MODE: 'configured', COMMERCIAL_YOUTUBE_MEDIA_BUCKET: '' }), /would remove existing YouTube media/);
});

test('configured media releases still require successful ElevenLabs entitlement checks', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const env = { ...releaseEnv, COMMERCIAL_MEDIA_MODE: 'configured', COMMERCIAL_YOUTUBE_MEDIA_BUCKET: 'mrsoftware-youtube-media', ELEVEN_CREATIVE_API_KEY: 'synthetic-media-key' };
  const checked = [];
  await assert.rejects(preflight(env, { request: async (url, options) => {
    if (new URL(url).hostname !== 'api.elevenlabs.io') return cloudflareRead(env)(url, options);
    checked.push(new URL(url).pathname);
    return new Response(null, { status: checked.length === 1 ? 200 : 402 });
  } }), /did not authorize the video API read \(HTTP 402\)/);
  assert.deepEqual(checked, ['/v1/flows/image', '/v1/flows/video']);
});

test('default commercial releases protect sales voice on every serving version without activating a pilot', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const workflow = await readFile(new URL('../.github/workflows/deploy-commercial.yml', import.meta.url), 'utf8');
  assert.match(workflow, /voice_mode:\n[^\n]+\n[^\n]+\n\s+default: preserve\n\s+type: choice\n\s+options: \[preserve, configured, disable\]/);
  const env = {
    ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update',
    SALES_VOICE_AGENT_ID: 'agent_reviewed', SALES_VOICE_PILOT_EMAIL: 'owner@synthetic-company.dk',
  };
  const baseBindings = [
    { name: 'DB', type: 'd1', id: databaseId },
    { name: 'DEMO_HOST', text: 'demos.mrsoftware.dk' },
    { name: 'BACKOFFICE_HOST', text: 'backoffice.mrsoftware.dk' },
  ];
  const liveBindings = [
    { name: 'SALES_ASSISTANT_ACTIONS_ENABLED', type: 'plain_text', text: 'true' },
    { name: 'SALES_VOICE_AGENT_ID', type: 'plain_text', text: 'agent_private_fixture' },
    { name: 'SALES_VOICE_BUDGET', type: 'durable_object_namespace' },
  ];
  const versions = [{ version_id: previous, percentage: 90 }, { version_id: next, percentage: 10 }];
  const readVersions = [];
  const attempt = (active, input = {}) => preflight({ ...env, ...input }, { request: async (url, options) => {
    assert.ok(['api.cloudflare.com', 'authy.mrsoftware.dk'].includes(new URL(url).hostname), url);
    if (url.endsWith('/mrsoftware-commercial/settings')) return Response.json({ success: true, result: { bindings: baseBindings } });
    if (url.endsWith('/deployments')) return Response.json({ success: true, result: { deployments: [{ id: 'old', versions }] } });
    if (url.includes('/versions/')) {
      const id = url.split('/').at(-1);
      readVersions.push(id);
      return Response.json({ success: true, result: { id, resources: { bindings: id === next ? active : baseBindings } } });
    }
    return cloudflareRead(env)(url, options);
  } });
  const normal = await attempt(baseBindings, { COMMERCIAL_MEDIA_MODE: 'base-only' });
  assert.deepEqual(readVersions.splice(0).sort(), [previous, next]);
  assert.equal(normal.config.durable_objects, undefined);
  assert.doesNotMatch(JSON.stringify(normal.config.vars), /SALES_(?:VOICE|ASSISTANT)/);
  await assert.rejects(attempt(liveBindings), error => {
    assert.match(error.message, /would remove sales voice bindings.*voice_mode=configured.*voice_mode=disable/);
    assert.doesNotMatch(error.message, /agent_private_fixture/);
    return true;
  });
  assert.deepEqual(readVersions.splice(0).sort(), [previous, next]);
  await assert.rejects(attempt(null), /Cannot verify sales voice bindings/);
  await assert.rejects(attempt(liveBindings, { COMMERCIAL_VOICE_MODE: 'off' }), /supported sales voice release mode/);
  const disabled = await attempt(liveBindings, { COMMERCIAL_VOICE_MODE: 'disable', COMMERCIAL_MEDIA_MODE: 'base-only' });
  assert.equal(disabled.config.durable_objects, undefined);
  assert.doesNotMatch(JSON.stringify(disabled.config), /SALES_(?:VOICE|ASSISTANT)|agent_private_fixture/);
});

test('configured voice requires the reviewed USD 50 policy and the private ledger with matching version and secret', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const env = {
    ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update', COMMERCIAL_VOICE_MODE: 'configured',
    SALES_VOICE_PILOT_EMAIL: 'owner@synthetic-company.dk', SALES_VOICE_PILOT_OPPORTUNITY: 'demo-check',
    SALES_VOICE_AGENT_ID: 'agent_synthetic', SALES_VOICE_AGENT_VERSION: 'agtvrsn_synthetic', SALES_VOICE_MONTHLY_USD: '50',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      mode: 'workers-ai-v1', agentId: 'agent_synthetic', versionId: 'agtvrsn_synthetic', maxSessionUsd: '0.50',
      openingBalanceUsd: '0', openingMonth: new Date().toISOString().slice(0, 7),
      evidenceUrl: 'https://example.test/review', validUntil: new Date(Date.now() + 36_000_000).toISOString(),
    }),
  };
  let requests = 0;
  await assert.rejects(preflight({ ...env, SALES_VOICE_MONTHLY_USD: '51' }, { request: async () => { requests++; } }), /approved USD 50 cap/);
  await assert.rejects(preflight({ ...env, SALES_VOICE_PILOT_EMAIL: 'unknown@mrsoftware.dk' }, { request: async () => { requests++; } }), /private pilot/);
  await assert.rejects(preflight({ ...env, SALES_VOICE_REVIEWED_POLICY: env.SALES_VOICE_REVIEWED_POLICY.replace('workers-ai-v1', 'unsupported') }, { request: async () => { requests++; } }), /private pilot/);
  assert.equal(requests, 0);
  const bindings = [
    { name: 'DB', type: 'd1', id: databaseId },
    { name: 'DEMO_HOST', text: 'demos.mrsoftware.dk' },
    { name: 'BACKOFFICE_HOST', text: 'backoffice.mrsoftware.dk' },
  ];
  const ledger = [
    { name: 'SALES_VOICE_BUDGET', type: 'durable_object_namespace', class_name: 'SalesVoiceBudget' },
    { name: 'SALES_VOICE_API_KEY', type: 'secret_text' },
    { name: 'SALES_VOICE_CALLBACK_SECRET', type: 'secret_text' },
    { name: 'SALES_VOICE_AI', type: 'ai' },
    ...Object.entries(env).filter(([name]) => name.startsWith('SALES_VOICE_')).map(([name, text]) => ({ name, text, type: 'plain_text' })),
    { name: 'SALES_ASSISTANT_ACTIONS_ENABLED', text: 'true', type: 'plain_text' },
  ];
  const attempt = readback => preflight(env, { request: async (url, options) => {
    if (url.endsWith('/mrsoftware-commercial/settings')) return Response.json({ success: true, result: { bindings } });
    if (url.endsWith('/mrsoftware-sales-voice-ledger/settings')) return Response.json({ success: true, result: { bindings: readback } });
    if (url.endsWith('/deployments')) return Response.json({ success: true, result: { deployments: [{ id: 'old', versions: [{ version_id: previous, percentage: 100 }] }] } });
    if (url.endsWith('/versions/' + previous)) return Response.json({ success: true, result: { id: previous, resources: { bindings } } });
    return cloudflareRead(env)(url, options);
  } });
  await assert.rejects(attempt(ledger.filter(b => b.name !== 'SALES_VOICE_API_KEY')), /exact reviewed settings/);
  await assert.rejects(attempt(ledger.map(b => b.name === 'SALES_VOICE_AGENT_VERSION' ? { ...b, text: 'agtvrsn_other' } : b)), /exact reviewed settings/);
  const value = await attempt(ledger);
  assert.deepEqual(value.config.durable_objects.bindings, [{ name: 'SALES_VOICE_BUDGET', class_name: 'SalesVoiceBudget', script_name: 'mrsoftware-sales-voice-ledger' }]);
  assert.equal(value.config.vars.SALES_VOICE_MONTHLY_USD, '50');
  assert.equal(value.config.vars.SALES_VOICE_API_KEY, undefined);
  assert.equal(value.config.migrations, undefined);
});

test('Authy reader preflight rejects partial configuration before cloud reads and keeps private signing material out of Worker vars', async () => {
  const { authyCustomerFixture } = await import('./helpers/authy-customer.mjs');
  const { commercialPreflight } = await import('../tools/commercial-release-config.mjs');
  const fixture = authyCustomerFixture();
  let reads = 0;
  await assert.rejects(commercialPreflight({ ...releaseEnv, AUTHY_FEATURE_CLIENT_ID: fixture.settings.AUTHY_FEATURE_CLIENT_ID }, { request: async () => { reads++; throw Error('no reads'); } }));
  assert.equal(reads, 0);
  const env = { ...releaseEnv, ...fixture.settings };
  const result = await commercialPreflight(env, { request: cloudflareRead(env) });
  assert.equal(result.config.vars.AUTHY_FEATURE_CLIENT_ID, fixture.settings.AUTHY_FEATURE_CLIENT_ID);
  assert.equal(result.config.vars.AUTHY_FEATURE_CONNECTION_ID, fixture.settings.AUTHY_FEATURE_CONNECTION_ID);
  assert.equal(result.config.vars.AUTHY_FEATURE_PRIVATE_JWK, undefined);
  assert.doesNotMatch(JSON.stringify(result.config), /"d"|PRIVATE_JWK/);
  const update = { ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update' };
  await assert.rejects(commercialPreflight(update, { request: async (url, init) => url.endsWith('/settings') ? Response.json({ success: true, result: { bindings: [{ name: 'AUTHY_FEATURE_CLIENT_ID', text: fixture.settings.AUTHY_FEATURE_CLIENT_ID }] } }) : cloudflareRead(update)(url, init) }), /would remove the configured Authy customer reader/);
});

test('normal commercial version uploads put Authy private material only in an ephemeral secret file and always remove it', async t => {
  const { authyCustomerFixture } = await import('./helpers/authy-customer.mjs');
  const { deployCommercial } = await import('../tools/deploy-commercial.mjs');
  const fixture = authyCustomerFixture(), env = { ...releaseEnv, ...fixture.settings };
  const f = await commercialFixture(t);
  f.deps.run = async args => {
    assert.equal(args.includes('--secrets-file'), true);
    const file = args[args.indexOf('--secrets-file') + 1];
    const secret = JSON.parse(await readFile(file));
    assert.deepEqual(Object.keys(secret), ['AUTHY_FEATURE_PRIVATE_JWK']);
    assert.equal(secret.AUTHY_FEATURE_PRIVATE_JWK, fixture.settings.AUTHY_FEATURE_PRIVATE_JWK);
    assert.doesNotMatch(await readFile(f.deps.configPath, 'utf8'), /PRIVATE_JWK/);
    return [{ type: 'deploy', worker_name: 'mrsoftware-commercial', version_id: next }];
  };
  const result = await deployCommercial(env, f.deps);
  assert.equal(result.state, 'verified');
  assert.doesNotMatch(await readFile(f.deps.receiptPath, 'utf8'), /PRIVATE_JWK|"d"/);
  await assert.rejects(readFile(f.deps.configPath + '.media-secrets.json'), /ENOENT/);
  f.deps.run = async () => { throw Error('synthetic upload refused'); };
  await assert.rejects(deployCommercial(env, f.deps), /No automatic retry/);
  await assert.rejects(readFile(f.deps.configPath + '.media-secrets.json'), /ENOENT/);
});

test('the protected release keeps Platform CMS off unless the exact update settings are supplied', async () => {
  const { commercialSettings } = await import('../tools/commercial-release-config.mjs');
  const { settings } = await import('./helpers/platform-cms-fixture.mjs');
  assert.equal(commercialSettings(releaseEnv).platformVars, null);
  const review = { ...releaseEnv, ...settings, COMMERCIAL_RELEASE_MODE: 'update' };
  assert.deepEqual(commercialSettings(review).platformVars, settings);
  const copied = Object.fromEntries(Object.entries({ ...settings,
    PLATFORM_CMS_AUTHY_CLIENT_ID: 'a1111111-1111-4111-8111-111111111101',
    PLATFORM_CMS_ORGANIZATION_ID: 'a2222222-2222-4222-8222-222222222201',
    PLATFORM_CMS_INSTALLATION_ID: 'a3333333-3333-4333-8333-333333333301',
  }).map(([key, value]) => [key, key.endsWith('_ID') ? value.toUpperCase() : value]));
  for (const [key, value] of Object.entries(commercialSettings({ ...review, ...copied }).platformVars)) {
    assert.equal(value, copied[key].toLowerCase());
  }

  for (const change of [
    { PLATFORM_CMS_AUTHY_CLIENT_ID: clientId },
    { PLATFORM_CMS_INSTALLATION_ID: '' },
    { PLATFORM_CMS_ORGANIZATION_ID: '' },
    { PLATFORM_CMS_CATALOGUE_VERSION: 'a' },
    { COMMERCIAL_RELEASE_MODE: 'initial' },
  ]) assert.throws(() => commercialSettings({ ...review, ...change }), /Platform CMS/);
  assert.equal(commercialSettings({ ...review, PLATFORM_CMS_ENABLED: 'false' }).platformVars, null);
});

test('an implicit Platform CMS update protects the active split even when latest settings show it off', async () => {
  const preflight = await implementation('commercialPreflight', 'commercial-release-config.mjs');
  const env = { ...releaseEnv, COMMERCIAL_RELEASE_MODE: 'update', COMMERCIAL_VOICE_MODE: 'disable' };
  const bindings = [
    { name: 'DB', type: 'd1', id: databaseId },
    { name: 'DEMO_HOST', text: 'demos.mrsoftware.dk' },
    { name: 'BACKOFFICE_HOST', text: 'backoffice.mrsoftware.dk' },
  ];
  const cms = { name: 'PLATFORM_CMS_ENABLED', type: 'plain_text', text: 'true' };
  const read = (serving, oldShare) => async (url, options) => {
    if (url.endsWith('/settings')) return Response.json({ success: true, result: { bindings } });
    if (url.endsWith('/deployments')) return Response.json({ success: true, result: { deployments: [{ id: 'old',
      versions: [{ version_id: next, percentage: 100 - oldShare }, { version_id: previous, percentage: oldShare }] }] } });
    if (url.endsWith('/versions/' + next)) return Response.json({ success: true, result: { id: next, resources: { bindings } } });
    if (url.endsWith('/versions/' + previous)) return Response.json({ success: true, result: { id: previous, resources: { bindings: serving } } });
    return cloudflareRead(env)(url, options);
  };
  await assert.rejects(preflight(env, { request: read([...bindings, cms], 1) }), /would remove Platform CMS/);
  await assert.rejects(preflight(env, { request: read(null, 1) }), /Cannot verify Platform CMS/);
  assert.equal((await preflight(env, { request: read([...bindings, cms], 0) })).config.vars.PLATFORM_CMS_ENABLED, undefined);
  assert.equal((await preflight({ ...env, PLATFORM_CMS_ENABLED: 'false' }, { request: read([...bindings, cms], 1) }))
    .config.vars.PLATFORM_CMS_ENABLED, undefined);
});
