import test from 'node:test';
import assert from 'node:assert/strict';
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { activityLimit, editorialActivity } from '../cms/editorial-activity.mjs';
import { activityPeople, filterActivity, personLabel, revisionChanges } from '../commercial/src/scripts/editorial-activity.mjs';

const owner = '00000000-0000-4000-8000-0000000000a1';
const agent = '00000000-0000-4000-8000-0000000000B2';
const env = { BACKOFFICE_PEOPLE: `${owner}=owner@example.test` };
const at = minute => new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString();
const item = (action, actor, minute, extra = {}) => ({ action, revision: 'r' + minute, actor, at: at(minute), reason: null, ...extra });
const store = rows => ({ audits: async scope => {
  assert.deepEqual(scope, { product: 'website', tenant: 'mr-software', site: 'company' });
  return rows;
} });
const read = (rows, settings = env) => editorialActivity(store(rows), settings, { input: {}, permissions: ['read'] });

test('lists the newest changes of every known entry with the account behind each', async () => {
  const { events, truncated } = await read([
    { entry: 'home-hero', audit: [item('draft', agent, 1), item('approve', owner, 3), item('publish', owner, 4)] },
    { entry: 'pricing-page', audit: [item('draft', owner, 2, { reason: 'Nye priser' }), item('withdraw', owner, 5, { reason: 'Fejl i teksten' })] },
    { entry: 'not-an-entry', audit: [item('publish', owner, 9)] },
  ]);
  assert.equal(truncated, false);
  assert.deepEqual(events.map(event => [event.entry, event.action, event.at]), [
    ['pricing-page', 'withdraw', at(5)], ['home-hero', 'publish', at(4)], ['home-hero', 'approve', at(3)],
    ['pricing-page', 'draft', at(2)], ['home-hero', 'draft', at(1)],
  ]);
  assert.deepEqual(events[0], { entry: 'pricing-page', action: 'withdraw', revision: 'r5', at: at(5), reason: 'Fejl i teksten', email: 'owner@example.test', account: '00a1' });
  // An account outside BACKOFFICE_PEOPLE has no email, and its full subject stays on the server.
  assert.deepEqual(events[4], { entry: 'home-hero', action: 'draft', revision: 'r1', at: at(1), reason: null, email: null, account: '00b2' });
  assert.doesNotMatch(JSON.stringify(events), new RegExp(owner + '|' + agent, 'i'));
});

test('keeps audit order within one moment, skips damaged entries and works without a people list', async () => {
  const same = [item('approve', owner, 1, { revision: 'a' }), item('publish', owner, 1, { revision: 'a' })];
  const { events } = await read([{ entry: 'home-hero', audit: [...same, null, { action: 'publish' }, item('erase', owner, 2)] }], {});
  assert.deepEqual(events.map(event => [event.action, event.email]), [['publish', null], ['approve', null]]);
});

test('takes the latest 50 of an entry and the newest 200 in all', async () => {
  const audit = Array.from({ length: 60 }, (_, index) => item('draft', owner, index));
  const one = await read([{ entry: 'home-hero', audit }]);
  assert.equal(one.events.length, 50);
  assert.equal(one.events.at(-1).at, at(10));
  assert.equal(one.truncated, false);
  const many = await read(['home-hero', 'workslip-case', 'home-page', 'pricing-page', 'contact-page'].map(entry => ({ entry, audit })));
  assert.equal(many.events.length, activityLimit);
  assert.equal(many.truncated, true);
});

test('needs the read permission and takes no arguments', async () => {
  const call = (input, permissions) => editorialActivity(store([]), env, { input, permissions });
  await assert.rejects(call({}, []), new CmsError('forbidden'));
  for (const input of [null, [], { entry: 'home-hero' }]) await assert.rejects(call(input, ['read']), new CmsError('invalid_request'));
  assert.deepEqual(await call({}, ['read']), { events: [], truncated: false });
});

test('filters the list by part of the site and by account', () => {
  const events = [
    { entry: 'home-hero', email: 'owner@example.test', account: '00a1' },
    { entry: 'home-hero', email: null, account: '00b2' },
    { entry: 'pricing-page', email: null, account: '00b2' },
  ];
  assert.equal(personLabel(events[1]), 'Ukendt konto (…00b2)');
  assert.deepEqual(activityPeople(events), [{ key: 'owner@example.test', label: 'owner@example.test' }, { key: 'account:00b2', label: 'Ukendt konto (…00b2)' }]);
  assert.deepEqual(filterActivity(events), events);
  assert.deepEqual(filterActivity(events, { entry: 'home-hero', person: 'account:00b2' }), [events[1]]);
  assert.deepEqual(filterActivity(events, { person: 'owner@example.test' }), [events[0]]);
});

test('shows what a revision changed from the draft before it', () => {
  const hero = heading => ({ kind: 'hero', heading, emphasis: 'forsyningskæden.', cta: { label: 'Bed om en gennemgang', path: '/contact/' } });
  assert.deepEqual(revisionChanges({ parentDiff: [
    { locale: 'da', published: hero('Spar tid i'), proposed: hero('Overblik i') },
    { locale: 'en', published: hero('Save time'), proposed: hero('Save time') },
  ] }), [['da', 'Overskrift: Spar tid i → Overblik i']]);
  const fields = (...pairs) => ({ kind: 'fields', fields: pairs.map(([id, text]) => ({ id, text })) });
  assert.deepEqual(revisionChanges({ parentDiff: [
    { locale: 'da', published: fields(['a', 'Før'], ['b', 'Uændret'], ['c', 'Fjernet']), proposed: fields(['a', 'Efter'], ['b', 'Uændret'], ['d', 'Ny']) },
    { locale: 'en', published: null, proposed: null },
  ] }), [['da', 'Før → Efter'], ['da', 'Fjernet → grundteksten'], ['da', 'grundteksten → Ny']]);
  // A page (the Choices template) holds its address and a block per place.
  const page = (path, heading, body) => ({ kind: 'page', id: 'choices-story', path, template: { id: 'hero-story', version: 'v1' }, blocks: [
    { id: 'top', content: hero(heading) }, { id: 'story', content: { kind: 'story', heading: 'Valgene', body } },
  ] });
  assert.deepEqual(revisionChanges({ parentDiff: [
    { locale: 'da', published: page('/da/valgene/', 'Før', 'Samme'), proposed: page('/da/valg/', 'Efter', 'Samme') },
    { locale: 'en', published: page('/choices/', 'Before', 'Old'), proposed: page('/choices/', 'Before', 'New') },
  ] }), [['da', 'Adresse: /da/valgene/ → /da/valg/'], ['da', 'Top · Overskrift: Før → Efter'], ['en', 'Historie · Brødtekst: Old → New']]);
  assert.equal(revisionChanges({ parentDiff: [{ locale: 'da', published: null, proposed: page('/da/valgene/', 'Ny', 'Tekst') }] }).length, 7);
  // The first draft of an entry has no draft before it.
  assert.deepEqual(revisionChanges({ parentDiff: [{ locale: 'da', published: null, proposed: hero('Spar tid i') }] }).length, 4);
});
