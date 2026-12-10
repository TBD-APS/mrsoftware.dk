import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// A main revision whose tree is exactly the tree a green PR run of ux-gate.yml
// already tested does not run `npm test` again. Anything unproven runs the full
// tests, as before. See README, "Reusing the PR test run".

// The PR run of ux-gate.yml uploads this artifact from the checkout it tested,
// after `npm test` passed.
export const testedTreeArtifact = tree => `mrsoftware-tested-tree-${tree}`;

const workflow = 'ux-gate.yml';
const workflowPath = `.github/workflows/${workflow}`;
const sha = value => /^[a-f0-9]{40}$/.test(value ?? '');
const retest = reason => ({ reuse: false, reason });

// api(path) returns the parsed JSON of a GitHub REST GET, or throws.
export async function inspectMain({ repository, commit, tree, api }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !sha(commit) || !sha(tree)) return retest('missing main revision or tree');
  const main = await api(`/repos/${repository}/git/commits/${commit}`);
  if (main?.sha !== commit || main.tree?.sha !== tree) return retest('main checkout does not match the pushed commit');

  const name = testedTreeArtifact(tree);
  const recorded = (await api(`/repos/${repository}/actions/artifacts?name=${name}&per_page=20`))?.artifacts ?? [];
  const runs = [...new Set(recorded
    .filter(item => item?.name === name && !item.expired && Number.isSafeInteger(item.workflow_run?.id))
    .map(item => item.workflow_run.id))].sort((a, b) => b - a).slice(0, 5);
  if (!runs.length) return retest('no green PR test run recorded this tree');

  let reason = '';
  for (const id of runs) {
    const verdict = await provenRun({ repository, tree, id, api });
    if (verdict.proven) return { reuse: true, run: id, reason: `reused PR test run ${id} that tested the same tree` };
    reason = verdict.reason;
  }
  return retest(reason);
}

async function provenRun({ repository, tree, id, api }) {
  const no = reason => ({ proven: false, reason });
  const run = await api(`/repos/${repository}/actions/runs/${id}`);
  if (run?.id !== id || run.path !== workflowPath || run.event !== 'pull_request'
    || run.head_repository?.full_name !== repository || !sha(run.head_sha)) return no(`run ${id} is not a same-repository PR run of ${workflow}`);
  if (run.status !== 'completed' || run.conclusion !== 'success') return no(`PR test run ${id} did not pass`);

  // The PR head itself has this tree, so the code and workflow that ran are the
  // ones that landed, not only a merge checkout that happened to match.
  const head = await api(`/repos/${repository}/git/commits/${run.head_sha}`);
  if (head?.sha !== run.head_sha || head.tree?.sha !== tree) return no(`PR head of run ${id} has another tree`);

  // A newer run for the same head, for example after a reopen, must not have failed.
  const latest = ((await api(`/repos/${repository}/actions/workflows/${workflow}/runs?event=pull_request&head_sha=${run.head_sha}&per_page=20`))
    ?.workflow_runs ?? []).filter(item => item?.path === workflowPath && item.head_sha === run.head_sha)
    .reduce((newest, item) => Number.isSafeInteger(item.id) && item.id > newest ? item.id : newest, 0);
  if (latest !== id) return no(`run ${id} is not the newest PR test run for its head`);

  // Every job of the latest attempt passed. GitHub sometimes still reports a
  // finished job as in progress; the conclusion is only set once it finished.
  const jobs = [];
  for (let page = 1; page <= 10; page++) {
    const result = await api(`/repos/${repository}/actions/runs/${id}/jobs?filter=latest&per_page=100&page=${page}`);
    const batch = result?.jobs ?? [];
    jobs.push(...batch);
    if (!batch.length || jobs.length >= (result.total_count ?? 0)) break;
  }
  if (!jobs.length) return no(`PR test run ${id} has no jobs`);
  const failed = jobs.filter(job => job?.conclusion !== 'success').length;
  if (failed) return no(`PR test run ${id} was not fully green (${failed} jobs did not pass)`);
  return { proven: true };
}

export function githubApi({ token, base = 'https://api.github.com', fetch: request = fetch } = {}) {
  return async path => {
    const response = await request(`${base}${path}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      redirect: 'error', signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error(`GitHub API ${response.status}`);
    return response.json();
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let decision;
  try {
    const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
    const commit = process.env.GITHUB_SHA;
    if (!['push', 'workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME) || process.env.GITHUB_REF !== 'refs/heads/main'
      || git(['rev-parse', 'HEAD']) !== commit) decision = retest('not the checked-out main revision');
    else decision = await inspectMain({
      repository: process.env.GITHUB_REPOSITORY, commit, tree: git(['rev-parse', 'HEAD^{tree}']),
      api: githubApi({ token: process.env.GH_TOKEN, base: process.env.GITHUB_API_URL }),
    });
  } catch { decision = retest('PR test evidence unavailable'); }
  console.log(`reuse=${decision.reuse}`);
  const summary = decision.reuse ? `${decision.reason}. npm test is skipped` : `${decision.reason}. Run npm test`;
  console.error(`Website tests: ${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const link = decision.run ? ` ([run](${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${decision.run}))` : '';
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Website tests on main: ${summary}${link}\n`);
  }
}
