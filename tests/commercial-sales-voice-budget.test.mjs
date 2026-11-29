import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { SalesVoiceBudget } from '../commercial/server/sales-voice.mjs';

test('sales voice uses the pinned, release-eligible Boney artifact', async () => {
  const base = new URL('../vendor/boney/', import.meta.url);
  const receipt = JSON.parse(await readFile(new URL('voice-manifest.json', base)));
  assert.equal(receipt.source.commit, '2e57547e11bd6d633baf6620c60d448bdd4a6e26');
  assert.equal(receipt.source.releaseEligible, true);
  const [artifact] = receipt.artifacts;
  const digest = createHash('sha512').update(await readFile(new URL(artifact.file, base))).digest('base64');
  assert.equal(artifact.integrity, 'sha512-' + digest);
});

test('the SQLite ledger reserves before provider admission and stops at the reviewed cap', async t => {
  const now = new Date('2030-12-02T10:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const storage = {
    sql: { exec(query, ...params) {
      const rows = db.prepare(query).all(...params);
      return { one: () => rows[0], toArray: () => rows };
    } },
    transactionSync(callback) {
      db.exec('BEGIN');
      try { const result = callback(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++;
    assert.equal(url.hostname, 'api.elevenlabs.io');
    assert.equal(url.searchParams.get('agent_id'), 'agent_test');
    assert.equal(url.searchParams.get('version_id'), 'version_test');
    assert.equal(init.redirect, 'manual');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM voice_budget_reservations WHERE conversation_id IS NULL').get().count, 1);
    const payload = Buffer.from(JSON.stringify({ exp: +now / 1000 + 60 })).toString('base64url');
    return Response.json({ token: 'head.' + payload + '.sig', conversation_id: 'conv_example' });
  });
  const env = {
    SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_BUDGET: {},
    SALES_VOICE_AGENT_ID: 'agent_test', SALES_VOICE_AGENT_VERSION: 'version_test',
    SALES_VOICE_API_KEY: 'synthetic', SALES_VOICE_MONTHLY_USD: '0.50',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      agentId: 'agent_test', versionId: 'version_test',
      openingBalanceUsd: '0', openingMonth: '2030-12',
      maxSessionUsd: '0.50', evidenceUrl: 'https://example.test/policy', validUntil: '2030-12-03T00:00:00Z',
    }),
  };
  const ledger = new SalesVoiceBudget({ storage }, env);
  const open = () => ledger.fetch(new Request('https://sales-voice.internal/session', { method: 'POST' }));
  const admitted = await open();
  assert.equal(admitted.status, 200);
  assert.deepEqual(Object.keys(await admitted.json()).sort(), ['maxSeconds', 'token']);
  assert.equal((await open()).status, 429);
  assert.equal(calls, 1);
});
