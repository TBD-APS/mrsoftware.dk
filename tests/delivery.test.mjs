import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { checkDelivery, projection, portfolio } from '../dashboard/delivery-model.js';
import { readDelivery, unpackSnapshot } from '../tools/dashboard-snapshot.mjs';
import { sampleDelivery } from './ux/delivery-fixture.mjs';
import { data, graphs } from './ux/snapshot-fixture.mjs';
import { startSite } from '../tools/ux-site.mjs';

test('Delivery uses the full inventory once, including shared and unmatched work', () => {
  const { daily } = checkDelivery(sampleDelivery());
  const total = portfolio(daily.rows);
  assert.equal(total.open.at(-1), 32);
  assert.equal(total.left.at(-1), 29);
  assert.equal(total.done, 5);
  assert.equal(total.new, 12);
  for (const [days, extra] of [[30, 9], [60, 5.5], [90, 13 / 3]]) {
    const p = projection(daily.rows[0], daily.date, days);
    assert.ok(Math.abs(p.gap - extra) < 1e-8);
    assert.equal(p.fixed, '2026-08-03');
    assert.equal(p.recent, p.fixed);
    assert.equal(p.net, 'Growing');
  }
  assert.equal(projection(daily.rows[0], daily.date, 30, false).gap, 6);
  assert.equal(projection(daily.rows[1], daily.date, 30), null);
  assert.equal(projection(daily.rows[2], daily.date, 30).fixed, 'No completions');
  const stalled = projection({ ...daily.rows[2], new: 4 }, daily.date, 60);
  assert.equal(stalled.fixed, 'No completions');
  assert.equal(stalled.net, 'Growing');
});

test('Do not promise a date from a thin, idle or already empty backlog', () => {
  const { daily } = sampleDelivery();
  const pace = weeks => projection({ ...daily.rows[0], new: 0, weeks }, daily.date, 90);
  assert.equal(pace([0, 0, 0, 6]).fixed, '≈20 weeks');
  assert.equal(pace([2, 2, 0, 0]).fixed, '≈30 weeks');
  assert.equal(pace([4, 4, 4, 4]).gap, 0);
  assert.equal(pace([0, 0, 1, 2]).recent, '2026-05-25');
  assert.equal(projection({ ...daily.rows[1], mapped: true }, daily.date, 30).net, 'Clear');
});

test('Both thin and distributed completions respect the horizon limit', () => {
  const { daily } = sampleDelivery();
  for (const weeks of [[0, 0, 0, 3], [1, 0, 1, 1]]) {
    const row = { ...daily.rows[0], weeks, open: Array(15).fill(100000), new: 1 };
    const result = projection(row, daily.date, 60);
    for (const field of ['fixed', 'recent', 'net']) assert.equal(result[field], 'Over 1,000 years');
  }
});

test('Loopback serves the reviewed delivery snapshot unless a test explicitly overrides it', async t => {
  const root = await mkdtemp(join(tmpdir(), 'delivery-site-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const delivery = sampleDelivery();
  for (const [key, value] of Object.entries({ data, graphs, delivery })) {
    await writeFile(join(root, key + '.json'), JSON.stringify(value));
  }
  const override = sampleDelivery();
  override.daily.time = '15:20';
  for (const [options, expected] of [[{}, delivery], [{ syntheticDelivery: override }, override], [{ syntheticDelivery: null }, null]]) {
    const site = await startSite({ snapshotDir: root, ...options });
    try {
      const url = new URL('/_development/delivery.json', site.base);
      url.hostname = '127.0.0.1';
      assert.equal((await fetch(url, { headers: { 'x-test-access': 'deny' } })).status, 401);
      assert.deepEqual(await (await fetch(url)).json(), expected);
    } finally { await site.close(); }
  }
});

test('Reject identifiers, raw tickets, impossible counts, bad periods and duplicate repositories', () => {
  for (const mutate of [
    d => d.links = ['private'], d => d.daily.rows[0].title = 'Not an aggregate',
    d => d.daily.rows[0].repo = '../example', d => d.daily.rows[1].repo = 'EXAMPLE',
    d => d.daily.teams[0]++, d => d.daily.rows[0].done++, d => d.daily.rows[0].left[1] = 100,
    d => d.daily.rows[0].open.pop(), d => d.weekly.rows.pop(), d => d.daily.stats.unassigned = 4,
    d => d.weekly.date = '2026-01-05', d => d.daily.time = '24:00', d => d.daily.date = '2026-02-31',
    d => d.weekly.rows[1].weeks[0] = 2,
  ]) {
    const data = sampleDelivery();
    mutate(data);
    assert.throws(() => checkDelivery(data), /Invalid delivery/);
  }
});

test('An optional digest-covered delivery file survives unpacking, personal files fail closed', async t => {
  const root = await mkdtemp(join(tmpdir(), 'delivery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(await readDelivery(root), null);
  for (const invalid of ['', 'null', '{}', '{"version":1}']) {
    await writeFile(join(root, 'delivery.json'), invalid);
    await assert.rejects(() => readDelivery(root), /Invalid delivery/);
  }
  const delivery = sampleDelivery();
  const pack = () => {
    const json = JSON.stringify({ data: { snapshotAt: 'test', projects: [{}] }, graphs: { repositories: [{}] }, delivery });
    return unpackSnapshot({ archive: gzipSync(json).toString('base64'), digest: createHash('sha256').update(json).digest('hex'), parent: root });
  };
  const path = await pack();
  assert.deepEqual(await readDelivery(path), delivery);
  assert.deepEqual(JSON.parse(await readFile(join(path, 'delivery.json'))), delivery);
  delivery.links = ['private'];
  await writeFile(join(root, 'delivery.json'), JSON.stringify(delivery));
  await assert.rejects(() => readDelivery(root), /Invalid delivery/);
  await assert.rejects(pack, /invalid/);
});
