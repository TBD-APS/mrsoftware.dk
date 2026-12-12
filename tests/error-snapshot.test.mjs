import test from 'node:test';
import assert from 'node:assert/strict';
import { errorOverview, normalizeErrorSnapshot } from '../dashboard/error-snapshot.mjs';
import { syntheticErrorSnapshot } from './ux/error-snapshot-fixture.mjs';

const now = Date.parse('2026-12-12T12:00:00Z');
const overview = value => errorOverview(normalizeErrorSnapshot(value, { allowSynthetic: true }), now);

test('projects only safe dimensions, one row per confirmed open issue and per fingerprint', () => {
  const snapshot = syntheticErrorSnapshot(now);
  snapshot.linear.issues[0].title = 'synthetic private title';
  snapshot.azure.signals[0].message = 'synthetic raw message';
  const data = overview(snapshot);
  assert.deepEqual(data.linear.issues, ['SYNTHETIC-1']);
  assert.equal(data.azure.patterns.length, 2);
  assert.deepEqual(data.azure.patterns[0], {
    id: 'a'.repeat(12), firstSeenAt: '2026-12-12T10:00:00.000Z', dimensions: [{ app: 'the-room', severity: 'error' }],
  });
  assert.doesNotMatch(JSON.stringify(data), /synthetic private title|synthetic raw message|a{64}/);
});

test('keeps source states independent and withholds figures for stale, denied and incomplete coverage', () => {
  const snapshot = syntheticErrorSnapshot(now);
  assert.equal(overview(null).linear.state, 'missing');
  assert.equal(overview(null).azure.state, 'missing');
  assert.equal(overview({ ...snapshot, linear: { ...snapshot.linear, state: 'denied' } }).linear.state, 'denied');
  const stale = overview({ ...snapshot, azure: { ...snapshot.azure, capturedAt: '2026-12-12T05:00:00Z', signals: [] } });
  assert.equal(stale.linear.state, 'verified');
  assert.equal(stale.azure.state, 'stale');
  assert.equal(stale.azure.capturedAt, '2026-12-12T05:00:00Z');
  assert.deepEqual(stale.azure.patterns, []);
  for (const invalid of [
    { policy: undefined }, { capturedAt: '2026-12-13T12:00:00Z' }, { coveredFrom: undefined }, { signals: undefined },
    { signals: [{ ...snapshot.azure.signals[0], severity: 'unknown' }] },
  ]) {
    assert.equal(overview({ ...snapshot, azure: { ...snapshot.azure, ...invalid } }).azure.state, 'incomplete');
  }
  assert.throws(() => normalizeErrorSnapshot(snapshot), /Synthetic error snapshots/);
});

test('tolerates a small clock lead in the capture time but not a large one', () => {
  const snapshot = syntheticErrorSnapshot(now);
  const ahead = minutes => overview({ ...snapshot, linear: { ...snapshot.linear, capturedAt: new Date(now + minutes * 60_000).toISOString().replace('.000Z', 'Z') } }).linear.state;
  assert.equal(ahead(2), 'verified');
  assert.equal(ahead(10), 'incomplete');
});
