import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

const repository = 'TBD-APS/mrsoftware.dk';
const repositoryId = 1367464772;
const workflowId = 397954602;
const workflowPath = '.github/workflows/deploy.yml';
const api = `repos/${repository}`;
const versionUrl = 'https://mrsoftware.dk/api/version';
const maxArchiveBytes = 65536;
const shaPattern = /^[a-f0-9]{40}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const smoke = new Map([
  ['https://mrsoftware.dk/', [200]],
  ['https://www.mrsoftware.dk/', [301, 302, 307, 308]],
  ['https://mrsoftware.dk/_development/data.js', [404]],
  ['https://dashboard.mrsoftware.dk/_development/data.js', [302, 303, 401, 403]],
  [versionUrl, [200]],
]);

function github(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', timeout: 20000, maxBuffer: 4194304 }));
}

function collection(result, key) {
  const items = result?.[key];
  assert(Array.isArray(items) && result.total_count === items.length, 'Public website release evidence is incomplete');
  return items;
}

async function readReceipt(artifact) {
  const zip = execFileSync('gh', ['api', `${api}/actions/artifacts/${artifact.id}/zip`], {
    timeout: 20000, maxBuffer: maxArchiveBytes,
  });
  assert.equal(`sha256:${createHash('sha256').update(zip).digest('hex')}`, artifact.digest, 'Public website receipt digest does not match');
  const directory = await mkdtemp(join(tmpdir(), 'website-receipt-'));
  const archive = join(directory, 'receipt.zip');
  try {
    await writeFile(archive, zip, { flag: 'wx' });
    const options = { encoding: 'utf8', timeout: 5000, maxBuffer: maxArchiveBytes };
    assert.equal(execFileSync('unzip', ['-Z1', archive], options).trim(), 'release-receipt.json', 'Unexpected public website receipt archive');
    return JSON.parse(execFileSync('unzip', ['-p', archive, 'release-receipt.json'], options));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function readLiveVersion() {
  const response = await fetch(versionUrl, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
  assert(response.ok && /^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? ''), 'Public website revision is unavailable');
  return response.json();
}

export async function verifyWebsiteRelease(sha, {
  get = github, load = readReceipt, live = readLiveVersion, waitMs = 0, sleep = pause,
} = {}) {
  assert.match(sha, shaPattern);
  const deadline = Date.now() + waitMs;
  async function checkMain() {
    assert.equal((await get(`${api}/git/ref/heads/main`))?.object?.sha, sha, 'Public website release candidate is no longer current main');
  }

  let run;
  for (;;) {
    await checkMain();
    const runs = collection(await get(`${api}/actions/workflows/${workflowId}/runs?branch=main&head_sha=${sha}&per_page=100`), 'workflow_runs');
    run = runs.filter(item => ['push', 'workflow_dispatch'].includes(item.event)).sort((a, b) => b.id - a.id)[0];
    if (run) {
      assert(run.workflow_id === workflowId && run.path === workflowPath && run.head_branch === 'main' && run.head_sha === sha &&
        run.head_repository?.id === repositoryId && run.head_repository.full_name === repository &&
        Number.isSafeInteger(run.id) && run.id > 0 && Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0,
      'Public website workflow identity does not match');
      if (run.status === 'completed') break;
      assert(['queued', 'in_progress', 'waiting', 'requested', 'pending'].includes(run.status), 'Unexpected public website workflow state');
    }
    const remaining = deadline - Date.now();
    assert(remaining > 0, 'The exact main public website release is missing or pending');
    await sleep(Math.min(20000, remaining));
  }

  assert.equal(run.conclusion, 'success', 'The exact main public website release failed');
  const deploy = collection(await get(`${api}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`), 'jobs')
    .filter(job => job.name === 'deploy');
  assert(deploy.length === 1 && deploy[0].run_id === run.id && deploy[0].run_attempt === run.run_attempt &&
    deploy[0].head_sha === sha && deploy[0].status === 'completed' && deploy[0].conclusion === 'success', 'Public website deploy job did not pass');
  const smokeStep = deploy[0].steps?.filter(step => step.name === 'Upload and deploy the exact version, then verify production');
  assert(smokeStep?.length === 1 && smokeStep[0].status === 'completed' && smokeStep[0].conclusion === 'success', 'Public website smoke step did not pass');

  const name = `mrsoftware-release-receipt-${run.id}-${run.run_attempt}`;
  const artifacts = collection(await get(`${api}/actions/runs/${run.id}/artifacts?per_page=100`), 'artifacts').filter(item => item.name === name);
  assert.equal(artifacts.length, 1, 'The exact public website release receipt is missing or ambiguous');
  const [artifact] = artifacts;
  const source = artifact.workflow_run;
  assert(artifact.expired === false && Number.isSafeInteger(artifact.id) && artifact.id > 0 &&
    Number.isSafeInteger(artifact.size_in_bytes) && artifact.size_in_bytes > 0 && artifact.size_in_bytes <= maxArchiveBytes &&
    /^sha256:[a-f0-9]{64}$/.test(artifact.digest) && source?.id === run.id && source.head_sha === sha && source.head_branch === 'main' &&
    source.repository_id === repositoryId && source.head_repository_id === repositoryId, 'Public website receipt artifact identity does not match');

  const receipt = await load(artifact);
  assert(receipt?.state === 'verified' && receipt.repository === repository && receipt.sha === sha &&
    receipt.runUrl === `https://github.com/${repository}/actions/runs/${run.id}` && receipt.attempt === String(run.run_attempt) &&
    uuidPattern.test(receipt.versionId) && uuidPattern.test(receipt.deploymentId) &&
    /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(receipt.appVersion), 'Public website receipt is stale or unverified');
  assert(Array.isArray(receipt.smoke), 'Public website smoke receipt is missing');
  for (const [url, statuses] of smoke) {
    const results = receipt.smoke.filter(item => item?.url === url);
    assert(results.length === 1 && statuses.includes(results[0].status), `Public website smoke did not pass for ${url}`);
  }
  const version = await live();
  assert(version?.revision === sha && version.version === receipt.appVersion, 'The verified public website revision is no longer serving');
  await checkMain();
  return { sha, appVersion: receipt.appVersion, runId: run.id, attempt: run.run_attempt, artifactId: artifact.id, versionId: receipt.versionId };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    assert(args.length === 0 || args.length === 1 && args[0] === '--wait');
    const evidence = await verifyWebsiteRelease(process.env.GITHUB_SHA, { waitMs: args.length ? 1620000 : 0 });
    console.log(JSON.stringify(evidence));
  } catch (error) {
    console.error(error instanceof assert.AssertionError ? error.message : 'Public website release evidence is unavailable');
    process.exitCode = 1;
  }
}
