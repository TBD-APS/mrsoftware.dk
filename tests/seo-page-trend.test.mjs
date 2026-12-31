import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityReach, clickRate, pageTrend, publicationsByPage, trendPages } from '../commercial/src/scripts/analytics/page-trend.mjs';

const shippy = 'https://mrsoftware.dk/da/products/shippy/', english = 'https://mrsoftware.dk/products/shippy/';
const period = (start, end, impressions, subject = shippy) => ({ start, end, scope: 'page', subject, clicks: 1, impressions, ctr: null, position: null });
const dataset = [
  period('2026-11-04', '2026-12-01', 200), period('2026-10-07', '2026-11-03', 120), period('2026-09-09', '2026-10-06', 90),
  period('2026-11-04', '2026-12-01', 30, english),
  { start: '2026-11-04', end: '2026-12-01', scope: 'domain', subject: 'sc-domain:mrsoftware.dk', clicks: 9, impressions: 900 },
];
const entryPages = { 'product-shippy-page': [shippy, english], 'home-hero': ['https://mrsoftware.dk/da/'] };

test('the trend lists a page oldest first and puts each publication where it happened', () => {
  const publications = publicationsByPage([
    { entry: 'product-shippy-page', action: 'publish', at: '2026-11-03T22:15:00.000Z' },
    { entry: 'product-shippy-page', action: 'draft', at: '2026-10-20T09:00:00.000Z' },
    { entry: 'product-shippy-page', action: 'approve', at: '2026-10-21T09:00:00.000Z' },
    { entry: 'product-shippy-page', action: 'rollback', at: '2026-11-10T09:00:00.000Z' },
    { entry: 'product-shippy-page', action: 'publish', at: '2026-08-01T09:00:00.000Z' },
    { entry: 'product-shippy-page', action: 'withdraw', at: '2026-12-05T09:00:00.000Z' },
    { entry: 'home-hero', action: 'publish', at: '2026-11-11T09:00:00.000Z' },
    { entry: 'unknown-entry', action: 'publish', at: '2026-11-12T09:00:00.000Z' },
  ], entryPages);
  assert.deepEqual([...publications.keys()], [shippy, english, 'https://mrsoftware.dk/da/']);
  const { items, sameLength, overlapping } = pageTrend(dataset, shippy, publications.get(shippy));
  assert.equal(sameLength, true);
  assert.equal(overlapping, false);
  assert.deepEqual(items.map(item => item.kind === 'period' ? item.row.impressions : [item.action, item.day, item.during]), [
    90,
    ['publish', '2026-11-03', true], 120,
    ['rollback', '2026-11-10', true], 200,
    ['withdraw', '2026-12-05', false],
  ]);
});

test('a publication between two periods is not counted as part of the later one', () => {
  const gap = [period('2026-09-01', '2026-09-28', 50), period('2026-10-10', '2026-10-20', 70)];
  const { items, sameLength } = pageTrend(gap, shippy, [{ action: 'publish', at: '2026-10-02T08:00:00.000Z' }]);
  assert.equal(sameLength, false);
  assert.deepEqual(items.map(item => item.kind === 'period' ? item.row.impressions : item.during), [50, false, 70]);
  assert.deepEqual(pageTrend(gap, english), { items: [], sameLength: true, overlapping: false });
});

test('the page list names only pages with a stored row, and the click rate stays unknown without impressions', () => {
  assert.deepEqual(trendPages(dataset), [{ subject: shippy, label: 'Shippy på dansk' }, { subject: english, label: 'Shippy på engelsk' }]);
  assert.equal(clickRate({ clicks: 1, impressions: 4, ctr: null }), 25);
  assert.equal(clickRate({ clicks: 1, impressions: 4, ctr: 24.9 }), 24.9);
  assert.equal(clickRate({ clicks: 0, impressions: 0, ctr: null }), null);
  assert.equal(clickRate({ clicks: null, impressions: null, ctr: null }), null);
});

test('periods that share days are named, and a cut-off activity says how far back it reaches', () => {
  const shared = [period('2026-11-04', '2026-12-01', 200), period('2026-11-11', '2026-12-08', 210)];
  assert.equal(pageTrend(shared, shippy).overlapping, true);
  assert.equal(pageTrend([period('2026-11-04', '2026-12-01', 200), period('2026-12-02', '2026-12-29', 210)], shippy).overlapping, false);
  const events = [{ at: '2026-12-05T09:00:00.000Z' }, { at: '2026-11-20T23:59:59.000Z' }];
  assert.equal(activityReach({ events, truncated: true }), '2026-11-20');
  assert.equal(activityReach({ events, truncated: false }), null);
  assert.equal(activityReach({ events: [], truncated: true }), null);
});
