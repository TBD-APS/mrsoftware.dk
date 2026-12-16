import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { verifyCommercialRun } from '../tools/release/commercial-adapter.mjs';

const repository = 'TBD-APS/mrsoftware.dk';
const workflow = '.github/workflows/release-commercial-shared.yml';
const sha = 'a'.repeat(40);
const actor = { id: 31623093 };
const env = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repository, GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'push', GITHUB_WORKFLOW_REF: `${repository}/${workflow}@refs/heads/main`, GITHUB_RUN_ATTEMPT: '1',
  GITHUB_ACTOR_ID: '31623093', GITHUB_RUN_ID: '42', GITHUB_SHA: sha };
const run = { id: 42, run_attempt: 1, path: workflow, event: 'push', head_branch: 'main', head_sha: sha,
  head_repository: { full_name: repository }, actor, triggering_actor: actor };

test('commercial delivery admits only the exact owner main push and canonical workflow run', () => {
  assert.doesNotThrow(() => verifyCommercialRun(env, run));
  for (const change of [{ run_attempt: 2 }, { actor: { id: 1 } }, { triggering_actor: { id: 1 } },
    { path: '.github/workflows/other.yml' }, { head_sha: 'b'.repeat(40) }, { head_branch: 'other' },
    { head_repository: { full_name: 'other/mrsoftware.dk' } }, { event: 'workflow_dispatch' }, { id: 43 }]) {
    assert.throws(() => verifyCommercialRun(env, { ...run, ...change }));
  }
  for (const change of [{ GITHUB_WORKFLOW_REF: `${repository}/${workflow}@refs/heads/other` },
    { GITHUB_RUN_ATTEMPT: '2' }, { GITHUB_ACTOR_ID: '1' }, { GITHUB_ACTIONS: 'false' }]) {
    assert.throws(() => verifyCommercialRun({ ...env, ...change }, run));
  }
});

test('the shared release uses exact main CI and preserves the disabled cutover and existing safety modes', async () => {
  const profile = JSON.parse(await readFile(new URL('../commercial.delivery.json', import.meta.url), 'utf8'));
  assert.deepEqual(profile.ci, { workflow: 'tests.yml', events: ['push'], requiredJobs: ['test'] });
  assert.deepEqual(profile.environments.production, { githubEnvironment: 'mrsoftware-commercial-production', migration: 'none', recovery: 'manual' });
  const source = await readFile(new URL(`../${workflow}`, import.meta.url), 'utf8');
  assert.match(source, /vars\.COMMERCIAL_SHARED_RELEASE_ENABLED == 'true'/);
  assert.match(source, /cancel-in-progress: false/);
  assert.match(source, /commercial-backoffice-cloudflare-release-token/);
  assert.doesNotMatch(source, /workflow_dispatch|secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(source, /COMMERCIAL_RELEASE_MODE: update/);
  assert.match(source, /COMMERCIAL_MEDIA_MODE: base-only/);
  assert.match(source, /COMMERCIAL_VOICE_MODE: preserve/);
  const readiness = source.split('  website-ready:\n')[1].split('  release:\n')[0];
  assert.match(readiness, /website-release-proof\.mjs --wait/);
  assert.doesNotMatch(readiness, /id-token:|environment:|secrets\./);
  assert.match(source, /needs: \[prepare, website-ready\]/);
  assert(source.indexOf('website-release-proof.mjs >') < source.indexOf('az login'), 'Website proof must precede broker authentication');
});

// The lines of one job only, so a job without its own key never borrows the next job's value.
export const jobBlock = (source, job) => {
  const lines = source.split('\n');
  const start = lines.indexOf(`  ${job}:`);
  assert(start >= 0, `Missing job ${job}`);
  const end = lines.findIndex((line, index) => index > start && /^ {0,2}\S/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
};

test('the shared release waits as long as the Tests workflow may run on main', async () => {
  const tests = await readFile(new URL('../.github/workflows/tests.yml', import.meta.url), 'utf8');
  const source = await readFile(new URL(`../${workflow}`, import.meta.url), 'utf8');
  const proof = await readFile(new URL('../tools/release/website-release-proof.mjs', import.meta.url), 'utf8');
  const minutes = (text, job) => {
    const match = jobBlock(text, job).match(/^ {4}timeout-minutes: (\d+)$/m);
    assert(match, `${job} must set its own timeout-minutes`);
    return Number(match[1]);
  };
  const testSeconds = minutes(tests, 'test') * 60;
  const waitSeconds = Number(jobBlock(source, 'prepare').match(/deadline=\$\(\(SECONDS \+ (\d+)\)\)/)[1]);
  const prepareSeconds = minutes(source, 'prepare') * 60;
  assert(waitSeconds >= testSeconds + 10 * 60, 'The release must outwait the tests and ten minutes in the queue');
  assert(prepareSeconds >= waitSeconds + 20 * 60, 'The prepare job needs twenty minutes to build, admit and upload around the wait');
  const proofSeconds = Number(proof.match(/waitMs: args\.length \? (\d+) : 0/)[1]) / 1000;
  assert(minutes(source, 'website-ready') * 60 >= proofSeconds + 2 * 60, 'website-ready must outlast its own --wait deadline and setup');
});

test('the job block helper ignores a later job\'s keys', () => {
  const sample = 'jobs:\n  first:\n    runs-on: x\n  second:\n    timeout-minutes: 9\n';
  assert.doesNotMatch(jobBlock(sample, 'first'), /timeout-minutes/);
  assert.match(jobBlock(sample, 'second'), /timeout-minutes: 9/);
});

test('the shared release runs no job until it is enabled, and a rehearsal never reaches production', async () => {
  const source = await readFile(new URL(`../${workflow}`, import.meta.url), 'utf8');
  const condition = job => {
    const match = jobBlock(source, job).match(/^ {4}if: (.+)$/m);
    assert(match, `${job} must have its own if:`);
    return match[1];
  };
  const enabled = "vars.COMMERCIAL_SHARED_RELEASE_ENABLED == 'true'";
  const rehearsal = "vars.COMMERCIAL_SHARED_RELEASE_REHEARSAL == 'true'";
  assert(condition('prepare').endsWith(` && (${enabled} || ${rehearsal})`));
  for (const job of ['website-ready', 'release']) {
    assert(condition(job).startsWith('false && '), `${job} cannot reach the incumbent Worker`);
    assert(condition(job).endsWith(` && ${enabled}`));
    // No rehearsal signal under any name or case, and no job output that could carry one.
    assert.doesNotMatch(condition(job), /rehearsal|needs\.|inputs\.|env\./i);
  }
});
