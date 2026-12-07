import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deployCommercial } from '../tools/deploy-commercial.mjs';
import { authorizeCommercialPromotion } from '../tools/release/commercial-adapter.mjs';
import { verifyWebsiteRelease } from '../tools/release/website-release-proof.mjs';

const sha = 'a'.repeat(40);
const previous = 'b'.repeat(40);
const repository = 'TBD-APS/mrsoftware.dk';
const versionId = '47912254-8248-4863-8e7d-caecc570386e';
const deploymentId = '3240c188-0fbe-40b7-867c-74ecf9d34c25';
const run = { id: 42, workflow_id: 397954602, path: '.github/workflows/deploy.yml', run_attempt: 1,
  head_branch: 'main', event: 'push', head_sha: sha, head_repository: { id: 1367464772, full_name: repository },
  status: 'completed', conclusion: 'success' };
const job = { name: 'deploy', head_sha: sha, run_id: 42, run_attempt: 1, status: 'completed', conclusion: 'success',
  steps: [{ name: 'Upload and deploy the exact version, then verify production', status: 'completed', conclusion: 'success' }] };
const artifact = { id: 19, name: 'mrsoftware-release-receipt-42-1', expired: false, size_in_bytes: 700, digest: `sha256:${'a'.repeat(64)}`,
  workflow_run: { id: 42, head_sha: sha, head_branch: 'main', repository_id: 1367464772, head_repository_id: 1367464772 } };
const receipt = { repository, sha, state: 'verified', appVersion: '1.20.0', runUrl: `https://github.com/${repository}/actions/runs/42`, attempt: '1',
  versionId, deploymentId, smoke: [
    { url: 'https://mrsoftware.dk/', status: 200 }, { url: 'https://www.mrsoftware.dk/', status: 301 },
    { url: 'https://mrsoftware.dk/_development/data.js', status: 404 }, { url: 'https://dashboard.mrsoftware.dk/_development/data.js', status: 302 },
    { url: 'https://mrsoftware.dk/api/version', status: 200 },
  ] };

function fixture(overrides = {}) {
  const runs = overrides.runs ?? [run];
  const jobs = overrides.jobs ?? [job];
  const artifacts = overrides.artifacts ?? [artifact];
  const routes = new Map([
    [`repos/${repository}/git/ref/heads/main`, { object: { sha: overrides.main ?? sha } }],
    [`repos/${repository}/actions/workflows/397954602/runs?branch=main&head_sha=${sha}&per_page=100`, { total_count: runs.length, workflow_runs: runs }],
    [`repos/${repository}/actions/runs/42/attempts/1/jobs?per_page=100`, { total_count: jobs.length, jobs }],
    [`repos/${repository}/actions/runs/42/artifacts?per_page=100`, { total_count: artifacts.length, artifacts }],
  ]);
  return {
    get: async path => { assert(routes.has(path), `Unexpected GitHub path ${path}`); return routes.get(path); },
    load: async item => { assert.equal(item.id, artifact.id); return overrides.receipt ?? receipt; },
    live: async () => ({ revision: overrides.live ?? sha, version: '1.20.0' }),
  };
}

test('accepts the canonical successful website workflow, receipt and serving revision', async () => {
  assert.deepEqual(await verifyWebsiteRelease(sha, fixture()), {
    sha, appVersion: '1.20.0', runId: 42, attempt: 1, artifactId: 19, versionId,
  });
});

test('waits for the same-SHA website release while it is in progress', async () => {
  const proof = fixture();
  let polls = 0;
  let waits = 0;
  const accepted = await verifyWebsiteRelease(sha, { ...proof, waitMs: 1000, sleep: async () => { waits++; },
    get: async path => path.includes('/actions/workflows/') && ++polls === 1
      ? { total_count: 1, workflow_runs: [{ ...run, status: 'in_progress', conclusion: null }] }
      : proof.get(path),
  });
  assert.equal(accepted.runId, run.id);
  assert.equal(waits, 1);
});

const env = { GITHUB_ACTIONS: 'true', CLOUDFLARE_API_TOKEN: 'test', GITHUB_SHA: sha, GITHUB_RUN_ID: '43' };
async function promotion(t, verifyWebsite) {
  const dir = await mkdtemp(join(tmpdir(), 'commercial-admission-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const mutations = [];
  const deps = {
    authorize: authorizeCommercialPromotion(env, { admit: async () => ({ pullRequest: 243 }), verifyWebsite }),
    preflight: async () => ({ config: { name: 'mrsoftware-commercial', main: 'commercial/worker.mjs', assets: { directory: '.commercial-dist' }, d1_databases: [] },
      initial: false, previous: { id: 'old', versions: [{ version_id: deploymentId, percentage: 100 }] } }),
    run: async () => { mutations.push('upload'); return [{ type: 'version-upload', worker_name: 'mrsoftware-commercial', version_id: versionId }]; },
    deployVersion: async () => { mutations.push('promote'); return { id: 'new' }; },
    readDeployments: async () => [{ id: 'new', versions: [{ version_id: versionId, percentage: 100 }] }],
    waitForVersion: async () => ({}), smoke: async () => [],
    receiptPath: join(dir, 'release.json'), configPath: join(dir, 'config.json'),
  };
  return { mutations, deploy: () => deployCommercial(env, deps) };
}

test('older, missing or failed public evidence stops before any Cloudflare mutation', async t => {
  for (const [overrides, reason] of [
    [{ main: previous }, /no longer current main/],
    [{ runs: [] }, /missing or pending/],
    [{ runs: [{ ...run, head_sha: previous }] }, /workflow identity does not match/],
    [{ runs: [run, { ...run, id: 45, conclusion: 'failure' }] }, /release failed/],
    [{ jobs: [{ ...job, run_attempt: 2 }] }, /deploy job did not pass/],
    [{ jobs: [{ ...job, steps: [] }] }, /smoke step did not pass/],
    [{ artifacts: [] }, /receipt is missing/],
    [{ artifacts: [{ ...artifact, workflow_run: { ...artifact.workflow_run, head_sha: previous } }] }, /artifact identity does not match/],
    [{ receipt: { ...receipt, sha: previous } }, /receipt is stale or unverified/],
    [{ receipt: { ...receipt, state: 'uncertain' } }, /receipt is stale or unverified/],
    [{ receipt: { ...receipt, smoke: receipt.smoke.slice(0, -1) } }, /smoke did not pass/],
    [{ live: previous }, /no longer serving/],
  ]) {
    const pending = await promotion(t, revision => verifyWebsiteRelease(revision, fixture(overrides)));
    await assert.rejects(pending.deploy(), reason);
    assert.deepEqual(pending.mutations, []);
  }
});

test('verified website evidence permits promotion and a rollback before promotion stops it', async t => {
  const admitted = await promotion(t, revision => verifyWebsiteRelease(revision, fixture()));
  assert.equal((await admitted.deploy()).state, 'verified');
  assert.deepEqual(admitted.mutations, ['upload', 'promote']);

  let verification = 0;
  const rolledBack = await promotion(t, revision => verifyWebsiteRelease(revision, fixture(++verification === 1 ? {} : { live: previous })));
  await assert.rejects(rolledBack.deploy(), /no longer serving/);
  assert.deepEqual(rolledBack.mutations, ['upload']);
});
