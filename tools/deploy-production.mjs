import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { verifyRelease, REPOSITORY } from './release-eligibility.mjs';
import { commercialReadiness } from './commercial-readiness.mjs';
import { waitForWorkerVersion, confirmWorkerDeployment } from './cloudflare-visibility.mjs';
import { configureEditorialRelease, verifyEditorialUpload } from './editorial-release-config.mjs';
import { dashboardSettings } from '../dashboard/sign-in.mjs';
import { warmPublicHeroCache } from './warm-public-hero-cache.mjs';

const WORKER = 'mrsoftware';
const root = fileURLToPath(new URL('../', import.meta.url));
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const VERSION_NOT_VISIBLE = /100146|could not be found/i;
export const DEPLOY_VISIBILITY_ATTEMPTS = 5;
export const DEPLOY_VISIBILITY_WAIT_MS = 2000;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function deployments(env) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${WORKER}/deployments`, {
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` }, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(`Cloudflare deployment read failed (HTTP ${response.status})`);
  const body = await response.json();
  if (!body.success || !Array.isArray(body.result?.deployments)) throw Error('Cloudflare deployment evidence is incomplete');
  return body.result.deployments;
}

async function wrangler(args) {
  const directory = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), 'wrangler-receipt-'));
  const output = join(directory, 'output.jsonl');
  try {
    const child = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], {
      encoding: 'utf8', env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: output, WRANGLER_SEND_METRICS: 'false' }, stdio: ['inherit', 'pipe', 'pipe'],
    });
    if (child.stdout) process.stdout.write(child.stdout);
    if (child.stderr) process.stderr.write(child.stderr);
    if (child.error || child.status !== 0) {
      const error = Error('Wrangler did not confirm completion; inspect the provider before retrying');
      error.detail = `${child.stdout ?? ''}\n${child.stderr ?? ''}`;
      throw error;
    }
    return (await readFile(output, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  } finally { await rm(directory, { recursive: true, force: true }); }
}

export async function productionSmoke(request = fetch, expected, { previousRevision, pause = delay } = {}) {
  const results = [];
  for (const [url, statuses] of [
    ['https://mrsoftware.dk/', [200]],
    ['https://www.mrsoftware.dk/', [301, 302, 307, 308]],
    ['https://mrsoftware.dk/_development/data.js', [404]],
    ['https://dashboard.mrsoftware.dk/_development/data.js', [302, 303, 401, 403]],
  ]) {
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'Cache-Control': 'no-cache' } });
    if (!statuses.includes(response.status)) throw Error(`Production smoke failed for ${url} (HTTP ${response.status})`);
    if (url === 'https://mrsoftware.dk/' && !(await response.text()).includes('MR Software')) throw Error('Company homepage content check failed');
    if (url === 'https://www.mrsoftware.dk/' && new URL(response.headers.get('location'), url).origin !== 'https://mrsoftware.dk') throw Error('The www redirect must retain the company origin');
    results.push({ url, status: response.status });
  }
  if (!expected || !/^[a-f0-9]{40}$/.test(expected.revision ?? '') || !/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(expected.version ?? '')) throw Error('The expected app version and full revision are required');
  const url = 'https://mrsoftware.dk/api/version';
  const delays = [1000, 3000, 10000, 20000];
  for (let attempt = 0; ; attempt++) {
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(3000), headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
    if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) throw Error('The public version endpoint must answer JSON directly');
    const text = await response.text();
    if (Buffer.byteLength(text) > 16384) throw Error('The public version response is too large');
    const identity = JSON.parse(text);
    if (identity?.version === expected.version && identity?.revision === expected.revision) {
      results.push({ url, status: response.status });
      break;
    }
    if (!previousRevision || previousRevision === expected.revision || identity?.revision !== previousRevision || attempt >= delays.length) throw Error('Production does not report the expected app version and commit');
    await pause(delays[attempt]);
  }
  return results;
}

function versionNotVisible(error) {
  return VERSION_NOT_VISIBLE.test(`${error?.detail ?? ''}\n${error?.message ?? ''}`);
}

const dashboardClientRequired = 'DASHBOARD_AUTHY_CLIENT_ID must be the dashboard\'s Authy client ID (a GUID)';

export async function websiteReleaseConfig(env, options) {
  const config = JSON.parse(await readFile(resolve(root, 'wrangler.jsonc'), 'utf8'));
  if (config.name !== WORKER) throw Error('The website release needs its own Worker configuration');
  await configureEditorialRelease(config, env, options);
  // dashboard.mrsoftware.dk signs in through its own Authy client. Without it the
  // dashboard host cannot sign anybody in, so the release stops here.
  const dashboard = dashboardSettings(env);
  if (!dashboard) throw Error(dashboardClientRequired);
  config.vars = { ...config.vars, DASHBOARD_AUTHY_CLIENT_ID: dashboard.clientId };
  config.account_id = env.CLOUDFLARE_ACCOUNT_ID;
  config.main = resolve(root, config.main);
  config.assets.directory = resolve(root, config.assets.directory);
  config.build.cwd = resolve(root, config.build.cwd ?? '.');
  for (const database of config.d1_databases) database.migrations_dir = resolve(root, database.migrations_dir);
  delete config.$schema;
  return config;
}

export async function deployProduction(env = process.env, {
  authorize = verifyRelease, readDeployments = () => deployments(env), run = wrangler,
  waitForVersion = versionId => waitForWorkerVersion(env, WORKER, versionId),
  smoke = (expected, previousRevision) => productionSmoke(fetch, expected, { previousRevision }), readiness = commercialReadiness,
  warmHeroCache = warmPublicHeroCache,
  preflight = websiteReleaseConfig, sleep = delay, receiptPath = '.local/release-receipt.json',
} = {}) {
  if (env.GITHUB_ACTIONS !== 'true' || !env.CLOUDFLARE_API_TOKEN?.trim() || !/^[a-f0-9]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID ?? '') || !env.DASHBOARD_SNAPSHOT_DIR) {
    throw Error('Production requires the release Action, environment credentials and an approved private snapshot');
  }
  if (!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(env.APP_VERSION ?? '') || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '')) throw Error('Production requires an x.y.z app version and full release SHA');
  if (!dashboardSettings(env)) throw Error(dashboardClientRequired);
  const eligibility = await authorize();
  await readiness();
  const config = await preflight(env);
  const previous = (await readDeployments())[0];
  if (!previous?.id || !previous.versions?.length || !previous.versions.every(v => UUID.test(v.version_id) && Number.isFinite(v.percentage))) throw Error('A concrete rollback version is required before upload');
  const receipt = { repository: REPOSITORY, sha: env.GITHUB_SHA, appVersion: env.APP_VERSION, pullRequest: eligibility.pullRequest,
    runUrl: `https://github.com/${REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`, attempt: env.GITHUB_RUN_ATTEMPT,
    previousDeploymentId: previous.id, previousVersions: previous.versions, state: 'prepared' };
  await mkdir(dirname(receiptPath), { recursive: true });
  const save = () => writeFile(receiptPath, JSON.stringify(receipt, null, 2), { mode: 0o600 });
  await save();
  const configDirectory = await mkdtemp(join(env.RUNNER_TEMP || tmpdir(), 'website-release-config-'));
  const configPath = join(configDirectory, 'wrangler.json');
  try {
    await writeFile(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    receipt.state = 'uploading'; await save();
    const uploaded = await run(['versions', 'upload', '--config', configPath, '--experimental-provision=false', '--keep-vars', '--var', `APP_VERSION:${env.APP_VERSION}`, '--var', `APP_REVISION:${env.GITHUB_SHA}`, '--tag', env.GITHUB_SHA, '--message', `GitHub main ${env.GITHUB_SHA} v${env.APP_VERSION}`]);
    const uploads = uploaded.filter(x => x.type === 'version-upload' && x.worker_name === WORKER && UUID.test(x.version_id));
    if (uploads.length !== 1) throw Error('Wrangler did not identify one uploaded mrsoftware version');
    receipt.versionId = uploads[0].version_id; receipt.state = 'uploaded'; await save();
    verifyEditorialUpload(config, await waitForVersion(receipt.versionId));
    await authorize();
    receipt.state = 'deploying'; await save();
    const deployArgs = ['versions', 'deploy', `${receipt.versionId}@100%`, '--config', configPath, '--yes', '--message', `GitHub main ${env.GITHUB_SHA}`];
    let deployed;
    for (let attempt = 1; attempt <= DEPLOY_VISIBILITY_ATTEMPTS; attempt++) {
      receipt.deployAttempts = attempt; await save();
      try {
        deployed = await run(deployArgs);
        break;
      } catch (error) {
        if (attempt === DEPLOY_VISIBILITY_ATTEMPTS || !versionNotVisible(error)) throw error;
        await sleep(DEPLOY_VISIBILITY_WAIT_MS);
      }
    }
    const confirmation = deployed.filter(x => x.type === 'version-deploy' && x.worker_name === WORKER && x.deployment_id);
    if (confirmation.length !== 1) throw Error('Wrangler did not confirm the deployment');
    receipt.deploymentId = confirmation[0].deployment_id; await save();
    await confirmWorkerDeployment({ read: readDeployments, previousId: previous.id, deploymentId: receipt.deploymentId, versionId: receipt.versionId, pause: sleep });
    const previousRevision = /^GitHub main ([a-f0-9]{40})$/.exec(previous.annotations?.['workers/message'] ?? '')?.[1];
    receipt.smoke = await smoke({ version: env.APP_VERSION, revision: env.GITHUB_SHA }, previousRevision);
    receipt.heroCache = await warmHeroCache();
    receipt.state = 'verified'; await save();
    return receipt;
  } catch (error) {
    receipt.state = 'uncertain'; await save();
    const waited = (receipt.deployAttempts ?? 0) > 1;
    const note = waited
      ? `${error.message}. Stopped after ${receipt.deployAttempts} attempts on the same uploaded version. No rollback was performed; inspect the receipt and provider state first`
      : `${error.message}. No automatic retry or rollback was performed; inspect the receipt and provider state first`;
    throw Error(note);
  } finally {
    await rm(configDirectory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  deployProduction().then(r => console.log(`Verified release ${r.sha}, version ${r.versionId}`)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
