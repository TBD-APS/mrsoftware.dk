import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DEPLOY_VISIBILITY_ATTEMPTS, DEPLOY_VISIBILITY_WAIT_MS, deployProduction, productionSmoke } from '../tools/deploy-production.mjs';

const previous = '11111111-1111-4111-8111-111111111111';
const next = '22222222-2222-4222-8222-222222222222';
const env = { GITHUB_ACTIONS: 'true', CLOUDFLARE_API_TOKEN: 'synthetic-token', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), DASHBOARD_SNAPSHOT_DIR: '/synthetic/private', DASHBOARD_AUTHY_CLIENT_ID: '99999999-8888-4777-8666-555555555555', GITHUB_SHA: 'b'.repeat(40), APP_VERSION: '1.0.0', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1' };

async function fixture(change = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'release-test-'));
  const calls = []; let deployed = false;
  const deps = {
    authorize: async () => { calls.push('authorize'); return { pullRequest: 12, sha: env.GITHUB_SHA }; },
    readDeployments: async () => [{ id: deployed ? 'new-deployment' : 'deployment', versions: [{ version_id: deployed ? next : previous, percentage: 100 }] }],
    run: async args => {
      calls.push(args[1]);
      if (args[1] === 'upload') return [{ type: 'version-upload', worker_name: 'mrsoftware', version_id: next }];
      deployed = true;
      return [{ type: 'version-deploy', worker_name: 'mrsoftware', deployment_id: 'new-deployment' }];
    },
    smoke: async () => [{ url: 'https://mrsoftware.dk/', status: 200 }],
    warmHeroCache: async () => [{ cacheStatus: 'HIT', colo: 'CPH' }],
    readiness: async () => [{ url: 'https://demos.mrsoftware.dk/api/catalog', status: 200 }],
    waitForVersion: async () => ({ resources: { bindings: [{ name: 'CMS_PUBLIC_ENABLED', type: 'plain_text', text: 'false' }] } }),
    sleep: async () => {},
    receiptPath: join(dir, 'receipt.json'), ...change,
  };
  return { deps, calls, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

test('records rollback evidence before deploying only the uploaded immutable version', async () => {
  const f = await fixture();
  try {
    const receipt = await deployProduction(env, f.deps);
    assert.equal(receipt.repository, 'TBD-APS/mrsoftware.dk');
    assert.equal(receipt.runUrl, 'https://github.com/TBD-APS/mrsoftware.dk/actions/runs/123');
    assert.equal(receipt.versionId, next);
    assert.equal(receipt.appVersion, '1.0.0');
    assert.equal(receipt.previousVersions[0].version_id, previous);
    assert.equal(receipt.state, 'verified');
    assert.deepEqual(receipt.heroCache, [{ cacheStatus: 'HIT', colo: 'CPH' }]);
    assert.deepEqual(f.calls, ['authorize', 'upload', 'authorize', 'deploy']);
    assert.ok(!(await readFile(f.deps.receiptPath, 'utf8')).includes('synthetic-token'));
  } finally { await f.cleanup(); }
});
test('a cache warmup without a verified hit leaves deployed but unverified evidence', async () => {
  const f = await fixture({ warmHeroCache: async () => { throw Error('Cloudflare did not report a HIT'); } });
  try {
    await assert.rejects(deployProduction(env, f.deps), /Cloudflare did not report a HIT/);
    const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(receipt.deploymentId, 'new-deployment');
    assert.equal(receipt.state, 'uncertain');
    assert.equal(f.calls.filter(call => call === 'deploy').length, 1);
  } finally { await f.cleanup(); }
});
test('missing credentials or private input prevents any upload', async () => {
  for (const key of ['GITHUB_ACTIONS', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'DASHBOARD_SNAPSHOT_DIR', 'DASHBOARD_AUTHY_CLIENT_ID', 'APP_VERSION', 'GITHUB_SHA']) {
    const f = await fixture();
    try { await assert.rejects(deployProduction({ ...env, [key]: '' }, f.deps)); assert.deepEqual(f.calls, []); }
    finally { await f.cleanup(); }
  }
  // The dashboard's Authy client ID is a GUID; anything else stops the release.
  for (const value of ['not-a-guid', '00000000-0000-0000-0000-000000000000', 'd89bb4bde2a99f21b1e4925cdc1921dcbf840c0a0f6d87acf7b3e97125b902d2']) {
    const f = await fixture();
    try { await assert.rejects(deployProduction({ ...env, DASHBOARD_AUTHY_CLIENT_ID: value }, f.deps), /DASHBOARD_AUTHY_CLIENT_ID/); assert.deepEqual(f.calls, []); }
    finally { await f.cleanup(); }
  }
});

test('passes the website observability settings to Wrangler and verifies the uploaded release identity', async () => {
  let uploaded, expected;
  const f = await fixture({
    run: async args => {
      const config = JSON.parse(await readFile(args[args.indexOf('--config') + 1], 'utf8'));
      assert.equal(config.name, 'mrsoftware');
      assert.deepEqual(config.observability, {
        enabled: true,
        logs: { enabled: true, head_sampling_rate: 1, invocation_logs: false },
        traces: { enabled: true, head_sampling_rate: 0.01 },
      });
      if (args[1] === 'upload') { uploaded = args; return [{ type: 'version-upload', worker_name: 'mrsoftware', version_id: next }]; }
      return [{ type: 'version-deploy', worker_name: 'mrsoftware', deployment_id: 'new-deployment' }];
    },
    readDeployments: async () => [{ id: uploaded ? 'new-deployment' : 'deployment', versions: [{ version_id: uploaded ? next : previous, percentage: 100 }] }],
    smoke: async identity => { expected = identity; return []; },
  });
  try {
    await deployProduction(env, f.deps);
    assert.ok(uploaded.includes('--keep-vars'));
    assert.ok(uploaded.includes('APP_VERSION:1.0.0'));
    assert.ok(uploaded.includes(`APP_REVISION:${env.GITHUB_SHA}`));
    assert.deepEqual(expected, { version: '1.0.0', revision: env.GITHUB_SHA });
  } finally { await f.cleanup(); }
});

test('a wrong live app identity leaves an uncertain receipt and never reports verified', async () => {
  const f = await fixture({ smoke: async () => { throw Error('Wrong live app version'); } });
  try {
    await assert.rejects(deployProduction(env, f.deps), /Wrong live app version/);
    const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(receipt.state, 'uncertain');
    assert.equal(receipt.appVersion, '1.0.0');
  } finally { await f.cleanup(); }
});

test('production smoke requires the public JSON to match both app version and full commit', async () => {
  const expected = { version: '1.0.0', revision: env.GITHUB_SHA };
  const request = identity => async (url, options) => {
    assert.equal(options.redirect, 'manual');
    if (url.endsWith('/api/version')) return identity instanceof Response ? identity : Response.json(identity);
    if (url === 'https://mrsoftware.dk/') return new Response('MR Software');
    if (url.includes('www.')) return new Response(null, { status: 301, headers: { location: 'https://mrsoftware.dk/' } });
    return new Response(null, { status: url.includes('dashboard.') ? 401 : 404 });
  };
  assert.equal((await productionSmoke(request(expected), expected)).at(-1).url, 'https://mrsoftware.dk/api/version');
  const oldRevision = '3'.repeat(40);
  let staleReads = 0;
  const lagging = async (url, options) => {
    if (url.endsWith('/api/version') && staleReads++ === 0) return Response.json({ version: '0.9.9', revision: oldRevision });
    return request(expected)(url, options);
  };
  const waits = [];
  await productionSmoke(lagging, expected, { previousRevision: oldRevision, pause: async ms => waits.push(ms) });
  assert.deepEqual(waits, [1000]);
  for (const identity of [
    { ...expected, version: '1.0.1' }, { ...expected, revision: 'c'.repeat(40) },
    { version: '1.0.0' }, null,
    new Response(null, { status: 302, headers: { location: 'https://login.invalid/' } }),
    new Response(JSON.stringify(expected), { headers: { 'Content-Type': 'text/html' } }),
    new Response('not json', { headers: { 'Content-Type': 'application/json' } }),
  ]) await assert.rejects(productionSmoke(request(identity), expected));
});
test('a stale provider list is re-read after deployment without another routing write', async () => {
  let reads = 0;
  const f = await fixture({ readDeployments: async () => [{ id: ++reads < 4 ? 'deployment' : 'new-deployment', versions: [{ version_id: reads < 4 ? previous : next, percentage: 100 }] }] });
  try {
    const receipt = await deployProduction(env, f.deps);
    assert.equal(receipt.state, 'verified');
    assert.equal(reads, 4);
    assert.equal(f.calls.filter(call => call === 'upload').length, 1);
    assert.equal(f.calls.filter(call => call === 'deploy').length, 1);
  } finally { await f.cleanup(); }
});
test('authorization failure prevents any Cloudflare write', async () => {
  const f = await fixture({ authorize: async () => { throw Error('Wrong merger'); } });
  try { await assert.rejects(deployProduction(env, f.deps)); assert.deepEqual(f.calls, []); }
  finally { await f.cleanup(); }
});
test('an uncertain upload is not retried or followed by deploy', async () => {
  let writes = 0;
  const f = await fixture({ run: async () => { writes++; throw Error('Timeout'); } });
  try {
    await assert.rejects(deployProduction(env, f.deps)); assert.equal(writes, 1);
    const r = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(r.state, 'uncertain'); assert.equal(r.previousVersions[0].version_id, previous);
  } finally { await f.cleanup(); }
});
function hiddenVersion() {
  const error = Error('Wrangler did not confirm completion; inspect the provider before retrying');
  error.detail = 'The requested Worker version could not be found, please check the ID being passed and try again. [code: 100146]';
  return error;
}

test('a version Cloudflare cannot see yet is deployed again without a second upload', async () => {
  let uploads = 0;
  let deploys = 0;
  const waits = [];
  let reads = 0;
  const f = await fixture({
    run: async args => {
      if (args[1] === 'upload') {
        uploads++;
        return [{ type: 'version-upload', worker_name: 'mrsoftware', version_id: next }];
      }
      assert.equal(args[2], `${next}@100%`);
      if (++deploys === 1) throw hiddenVersion();
      return [{ type: 'version-deploy', worker_name: 'mrsoftware', deployment_id: 'new-deployment' }];
    },
    readDeployments: async () => {
      const ready = ++reads > 1;
      return [{ id: ready ? 'new-deployment' : 'deployment', versions: [{ version_id: ready ? next : previous, percentage: 100 }] }];
    },
    sleep: async ms => { waits.push(ms); },
  });
  try {
    const receipt = await deployProduction(env, f.deps);
    assert.equal(receipt.state, 'verified');
    assert.equal(receipt.deployAttempts, 2);
    assert.equal(uploads, 1);
    assert.equal(deploys, 2);
    assert.deepEqual(waits, [DEPLOY_VISIBILITY_WAIT_MS]);
  } finally { await f.cleanup(); }
});

test('a deploy that may have moved traffic is not retried', async () => {
  let deploys = 0;
  let waits = 0;
  const f = await fixture({
    run: async args => {
      if (args[1] === 'upload') return [{ type: 'version-upload', worker_name: 'mrsoftware', version_id: next }];
      deploys++;
      const error = Error('Wrangler did not confirm completion; inspect the provider before retrying');
      error.detail = 'fetch failed';
      throw error;
    },
    sleep: async () => { waits++; },
  });
  try {
    await assert.rejects(deployProduction(env, f.deps), /No automatic retry or rollback/);
    assert.equal(deploys, 1);
    assert.equal(waits, 0);
    const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(receipt.state, 'uncertain');
    assert.equal(receipt.versionId, next);
    assert.equal(receipt.deployAttempts, 1);
    assert.equal(receipt.previousVersions[0].version_id, previous);
  } finally { await f.cleanup(); }
});

test('a version that stays invisible is not rolled back', async () => {
  let deploys = 0;
  const waits = [];
  const f = await fixture({
    run: async args => {
      if (args[1] === 'upload') return [{ type: 'version-upload', worker_name: 'mrsoftware', version_id: next }];
      deploys++;
      throw hiddenVersion();
    },
    sleep: async ms => { waits.push(ms); },
  });
  try {
    await assert.rejects(deployProduction(env, f.deps), /No rollback was performed/);
    assert.equal(deploys, DEPLOY_VISIBILITY_ATTEMPTS);
    assert.equal(waits.length, DEPLOY_VISIBILITY_ATTEMPTS - 1);
    const receipt = JSON.parse(await readFile(f.deps.receiptPath, 'utf8'));
    assert.equal(receipt.state, 'uncertain');
    assert.equal(receipt.versionId, next);
    assert.equal(receipt.deploymentId, undefined);
    assert.equal(receipt.previousVersions[0].version_id, previous);
  } finally { await f.cleanup(); }
});

test('wrong-worker upload output and stale authorization after upload cannot deploy', async () => {
  for (const wrongOutput of [true, false]) {
    let authorizations = 0; let writes = 0;
    const f = await fixture({
      authorize: async () => { if (++authorizations === 2) throw Error('Main moved'); return { sha: env.GITHUB_SHA }; },
      run: async () => { writes++; return [{ type: 'version-upload', worker_name: wrongOutput ? 'wrong' : 'mrsoftware', version_id: next }]; },
    });
    try { await assert.rejects(deployProduction(env, f.deps)); assert.equal(writes, 1); }
    finally { await f.cleanup(); }
  }
});
test('a failed live-version check never triggers an automatic rollback', async () => {
  const f = await fixture({ readDeployments: async () => [{ id: 'unchanged', versions: [{ version_id: previous, percentage: 100 }] }] });
  try { await assert.rejects(deployProduction(env, f.deps)); assert.equal(f.calls.filter(x => x === 'deploy').length, 1); }
  finally { await f.cleanup(); }
});

test('smoke rejects exposed private data and an off-origin company redirect', async () => {
  for (const mode of ['private', 'redirect']) {
    await assert.rejects(productionSmoke(async url => {
      if (url === 'https://mrsoftware.dk/') return new Response('MR Software');
      if (url.includes('www.')) return new Response(null, { status: 301, headers: { location: mode === 'redirect' ? 'https://someone.invalid/' : 'https://mrsoftware.dk/' } });
      return new Response(null, { status: mode === 'private' ? 200 : 404 });
    }));
  }
});
