import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Replays the real GitHub evidence of native stack #290 (#288 then #289, merged
// by Rasmus as 9e3f6c1 and 4929bcc) through the pinned Boney Delivery snapshot,
// built by the same script as the Shared Backoffice release.
const root = fileURLToPath(new URL('..', import.meta.url));
const profile = JSON.parse(await readFile(new URL('../commercial.delivery.json', import.meta.url), 'utf8'));
// The CI workflow was ux-gate.yml and its job ux-gate when GitHub recorded this. The replay reads them
// under the names in the profile, so it is the released profile that Boney admits or refuses.
const recorded = await readFile(new URL('./fixtures/boney-admission/stack-290.json', import.meta.url), 'utf8');
const fixture = JSON.parse(recorded.replaceAll('workflows/ux-gate.yml', `workflows/${profile.ci.workflow}`)
  .replaceAll('"name": "ux-gate"', `"name": "${profile.ci.requiredJobs[0]}"`));
const repository = 'TBD-APS/mrsoftware.dk';
const base = `/repos/${repository}`;
const top = fixture.release;
const bottom = '9e3f6c15cecd9dac127034089322825a813e00bf';
const context = { repository, ref: 'refs/heads/main', sha: top, event: 'push' };

const sdks = spawnSync('dotnet', ['--list-sdks'], { encoding: 'utf8' });
const skip = sdks.status !== 0 || !/^10\./m.test(sdks.stdout)
  ? process.env.BONEY_DELIVERY_REQUIRED === '1' ? false : 'needs the .NET 10 SDK (the Boney delivery admission workflow runs it in CI)'
  : false;

let temporary;
let dll;
before(async () => {
  if (skip) return;
  temporary = await mkdtemp(path.join(tmpdir(), 'boney-admission-'));
  const githubEnv = path.join(temporary, 'github-env');
  await writeFile(githubEnv, '');
  const build = spawnSync(process.execPath, ['tools/release/build-boney-delivery.mjs'], {
    cwd: root, encoding: 'utf8', timeout: 180000, env: { ...process.env, RUNNER_TEMP: temporary, GITHUB_ENV: githubEnv },
  });
  assert.equal(build.status, 0, `${build.stdout}\n${build.stderr}`);
  dll = (await readFile(githubEnv, 'utf8')).match(/^BONEY_DELIVERY_DLL=(.+)$/m)?.[1];
  assert(dll, 'The build script must export BONEY_DELIVERY_DLL');
});
after(() => temporary && rm(temporary, { recursive: true, force: true }));

// Boney's JSON-lines policy protocol asks for each GitHub path; unknown paths fail as unavailable evidence.
function policy(request, responses) {
  return new Promise((resolve, reject) => {
    const child = spawn('dotnet', [dll, 'policy'], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
    const paths = [];
    let outcome;
    createInterface({ input: child.stdout }).on('line', line => {
      const message = JSON.parse(line);
      if (!('path' in message)) { outcome = message; child.stdin.end(); return; }
      paths.push(message.path);
      const reply = Object.hasOwn(responses, message.path)
        ? { request: message.request, value: responses[message.path] } : { request: message.request, error: true };
      child.stdin.write(`${JSON.stringify(reply)}\n`);
    });
    child.on('error', reject);
    child.on('close', code => outcome ? resolve({ outcome, paths }) : reject(Error(`Boney policy exited with ${code} and no result`)));
    child.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

const authorize = (responses, release = context) => policy({ operation: 'authorize', profile, context: release }, responses);
const evidence = change => { const responses = structuredClone(fixture.responses); change(responses); return responses; };
const pull = (responses, number) => responses[`${base}/pulls/${number}`];
const stack = responses => responses[`${base}/stacks/290`];
const commit = (responses, sha) => responses[`${base}/git/commits/${sha}`];

test('the shared Backoffice release admits the complete stack Rasmus merged', { skip }, async () => {
  const { outcome, paths } = await authorize(fixture.responses);
  assert.deepEqual(outcome, { result: { pullRequest: 289, mergerId: 31623093, stackNumber: 290, stackPullRequests: [288, 289],
    repository, sha: top, ciRunId: 49028755840 } });
  for (const proof of ['/stacks/290', '/pulls/288', `/git/commits/${bottom}`, `/git/commits/${top}`]) {
    assert(paths.includes(base + proof), `Boney must read ${proof}`);
  }
});

test('a direct owner merge to main keeps its admission', { skip }, async () => {
  const { outcome } = await policy({ operation: 'verify-owner-merge', profile, sha: bottom }, fixture.responses);
  assert.deepEqual(outcome, { result: { pullRequest: 288, mergerId: 31623093 } });
});

const refusals = {
  'the lower PR was merged by someone else': r => { pull(r, 288).merged_by.id = 1; },
  'the top PR was merged by someone else': r => { pull(r, 289).merged_by.id = 1; },
  'the lower PR is still open': r => {
    Object.assign(pull(r, 288), { state: 'open', merged: false, merged_at: null });
    stack(r).pull_requests[0].state = 'open';
  },
  'a member targets another repository': r => { pull(r, 288).base.repo = { id: 1, full_name: 'other/mrsoftware.dk' }; },
  'a member head comes from another repository': r => {
    pull(r, 288).head.repo.id = 2;
    stack(r).pull_requests[0].head.repo.id = 2;
  },
  'GitHub records the stack against another branch': r => { stack(r).base.ref = 'release'; },
  'the top PR has no native stack membership': r => { delete pull(r, 289).stack; },
  'the stack lists its members in another order': r => { stack(r).pull_requests.reverse(); },
  'the stack holds a member the PR does not count': r => {
    stack(r).pull_requests.push({ ...structuredClone(stack(r).pull_requests[1]), number: 291 });
  },
  'the top PR does not build on the lower PR branch': r => {
    pull(r, 289).base.ref = 'another-branch';
    stack(r).pull_requests[1].base.ref = 'another-branch';
  },
  'the top PR does not build on the lower PR head': r => {
    pull(r, 289).base.sha = 'f'.repeat(40);
    stack(r).pull_requests[1].base.sha = 'f'.repeat(40);
  },
  'the top merge does not follow the lower merge': r => { commit(r, top).parents = [{ sha: 'c'.repeat(40) }]; },
  'the top landed as a two-parent merge commit': r => { commit(r, top).parents.push({ sha: bottom }); },
  'both PRs claim the same landed commit': r => { pull(r, 288).merge_commit_sha = top; },
};

for (const [name, change] of Object.entries(refusals)) {
  test(`the shared Backoffice release refuses a stack where ${name}`, { skip }, async () => {
    assert.deepEqual((await authorize(evidence(change))).outcome, { error: 'OWNER_MERGE_REQUIRED' });
  });
}

test('the shared Backoffice release keeps refusing missing evidence, stale main, red CI and other repositories', { skip }, async () => {
  const unavailable = evidence(r => { delete r[`${base}/stacks/290`]; });
  assert.deepEqual((await authorize(unavailable)).outcome, { error: 'GITHUB_EVIDENCE_UNAVAILABLE' });
  const stale = evidence(r => { r[`${base}/git/ref/heads/main`].object.sha = 'e'.repeat(40); });
  assert.deepEqual((await authorize(stale)).outcome, { error: 'RELEASE_SOURCE_STALE' });
  const red = evidence(r => { r[`${base}/actions/runs/49028755840/attempts/1/jobs?per_page=100&page=1`].jobs[0].conclusion = 'failure'; });
  assert.deepEqual((await authorize(red)).outcome, { error: 'CI_REQUIRED_JOB_NOT_GREEN' });
  const elsewhere = { ...context, repository: 'other/mrsoftware.dk' };
  assert.deepEqual((await authorize(fixture.responses, elsewhere)).outcome, { error: 'RELEASE_CONTEXT_INVALID' });
});
