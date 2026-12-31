import test from 'node:test';
import assert from 'node:assert/strict';
import { createCms } from '../vendor/boney/cms-v1/worker.js';
import { blockChanges, earlierPublications, historyAction, isWithdrawnDraft, withdrawChoice } from '../commercial/src/scripts/editorial-history.mjs';
import { prepareEditorialAction } from '../commercial/src/scripts/editorial-publication.mjs';

const document = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };
const hero = heading => Object.fromEntries(['da', 'en'].map(locale =>
  [locale, { kind: 'hero', heading, emphasis: 'forsyningskæden.', cta: { label: 'Bed om en gennemgang', path: '/contact/' } }]));

// The real editorial engine over one in-memory row, so the picker is checked
// against the transitions the server accepts.
function engine() {
  let state = null;
  let tick = 0;
  const cms = createCms({
    store: { read: async () => structuredClone(state), compareExchange: async (_document, _version, next) => { state = structuredClone(next); return true; } },
    policy: { blockKind: () => 'hero', isEnabled: () => true },
    now: () => new Date(Date.UTC(2026, 0, 1, 12, tick++)).toISOString(),
  });
  const grant = () => ({ subject: 'publisher', scope: document.scope, permissions: ['read', 'edit', 'publish'] });
  const call = (action, args = {}) => cms.callApi(action, { document, ...args }, grant);
  const write = (action, args) => call(action, { ...args, idempotencyKey: crypto.randomUUID() });
  return {
    read: () => call('read'), write,
    async publish(heading) {
      const { version } = await call('read');
      const draft = await write('draft', { expectedVersion: version, content: hero(heading) });
      const approved = await write('approve', { expectedVersion: draft.version, revision: draft.revision });
      await write('publish', { expectedVersion: approved.version, revision: draft.revision });
      return draft.revision;
    },
  };
}

test('offers every earlier publication the server will put back, newest first', async () => {
  const cms = engine();
  assert.deepEqual(earlierPublications(await cms.read()), []);
  const first = await cms.publish('Første');
  assert.deepEqual(earlierPublications(await cms.read()), []);
  const second = await cms.publish('Anden');
  const third = await cms.publish('Tredje');
  const record = await cms.read();
  const offered = earlierPublications(record);
  assert.deepEqual(offered.map(item => item.revision), [second, first]);
  assert.equal(offered[0].at, record.audit.findLast(item => item.action === 'publish' && item.revision === second).at);

  for (const { revision } of offered) {
    const state = await cms.read();
    const { action, args } = historyAction(state, revision, 'Forkert pris');
    assert.equal(action, 'rollback');
    assert.equal((await cms.write(action, args)).publishedRevision, revision);
  }
  const restored = await cms.read();
  assert.deepEqual(earlierPublications(restored).map(item => item.revision), [third, second]);
  assert.equal(restored.audit.at(-1).reason, 'Forkert pris');
});

test('a revision published again is listed by its latest publication', () => {
  const publish = (revision, minute) => ({ action: 'publish', revision, at: `2026-01-01T12:0${minute}:00.000Z` });
  const record = { publishedRevision: 'c', audit: [publish('a', 1), publish('b', 2), publish('a', 3), publish('c', 4)] };
  assert.deepEqual(earlierPublications(record), [
    { revision: 'a', at: '2026-01-01T12:03:00.000Z' },
    { revision: 'b', at: '2026-01-01T12:02:00.000Z' },
  ]);
});

test('a withdrawn publication is never offered again and nothing is offered while the entry is off the site', async () => {
  const cms = engine();
  const first = await cms.publish('Første');
  const second = await cms.publish('Anden');
  const before = await cms.read();
  assert.equal(isWithdrawnDraft(before), false);
  const { action, args } = historyAction(before, withdrawChoice, 'Skal ikke vises');
  assert.equal(action, 'withdraw');
  assert.equal((await cms.write(action, args)).publishedRevision, null);

  const withdrawn = await cms.read();
  assert.deepEqual(earlierPublications(withdrawn), []);
  assert.equal(isWithdrawnDraft(withdrawn), true);
  await assert.rejects(() => cms.write('rollback', { revision: first, expectedVersion: withdrawn.version,
    expectedPublishedRevision: first, reason: 'Tilbage' }), { code: 'stale_version' });

  await cms.publish('Tredje');
  const again = await cms.read();
  assert.equal(isWithdrawnDraft(again), false);
  assert.deepEqual(earlierPublications(again).map(item => item.revision), [first]);
  await assert.rejects(() => cms.write('rollback', { revision: second, expectedVersion: again.version,
    expectedPublishedRevision: again.publishedRevision, reason: 'Tilbage' }), { code: 'withdrawn_revision' });
});

test('names the hero and story texts that differ', () => {
  const [da] = [hero('Før').da];
  assert.deepEqual(blockChanges(da, da), []);
  assert.deepEqual(blockChanges(da, { ...da, heading: 'Efter', cta: { ...da.cta, path: '/da/contact/' } }),
    [['Overskrift', 'Før', 'Efter'], ['Knappens link', '/contact/', '/da/contact/']]);
  const story = { kind: 'story', heading: 'Case', body: 'Tekst', link: { label: 'Læs mere', path: '/case/' } };
  assert.deepEqual(blockChanges(story, { kind: 'story', heading: 'Case', body: 'Ny tekst' }),
    [['Brødtekst', 'Tekst', 'Ny tekst'], ['Linktekst', 'Læs mere', ''], ['Link', '/case/', '']]);
});

test('a prepared withdrawal is checked against the published revision it takes away', async () => {
  const args = { expectedVersion: 'v1', expectedPublishedRevision: 'r1', reason: 'Fejl' };
  const answer = revision => async () => ({ status: 'confirmation_required', confirmationToken: 'token',
    preview: { operation: 'withdraw', expectedVersion: 'v1', revision } });
  const prepared = await prepareEditorialAction(answer('r1'), 'withdraw', args);
  assert.deepEqual({ ...prepared.body, idempotencyKey: null }, { ...args, confirmationToken: 'token', idempotencyKey: null });
  await assert.rejects(() => prepareEditorialAction(answer('r2'), 'withdraw', args), { code: 'stale_version' });
});
