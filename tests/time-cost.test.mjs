import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { formatHours, timeCost, WORKDAY_HOURS } from '../js/time-cost.js';

test('the time calculator works out hours from the two sliders', () => {
  // 200 times a month at 10 minutes is 2,000 minutes, or 33 hours and 20 minutes.
  const cost = timeCost(200, 10);
  assert.equal(cost.month.toFixed(4), (2000 / 60).toFixed(4));
  assert.equal(cost.days.toFixed(4), (2000 / 60 * 12 / WORKDAY_HOURS).toFixed(4));
  // Each minute removed from 200 monthly tasks gives 2,400 minutes, or 40 hours, a year.
  assert.equal(cost.minute, 40);
  assert.equal(WORKDAY_HOURS, 7.4);
});

test('the time calculator shows whole hours, and one decimal below ten', () => {
  assert.equal(formatHours(2000 / 60, 'en'), '33');
  assert.equal(formatHours(2000 / 60 * 12 / 7.4, 'en'), '54');
  assert.equal(formatHours(40, 'en'), '40');
  assert.equal(formatHours(10 * 1 / 60, 'en'), '0.2');
  assert.equal(formatHours(10 * 1 / 60, 'da'), '0,2');
  assert.equal(formatHours(2000 * 60 / 60, 'da'), '2.000');
  assert.equal(formatHours(0, 'en'), '0');
});

test('the homepage shows the calculator defaults before the script runs', async () => {
  for (const path of ['../index.html', '../da/index.html']) {
    const html = await readFile(new URL(path, import.meta.url), 'utf8');
    const cost = timeCost(200, 10);
    const shown = name => html.match(new RegExp(`data-time-cost-result="${name}">([^<]+)<`))?.[1];
    assert.equal(shown('month'), formatHours(cost.month, 'en'), path);
    assert.equal(shown('days'), formatHours(cost.days, 'en'), path);
    assert.equal(shown('minute'), formatHours(cost.minute, 'en'), path);
    assert.match(html, /id="time-cost-count" name="count" type="range" min="10" max="2000" step="10" value="200"/);
    assert.match(html, /id="time-cost-minutes" name="minutes" type="range" min="1" max="60" step="1" value="10"/);
  }
});
