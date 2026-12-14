import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, loadState, products, recordRoutes, stateKey } from '../commercial/src/data/scenarios.mjs';
import { enquiryContext, enquiryProducts, moneyLabel, packageAction, packagePitch } from '../commercial/src/data/pricing.mjs';
import { initialCatalog } from '../commercial/shared/catalog.mjs';

test('Workslip is no longer a walkthrough, a record route or a product to ask a quote for', () => {
  assert.deepEqual(Object.keys(products), ['tradey', 'shippy', 'producey', 'roady']);
  assert.deepEqual(Object.values(products).map(item => item.number), ['01', '02', '03', '04']);
  assert.equal(Object.values(recordRoutes).some(route => route.startsWith('/workslip/')), false);
  assert.throws(() => initialState('workslip'), /Unknown demo/);
  assert.deepEqual(enquiryProducts, ['tradey', 'shippy']);
  assert.equal(initialCatalog.demos.find(demo => demo.id === 'workslip').active, false);
  assert.equal(initialCatalog.packages.some(item => item.product === 'workslip' && item.active), false);
});

test('corrupt, oversized and unavailable browser progress recover to seeded data', () => {
  assert.notEqual(stateKey('shippy'), stateKey('tradey'));
  const storage = value => ({ getItem: () => value });
  assert.deepEqual(loadState('shippy', storage('{broken')).state, initialState('shippy'));
  assert.deepEqual(loadState('shippy', storage(JSON.stringify({ ...initialState('shippy'), receivedBy: 'x'.repeat(101) }))).state, initialState('shippy'));
  assert.deepEqual(loadState('shippy', storage(JSON.stringify({ ...initialState('shippy'), history: Array(101).fill('entry') }))).state, initialState('shippy'));
  assert.equal(loadState('shippy', { getItem() { throw new Error('Storage unavailable'); } }).persistent, false);
});

test('package context is allowlisted and DKK amounts retain integer minor units', () => {
  assert.deepEqual(enquiryContext('?product=tradey&package=workslip-core', initialCatalog), { product: 'tradey', packageId: '' });
  assert.deepEqual(enquiryContext('?product=%3Cscript%3E&package=%3Cimg%3E', initialCatalog), { product: 'shippy', packageId: '' });
  assert.deepEqual(enquiryContext('?product=shippy&package=shippy-share', initialCatalog), { product: 'shippy', packageId: 'shippy-share' });
  // An old Workslip price link opens the form on a product we still offer.
  assert.deepEqual(enquiryContext('?product=workslip&package=workslip-core', initialCatalog), { product: 'shippy', packageId: '' });
  assert.equal(moneyLabel(89900), 'DKK 899');
  assert.equal(moneyLabel(89950), 'DKK 899.50');
  assert.equal(moneyLabel(null), 'Let’s agree a price');
});

test('the price list is the three Shippy packages, each with a pitch and a named action', () => {
  const offered = initialCatalog.packages.filter(item => item.active);
  assert.deepEqual(offered.map(item => item.id), ['shippy-track', 'shippy-share', 'shippy-control']);
  for (const item of offered) {
    assert.ok(Number.isInteger(item.monthlyMinor) && item.monthlyMinor > 0, `${item.id} has a fixed price`);
    assert.notEqual(packagePitch(item.id), '', `${item.id} has a pitch`);
  }
  assert.equal(packageAction(offered[0], 'Shippy'), 'Choose Shippy Track');
  assert.equal(packageAction({ name: 'Tradey' }, 'Tradey'), 'Choose Tradey');
  for (const id of ['constructor', '__proto__', 'toString', 'workslip-core']) assert.equal(packagePitch(id), '', id);
});
