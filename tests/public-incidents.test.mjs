import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPublicIncidents, compilePublicIncidents } from '../tools/public-incidents.mjs';
import { fixtureIncidents } from './.fixtures/status-incidents.mjs';

test('the public build has only the reviewed projection', async () => {
  const root = new URL('../', import.meta.url);
  const asset = await readFile(new URL('data/public-incidents.json', root), 'utf8');
  assert.equal(asset, await buildPublicIncidents(fileURLToPath(root)));
  assert.doesNotMatch(asset, /Test example|Testeksempel/);
});

test('public incidents are sorted newest first and contain only customer-facing fields', () => {
  assert.deepEqual(compilePublicIncidents([]), []);
  const publicIncidents = compilePublicIncidents(fixtureIncidents);
  assert.deepEqual(publicIncidents.map(entry => entry.status), ['fixing', 'investigating', 'resolved']);
  assert.deepEqual(publicIncidents[0], {
    product: 'shippy', status: 'fixing', updatedAt: fixtureIncidents[1].updatedAt,
    impact: fixtureIncidents[1].impact, workaround: fixtureIncidents[1].workaround.text,
  });
  assert.doesNotMatch(JSON.stringify(publicIncidents), /approval|audience|verified/);
});

test('any draft, private or invalid record rejects the entire export without printing source text', () => {
  const approved = fixtureIncidents[1];
  const rejected = [
    { audience: 'private' },
    { approval: 'draft' },
    { approval: undefined },
    { product: 'private-product' },
    { product: ['shippy'] },
    { status: 'possibly-fixed' },
    { updatedAt: '2026-02-30T12:00:00Z' },
    { impact: { en: 'Synthetic copy' } },
    { impact: { da: 'Testeksempel', en: 'See https://example.invalid' } },
    { impact: { da: 'Tjek EKSEMPEL.INVALID', en: 'Synthetic copy' } },
    { impact: { da: 'Tjek prøve.ugyldig', en: 'Synthetic copy' } },
    { impact: { da: 'Testeksempel', en: 'Server at 192.0.2.7' } },
    { impact: { da: 'Testeksempel', en: 'Internal reference TEST-123' } },
    { impact: { da: 'Testeksempel', en: '<a>Example</a>' } },
    { workaround: { ...approved.workaround, verified: false } },
    { internalNotes: 'Test-only private material' },
  ];
  for (const change of rejected) {
    assert.throws(() => compilePublicIncidents([approved, { ...approved, ...change }]), {
      message: 'Public incident entry 2 is invalid or lacks editorial approval.',
    });
  }
});
