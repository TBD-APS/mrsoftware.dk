import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../.github/scripts/sync-artifacts.sh', import.meta.url));

test('Artifacts keeps its own history and only advances to a verified GitHub main tree', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'website-sync-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const account = '0'.repeat(32);
  const remote = 'https://' + account + '.artifacts.cloudflare.net/git/default/mrsoftware-website-repo.git';
  const env = {
    PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.useConfigOnly', GIT_CONFIG_VALUE_0: 'true',
    ARTIFACTS_ACCOUNT_ID: account, ARTIFACTS_TOKEN: 'offline-only',
  };
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const dest = (...args) => git('--git-dir=target.git', ...args);
  const sync = (sha, vars = {}) => {
    const run = spawnSync('bash', [script], { cwd, env: { ...env, GITHUB_SHA: sha, ...vars }, encoding: 'utf8' });
    assert.doesNotMatch(run.stdout + run.stderr, /offline-only/);
    return run;
  };

  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.org');
  git('init', '-q', '--bare', '-b', 'main', 'target.git');
  dest('config', 'user.name', 'Destination test');
  dest('config', 'user.email', 'destination@example.org');
  git('config', 'url.' + join(cwd, 'target.git') + '.insteadOf', remote);
  writeFileSync(join(cwd, 'index.html'), 'first');
  git('add', 'index.html');
  git('commit', '-qm', 'First website');
  const first = git('rev-parse', 'HEAD');
  const previous = git('commit-tree', 'HEAD^{tree}', '-m', 'Sync GitHub main ' + first);
  git('push', '-q', 'target.git', previous + ':refs/heads/main');
  git('rm', '-q', 'index.html');
  writeFileSync(join(cwd, 'page.html'), 'second');
  git('add', 'page.html');
  git('commit', '-qm', 'Replace the page');
  const current = git('rev-parse', 'HEAD');
  writeFileSync(join(cwd, 'page.html'), 'local change');
  writeFileSync(join(cwd, '.env'), 'private');

  const stale = sync(first);
  assert.equal(stale.status, 0, stale.stderr);
  assert.equal(dest('rev-parse', 'main'), previous);
  assert.notEqual(sync(current, { ARTIFACTS_ACCOUNT_ID: 'not-a-host' }).status, 0);
  assert.notEqual(sync(current, { ARTIFACTS_TOKEN: '' }).status, 0);
  const result = sync(current);
  assert.equal(result.status, 0, result.stderr);
  const pushed = dest('rev-parse', 'main');
  assert.equal(dest('rev-list', '--parents', '-1', 'main'), pushed + ' ' + previous);
  assert.equal(dest('rev-parse', 'main^{tree}'), git('rev-parse', 'HEAD^{tree}'));
  assert.equal(dest('log', '-1', '--format=%s'), 'Sync GitHub main ' + current);
  assert.equal(sync(current).status, 0);
  assert.equal(dest('rev-parse', 'main'), pushed);

  const changed = dest('commit-tree', previous + '^{tree}', '-p', pushed, '-m', 'Sync GitHub main ' + current);
  dest('update-ref', 'refs/heads/main', changed);
  assert.notEqual(sync(current).status, 0);
  assert.equal(dest('rev-parse', 'main'), changed);

  const manual = dest('commit-tree', pushed + '^{tree}', '-p', changed, '-m', 'Manual edit');
  dest('update-ref', 'refs/heads/main', manual);
  assert.notEqual(sync(current).status, 0);
  assert.equal(dest('rev-parse', 'main'), manual);
});
