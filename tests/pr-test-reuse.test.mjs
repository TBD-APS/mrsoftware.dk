import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { githubApi, inspectMain, testedTreeArtifact } from '../tools/release/pr-test-reuse.mjs';

const repository = 'TBD-APS/mrsoftware.dk';
const commit = 'c'.repeat(40);
const head = 'b'.repeat(40);
const tree = 'e'.repeat(40);
const other = 'f'.repeat(40);
const artifacts = `/repos/${repository}/actions/artifacts?name=mrsoftware-tested-tree-${tree}&per_page=20`;
const runsForHead = `/repos/${repository}/actions/workflows/ux-gate.yml/runs?event=pull_request&head_sha=${head}&per_page=20`;
const jobsPage = (id, page = 1) => `/repos/${repository}/actions/runs/${id}/jobs?filter=latest&per_page=100&page=${page}`;
const workflow = name => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');

// GitHub's answers for a PR whose up-to-date head passed ux-gate.yml, which
// recorded the tested tree, and that tree is now the tree on main.
function fixture() {
  return {
    [`/repos/${repository}/git/commits/${commit}`]: { sha: commit, tree: { sha: tree } },
    [artifacts]: { artifacts: [artifact(9)] },
    [`/repos/${repository}/actions/runs/9`]: run(9, 'success'),
    [`/repos/${repository}/git/commits/${head}`]: { sha: head, tree: { sha: tree } },
    [runsForHead]: { workflow_runs: [run(7, 'failure'), run(9, 'success')] },
    [jobsPage(9)]: { total_count: 1, jobs: [{ name: 'ux-gate', status: 'completed', conclusion: 'success' }] },
  };
}
const artifact = id => ({ name: testedTreeArtifact(tree), expired: false, workflow_run: { id, head_sha: head } });
const run = (id, conclusion) => ({ id, head_sha: head, event: 'pull_request', path: '.github/workflows/ux-gate.yml',
  status: 'completed', conclusion, head_repository: { full_name: repository } });
const inspect = answers => inspectMain({ repository, commit, tree, api: async path => {
  if (!(path in answers)) throw Error(`unexpected ${path}`);
  return structuredClone(answers[path]);
} });

test('a main tree that a green PR test run already tested skips npm test', async () => {
  assert.deepEqual(await inspect(fixture()), { reuse: true, run: 9, reason: 'reused PR test run 9 that tested the same tree' });
});

for (const [name, change] of Object.entries({
  'the checkout differs': a => { a[`/repos/${repository}/git/commits/${commit}`].tree.sha = other; },
  'no recorded tree': a => { a[artifacts].artifacts = []; },
  'an expired record': a => { a[artifacts].artifacts[0].expired = true; },
  'another artifact name': a => { a[artifacts].artifacts[0].name = testedTreeArtifact(other); },
  'a PR head with another tree': a => { a[`/repos/${repository}/git/commits/${head}`].tree.sha = other; },
  'a failed run': a => { a[`/repos/${repository}/actions/runs/9`].conclusion = 'failure'; },
  'a run in progress': a => { Object.assign(a[`/repos/${repository}/actions/runs/9`], { status: 'in_progress', conclusion: null }); },
  'a run still listed as running': a => { a[`/repos/${repository}/actions/runs/9`].status = 'in_progress'; },
  'another workflow': a => { a[`/repos/${repository}/actions/runs/9`].path = '.github/workflows/deploy.yml'; },
  'a push run': a => { a[`/repos/${repository}/actions/runs/9`].event = 'push'; },
  'a fork run': a => { a[`/repos/${repository}/actions/runs/9`].head_repository.full_name = 'someone/mrsoftware.dk'; },
  'a newer failed run': a => { a[runsForHead].workflow_runs.push(run(11, 'failure')); },
  'a newer pending run': a => { a[runsForHead].workflow_runs.push({ ...run(11, null), status: 'queued' }); },
  'a skipped job': a => { a[jobsPage(9)].jobs[0].conclusion = 'skipped'; },
  'a failed job': a => { a[jobsPage(9)].jobs[0].conclusion = 'failure'; },
  'no jobs': a => { a[jobsPage(9)].jobs = []; },
})) test(`npm test runs on main with ${name}`, async () => {
  const answers = fixture();
  change(answers);
  assert.equal((await inspect(answers)).reuse, false);
});

test('a finished job GitHub still lists as in progress counts by its conclusion', async () => {
  const answers = fixture();
  answers[jobsPage(9)].jobs[0].status = 'in_progress';
  assert.equal((await inspect(answers)).reuse, true);
});

test('a later record of the same tree is tried first and an older proven run still counts', async () => {
  const answers = fixture();
  answers[artifacts].artifacts.push(artifact(12));
  answers[`/repos/${repository}/actions/runs/12`] = run(12, 'failure');
  assert.equal((await inspect(answers)).run, 9);
  answers[`/repos/${repository}/actions/runs/12`] = run(12, 'success');
  answers[runsForHead].workflow_runs.push(run(12, 'success'));
  answers[jobsPage(12)] = answers[jobsPage(9)];
  assert.equal((await inspect(answers)).run, 12);
});

test('jobs are read across pages and every page must pass', async () => {
  const answers = fixture();
  answers[jobsPage(9)].total_count = 2;
  answers[jobsPage(9, 2)] = { total_count: 2, jobs: [{ name: 'extra', status: 'completed', conclusion: 'cancelled' }] };
  assert.equal((await inspect(answers)).reuse, false);
  answers[jobsPage(9, 2)].jobs[0].conclusion = 'success';
  assert.equal((await inspect(answers)).reuse, true);
});

test('missing revisions and API errors never skip npm test', async () => {
  assert.equal((await inspectMain({ repository, commit: '', tree, api: async () => ({}) })).reuse, false);
  assert.equal((await inspectMain({ repository: 'bad', commit, tree, api: async () => ({}) })).reuse, false);
  await assert.rejects(inspectMain({ repository, commit, tree, api: githubApi({ token: 't', fetch: async () => ({ ok: false, status: 403 }) }) }), /GitHub API 403/);
});

test('the GitHub client sends the token and the API version without following redirects', async () => {
  let seen;
  const api = githubApi({ token: 'secret', base: 'https://api.example.test', fetch: async (url, options) => {
    seen = { url, options };
    return { ok: true, json: async () => ({ ok: 1 }) };
  } });
  assert.deepEqual(await api('/repos/x/y'), { ok: 1 });
  assert.equal(seen.url, 'https://api.example.test/repos/x/y');
  assert.equal(seen.options.headers.Authorization, 'Bearer secret');
  assert.equal(seen.options.headers['X-GitHub-Api-Version'], '2022-11-28');
  assert.equal(seen.options.redirect, 'error');
});

const reuseStep = /- name: Reuse the green PR test run that tested this exact tree\n {8}id: reuse\n(?: {8}if: github\.event_name == 'push'\n)? {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {8}run: node tools\/release\/pr-test-reuse\.mjs >> "\$GITHUB_OUTPUT"\n/;

test('the PR test run records its tree only after npm test passed, and main skips only through the reuse step', () => {
  const source = workflow('ux-gate.yml');
  assert.match(source, /^permissions:\n {2}contents: read\n(?: {2}#.*\n)? {2}actions: read\n/m);
  assert.match(source, reuseStep);
  assert.match(source, /if: github\.event_name == 'push'\n {8}env:/);
  const steps = source.split('\n      - ');
  const index = text => steps.findIndex(step => step.includes(text));
  assert.match(steps[index('run: npm ci')], /^if: steps\.reuse\.outputs\.reuse != 'true'\n/);
  assert.match(steps[index('run: npm test')], /^if: steps\.reuse\.outputs\.reuse != 'true'\n/);
  assert(index('id: reuse') < index('run: npm ci') && index('run: npm ci') < index('run: npm test'));
  // The record steps keep the default success() condition, so a failed test never records its tree.
  const record = steps[index('id: tree')];
  assert.match(record, /^name: Record the tested tree\n {8}id: tree\n {8}if: github\.event_name == 'pull_request'\n {8}run: \|\n {10}mkdir -p "\$RUNNER_TEMP\/tested-tree"\n {10}git rev-parse 'HEAD\^\{tree\}'/);
  const upload = steps[index('name: mrsoftware-tested-tree-')];
  assert.match(upload, /\n {8}if: github\.event_name == 'pull_request'\n {8}with:\n {10}name: mrsoftware-tested-tree-\$\{\{ steps\.tree\.outputs\.tree \}\}\n/);
  assert(index('run: npm test') < index('id: tree') && index('id: tree') < index('name: mrsoftware-tested-tree-'));
  assert.equal(testedTreeArtifact(tree), `mrsoftware-tested-tree-${tree}`);
  for (const report of ['dashboard-ux-report', 'commercial-ux-report']) {
    assert.match(steps[index(`name: ${report}`)], /\n {8}if: always\(\) && steps\.reuse\.outputs\.reuse != 'true'\n/);
  }
});

test('the release still checks Rasmus merged main, then skips only the tests a PR run already passed', () => {
  const source = workflow('deploy.yml');
  const validate = source.split('\n  validate:\n')[1].split('\n  deploy:\n')[0];
  assert.match(validate, /permissions:\n {6}contents: read\n {6}pull-requests: read\n(?: {6}#.*\n)? {6}actions: read\n {4}steps:/);
  assert.match(validate, reuseStep);
  const eligibility = validate.indexOf('run: node tools/release-eligibility.mjs');
  const reuse = validate.indexOf('id: reuse');
  assert(eligibility > 0 && eligibility < reuse, 'Rasmus merge evidence is checked before the reuse decision');
  assert.doesNotMatch(validate.slice(validate.indexOf('Require the exact current main PR'), reuse), /\n {8}if:/);
  assert.match(validate, /- if: steps\.reuse\.outputs\.reuse != 'true'\n {8}run: npm ci --no-audit --no-fund\n/);
  assert.match(validate, /name: Verify the release guards, Access boundary and synthetic browser journeys\n {8}if: steps\.reuse\.outputs\.reuse != 'true'\n {8}run: npm test\n/);
  // The build and deploy job still builds every release.
  const deploy = source.split('\n  deploy:\n')[1].split('\n  publish-release:\n')[0];
  assert.match(deploy, /run: npm run build:reports\n/);
  assert.match(deploy, /run: npm run build:locales\n/);
  assert.doesNotMatch(deploy, /steps\.reuse|actions: read/);
});

// Evaluates a concurrency expression the way GitHub does for these operands:
// && and || return an operand, == and != compare strings.
const concurrency = (source, key, github) => {
  const expression = source.match(new RegExp(`^ {2}${key}: \\$\\{\\{ (.+) \\}\\}$`, 'm'))[1];
  const format = (text, ...values) => text.replace(/\{(\d+)\}/g, (_, index) => String(values[index]));
  return new Function('github', 'format', `return ${expression};`)(github, format);
};

test('a newer first attempt cancels the older one on a PR and on main, never a re-run', () => {
  const source = workflow('ux-gate.yml');
  const pr = attempt => ({ event_name: 'pull_request', run_attempt: attempt, run_id: 70, event: { pull_request: { number: 5 } } });
  const main = attempt => ({ event_name: 'push', run_attempt: attempt, run_id: 71, event: {} });
  const cases = [
    [pr('1'), 'ci-ux-gate-pr-5', true],
    [main('1'), 'ci-ux-gate-main', true],
    [pr('2'), 'ci-ux-gate-run-70', false],
    [main('2'), 'ci-ux-gate-run-71', false],
  ];
  for (const [github, group, cancel] of cases) {
    assert.equal(concurrency(source, 'group', github), group);
    assert.equal(concurrency(source, 'cancel-in-progress', github), cancel);
  }
  assert.match(source, /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n/m, 'Only PRs and main share these groups');
});
