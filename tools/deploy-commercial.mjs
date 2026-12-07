import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { verifyRelease, REPOSITORY } from './release-eligibility.mjs';
import { commercialPreflight, commercialWorker, commercialAccount, readCommercialDeployments, salesVoiceLedgerWorker, UUID } from './commercial-release-config.mjs';
import { commercialReadiness } from './commercial-readiness.mjs';
import { waitForWorkerVersion, confirmWorkerDeployment, visibilityPause } from './cloudflare-visibility.mjs';
import { customerReaderSettings } from '../commercial/server/customer-modules.mjs';
import { verifyEditorialUpload } from './editorial-release-config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

// The Action has already verified this uploaded version and rechecked main.
// Send the traffic change once; an unknown outcome must be reconciled by reads.
export async function createCommercialDeployment(env, versionId, { request = fetch, worker = commercialWorker } = {}) {
  const allowed = worker === commercialWorker || worker === salesVoiceLedgerWorker && env.SALES_VOICE_ALLOW_SECOND_SESSION === 'true';
  if (!allowed || env.GITHUB_ACTIONS !== 'true' || env.CLOUDFLARE_ACCOUNT_ID !== commercialAccount || !env.CLOUDFLARE_API_TOKEN?.trim() || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '') || !UUID.test(versionId)) throw Error('Commercial promotion requires the approved Action context and uploaded version');
  const response = await request(`https://api.cloudflare.com/client/v4/accounts/${commercialAccount}/workers/scripts/${worker}/deployments`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ strategy: 'percentage', versions: [{ version_id: versionId, percentage: 100 }], annotations: { 'workers/message': `GitHub main ${env.GITHUB_SHA}` } }),
  });
  const body = await response.json();
  const deployed = body.result;
  if (!response.ok || body.success !== true || !UUID.test(deployed?.id)) throw Error(`Cloudflare did not acknowledge a commercial deployment UUID (HTTP ${response.status})`);
  // The POST acknowledges the write. The independent provider GET below must
  // confirm this deployment ID, exact version and 100% traffic before success.
  return { id: deployed.id };
}

export async function wrangler(args, { quiet = false } = {}) {
  const directory = await mkdtemp(path.join(process.env.RUNNER_TEMP || tmpdir(), 'commercial-wrangler-'));
  const output = path.join(directory, 'output.jsonl');
  try {
    const env = { ...process.env, WRANGLER_OUTPUT_FILE_PATH: output, WRANGLER_SEND_METRICS: 'false' };
    delete env.NO_COLOR; delete env.FORCE_COLOR;
    const child = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { env, stdio: quiet ? 'pipe' : 'inherit' });
    if (child.error || child.status !== 0) throw Error('Wrangler did not confirm completion');
    return (await readFile(output, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  } finally { await rm(directory, { recursive: true, force: true }); }
}

export async function deployCommercial(env = process.env, {
  authorize = verifyRelease, preflight = commercialPreflight, readDeployments = () => readCommercialDeployments(env), run = wrangler,
  deployVersion = versionId => createCommercialDeployment(env, versionId),
  waitForVersion = versionId => waitForWorkerVersion(env, commercialWorker, versionId), sleep = visibilityPause,
  smoke = () => commercialReadiness(fetch, { assetPropagation: true }), receiptPath = '.local/commercial-release-receipt.json', configPath = '.local/wrangler-commercial-release.json',
  artifactDigest,
} = {}) {
  if (env.GITHUB_ACTIONS !== 'true' || !env.CLOUDFLARE_API_TOKEN?.trim() || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '')) throw Error('Commercial production requires the approved release Action and credentials');
  if (artifactDigest !== undefined && !/^[a-f0-9]{64}$/.test(artifactDigest)) throw Error('The commercial asset digest is invalid');
  const releaseMessage = `GitHub main ${env.GITHUB_SHA}${artifactDigest ? ` assets sha256:${artifactDigest}` : ''}`;
  const eligibility = await authorize();
  const prepared = await preflight(env);
  const config = structuredClone(prepared.config);
  const customerReader = customerReaderSettings(env);
  const mediaSecretsPath = config.r2_buckets?.some(bucket => bucket.binding === 'YOUTUBE_MEDIA') || customerReader ? configPath + '.media-secrets.json' : null;
  config.main = path.resolve(root, config.main);
  config.assets.directory = path.resolve(root, config.assets.directory);
  for (const database of config.d1_databases) database.migrations_dir = path.resolve(root, database.migrations_dir);
  delete config.$schema;
  const receipt = { worker: commercialWorker, repository: REPOSITORY, sha: env.GITHUB_SHA, pullRequest: eligibility.pullRequest,
    runUrl: `https://github.com/${REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`, attempt: env.GITHUB_RUN_ATTEMPT,
    ...(artifactDigest && { artifactDigest }),
    rollback: prepared.initial ? 'unavailable-initial-release' : 'previous-commercial-version', previousDeploymentId: prepared.previous?.id ?? null,
    previousVersions: prepared.previous?.versions ?? null, state: 'prepared' };
  await mkdir(path.dirname(receiptPath), { recursive: true });
  await mkdir(path.dirname(configPath), { recursive: true });
  const save = () => writeFile(receiptPath, JSON.stringify(receipt, null, 2), { mode: 0o600 });
  await save();
  try {
    await writeFile(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    const common = ['--config', configPath, '--experimental-provision=false'];
    if (mediaSecretsPath) {
      const secrets = {};
      if (config.r2_buckets?.some(bucket => bucket.binding === 'YOUTUBE_MEDIA')) {
        const key = env.ELEVEN_CREATIVE_API_KEY?.trim();
        if (!key) throw Error('The protected ElevenLabs Image & Video key is required');
        secrets.ELEVEN_CREATIVE_API_KEY = key;
      }
      if (customerReader) secrets.AUTHY_FEATURE_PRIVATE_JWK = env.AUTHY_FEATURE_PRIVATE_JWK;
      await writeFile(mediaSecretsPath, JSON.stringify(secrets), { mode: 0o600, flag: 'wx' });
      common.push('--secrets-file', mediaSecretsPath);
    }
    if (prepared.initial) {
      await authorize();
      receipt.state = 'deploying'; await save();
      const output = await run(['deploy', ...common, '--tag', env.GITHUB_SHA, '--message', releaseMessage]);
      const releases = output.filter(item => item.type === 'deploy' && item.worker_name === commercialWorker && UUID.test(item.version_id));
      if (releases.length !== 1) throw Error('Wrangler did not confirm one initial commercial version');
      receipt.versionId = releases[0].version_id;
    } else {
      receipt.state = 'uploading'; await save();
      const output = await run(['versions', 'upload', ...common, '--tag', env.GITHUB_SHA, '--message', releaseMessage]);
      const versions = output.filter(item => item.type === 'version-upload' && item.worker_name === commercialWorker && UUID.test(item.version_id));
      if (versions.length !== 1) throw Error('Wrangler did not identify one uploaded commercial version');
      receipt.versionId = versions[0].version_id; receipt.state = 'uploaded'; await save();
      const uploaded = await waitForVersion(receipt.versionId);
      verifyEditorialUpload(config, uploaded);
      if (artifactDigest && uploaded?.annotations?.['workers/message'] !== releaseMessage) throw Error('The uploaded commercial version did not confirm the admitted asset digest');
      await authorize();
      receipt.state = 'deploying'; await save();
      const deployment = await deployVersion(receipt.versionId);
      receipt.deploymentId = deployment.id;
    }
    await save();
    const current = await confirmWorkerDeployment({ read: readDeployments, previousId: prepared.previous?.id ?? null, deploymentId: receipt.deploymentId, versionId: receipt.versionId, pause: sleep });
    receipt.deploymentId = current.id;
    receipt.smoke = await smoke(); receipt.state = 'verified'; await save();
    return receipt;
  } catch (error) {
    receipt.state = 'uncertain'; await save();
    throw Error(`${error.message}. No automatic retry or rollback was performed; inspect the commercial receipt and provider before any further action`);
  } finally { await rm(configPath, { force: true }); if (mediaSecretsPath) await rm(mediaSecretsPath, { force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  deployCommercial().then(receipt => console.log(`Verified commercial release ${receipt.sha}, version ${receipt.versionId}`)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
