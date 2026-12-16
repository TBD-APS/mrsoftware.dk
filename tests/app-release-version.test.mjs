import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { prepareReleaseVersion } from '../tools/prepare-release-version.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'website-version-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: {
    ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  } }).trim();
  git('init', '-q', '-b', 'main');
  const commit = subject => { git('commit', '-q', '--allow-empty', '-m', subject); return git('rev-parse', 'HEAD'); };
  return { dir, git, commit };
}

test('first production release starts at 1.0.0; redeploys reuse it and merged changes bump it', t => {
  const f = fixture(t);
  const first = f.commit('[Infra] Release versioning');
  assert.deepEqual(prepareReleaseVersion(first, f.dir), { version: '1.0.0', publish: true });
  f.git('tag', 'v1.0.0');
  assert.deepEqual(prepareReleaseVersion(first, f.dir), { version: '1.0.0', publish: false });
  const feature = f.commit('[Feature] A useful change');
  assert.deepEqual(prepareReleaseVersion(feature, f.dir), { version: '1.1.0', publish: true });
});

test('a candidate must match the checkout and cannot use a version tagged on another commit', t => {
  const f = fixture(t);
  const base = f.commit('[Infra] Initial');
  f.git('tag', 'v1.0.0');
  f.git('switch', '-q', '-c', 'other');
  f.git('tag', 'v1.0.1', f.commit('[Fix] Another release'));
  f.git('switch', '-q', 'main');
  const head = f.commit('[Fix] This release');
  assert.throws(() => prepareReleaseVersion(base, f.dir), /checkout must match/);
  assert.throws(() => prepareReleaseVersion(head, f.dir), /belongs to another commit/);
});

test('the exact Boney release-version snapshot is pinned and its upstream regressions run in the full gate', () => {
  const root = new URL('../tools/release-version/boney/', import.meta.url);
  const source = JSON.parse(readFileSync(new URL('boney-source.json', root)));
  assert.equal(source.repository, 'TBD-APS/boney');
  assert.equal(source.commit, '89274272e67601d8d4fb7a80d11cbe10145aeb2c');
  const inventory = readdirSync(root, { recursive: true, withFileTypes: true }).filter(x => x.isFile()).map(x => join(x.parentPath, x.name).slice(root.pathname.length)).filter(x => x !== 'boney-source.json').sort();
  assert.deepEqual(inventory, source.files.map(x => x.path).sort());
  for (const file of source.files) assert.equal(createHash('sha256').update(readFileSync(new URL(file.path, root))).digest('hex'), file.sha256, file.path);
  assert.match(readFileSync(new URL('../tools/run-tests.mjs', import.meta.url), 'utf8'), /tools\/release-version\/boney\/scripts\/release-version\/test\/release-version.test.js/);
});

test('only a verified new live release can reach the isolated GitHub writer, including after cleanup fails', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const publish = workflow.slice(workflow.indexOf('\n  publish-release:'));
  const deploy = workflow.split('\n  deploy:\n')[1].split('\n  publish-release:\n')[0];
  assert.doesNotMatch(workflow, /^ {2}push:/m);
  assert.match(workflow, /steps:\n {6}- name: Reject retired Worker release\n {8}run: \|\n {10}echo "::error::This legacy Worker release is retired\.[^\n]+\n {10}exit 1\n {6}- uses: actions\/checkout/);
  assert.match(deploy, /^ {4}if: false && /m);
  const condition = /\n    if: (.+)/.exec(publish)[1];
  const terms = condition.split(' && ');
  for (const verified of ['', 'false', 'true']) for (const shouldPublish of ['', 'false', 'true']) {
    const admitted = terms.every(term => term === 'always()' || (term === "needs.deploy.outputs.verified == 'true'" && verified === 'true') || (term === "needs.deploy.outputs.publish == 'true'" && shouldPublish === 'true'));
    assert.equal(admitted, verified === 'true' && shouldPublish === 'true');
  }
  assert.match(workflow, /verified: \$\{\{ steps.deploy.outcome == 'success' \}\}/);
  assert.equal((workflow.match(/contents: write/g) ?? []).length, 1);
  assert.match(publish, /contents: write/);
  assert.doesNotMatch(publish, /CLOUDFLARE_API_TOKEN|MR_SOFTWARE_DASHBOARD_SNAPSHOT|--dry-run/);
  assert.equal((workflow.match(/fetch-depth: 0/g) ?? []).length, 2);
});
