import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import { deployCommercial, wrangler } from '../deploy-commercial.mjs';
import { commercialWorker, readCommercialDeployments, UUID } from '../commercial-release-config.mjs';
import { waitForWorkerVersion } from '../cloudflare-visibility.mjs';
import { commercialReadiness } from '../commercial-readiness.mjs';
import { verifyWebsiteRelease } from './website-release-proof.mjs';

const repository = 'TBD-APS/mrsoftware.dk';
const workflow = '.github/workflows/release-commercial-shared.yml';
const ref = 'refs/heads/main';
const owner = 31623093;
const sha256 = /^[a-f0-9]{64}$/;
const receiptPath = '.evidence/delivery/cloudflare.json';

export function verifyCommercialRun(env, run) {
  assert(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === repository && env.GITHUB_REF === ref);
  assert(env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_WORKFLOW_REF === `${repository}/${workflow}@${ref}`);
  assert(env.GITHUB_RUN_ATTEMPT === '1' && Number(env.GITHUB_ACTOR_ID) === owner);
  assert(String(run.id) === env.GITHUB_RUN_ID && run.run_attempt === 1 && run.path === workflow);
  assert(run.event === 'push' && run.head_branch === 'main' && run.head_sha === env.GITHUB_SHA && run.head_repository?.full_name === repository);
  assert(run.actor?.id === owner && run.triggering_actor?.id === owner);
}

async function authorize(env) {
  assert.match(env.GITHUB_SHA, /^[a-f0-9]{40}$/);
  assert.match(env.GITHUB_RUN_ID, /^[1-9][0-9]{0,15}$/);
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/runs/${env.GITHUB_RUN_ID}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  assert(response.ok);
  verifyCommercialRun(env, await response.json());
  return JSON.parse(execFileSync('dotnet', [env.BONEY_DELIVERY_DLL, 'admit', '--profile', 'commercial.delivery.json',
    '--revision', env.GITHUB_SHA], { encoding: 'utf8', timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'] }));
}

export function authorizeCommercialPromotion(env, { admit = authorize, verifyWebsite = verifyWebsiteRelease } = {}) {
  return async () => {
    const admission = await admit(env);
    await verifyWebsite(env.GITHUB_SHA);
    return admission;
  };
}

async function artifact(env) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(env.COMMERCIAL_ASSETS_ARCHIVE)) hash.update(chunk);
  const digest = hash.digest('hex');
  assert.match(env.COMMERCIAL_ASSETS_SHA256, sha256);
  assert.equal(digest, env.COMMERCIAL_ASSETS_SHA256);
  return { reference: `github-artifact:${repository}/${env.GITHUB_RUN_ID}/${env.COMMERCIAL_ASSETS_ID}/sha256:${digest}`, digest };
}

async function servingVersion(env, versionId) {
  const [active] = await readCommercialDeployments(env);
  assert(active?.versions?.length === 1 && active.versions[0].percentage === 100);
  const serving = active.versions[0].version_id;
  assert.match(serving, UUID);
  if (versionId) assert.equal(serving, versionId);
  return waitForWorkerVersion(env, commercialWorker, serving);
}

async function execute(stage, { context, environment, candidate }, env) {
  assert(context.repository === repository && context.ref === ref && context.event === 'push');
  assert(context.sha === env.GITHUB_SHA && environment === 'production');
  assert.match(env.COMMERCIAL_ASSETS_ID, /^[1-9][0-9]{0,15}$/);
  assert.equal(env.COMMERCIAL_RELEASE_MODE, 'update');
  assert.equal(env.COMMERCIAL_MEDIA_MODE, 'base-only');
  assert.equal(env.COMMERCIAL_VOICE_MODE, 'preserve');
  await authorize(env);
  const input = await artifact(env);
  if (stage === 'prepare') {
    assert.notEqual((await servingVersion(env)).annotations?.['workers/tag'], context.sha, 'This revision is already serving');
    return { revision: context.sha, artifact: input };
  }
  assert.deepEqual(candidate, { revision: context.sha, artifact: input });

  if (stage === 'deploy') {
    await mkdir('.commercial-dist');
    execFileSync('tar', ['-xzf', env.COMMERCIAL_ASSETS_ARCHIVE, '-C', '.commercial-dist', '--no-same-owner', '--no-same-permissions'], { timeout: 60000 });
    await deployCommercial(env, { authorize: authorizeCommercialPromotion(env), run: args => wrangler(args, { quiet: true }), receiptPath, artifactDigest: input.digest });
    return { revision: context.sha, artifactDigest: input.digest };
  }

  assert.equal(stage, 'observe');
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
  assert(receipt.state === 'verified' && receipt.sha === context.sha && receipt.artifactDigest === input.digest && receipt.previousVersions?.length);
  const version = await servingVersion(env, receipt.versionId);
  assert.equal(version.annotations?.['workers/tag'], context.sha);
  assert.equal(version.annotations?.['workers/message'], `GitHub main ${context.sha} assets sha256:${input.digest}`);
  await commercialReadiness(fetch, { assetPropagation: true });
  return { healthy: true, revision: context.sha, artifactDigest: input.digest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stage = process.argv[2];
  try {
    assert(['prepare', 'deploy', 'observe'].includes(stage));
    const args = JSON.parse(await buffer(process.stdin));
    process.stdout.write(`${JSON.stringify(await execute(stage, args, process.env))}\n`);
  } catch {
    console.error('Commercial delivery adapter refused the selected stage. Inspect the retained release evidence.');
    process.exitCode = 1;
  }
}
