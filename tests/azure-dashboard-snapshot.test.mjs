import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDashboardSnapshot } from '../tools/azure-dashboard-snapshot.mjs';
import { data, graphs } from './ux/snapshot-fixture.mjs';

const container = 'https://storageaccount.blob.core.windows.net/website-dashboard-snapshot';
const clientId = '11111111-1111-4111-8111-111111111111';
const identity = { endpoint: 'http://127.0.0.1:42356/msi/token', header: 'synthetic-header' };

// Azure's identity endpoint and one private blob, as the app meets them.
function azure(blob) {
  const state = { blob, etag: '"1"', status: 200, requests: [] };
  const fetcher = async (input, init) => {
    const url = new URL(input);
    if (url.origin === new URL(identity.endpoint).origin) {
      assert.equal(url.searchParams.get('client_id'), clientId);
      assert.equal(init.headers['X-IDENTITY-HEADER'], identity.header);
      return Response.json({ access_token: 'synthetic-storage-token', expires_on: String(Math.floor(Date.now() / 1000) + 3600) });
    }
    state.requests.push({ url: url.href, ...init });
    if (state.status !== 200) return new Response('<Error>private detail</Error>', { status: state.status });
    if (init.headers['If-None-Match'] === state.etag) return new Response(null, { status: 304 });
    return new Response(state.blob, { headers: { ETag: state.etag } });
  };
  return { state, fetcher };
}
function reader(blob, options = {}) {
  const { state, fetcher } = azure(blob);
  let now = 1_000_000;
  const read = createDashboardSnapshot({ container, clientId, identity, fetcher, now: () => now, ...options });
  return { state, read, later: ms => { now += ms; } };
}
const text = (value = {}) => JSON.stringify({ data, graphs, ...value });

test('the app reads the one private file with its own identity and never follows a redirect', async () => {
  const { state, read } = reader(text());
  const snapshot = await read();
  assert.deepEqual(snapshot.data, data);
  assert.deepEqual(snapshot.graphs, graphs);
  assert.equal(snapshot.delivery, null);
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].url, container + '/snapshot.json');
  assert.equal(state.requests[0].headers.Authorization, 'Bearer synthetic-storage-token');
  assert.equal(state.requests[0].redirect, 'error');
});

test('one page load reads storage once, and a later one picks up a new snapshot', async () => {
  const { state, read, later } = reader(text());
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(first, second);
  assert.equal(await read(), first);
  assert.equal(state.requests.length, 1);
  later(60_001);
  assert.equal(await read(), first);
  assert.equal(state.requests[1].headers['If-None-Match'], '"1"');
  Object.assign(state, { blob: text({ data: { ...data, workspace: 'Newer workspace' } }), etag: '"2"' });
  later(60_001);
  assert.equal((await read()).data.workspace, 'Newer workspace');
});

test('a missing file is no snapshot, and a removed one stops being shown', async () => {
  const { state, read, later } = reader(text());
  assert.ok(await read());
  state.status = 404;
  later(60_001);
  assert.equal(await read(), null);
  state.status = 200;
  later(60_001);
  assert.deepEqual((await read()).data, data);
});

test('a refused or failing store is an error, never an old snapshot, and is tried again at once', async () => {
  const { state, read, later } = reader(text());
  await read();
  for (const status of [403, 500]) {
    state.status = status;
    later(60_001);
    await assert.rejects(read(), new RegExp('^Error: Storage answered ' + status + '\\.$'));
  }
  state.status = 200;
  assert.ok(await read());
});

test('a snapshot that cannot be trusted is refused without quoting it', async () => {
  const marker = 'SYNTHETIC_PRIVATE_VALUE';
  for (const [name, blob] of Object.entries({
    'not JSON': marker,
    'no projects': text({ data: { ...data, projects: [], marker } }),
    'no graphs': text({ graphs: { repositories: [], marker } }),
    'totals that do not add up': text({ data: { ...data, marker, portfolio: { ...data.portfolio, completed: 999 } } }),
    'an invalid delivery forecast': text({ delivery: { version: 2, marker } }),
    'synthetic errors': text({ errors: { kind: 'synthetic', version: 1, marker } }),
    'too large': JSON.stringify({ data, graphs, padding: marker.repeat(400_000) }),
  })) {
    await assert.rejects(reader(blob).read(), error => !error.message.includes(marker), name);
  }
});

test('the app refuses to start with an address or an identity it must not use', () => {
  const options = { container, clientId, identity };
  for (const wrong of [
    { container: undefined }, { container: container + '?sig=secret' }, { container: 'http://storageaccount.blob.core.windows.net/website-dashboard-snapshot' },
    { container: 'https://example.test/website-dashboard-snapshot' }, { clientId: undefined }, { clientId: 'dashboard' }, { identity: {} },
  ]) assert.throws(() => createDashboardSnapshot({ ...options, ...wrong }), /snapshot container|own identity/);
});

test('the bundle command writes the one file to upload, outside the repository and without printing it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'dashboard-bundle-'));
  const bundle = (...args) => spawnSync(process.execPath, ['tools/dashboard-snapshot.mjs', 'bundle', ...args], { encoding: 'utf8' });
  try {
    const source = join(folder, 'reviewed'), target = join(folder, 'snapshot.json');
    await mkdir(source);
    await writeFile(join(source, 'data.json'), JSON.stringify(data));
    await writeFile(join(source, 'graphs.json'), JSON.stringify(graphs));
    await writeFile(join(source, 'errors.json'), JSON.stringify({ version: 1, kind: 'reviewed', linear: { state: 'denied', detail: 'private' } }));
    const written = bundle(source, target);
    assert.equal(written.status, 0, written.stderr);
    assert.ok(!written.stdout.includes(data.workspace));
    assert.equal((await stat(target)).mode & 0o777, 0o600);
    const snapshot = await reader(await readFile(target, 'utf8')).read();
    assert.deepEqual(snapshot.data, data);
    assert.equal(snapshot.errors.linear.state, 'denied');
    assert.notEqual(bundle(source, target).status, 0, 'an existing file is not replaced');
    assert.notEqual(bundle(source, '.local/snapshot.json').status, 0, 'the repository is public');
    await writeFile(join(source, 'data.json'), JSON.stringify({ ...data, portfolio: { ...data.portfolio, remaining: 999 } }));
    assert.notEqual(bundle(source, join(folder, 'wrong.json')).status, 0);
    await assert.rejects(stat(join(folder, 'wrong.json')), { code: 'ENOENT' });
  } finally { await rm(folder, { recursive: true, force: true }); }
});
