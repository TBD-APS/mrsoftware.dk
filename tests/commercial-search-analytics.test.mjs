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
  assert.equal((await call('POST', path, {})).status, 405);
  const anonymous = await createCommercialHarness(t, { verifyIdentity: async () => null });
  assert.equal((await anonymous.call('GET', path)).status, 401);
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
