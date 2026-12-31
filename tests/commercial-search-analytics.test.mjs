import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommercialHarness } from './helpers/commercial.mjs';
import { answerQuestion, periodDays, reportLink } from '../commercial/src/scripts/analytics/search-report.mjs';

const path = '/api/backoffice/seo/reports';
const period = ['2026-02-01', '2026-02-13'];
const subjects = [
  ['domain', 'sc-domain:mrsoftware.dk', 12, 340],
  ['page', 'https://mrsoftware.dk/da/products/shippy/', 0, 11],
  ['page', 'https://mrsoftware.dk/products/shippy/', 3, 42],
  ['page', 'https://mrsoftware.dk/da/demo/shippy/', null, null],
  ['query', 'shippy', 3, 91],
];

test('Access protects snapshots, the API keeps missing values, and answers use the selected scope', async t => {
  const { db, call, env } = await createCommercialHarness(t);
  await db.batch(subjects.map(values => db.prepare('INSERT INTO seo_search_metrics(period_start,period_end,scope,subject,clicks,impressions) VALUES (?,?,?,?,?,?)').bind(...period, ...values)));
  const result = await call('GET', path);
  assert.equal(result.status, 200);
  assert.match(result.headers.get('cache-control'), /private, no-store/);
  const rows = result.body.rows;
  assert.equal(rows.length, subjects.length);
  assert.equal(periodDays(rows[0]), 13);
  assert.match(reportLink(rows[0]), /start_date=20260201/);
  assert.match(answerQuestion('Hvor mange visninger havde hjemme siden i perioden?', rows), /Hele mrsoftware.dk havde 340 visninger/);
  assert.match(answerQuestion('Sammenlign Shippy på dansk og engelsk', rows), /dansk havde 0 klik og 11 visninger.*engelsk havde 3 klik og 42 visninger/);
  assert.match(answerQuestion('Hvilke søgeord fandt den danske Shippy-side?', rows), /ingen søgeord knyttet/);
  assert.match(answerQuestion('Hvor mange klik fik søgeordet shippy?', rows), /3 klik/);
  assert.match(answerQuestion('Hvad ved vi om Shippy-demoen?', rows), /ingen målt række/);
  assert.match(answerQuestion('Hvilken side fik flest visninger?', rows), /engelsk.*42/);
  assert.match(answerQuestion('Hvor mange bookings?', rows), /ingen kvalificerede/);
  assert.match(answerQuestion('Er visningerne steget siden udgivelsen?', rows), /sammenlignelig måling/);
  const previous = rows.map(row => ({ ...row, start: '2026-01-01', end: '2026-01-14', impressions: 140 }));
  assert.match(answerQuestion('Er visningerne for dansk Shippy steget?', rows, [...rows, ...previous]), /140 visninger.*11.*10 og 0,85 visninger pr. dag/);
  const withRates = rows.map(row => ({ ...row, ctr: 2.5 }));
  const earlierRates = previous.map(row => ({ ...row, ctr: 3 }));
  const rateChange = answerQuestion('Er vores klik rate steget siden sidste periode?', withRates, [...withRates, ...earlierRates]);
  assert.match(rateChange, /3 % i klikrate.*2,5 % i klikrate/);
  assert.doesNotMatch(rateChange, /pr. dag/);
  assert.equal((await call('GET', path, undefined, {host: env.DEMO_HOST})).status, 404);
  assert.equal((await call('PUT', path, {})).status, 405);
  const anonymous = await createCommercialHarness(t, { verifyIdentity: async () => null });
  assert.equal((await anonymous.call('GET', path)).status, 401);
});

test('a signed-in person saves the pages of one 28-day period, and saving again replaces only those pages', async t => {
  const { db, call } = await createCommercialHarness(t, { clock: () => new Date('2026-12-10T08:00:00Z') });
  const shippy = 'https://mrsoftware.dk/da/products/shippy/', roady = 'https://mrsoftware.dk/da/products/roady/';
  const end = '2026-12-01';
  await db.prepare('INSERT INTO seo_search_metrics(period_start,period_end,scope,subject,clicks,impressions,ctr,position) VALUES (?,?,?,?,?,?,?,?)')
    .bind('2026-11-04', end, 'domain', 'sc-domain:mrsoftware.dk', 12, 340, 3.5, 18).run();
  const first = await call('POST', path, { end, rows: [
    { url: shippy, clicks: 0, impressions: 180, ctr: 0, position: 13.2 },
    { url: roady, clicks: 2, impressions: 40, ctr: null, position: null },
  ] });
  assert.equal(first.status, 201);
  assert.deepEqual(first.body, { start: '2026-11-04', end, saved: 2 });
  assert.match(first.headers.get('cache-control'), /private, no-store/);
  const again = await call('POST', path, { end, rows: [{ url: shippy, clicks: 4, impressions: 200, ctr: 2, position: 9 }] });
  assert.equal(again.status, 201);
  const { rows } = (await call('GET', path)).body;
  assert.deepEqual(rows.map(({ scope, subject, clicks, impressions, ctr, position }) => [scope, subject, clicks, impressions, ctr, position]), [
    ['domain', 'sc-domain:mrsoftware.dk', 12, 340, 3.5, 18],
    ['page', roady, 2, 40, null, null],
    ['page', shippy, 4, 200, 2, 9],
  ]);
  assert.ok(rows.every(row => row.start === '2026-11-04' && row.end === end));
  assert.match(rows[2].note, /Pages\.csv/);
});

test('a period is refused when its date, pages or figures cannot be a Search Console export', async t => {
  const { call, count, env } = await createCommercialHarness(t, { clock: () => new Date('2026-12-10T08:00:00Z') });
  const page = { url: 'https://mrsoftware.dk/da/products/shippy/', clicks: 1, impressions: 5, ctr: 20, position: 3 };
  const refused = [
    {}, { end: '2026-12-01' }, { end: '2026-12-01', rows: [] }, { end: '2026-12-01', rows: [page], start: '2026-01-01' },
    { end: '2026-12-10', rows: [page] }, { end: '2027-01-01', rows: [page] }, { end: '2026-02-30', rows: [page] }, { end: '1.12.2026', rows: [page] },
    { end: '2026-12-01', rows: [page, page] },
    { end: '2026-12-01', rows: Array.from({ length: 101 }, (_, i) => ({ ...page, url: `https://mrsoftware.dk/p${i}/` })) },
    ...[
      { url: 'https://example.com/da/' }, { url: 'https://mrsoftware.dk/da/?ref=x' }, { url: 'http://mrsoftware.dk/da/' }, { url: 'https://mrsoftware.dk.example.com/' },
      { clicks: 6 }, { clicks: -1 }, { clicks: 1.5 }, { impressions: '5' }, { clicks: null },
      { ctr: 101 }, { ctr: '20%' }, { position: 0 }, { position: 1001 }, { ctr: undefined }, { note: 'x' },
    ].map(change => ({ end: '2026-12-01', rows: [{ ...page, ...change }] })),
  ];
  for (const body of refused) assert.equal((await call('POST', path, body)).status, 400, JSON.stringify(body).slice(0, 120));
  const valid = { end: '2026-12-09', rows: [page] };
  assert.equal((await call('POST', path, valid, { headers: { Origin: 'https://example.com' } })).status, 403);
  assert.equal((await call('POST', path, valid, { omitHeaders: ['X-Requested-With'] })).status, 403);
  assert.equal((await call('POST', path, valid, { host: env.DEMO_HOST })).status, 404);
  const anonymous = await createCommercialHarness(t, { verifyIdentity: async () => null });
  assert.equal((await anonymous.call('POST', path, valid)).status, 401);
  assert.equal(await count('seo_search_metrics'), 0);
  assert.equal((await call('POST', path, valid)).status, 201);
  assert.equal(await count('seo_search_metrics'), 1);
});

test('brand clicks require every displayed variant to have a measured value', () => {
  const question = 'Hvor mange klik fik vores firmanavn?';
  const ask = (...clicks) => answerQuestion(question, clicks.map((value, i) => ({
    scope: 'query',
    subject: i === 0 ? 'mr software' : 'mrsoftware',
    clicks: value,
  })));
  assert.match(ask(7, null), /klik.*ukendt/);
  assert.match(ask(null), /klik.*ukendt/);
  assert.match(ask(0), /tilsammen 0 klik/);
  assert.match(ask(7, 2), /tilsammen 9 klik/);
});
