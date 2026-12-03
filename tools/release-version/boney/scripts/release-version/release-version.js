#!/usr/bin/env node
// release-version: the app version for a production deploy, from first-parent `[Type] Subject`
// commits since the last `v<major>.<minor>.<patch>` tag. Node 22+, no npm dependencies.
// Rules and usage: docs/deploy.md, "Versioning".
//
//   next    [--initial <x.y.z>] [--major] [--repo-dir <dir>]
//   publish --sha <40-hex> --version <x.y.z> --repo <owner/name> [--dry-run] [--repo-dir <dir>] [--api-url <url>]
//
// Commit subjects are untrusted. They are read from git through argv (never a shell) and are
// escaped before they reach Markdown. GITHUB_TOKEN is read from the environment and never printed.
// This file is ASCII on purpose: invisible characters are written as \u escapes.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const COMMIT_LIMIT = 200;
export const SUBJECT_LIMIT = 200;
const NOTES_LIMIT = 100_000;
const PAGE_LIMIT = 20;
const DEFAULT_API = 'https://api.github.com';
const ZWSP = '\u200b';
const ELLIPSIS = '\u2026';
const FULL_CLONE = 'release-version needs a full clone: actions/checkout fetch-depth: 0 (it fetches the tags too)';

const NUMBER = '(0|[1-9][0-9]{0,8})';
const SEMVER = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}$`);
const APP_TAG = new RegExp(`^v${NUMBER}\\.${NUMBER}\\.${NUMBER}$`);
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
// C0/C1 controls, Arabic letter mark, zero-width and bidi controls, line/paragraph separators,
// word joiner, BOM, and the Unicode tag block U+E0000-U+E007F (as UTF-16 surrogate pairs).
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\ufeff]|\udb40[\udc00-\udc7f]/g;

const TYPES = new Map([
  ['Feature', 'minor'], ['Improvement', 'minor'],
  ['Fix', 'patch'], ['Bug', 'patch'], ['Security', 'patch'], ['Hotfix', 'patch'], ['Refactor', 'patch'],
  ['Infra', 'patch'], ['Docs', 'patch'], ['Chore', 'patch'], ['Test', 'patch'], ['Release', 'patch']
].map(([type, bump]) => [type.toLowerCase(), { type, bump }]));
const RANK = { patch: 1, minor: 2, major: 3 };
const GROUPS = [
  ['Features', new Set(['Feature', 'Improvement'])],
  ['Fixes', new Set(['Fix', 'Bug', 'Security', 'Hotfix'])],
  ['Other', null]
];

const USAGE = `usage:
  release-version next [--initial <x.y.z>] [--major] [--repo-dir <dir>]
  release-version publish --sha <full sha> --version <x.y.z> --repo <owner/name> [--dry-run] [--repo-dir <dir>] [--api-url <url>]`;

class UsageError extends Error {}
class Failure extends Error {}

// --- version rules ----------------------------------------------------------------------------

export function parseVersion(text) {
  const match = SEMVER.exec(text);
  return match ? match.slice(1, 4).map(Number) : null;
}

export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

const highest = versions => versions.reduce((best, version) => best === null || compareVersions(version, best) > 0 ? version : best, null);

export function bumpVersion(version, bump) {
  const [major, minor, patch] = parseVersion(version);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

// The `[Type]` prefix of a squash-merge subject. Unknown or missing types are a patch, typed Other.
export function classify(subject) {
  const match = /^\[([A-Za-z]+)\]\s*/.exec(subject);
  const known = match && TYPES.get(match[1].toLowerCase());
  const breaking = subject.includes('BREAKING:');
  if (!known) return { type: 'Other', bump: breaking ? 'major' : 'patch', rest: subject, known: false };
  return { type: known.type, bump: breaking ? 'major' : known.bump, rest: subject.slice(match[0].length), known: true };
}

export function highestBump(commits, major = false) {
  if (major) return 'major';
  return commits.map(commit => classify(commit.subject).bump).reduce((best, bump) => RANK[bump] > RANK[best] ? bump : best, 'patch');
}

// --- untrusted text ---------------------------------------------------------------------------

// Renders an untrusted commit subject as inert Markdown text for one list item: no links, images,
// HTML, mentions, autolinks, cross-repository references, code spans, tables, emphasis, math,
// block markers or invisible and terminal control characters. Same-repository references such as
// (#123) stay live on purpose.
export function escapeSubject(subject) {
  let text = String(subject).replace(/[\t\n\r\f\v]/g, ' ').replace(INVISIBLE, '').trim();
  const chars = Array.from(text);
  if (chars.length > SUBJECT_LIMIT) text = chars.slice(0, SUBJECT_LIMIT - 1).join('') + ELLIPSIS;
  return text
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[`*_[\]!|~${}]/g, character => `\\${character}`)
    .replace(/@/g, `@${ZWSP}`)
    .replace(/:\/\//g, `:${ZWSP}//`)
    .replace(/www\./gi, match => `${match.slice(0, 3)}${ZWSP}.`)
    .replace(/(?<=[^\s(])#/g, `${ZWSP}#`)
    .replace(/^[#+=-]/, marker => `\\${marker}`)
    .replace(/^([0-9]{1,9})([.)])/, '$1\\$2');
}

// Notes grouped as Features, Fixes and Other. When they would exceed NOTES_LIMIT they stop at a
// clean prefix and end with a count of the commits not listed.
export function renderNotes(commits, totalCommits = commits.length) {
  const groups = GROUPS.map(([title]) => [title, []]);
  for (const commit of commits) {
    const { type, rest, known } = classify(commit.subject);
    const index = GROUPS.findIndex(([, types]) => types === null || types.has(type));
    const text = index === 2 && known ? `${type}: ${escapeSubject(rest)}` : escapeSubject(index === 2 ? commit.subject : rest);
    groups[index][1].push(`- ${text} (${commit.sha.slice(0, 7)})`);
  }
  let length = 0;
  let listed = 0;
  let full = false;
  const sections = [];
  for (const [title, lines] of groups) {
    if (full || !lines.length) continue;
    const kept = [];
    for (const line of lines) {
      if (length + line.length + title.length + 8 > NOTES_LIMIT) { full = true; break; }
      length += line.length + 1;
      kept.push(line);
    }
    if (kept.length) {
      length += title.length + 6;
      listed += kept.length;
      sections.push(`## ${title}\n\n${kept.join('\n')}\n`);
    }
  }
  if (!sections.length) sections.push('No changes listed.\n');
  if (totalCommits > listed) sections.push(`${ELLIPSIS}and ${totalCommits - listed} more commits are not listed.\n`);
  return sections.join('\n');
}

// --- git --------------------------------------------------------------------------------------

function git(dir, args) {
  try {
    return execFileSync('git', ['-C', dir, '-c', 'core.quotepath=off', '-c', 'i18n.logOutputEncoding=UTF-8', ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    });
  } catch (error) {
    const detail = String(error.stderr || error.message).trim().split('\n')[0];
    throw new Failure(`git ${args[0]} failed in ${dir}: ${detail}`);
  }
}

// A shallow clone hides older commits and tags, so the version could silently restart.
function requireFullClone(dir) {
  if (git(dir, ['rev-parse', '--is-shallow-repository']).trim() === 'true') {
    throw new Failure(`${dir} is a shallow clone; ${FULL_CLONE}`);
  }
}

// Every exact app tag in the clone: name -> object id (the tag object, or the commit for a
// lightweight tag). Package tags (contracts-v1.0.0), non-SemVer (v1.2) and pre-release
// (v1.2.3-rc.1) tags are not app releases.
function appTags(dir) {
  const tags = new Map();
  for (const line of git(dir, ['for-each-ref', '--format=%(refname:strip=2) %(objectname)', 'refs/tags/v*']).split('\n')) {
    const [name, object] = line.split(' ');
    if (APP_TAG.test(name ?? '')) tags.set(name, object);
  }
  return tags;
}

// The highest app release reachable from `rev`, which need not be the nearest one. When app tags
// exist but none is reachable (an orphan branch or incomplete history), it refuses rather than
// start a second version line.
function lastRelease(dir, rev, label, exclude) {
  const reachable = git(dir, ['tag', '--merged', rev, '--list', 'v*']).split('\n')
    .filter(name => APP_TAG.test(name) && name !== exclude).map(name => name.slice(1));
  const previous = highest(reachable);
  if (previous === null) {
    const elsewhere = highest([...appTags(dir).keys()].filter(name => name !== exclude).map(name => name.slice(1)));
    if (elsewhere !== null) {
      throw new Failure(`app tag v${elsewhere} exists but is not reachable from ${label}, nor is any other app tag (orphan branch or incomplete history); refusing to start a new version line, even with --initial`);
    }
  }
  return previous;
}

function localTagCommit(dir, tag) {
  return appTags(dir).has(tag) ? git(dir, ['rev-parse', '--verify', `refs/tags/${tag}^{commit}`]).trim() : null;
}

function firstParentCommits(dir, previous, rev) {
  const range = previous ? `refs/tags/v${previous}..${rev}` : rev;
  return git(dir, ['log', '-z', '--first-parent', '--format=%H %s', range, '--']).split('\0')
    .filter(Boolean)
    .map(record => {
      const space = record.indexOf(' ');
      return space < 0 ? { sha: record, subject: '' } : { sha: record.slice(0, space), subject: record.slice(space + 1) };
    });
}

// --- next -------------------------------------------------------------------------------------

export function next({ repoDir = '.', initial, major = false }) {
  if (initial !== undefined && !parseVersion(initial)) throw new UsageError(`--initial must be <major>.<minor>.<patch>, got ${JSON.stringify(initial)}`);
  git(repoDir, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  requireFullClone(repoDir);
  const previous = lastRelease(repoDir, 'HEAD', 'HEAD');
  let commits;
  let version;
  let bump;
  if (previous === null) {
    if (initial === undefined) {
      throw new Failure('no v<major>.<minor>.<patch> tag is reachable from HEAD; pass --initial <x.y.z> for the first version (v1.0.0 for an app already in production, v0.1.0 otherwise)');
    }
    commits = firstParentCommits(repoDir, null, 'HEAD');
    version = initial;
    bump = 'initial';
  } else {
    commits = firstParentCommits(repoDir, previous, 'HEAD');
    bump = commits.length ? highestBump(commits, major) : null;
    version = bump ? bumpVersion(previous, bump) : null;
  }
  return {
    version,
    previous,
    bump,
    commits: commits.slice(0, COMMIT_LIMIT).map(({ sha, subject }) => ({ sha, subject, type: classify(subject).type })),
    totalCommits: commits.length,
    truncated: commits.length > COMMIT_LIMIT
  };
}

// --- GitHub -----------------------------------------------------------------------------------

function apiBase(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new UsageError('--api-url must be an absolute URL');
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new UsageError('--api-url must use https (plain http only for a loopback test server)');
  }
  if (url.username || url.password || url.search || url.hash) throw new UsageError('--api-url must not carry credentials, a query or a fragment');
  return url.href.replace(/\/+$/, '');
}

const apiMessage = data => typeof data?.message === 'string' ? escapeSubject(data.message).slice(0, 200) : '';

function github(base, token) {
  const request = async (method, path, body, { allowNotFound = false, allowUnprocessable = false } = {}) => {
    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'user-agent': 'release-version',
          'x-github-api-version': '2022-11-28',
          ...(body ? { 'content-type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (error) {
      throw new Failure(`GitHub API ${method} ${path} failed: ${error.message}`);
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    const result = { status: response.status, data, link: response.headers.get('link') ?? '' };
    if (response.ok) return result;
    if ((response.status === 404 && allowNotFound) || (response.status === 422 && allowUnprocessable)) return result;
    const message = apiMessage(data);
    throw new Failure(`GitHub API ${method} ${path} answered ${response.status}${message ? `: ${message}` : ''}`);
  };
  // Follows `Link: rel="next"` within the same API root until the list ends or `stop` matches.
  // A list it cannot read to the end fails: a partial tag or Release list would let publish
  // miss a newer release and mint a lower or duplicate version.
  request.list = async (path, stop = () => false) => {
    const items = [];
    for (let page = 0; path; page++) {
      if (page === PAGE_LIMIT) throw new Failure(`GitHub API list ${path} has more than ${PAGE_LIMIT} pages; nothing was written`);
      const { data, link } = await request('GET', path);
      if (!Array.isArray(data)) throw new Failure(`GitHub API GET ${path} did not answer a list`);
      items.push(...data);
      if (data.some(stop)) break;
      const nextUrl = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1];
      if (nextUrl && !nextUrl.startsWith(`${base}/`)) {
        throw new Failure(`GitHub API GET ${path} points its next page outside the API root; nothing was written`);
      }
      path = nextUrl ? nextUrl.slice(base.length) : null;
    }
    return items;
  };
  return request;
}

// The commit a tag ref points at, peeling annotated tags. null when the tag does not exist.
async function taggedCommit(request, repoPath, tag) {
  const ref = await request('GET', `${repoPath}/git/ref/tags/${tag}`, undefined, { allowNotFound: true });
  if (ref.status === 404) return null;
  const exact = Array.isArray(ref.data) ? ref.data.find(item => item.ref === `refs/tags/${tag}`) : ref.data;
  if (!exact) return null;
  let object = exact.object;
  for (let depth = 0; object?.type === 'tag' && depth < 5; depth++) {
    object = (await request('GET', `${repoPath}/git/tags/${object.sha}`)).data.object;
  }
  if (object?.type !== 'commit' || !SHA.test(object.sha ?? '')) throw new Failure(`tag ${tag} does not point at a commit; nothing was written`);
  return object.sha;
}

// The Release for a tag. GET /releases/tags/{tag} never returns a draft, so a miss is checked
// against the Release list, which does.
async function findRelease(request, repoPath, tag) {
  const direct = await request('GET', `${repoPath}/releases/tags/${tag}`, undefined, { allowNotFound: true });
  if (direct.status !== 404) return direct.data;
  const listed = await request.list(`${repoPath}/releases?per_page=100`, release => release?.tag_name === tag);
  return listed.find(release => release?.tag_name === tag) ?? null;
}

// --- publish ----------------------------------------------------------------------------------

export async function publish({ repoDir = '.', sha, version, repo, dryRun = false, apiUrl }) {
  if (sha === undefined || version === undefined || repo === undefined) throw new UsageError('publish needs --sha, --version and --repo');
  if (!SHA.test(sha)) throw new UsageError('--sha must be a full 40-character lowercase hex commit SHA');
  if (!parseVersion(version)) throw new UsageError('--version must be <major>.<minor>.<patch> without a leading v');
  if (!REPO.test(repo) || repo.endsWith('/.') || repo.endsWith('/..')) throw new UsageError('--repo must be <owner>/<name>');
  const base = apiBase(apiUrl ?? process.env.RELEASE_VERSION_API_URL ?? DEFAULT_API);
  const token = process.env.GITHUB_TOKEN;
  if (!dryRun && !token) throw new Failure('GITHUB_TOKEN is not set; publish needs a token with contents: write');

  // Local checks first: nothing below reaches the network until they pass.
  git(repoDir, ['cat-file', '-e', `${sha}^{commit}`]);
  requireFullClone(repoDir);
  const tag = `v${version}`;
  const previous = lastRelease(repoDir, sha, sha, tag);
  if (previous !== null && compareVersions(version, previous) <= 0) {
    throw new Failure(`${tag} is not greater than v${previous}, the last release reachable from ${sha}; nothing was written`);
  }
  const local = localTagCommit(repoDir, tag);
  if (local !== null && local !== sha) throw new Failure(`${tag} already points at ${local} in ${repoDir}, not ${sha}; nothing was written`);
  const commits = firstParentCommits(repoDir, previous, sha);
  if (!commits.length) throw new Failure(`${sha} has no first-parent commits since v${previous}; nothing to release`);
  const notes = renderNotes(commits.slice(0, COMMIT_LIMIT), commits.length);
  const localTags = appTags(repoDir);
  const latest = known => compareVersions(version, highest([...known].map(name => name.slice(1))) ?? version) >= 0 ? 'true' : 'false';

  const repoPath = `/repos/${repo}`;
  const tagBody = { tag, message: `Release ${tag}`, object: sha, type: 'commit' };
  const releaseBody = { tag_name: tag, name: tag, body: notes, draft: false, prerelease: false, make_latest: latest(localTags.keys()) };

  if (dryRun) {
    return {
      dryRun: true,
      repo,
      tag,
      sha,
      apiUrl: base,
      calls: [
        { method: 'GET', path: `${repoPath}/git/matching-refs/tags/v`, note: 'fail if a remote app tag is missing or different in the local clone' },
        { method: 'GET', path: `${repoPath}/git/ref/tags/${tag}`, note: 'stop if the tag is on this SHA; fail if it is on another' },
        { method: 'GET', path: `${repoPath}/releases/tags/${tag}`, note: 'an existing Release is kept' },
        { method: 'GET', path: `${repoPath}/releases?per_page=100`, note: 'fail on a draft Release for the tag' },
        { method: 'POST', path: `${repoPath}/git/tags`, body: tagBody },
        { method: 'POST', path: `${repoPath}/git/refs`, body: { ref: `refs/tags/${tag}`, sha: '<sha of the new tag object>' } },
        { method: 'POST', path: `${repoPath}/releases`, body: releaseBody, note: 'make_latest also counts the remote app tags' }
      ]
    };
  }

  const request = github(base, token);
  // The local clone must know every remote app release, or it could mint a lower or duplicate one.
  const remoteTags = new Map();
  for (const ref of await request.list(`${repoPath}/git/matching-refs/tags/v`)) {
    const name = String(ref?.ref ?? '').replace(/^refs\/tags\//, '');
    if (APP_TAG.test(name)) remoteTags.set(name, ref.object?.sha);
  }
  for (const [name, object] of remoteTags) {
    if (name === tag) continue;
    if (!localTags.has(name)) throw new Failure(`remote tag ${name} is not in the local clone; fetch the tags (${FULL_CLONE}); nothing was written`);
    if (localTags.get(name) !== object) throw new Failure(`${name} differs between GitHub and the local clone; nothing was written`);
  }
  releaseBody.make_latest = latest(new Set([...localTags.keys(), ...remoteTags.keys()]));

  let status = 'published';
  const existing = await taggedCommit(request, repoPath, tag);
  if (existing !== null && existing !== sha) {
    throw new Failure(`${tag} already points at ${existing}, not ${sha}; nothing was written`);
  }
  let found = await findRelease(request, repoPath, tag);
  if (found?.draft) {
    throw new Failure(`a draft Release for ${tag} exists (id ${Number(found.id) || 'unknown'}); publish or delete it by hand; nothing was written`);
  }
  if (existing === sha) {
    status = 'already published';
  } else {
    const tagObject = await request('POST', `${repoPath}/git/tags`, tagBody);
    const ref = await request('POST', `${repoPath}/git/refs`, { ref: `refs/tags/${tag}`, sha: tagObject.data.sha }, { allowUnprocessable: true });
    if (ref.status === 422) {
      // Either another run created the tag between our check and our write, or GitHub refused.
      const raced = await taggedCommit(request, repoPath, tag);
      if (raced === null) {
        const message = apiMessage(ref.data);
        throw new Failure(`GitHub API POST ${repoPath}/git/refs answered 422${message ? `: ${message}` : ''}; no ref or Release was written`);
      }
      if (raced !== sha) throw new Failure(`${tag} was created concurrently on ${raced}, not ${sha}; no Release was written`);
      status = 'already published';
    }
  }
  let release = 'existed';
  if (!found) {
    const created = await request('POST', `${repoPath}/releases`, releaseBody, { allowUnprocessable: true });
    if (created.status === 422) {
      // Another run may have created the Release in the meantime.
      found = (await request('GET', `${repoPath}/releases/tags/${tag}`, undefined, { allowNotFound: true })).data;
      if (!found?.tag_name) {
        const message = apiMessage(created.data);
        throw new Failure(`GitHub API POST ${repoPath}/releases answered 422${message ? `: ${message}` : ''}`);
      }
    } else {
      found = created.data;
      release = 'created';
    }
  }
  return { status, tag, sha, release, url: found?.html_url ?? null };
}

// --- CLI --------------------------------------------------------------------------------------

export async function main(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const [command, ...rest] = argv;
  const redact = text => process.env.GITHUB_TOKEN ? String(text).split(process.env.GITHUB_TOKEN).join('***') : String(text);
  try {
    let result;
    if (command === 'next') {
      const { values } = parseArgs({ args: rest, strict: true, allowPositionals: false, options: {
        initial: { type: 'string' }, major: { type: 'boolean' }, 'repo-dir': { type: 'string' }
      } });
      result = next({ repoDir: values['repo-dir'], initial: values.initial, major: values.major });
    } else if (command === 'publish') {
      const { values } = parseArgs({ args: rest, strict: true, allowPositionals: false, options: {
        sha: { type: 'string' }, version: { type: 'string' }, repo: { type: 'string' }, 'dry-run': { type: 'boolean' },
        'repo-dir': { type: 'string' }, 'api-url': { type: 'string' }
      } });
      result = await publish({ repoDir: values['repo-dir'], sha: values.sha, version: values.version, repo: values.repo, dryRun: values['dry-run'], apiUrl: values['api-url'] });
    } else {
      throw new UsageError(command ? `unknown command ${JSON.stringify(command)}` : 'a command is required');
    }
    stdout.write(`${redact(JSON.stringify(result))}\n`);
    return 0;
  } catch (error) {
    const usage = error instanceof UsageError || error?.code?.startsWith?.('ERR_PARSE_ARGS');
    stderr.write(`release-version: ${redact(error.message)}\n${usage ? `${USAGE}\n` : ''}`);
    return usage ? 2 : 1;
  }
}

function invokedDirectly() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) process.exitCode = await main(process.argv.slice(2));
