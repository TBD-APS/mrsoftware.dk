import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { escapeSubject, renderNotes } from '../release-version.js';

const cli = fileURLToPath(new URL('../release-version.js', import.meta.url));
const token = 'ghs_test_token_must_never_be_printed';
const ZWSP = '\u200b';

// Git and the CLI run without the caller's git config, token or API override.
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !key.startsWith('GIT_') && key !== 'GITHUB_TOKEN' && key !== 'RELEASE_VERSION_API_URL'));
const gitEnv = {
  ...baseEnv,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.invalid'
};

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { env: gitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'release-version-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function repo(t) {
  const dir = tempDir(t);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'tag.gpgsign', 'false');
  return dir;
}

function commit(dir, subject) {
  git(dir, 'commit', '-q', '--allow-empty', '-m', subject, '-m', 'Body.');
  return git(dir, 'rev-parse', 'HEAD');
}

const tag = (dir, name, rev = 'HEAD') => git(dir, 'tag', '-a', name, '-m', name, rev);

function merge(dir, branch, subject) {
  git(dir, 'merge', '-q', '--no-ff', branch, '-m', subject);
  return git(dir, 'rev-parse', 'HEAD');
}

function clone(t, origin, ...args) {
  const dir = join(tempDir(t), 'clone');
  execFileSync('git', ['clone', '-q', ...args, pathToFileURL(origin).href, dir], { env: gitEnv, stdio: 'ignore' });
  return dir;
}

function run(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { env: { ...gitEnv, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

async function next(dir, ...args) {
  const result = await run(['next', '--repo-dir', dir, ...args]);
  assert.equal(result.code, 0, result.stderr);
  const lines = result.stdout.trim().split('\n');
  assert.equal(lines.length, 1, 'next prints exactly one JSON line');
  return JSON.parse(lines[0]);
}

// A repository with v1.2.3 on its second commit.
function released(t) {
  const dir = repo(t);
  commit(dir, '[Feature] Start');
  commit(dir, '[Fix] First release');
  tag(dir, 'v1.2.3');
  return dir;
}

// A fake of the GitHub REST endpoints publish uses, modelled on the documented behaviour:
// GET /releases/tags/{tag} never returns a draft, GET /releases lists drafts too, and
// POST /releases answers 422 already_exists for a tag that has a published Release.
async function fakeGitHub(t, { seed } = {}) {
  const state = { requests: [], refs: new Map(), tagObjects: new Map(), releases: [], hooks: Object.create(null) };
  state.writes = () => state.requests.filter(request => request.method !== 'GET');
  state.release = name => state.releases.find(release => release.tag_name === name && !release.draft);
  state.addAnnotatedTag = (name, commitSha) => {
    const sha = randomBytes(20).toString('hex');
    state.tagObjects.set(sha, { sha, tag: name, object: { sha: commitSha, type: 'commit' } });
    state.refs.set(name, { sha, type: 'tag' });
  };
  state.seed = dir => {
    const listed = git(dir, 'for-each-ref', '--format=%(refname:strip=2) %(objectname) %(objecttype) %(*objectname)', 'refs/tags');
    for (const line of listed.split('\n').filter(Boolean)) {
      const [name, sha, type, peeled] = line.split(' ');
      if (type === 'tag') state.tagObjects.set(sha, { sha, tag: name, object: { sha: peeled, type: 'commit' } });
      state.refs.set(name, { sha, type });
    }
  };
  if (seed) state.seed(seed);
  const server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : undefined;
    state.requests.push({ method: request.method, path: request.url, body, authorization: request.headers.authorization });
    const send = (status, payload, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...headers });
      response.end(JSON.stringify(payload));
    };
    const base = '/repos/acme/app';
    const path = request.url;
    const key = `${request.method} ${path.replace(/\?.*$/, '')}`;
    // Only a hook a test registered under exactly this key may run, never an inherited property.
    const hook = Object.hasOwn(state.hooks, key) ? state.hooks[key] : undefined;
    if (typeof hook === 'function') {
      const answer = hook(body);
      if (answer) return send(answer.status, answer.body, answer.headers);
    }
    let match;
    if (request.method === 'GET' && path === `${base}/git/matching-refs/tags/v`) {
      return send(200, [...state.refs].filter(([name]) => name.startsWith('v')).map(([name, object]) => ({ ref: `refs/tags/${name}`, object })));
    }
    if (request.method === 'GET' && (match = path.match(/^\/repos\/acme\/app\/git\/ref\/tags\/([^/]+)$/))) {
      const object = state.refs.get(match[1]);
      return object ? send(200, { ref: `refs/tags/${match[1]}`, object }) : send(404, { message: 'Not Found' });
    }
    if (request.method === 'GET' && (match = path.match(/^\/repos\/acme\/app\/git\/tags\/([0-9a-f]{40})$/))) {
      const object = state.tagObjects.get(match[1]);
      return object ? send(200, object) : send(404, { message: 'Not Found' });
    }
    if (request.method === 'POST' && path === `${base}/git/tags`) {
      const sha = randomBytes(20).toString('hex');
      const object = { sha, tag: body.tag, message: body.message, object: { sha: body.object, type: body.type } };
      state.tagObjects.set(sha, object);
      return send(201, object);
    }
    if (request.method === 'POST' && path === `${base}/git/refs`) {
      const name = body.ref.replace(/^refs\/tags\//, '');
      if (state.refs.has(name)) return send(422, { message: 'Reference already exists' });
      state.refs.set(name, { sha: body.sha, type: state.tagObjects.has(body.sha) ? 'tag' : 'commit' });
      return send(201, { ref: body.ref, object: state.refs.get(name) });
    }
    if (request.method === 'GET' && (match = path.match(/^\/repos\/acme\/app\/releases\/tags\/([^/]+)$/))) {
      const release = state.release(match[1]);
      return release ? send(200, release) : send(404, { message: 'Not Found' });
    }
    if (request.method === 'GET' && path.startsWith(`${base}/releases?`)) return send(200, state.releases);
    if (request.method === 'POST' && path === `${base}/releases`) {
      if (state.release(body.tag_name)) {
        return send(422, { message: 'Validation Failed', errors: [{ resource: 'Release', code: 'already_exists', field: 'tag_name' }] });
      }
      const release = { id: state.releases.length + 1, ...body, html_url: `https://github.example/acme/app/releases/tag/${body.tag_name}` };
      state.releases.push(release);
      return send(201, release);
    }
    return send(404, { message: 'Not Found' });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  state.url = `http://127.0.0.1:${server.address().port}`;
  return state;
}

const publish = (dir, api, args, env = { GITHUB_TOKEN: token }) =>
  run(['publish', '--repo-dir', dir, '--repo', 'acme/app', '--api-url', api.url, ...args], env);

// --- next ---------------------------------------------------------------------------------

const bumpTable = {
  Feature: ['minor', '1.3.0'],
  Improvement: ['minor', '1.3.0'],
  Fix: ['patch', '1.2.4'],
  Bug: ['patch', '1.2.4'],
  Security: ['patch', '1.2.4'],
  Hotfix: ['patch', '1.2.4'],
  Refactor: ['patch', '1.2.4'],
  Infra: ['patch', '1.2.4'],
  Docs: ['patch', '1.2.4'],
  Chore: ['patch', '1.2.4'],
  Test: ['patch', '1.2.4'],
  Release: ['patch', '1.2.4']
};

for (const [type, [bump, version]] of Object.entries(bumpTable)) {
  test(`next: [${type}] is a ${bump} bump`, async t => {
    const dir = released(t);
    const sha = commit(dir, `[${type}] Change something`);
    const result = await next(dir);
    assert.deepEqual(result, {
      version,
      previous: '1.2.3',
      bump,
      commits: [{ sha, subject: `[${type}] Change something`, type }],
      totalCommits: 1,
      truncated: false
    });
  });
}

test('next: a subject without a recognised [Type] is a patch bump typed Other', async t => {
  const dir = released(t);
  commit(dir, 'Update things');
  commit(dir, '[Unknown] Something');
  commit(dir, '[] Empty type');
  const result = await next(dir);
  assert.equal(result.version, '1.2.4');
  assert.equal(result.bump, 'patch');
  assert.deepEqual(result.commits.map(c => c.type), ['Other', 'Other', 'Other']);
});

test('next: the highest bump wins and only first-parent subjects count', async t => {
  const dir = released(t);
  commit(dir, '[Fix] One');
  commit(dir, '[Docs] Two');
  git(dir, 'checkout', '-q', '-b', 'topic');
  commit(dir, '[Feature] Branch-only commit');
  git(dir, 'checkout', '-q', 'main');
  const mergeSha = merge(dir, 'topic', '[Fix] Merge the topic');
  let result = await next(dir);
  assert.equal(result.bump, 'patch', 'a [Feature] on a merged branch is not a first-parent commit');
  assert.equal(result.version, '1.2.4');
  assert.deepEqual(result.commits.map(c => c.subject), ['[Fix] Merge the topic', '[Docs] Two', '[Fix] One']);
  assert.equal(result.commits[0].sha, mergeSha);

  commit(dir, '[Improvement] Faster');
  commit(dir, '[Chore] Tidy');
  result = await next(dir);
  assert.equal(result.bump, 'minor');
  assert.equal(result.version, '1.3.0');
});

test('next: BREAKING: in a subject is a major bump, also from 0.x', async t => {
  const dir = released(t);
  commit(dir, '[Feature] Add a thing');
  commit(dir, '[Fix] BREAKING: drop the v1 endpoint');
  const result = await next(dir);
  assert.equal(result.bump, 'major');
  assert.equal(result.version, '2.0.0');

  const zero = repo(t);
  commit(zero, '[Feature] Start');
  tag(zero, 'v0.4.1');
  commit(zero, '[Fix] BREAKING: rename');
  assert.equal((await next(zero)).version, '1.0.0');
});

test('next: major is never inferred otherwise', async t => {
  const dir = released(t);
  commit(dir, '[Feature] breaking: lower case is not the marker');
  commit(dir, '[Major] Not a type');
  const result = await next(dir);
  assert.equal(result.bump, 'minor');
});

test('next: --major forces a major bump, also from 0.x', async t => {
  const dir = released(t);
  commit(dir, '[Docs] Typo');
  assert.equal((await next(dir, '--major')).version, '2.0.0');

  const zero = repo(t);
  commit(zero, '[Feature] Start');
  tag(zero, 'v0.4.1');
  commit(zero, '[Fix] Patch');
  const result = await next(zero, '--major');
  assert.equal(result.bump, 'major');
  assert.equal(result.version, '1.0.0');
});

test('next: no commits since the last tag gives no version, even with --major', async t => {
  const dir = released(t);
  for (const args of [[], ['--major'], ['--initial', '9.9.9']]) {
    const result = await next(dir, ...args);
    assert.deepEqual(result, { version: null, previous: '1.2.3', bump: null, commits: [], totalCommits: 0, truncated: false });
  }
});

test('next: contracts-v*, non-semver, pre-release and unreachable tags are not app releases', async t => {
  const dir = released(t);
  commit(dir, '[Feature] A');
  tag(dir, 'contracts-v0.44.0');
  git(dir, 'tag', 'v1.9');
  commit(dir, '[Fix] B');
  tag(dir, 'v1.3.0-rc.1');
  git(dir, 'tag', 'v2.0.0.0');
  git(dir, 'tag', 'V3.0.0');
  git(dir, 'tag', 'v01.0.0');
  git(dir, 'checkout', '-q', '-b', 'elsewhere');
  commit(dir, '[Fix] Never merged');
  tag(dir, 'v7.0.0');
  git(dir, 'checkout', '-q', 'main');
  const result = await next(dir);
  assert.equal(result.previous, '1.2.3');
  assert.equal(result.version, '1.3.0');
  assert.deepEqual(result.commits.map(c => c.subject), ['[Fix] B', '[Feature] A']);
});

test('next: a lightweight v tag counts and versions compare numerically', async t => {
  const dir = repo(t);
  commit(dir, '[Feature] A');
  git(dir, 'tag', 'v1.9.0');
  commit(dir, '[Feature] B');
  git(dir, 'tag', 'v1.10.0');
  commit(dir, '[Fix] C');
  const result = await next(dir);
  assert.equal(result.previous, '1.10.0');
  assert.equal(result.version, '1.10.1');
});

test('next: the highest reachable tag wins even when it is not the nearest', async t => {
  const dir = repo(t);
  commit(dir, '[Feature] A');
  git(dir, 'checkout', '-q', '-b', 'side');
  commit(dir, '[Feature] Side');
  tag(dir, 'v2.0.0');
  git(dir, 'checkout', '-q', 'main');
  commit(dir, '[Fix] B');
  tag(dir, 'v1.5.0');
  merge(dir, 'side', '[Fix] Merge side');
  commit(dir, '[Fix] C');
  const result = await next(dir);
  assert.equal(result.previous, '2.0.0');
  assert.equal(result.version, '2.0.1');
});

test('next: without a v tag it requires --initial', async t => {
  const dir = repo(t);
  commit(dir, '[Feature] Start');
  const result = await run(['next', '--repo-dir', dir]);
  assert.notEqual(result.code, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /no v<major>\.<minor>\.<patch> tag .*--initial/);
});

test('next: --initial is the first version and lists every first-parent commit', async t => {
  const dir = repo(t);
  commit(dir, '[Feature] Start');
  tag(dir, 'contracts-v0.1.0');
  git(dir, 'checkout', '-q', '-b', 'topic');
  commit(dir, '[Fix] Branch-only');
  git(dir, 'checkout', '-q', 'main');
  merge(dir, 'topic', '[Infra] Merge');
  const result = await next(dir, '--initial', '1.0.0');
  assert.equal(result.version, '1.0.0');
  assert.equal(result.previous, null);
  assert.equal(result.bump, 'initial');
  assert.deepEqual(result.commits.map(c => c.subject), ['[Infra] Merge', '[Feature] Start']);
  assert.equal((await next(dir, '--initial', '0.1.0', '--major')).version, '0.1.0', '--initial is used as given');
});

test('next: --initial must be x.y.z', async t => {
  const dir = repo(t);
  commit(dir, '[Feature] Start');
  for (const bad of ['v1.0.0', '1.0', '1.0.0-rc.1', '01.0.0', '', '1.0.0 ']) {
    const result = await run(['next', '--repo-dir', dir, '--initial', bad]);
    assert.notEqual(result.code, 0, bad);
    assert.equal(result.stdout, '');
  }
});

test('next: the commit list is capped at 200 and says so', async t => {
  const dir = repo(t);
  // One fast-import stream instead of 205 git processes.
  const lines = [];
  for (let i = 1; i <= 205; i++) {
    const message = `[Fix] Commit ${i}\n`;
    lines.push('commit refs/heads/main', `committer Test <test@example.invalid> ${1700000000 + i} +0000`,
      `data ${Buffer.byteLength(message)}`, message);
  }
  execFileSync('git', ['-C', dir, 'fast-import', '--quiet'], { env: gitEnv, input: lines.join('\n') + '\n' });
  git(dir, 'checkout', '-q', 'main');
  const result = await next(dir, '--initial', '0.1.0');
  assert.equal(result.version, '0.1.0');
  assert.equal(result.commits.length, 200);
  assert.equal(result.totalCommits, 205);
  assert.equal(result.truncated, true);
  assert.equal(result.commits[0].subject, '[Fix] Commit 205');
});

test('next: rejects unknown options', async t => {
  const dir = released(t);
  const result = await run(['next', '--repo-dir', dir, '--bogus']);
  assert.equal(result.code, 2);
});

// --- incomplete history ---------------------------------------------------------------------

// origin: v1.0.0, v1.1.0, then one more commit.
function tagged(t) {
  const origin = repo(t);
  commit(origin, '[Feature] A');
  tag(origin, 'v1.0.0');
  commit(origin, '[Feature] B');
  tag(origin, 'v1.1.0');
  commit(origin, '[Fix] C');
  return origin;
}

test('next and publish refuse a shallow clone, even with --initial and fetched tags', async t => {
  const origin = tagged(t);
  const api = await fakeGitHub(t, { seed: origin });
  const noTags = clone(t, origin, '--depth', '1', '--no-tags');
  const withTags = clone(t, origin, '--depth', '1');
  execFileSync('git', ['-C', withTags, 'fetch', '-q', '--tags'], { env: gitEnv, stdio: 'ignore' });
  const head = git(origin, 'rev-parse', 'HEAD');
  for (const dir of [noTags, withTags]) {
    for (const args of [[], ['--initial', '1.0.0']]) {
      const result = await run(['next', '--repo-dir', dir, ...args]);
      assert.equal(result.code, 1, result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /shallow.*full clone: actions\/checkout fetch-depth: 0/);
    }
    const result = await publish(dir, api, ['--sha', head, '--version', '1.1.1']);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /fetch-depth: 0/);
  }
  assert.equal(api.requests.length, 0);
});

test('next and publish refuse when app tags exist but none is reachable (orphan branch)', async t => {
  const dir = tagged(t);
  git(dir, 'checkout', '-q', '--orphan', 'fresh');
  const sha = commit(dir, '[Feature] Unrelated history');
  const api = await fakeGitHub(t, { seed: dir });
  for (const args of [[], ['--initial', '1.0.0']]) {
    const result = await run(['next', '--repo-dir', dir, ...args]);
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /v1\.1\.0 .*not reachable/);
  }
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.0.0']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /not reachable/);
  assert.equal(api.requests.length, 0);
});

test('publish refuses a stale clone that lacks a remote app tag and writes nothing', async t => {
  const origin = tagged(t);
  const head = git(origin, 'rev-parse', 'HEAD');
  const api = await fakeGitHub(t, { seed: origin });
  // A full clone without tags: next cannot see the releases, publish must catch it.
  const stale = clone(t, origin, '--no-tags');
  assert.equal((await next(stale, '--initial', '1.0.0')).version, '1.0.0');
  let result = await publish(stale, api, ['--sha', head, '--version', '1.0.0']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /remote tag v1\.1\.0 is not in the local clone/);
  assert.deepEqual(api.writes(), []);

  // A local tag with the same name as a remote one but another object.
  const diverged = clone(t, origin);
  git(diverged, 'tag', '-d', 'v1.1.0');
  // Another commit, so the tag object differs even when created in the same second.
  tag(diverged, 'v1.1.0', 'HEAD~2');
  result = await publish(diverged, api, ['--sha', head, '--version', '1.1.1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /v1\.1\.0 differs between GitHub and the local clone/);
  assert.deepEqual(api.writes(), []);

  // The same clone with all tags publishes.
  result = await publish(clone(t, origin), api, ['--sha', head, '--version', '1.1.1']);
  assert.equal(result.code, 0, result.stderr);
});

test('publish refuses a remote tag list it cannot read to the end and writes nothing', async t => {
  const origin = tagged(t);
  const head = git(origin, 'rev-parse', 'HEAD');
  const api = await fakeGitHub(t, { seed: origin });
  const listing = 'GET /repos/acme/app/git/matching-refs/tags/v';
  // Every page points at another one: more pages than publish reads.
  api.hooks[listing] = () => ({ status: 200, body: [], headers: { link: `<${api.url}/repos/acme/app/git/matching-refs/tags/v?page=2>; rel="next"` } });
  let result = await publish(clone(t, origin), api, ['--sha', head, '--version', '1.1.1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /more than 20 pages/);
  assert.deepEqual(api.writes(), []);

  // A next page outside the API root is not followed, and the list is not treated as complete.
  api.hooks[listing] = () => ({ status: 200, body: [], headers: { link: '<https://evil.example/repos/acme/app/git/matching-refs/tags/v?page=2>; rel="next"' } });
  result = await publish(clone(t, origin), api, ['--sha', head, '--version', '1.1.1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /outside the API root/);
  assert.deepEqual(api.writes(), []);
});

// --- untrusted subjects ---------------------------------------------------------------------

const hostile = [
  '[Feature] ![pixel](https://evil.example/p.png) [click](https://evil.example) <img src=x onerror=alert(1)>',
  '[Fix] ping @rasmus and @TBD-APS/everyone `code` $(touch MARKER) | col | <script>alert(1)</script>',
  '[Docs] \u001b[31mred\u001b[0m &#64;rasmus \u202eevil www.evil.example https://evil.example/x $x^2$ ~~gone~~ *bold* _em_ \\[x\\]',
  '[Chore] # heading other/repo#12 \u2028line\u2029para \u061c\udb40\udc41tag',
  '[Fix] 1. ordered'
];

function assertInert(line) {
  assert.doesNotMatch(line, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069]|\udb40[\udc00-\udc7f]/, 'control characters');
  assert.doesNotMatch(line, /(^|[^\\])[[\]!`|*_~$]/, 'unescaped Markdown punctuation');
  assert.doesNotMatch(line, /[<>]/, 'raw angle brackets');
  assert.doesNotMatch(line, /@[A-Za-z0-9]/, 'a live mention');
  assert.doesNotMatch(line, /&(?!amp;|lt;|gt;)/, 'a live HTML entity');
  assert.doesNotMatch(line, /https?:\/\/|www\./, 'a bare autolink');
  assert.doesNotMatch(line, /[A-Za-z0-9._-]\/[A-Za-z0-9._-]+#\d/, 'a cross-repository reference');
  assert.doesNotMatch(line, /^- (#|\d+[.)]|[+=-] )/, 'a block marker at the start of the item');
}

test('escapeSubject neutralises Markdown, HTML, mentions, autolinks and control characters', () => {
  for (const subject of hostile) assertInert(`- ${escapeSubject(subject.replace(/^\[\w+\] /, ''))}`);
  assert.equal(escapeSubject('Plain words (#12)'), 'Plain words (#12)');
  assert.equal(escapeSubject('Fix #12 and (#13)'), 'Fix #12 and (#13)');
  assert.equal(escapeSubject('See acme/other#12'), `See acme/other${ZWSP}#12`);
  assert.equal(escapeSubject('a\tb\nc'), 'a b c');
  assert.equal(escapeSubject('<b>'), '&lt;b&gt;');
  assert.equal(escapeSubject('[x](y)'), '\\[x\\](y)');
  assert.equal(escapeSubject('@rasmus'), `@${ZWSP}rasmus`);
  assert.equal(escapeSubject('# Title'), '\\# Title');
  assert.equal(escapeSubject('  + item'), '\\+ item');
  assert.equal(escapeSubject('- item'), '\\- item');
  assert.equal(escapeSubject('= x'), '\\= x');
  assert.equal(escapeSubject('12. x'), '12\\. x');
  assert.equal(escapeSubject('3) x'), '3\\) x');
  assert.equal(escapeSubject('a\u2028b\u2029c\u061cd\udb40\udc41e'), 'abcde');
  const long = escapeSubject('x'.repeat(500));
  assert.equal(long.length, 200);
  assert.ok(long.endsWith('\u2026'));
});

test('the sources are ASCII, so no invisible character hides in them', () => {
  for (const file of [cli, fileURLToPath(import.meta.url)]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /[^\n\x20-\x7e]/, file);
  }
});

test('renderNotes truncates to a clean prefix with a final count line', () => {
  const commits = [];
  for (let i = 0; i < 200; i++) commits.push({ sha: `${i}`.padStart(40, '0'), subject: `[${i % 2 ? 'Fix' : 'Feature'}] ${'&'.repeat(199)}` });
  const notes = renderNotes(commits, 250);
  assert.ok(notes.length <= 101_000, `${notes.length}`);
  const items = notes.split('\n').filter(line => line.startsWith('- '));
  assert.ok(items.length < 100);
  assert.ok(notes.includes('## Features'));
  assert.ok(!notes.includes('## Fixes'), 'a later group after a cut is not a prefix');
  assert.ok(notes.trimEnd().endsWith(`\u2026and ${250 - items.length} more commits are not listed.`), notes.slice(-200));
  assert.ok(renderNotes(commits.slice(0, 2), 5).trimEnd().endsWith('\u2026and 3 more commits are not listed.'));
});

test('untrusted subjects are listed raw by next, rendered inert in the notes and never run', async t => {
  const dir = released(t);
  const marker = join(dir, 'MARKER');
  for (const subject of hostile) commit(dir, subject);
  const sha = git(dir, 'rev-parse', 'HEAD');
  const result = await next(dir);
  assert.equal(result.commits.length, hostile.length);
  assert.equal(result.commits[3].subject, hostile[1]);

  const api = await fakeGitHub(t);
  const dry = await publish(dir, api, ['--sha', sha, '--version', result.version, '--dry-run'], {});
  assert.equal(dry.code, 0, dry.stderr);
  const plan = JSON.parse(dry.stdout);
  const notes = plan.calls.find(call => call.path.endsWith('/releases') && call.method === 'POST').body.body;
  const lines = notes.split('\n').filter(line => line.startsWith('- '));
  assert.equal(lines.length, hostile.length);
  for (const line of lines) assertInert(line.replace(/^- (Docs|Chore): /, '- ').replace(/ \([0-9a-f]{7}\)$/, ''));
  assert.equal(existsSync(marker), false, 'a subject was evaluated by a shell');
  assert.equal(existsSync(join(process.cwd(), 'MARKER')), false);
  assert.equal(api.requests.length, 0);
});

// --- publish --------------------------------------------------------------------------------

test('publish creates the annotated tag on the SHA and a Release with grouped notes', async t => {
  const dir = released(t);
  const feature = commit(dir, '[Feature] Add exports');
  const fix = commit(dir, '[Fix] Handle empty lists');
  const docs = commit(dir, '[Docs] Explain exports');
  const other = commit(dir, 'Untyped subject');
  const api = await fakeGitHub(t, { seed: dir });
  const result = await publish(dir, api, ['--sha', other, '--version', '1.3.0']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'published');
  assert.equal(JSON.parse(result.stdout).release, 'created');
  assert.ok(!result.stdout.includes(token) && !result.stderr.includes(token), 'the token was printed');

  assert.deepEqual(api.writes().map(r => `${r.method} ${r.path}`), [
    'POST /repos/acme/app/git/tags',
    'POST /repos/acme/app/git/refs',
    'POST /repos/acme/app/releases'
  ]);
  for (const request of api.requests) assert.equal(request.authorization, `Bearer ${token}`);
  const [tagRequest, refRequest, releaseRequest] = api.writes();
  assert.deepEqual(tagRequest.body, { tag: 'v1.3.0', message: 'Release v1.3.0', object: other, type: 'commit' });
  assert.equal(refRequest.body.ref, 'refs/tags/v1.3.0');
  assert.equal(api.tagObjects.get(refRequest.body.sha).object.sha, other);
  assert.equal(releaseRequest.body.tag_name, 'v1.3.0');
  assert.equal(releaseRequest.body.name, 'v1.3.0');
  assert.equal(releaseRequest.body.draft, false);
  assert.equal(releaseRequest.body.prerelease, false);
  assert.equal(releaseRequest.body.make_latest, 'true');
  assert.equal(releaseRequest.body.body, [
    '## Features', '', `- Add exports (${feature.slice(0, 7)})`, '',
    '## Fixes', '', `- Handle empty lists (${fix.slice(0, 7)})`, '',
    '## Other', '', `- Untyped subject (${other.slice(0, 7)})`, `- Docs: Explain exports (${docs.slice(0, 7)})`, ''
  ].join('\n'));
});

test('publish is idempotent: a tag on the same SHA exits 0 and writes nothing more', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Feature] A');
  const api = await fakeGitHub(t, { seed: dir });
  assert.equal((await publish(dir, api, ['--sha', sha, '--version', '1.3.0'])).code, 0);
  const writes = api.writes().length;
  const again = await publish(dir, api, ['--sha', sha, '--version', '1.3.0']);
  assert.equal(again.code, 0, again.stderr);
  assert.equal(JSON.parse(again.stdout).status, 'already published');
  assert.equal(JSON.parse(again.stdout).release, 'existed');
  assert.equal(api.writes().length, writes);
});

test('publish creates only the missing Release when the tag is already on the SHA', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  api.addAnnotatedTag('v1.2.4', sha);
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'already published');
  assert.deepEqual(api.writes().map(r => `${r.method} ${r.path}`), ['POST /repos/acme/app/releases']);

  const lightweight = await fakeGitHub(t);
  lightweight.refs.set('v1.2.4', { sha, type: 'commit' });
  const second = await publish(dir, lightweight, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(second.code, 0, second.stderr);
  assert.deepEqual(lightweight.writes().map(r => r.path), ['/repos/acme/app/releases']);
});

test('publish fails closed and writes nothing when the tag points at another SHA', async t => {
  const dir = released(t);
  const first = commit(dir, '[Fix] A');
  const second = commit(dir, '[Fix] B');
  const api = await fakeGitHub(t);
  api.addAnnotatedTag('v1.2.4', first);
  const result = await publish(dir, api, ['--sha', second, '--version', '1.2.4']);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /v1\.2\.4 already points at [0-9a-f]{40}.*nothing was written/);
  assert.deepEqual(api.writes(), []);

  const lightweight = await fakeGitHub(t);
  lightweight.refs.set('v1.2.4', { sha: first, type: 'commit' });
  assert.notEqual((await publish(dir, lightweight, ['--sha', second, '--version', '1.2.4'])).code, 0);
  assert.deepEqual(lightweight.writes(), []);
});

test('publish: a tag created on another SHA between the check and the write fails without a Release', async t => {
  const dir = released(t);
  const first = commit(dir, '[Fix] A');
  const second = commit(dir, '[Fix] B');
  const api = await fakeGitHub(t);
  api.hooks['POST /repos/acme/app/git/tags'] = () => { api.addAnnotatedTag('v1.2.4', first); };
  const result = await publish(dir, api, ['--sha', second, '--version', '1.2.4']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /v1\.2\.4 was created concurrently on [0-9a-f]{40}/);
  assert.equal(api.release('v1.2.4'), undefined);
  assert.equal(api.writes().filter(r => r.path.endsWith('/releases')).length, 0);
});

test('publish: a tag created on the same SHA between the check and the write still gets its Release', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  api.hooks['POST /repos/acme/app/git/tags'] = () => { api.addAnnotatedTag('v1.2.4', sha); };
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'already published');
  assert.ok(api.release('v1.2.4'));
});

test('publish reports GitHub\'s message for a 422 on the ref that is not a race', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  api.hooks['POST /repos/acme/app/git/refs'] = () => ({ status: 422, body: { message: 'Object does not exist' } });
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /422.*Object does not exist/);
  assert.doesNotMatch(result.stderr, /null/);
});

test('publish: a Release created concurrently is reported as existed', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  api.hooks['POST /repos/acme/app/git/refs'] = () => {
    api.releases.push({ id: 99, tag_name: 'v1.2.4', name: 'v1.2.4', draft: false, html_url: 'https://github.example/r/99' });
  };
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(result.code, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.release, 'existed');
  assert.equal(output.url, 'https://github.example/r/99');

  const failing = await fakeGitHub(t);
  failing.hooks['POST /repos/acme/app/releases'] = () => ({ status: 422, body: { message: 'Validation Failed' } });
  const second = await publish(dir, failing, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(second.code, 1);
  assert.match(second.stderr, /422.*Validation Failed/);
});

test('publish fails closed on a draft Release for the tag and writes nothing', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  api.releases.push({ id: 7, tag_name: 'v1.2.4', name: 'draft', draft: true });
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.2.4']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /draft Release .*v1\.2\.4.*nothing was written/);
  assert.deepEqual(api.writes(), []);
  assert.ok(api.requests.some(r => r.path.startsWith('/repos/acme/app/releases?')), 'the Release list was read');
});

test('publish marks the Release latest only when no higher app tag is known', async t => {
  const dir = released(t);
  git(dir, 'checkout', '-q', '-b', 'next-major');
  commit(dir, '[Feature] BREAKING: elsewhere');
  tag(dir, 'v2.0.0');
  git(dir, 'checkout', '-q', 'main');
  const sha = commit(dir, '[Feature] A');
  const api = await fakeGitHub(t, { seed: dir });
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.3.0']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(api.release('v1.3.0').make_latest, 'false');

  // A version that already exists anywhere is refused.
  tag(dir, 'v1.4.0', 'next-major');
  const again = await publish(dir, api, ['--sha', commit(dir, '[Fix] B'), '--version', '1.4.0']);
  assert.equal(again.code, 1);
  assert.match(again.stderr, /v1\.4\.0 already points at/);
});

test('publish validates every input before any request', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const api = await fakeGitHub(t);
  const cases = [
    ['--sha', sha.slice(0, 7), '--version', '1.2.4'],
    ['--sha', sha.toUpperCase(), '--version', '1.2.4'],
    ['--sha', `${sha};id`, '--version', '1.2.4'],
    ['--sha', sha, '--version', 'v1.2.4'],
    ['--sha', sha, '--version', '1.2'],
    ['--sha', sha, '--version', '1.2.4-rc.1'],
    ['--sha', sha, '--version', '01.2.4'],
    ['--sha', sha],
    ['--version', '1.2.4'],
    ['--sha', 'f'.repeat(40), '--version', '1.2.4'],
    ['--sha', sha, '--version', '1.2.3'],
    ['--sha', sha, '--version', '1.0.0']
  ];
  for (const args of cases) {
    const result = await publish(dir, api, args);
    assert.notEqual(result.code, 0, args.join(' '));
    assert.equal(result.stdout, '', args.join(' '));
  }
  for (const repoName of ['acme', 'acme/app/x', '../app', 'acme/..', 'ac me/app', 'acme/app?x=1', '-acme/app']) {
    const result = await run(['publish', '--repo-dir', dir, '--repo', repoName, '--api-url', api.url, '--sha', sha, '--version', '1.2.4'], { GITHUB_TOKEN: token });
    assert.notEqual(result.code, 0, repoName);
  }
  const noToken = await publish(dir, api, ['--sha', sha, '--version', '1.2.4'], {});
  assert.notEqual(noToken.code, 0);
  assert.match(noToken.stderr, /GITHUB_TOKEN/);
  assert.equal(api.requests.length, 0);
});

test('publish refuses to send the token to a plain-http API that is not loopback', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Fix] A');
  const result = await run(['publish', '--repo-dir', dir, '--repo', 'acme/app', '--sha', sha, '--version', '1.2.4', '--api-url', 'http://api.example.invalid'], { GITHUB_TOKEN: token });
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /https/);
});

test('publish --dry-run prints the planned API calls without network or token', async t => {
  const dir = released(t);
  const sha = commit(dir, '[Feature] A');
  const api = await fakeGitHub(t);
  const result = await publish(dir, api, ['--sha', sha, '--version', '1.3.0', '--dry-run'], {});
  assert.equal(result.code, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.tag, 'v1.3.0');
  assert.equal(plan.sha, sha);
  assert.deepEqual(plan.calls.map(call => `${call.method} ${call.path}`), [
    'GET /repos/acme/app/git/matching-refs/tags/v',
    'GET /repos/acme/app/git/ref/tags/v1.3.0',
    'GET /repos/acme/app/releases/tags/v1.3.0',
    'GET /repos/acme/app/releases?per_page=100',
    'POST /repos/acme/app/git/tags',
    'POST /repos/acme/app/git/refs',
    'POST /repos/acme/app/releases'
  ]);
  assert.equal(api.requests.length, 0);
});

test('publish of a first version lists all first-parent commits in the notes', async t => {
  const dir = repo(t);
  const a = commit(dir, '[Feature] Start');
  tag(dir, 'contracts-v0.44.0');
  const b = commit(dir, '[Fix] Then');
  const api = await fakeGitHub(t, { seed: dir });
  const result = await publish(dir, api, ['--sha', b, '--version', '1.0.0']);
  assert.equal(result.code, 0, result.stderr);
  const notes = api.release('v1.0.0').body;
  assert.match(notes, new RegExp(`- Start \\(${a.slice(0, 7)}\\)`));
  assert.match(notes, new RegExp(`- Then \\(${b.slice(0, 7)}\\)`));
});

test('the CLI prints usage and exits 2 without a command', async () => {
  const result = await run([]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /usage/i);
});
