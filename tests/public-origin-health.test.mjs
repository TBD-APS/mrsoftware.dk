import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkPublicHealth, publicHealthUrl } from '../tools/public-origin-health.mjs';

const healthUrl = 'https://mrsoftware.dk/health';
const revision = '75e50a71736ecfd26ab4a257bd27897875ec7954';

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
}

test('the public origin health check is a single GET with no redirects', async () => {
  assert.equal(publicHealthUrl, healthUrl);
  let seen;
  const result = await checkPublicHealth(async (url, options) => {
    seen = { url, options };
    return jsonResponse({ status: 'ok', site: 'mrsoftware', mode: 'azure-public-minimum', revision });
  });
  assert.equal(seen.url, healthUrl);
  assert.equal(seen.options.method, 'GET');
  assert.equal(seen.options.redirect, 'error');
  assert.equal(seen.options.cache, 'no-store');
  assert.ok(seen.options.signal instanceof AbortSignal);
  assert.equal(seen.options.signal.aborted, false);
  assert.deepEqual(seen.options.headers, { Accept: 'application/json', 'Cache-Control': 'no-cache' });
  assert.deepEqual(Object.keys(seen.options).sort(), ['cache', 'headers', 'method', 'redirect', 'signal']);
  assert.deepEqual(result, { url: healthUrl, status: 200, revision, mode: 'azure-public-minimum' });
});

test('a revision without a mode still passes', async () => {
  const result = await checkPublicHealth(async () => jsonResponse({ revision: 'serving' }));
  assert.deepEqual(result, { url: healthUrl, status: 200, revision: 'serving' });
});

test('non-200 responses fail without reading the body', async () => {
  for (const status of [301, 302, 404, 500]) {
    let read = false;
    let cancelled = false;
    await assert.rejects(checkPublicHealth(async () => ({
      status,
      headers: new Headers({ location: 'https://example.invalid/health' }),
      body: { cancel: () => { cancelled = true; } },
      arrayBuffer: async () => { read = true; return new ArrayBuffer(0); },
    })), new RegExp(`HTTP ${status}`));
    assert.equal(read, false);
    assert.equal(cancelled, true);
  }
});

test('invalid JSON, a blank revision and an oversized body fail loudly', async () => {
  await assert.rejects(checkPublicHealth(async () => jsonResponse('<html>down</html>')), /invalid JSON/);
  await assert.rejects(checkPublicHealth(async () => jsonResponse({ status: 'ok' })), /no revision/);
  await assert.rejects(checkPublicHealth(async () => jsonResponse({ revision: '' })), /no revision/);
  await assert.rejects(checkPublicHealth(async () => jsonResponse({ revision: '   ' })), /no revision/);
  await assert.rejects(checkPublicHealth(async () => jsonResponse({ revision: 75 })), /no revision/);
  await assert.rejects(checkPublicHealth(async () => jsonResponse(null)), /no revision/);
  await assert.rejects(checkPublicHealth(async () => new Response('x'.repeat(16_385), {
    status: 200, headers: { 'content-type': 'application/json' },
  })), /too large \(16385 bytes\)/);
  let read = false;
  await assert.rejects(checkPublicHealth(async () => ({
    status: 200,
    headers: new Headers({ 'content-length': '16385' }),
    body: { cancel: () => {} },
    arrayBuffer: async () => { read = true; return new ArrayBuffer(0); },
  })), /too large \(16385 bytes\)/);
  assert.equal(read, false);
});

test('transport failures, including a refused redirect, propagate', async () => {
  await assert.rejects(checkPublicHealth(async () => {
    throw new TypeError('redirect mode is set to error');
  }), /redirect mode is set to error/);
});

test('the scheduled workflow is GET-only, pinned, read-only and secret-free', async () => {
  const workflow = await readFile(new URL('../.github/workflows/public-origin-health.yml', import.meta.url), 'utf8');
  const source = await readFile(new URL('../tools/public-origin-health.mjs', import.meta.url), 'utf8');
  assert.match(workflow, /^name: Public origin health\n/);
  assert.match(workflow, /schedule:\n {4}- cron: '41 \* \* \* \*'\n {2}workflow_dispatch:\n/);
  assert.match(workflow, /^permissions:\n {2}contents: read\n$/m);
  assert.equal([...workflow.matchAll(/^permissions:/gm)].length, 1);
  assert.match(workflow, /group: public-origin-health\n {2}cancel-in-progress: false/);
  assert.match(workflow, /timeout-minutes: 5/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /node-version: '22\.23\.5'/);
  assert.match(workflow, /name: GET https:\/\/mrsoftware\.dk\/health\n {8}run: node tools\/public-origin-health\.mjs\n$/);
  assert.doesNotMatch(workflow, /secrets\.|write-all|pull_request_target|workflow_call|contents: write|id-token|curl |wget |POST|PUT|PATCH|DELETE/);
  const uses = [...workflow.matchAll(/^\s*- uses: (\S+)/gm)].map(match => match[1]);
  assert.deepEqual(uses, [
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
  ]);
  assert.match(source, /AbortSignal\.timeout\(15_000\)/);
  assert.match(source, /redirect: 'error'/);
  assert.match(source, /method: 'GET'/);
  assert.match(source, /process\.exitCode = 1/);
  assert.doesNotMatch(source, /process\.env\.(?!GITHUB_STEP_SUMMARY)|secrets|Authorization|child_process|curl |wget /);
});
