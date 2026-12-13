import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { addedVat, formatNetMinor, readShopPrices } from '../js/shop-prices.js';

const list = {
  currency: 'DKK',
  priceBasis: 'excluding_vat',
  vatRateBp: 2500,
  packages: [
    { id: 'workslip-core', product: 'workslip', name: 'Core', netMinor: 89900, vatMinor: 22475, grossMinor: 112375 },
    { id: 'workslip-drift', product: 'workslip', name: 'Drift', netMinor: 189600, vatMinor: 47400, grossMinor: 237000 },
    { id: 'workslip-complete', product: 'workslip', name: 'Complete', netMinor: 244400, vatMinor: 61100, grossMinor: 305500 },
  ],
};

test('formats the shop net amount', () => {
  assert.equal(addedVat(89900), 22475);
  assert.equal(addedVat(189600), 47400);
  assert.equal(addedVat(244400), 61100);
  assert.equal(formatNetMinor(189600, 'da'), '1.896 kr.');
  assert.equal(formatNetMinor(89900, 'da'), '899 kr.');
  assert.equal(formatNetMinor(244400, 'da'), '2.444 kr.');
  assert.equal(formatNetMinor(189600, 'en'), 'DKK 1,896');
  assert.equal(formatNetMinor(10050, 'da'), '100,50 kr.');
  assert.equal(formatNetMinor(1.5, 'da'), null);
});

test('reads Workslip net prices and refuses a list that is not ex VAT', () => {
  const prices = readShopPrices(list);
  assert.equal(prices.get('workslip-drift'), 189600);
  assert.equal(prices.get('workslip-core'), 89900);
  assert.equal(prices.get('workslip-complete'), 244400);
  assert.equal(readShopPrices({ ...list, priceBasis: 'including_vat' }), null);
  assert.equal(readShopPrices({ ...list, currency: 'EUR' }), null);
  const wrong = structuredClone(list);
  wrong.packages[1].grossMinor = 1;
  assert.equal(readShopPrices(wrong), null);
  const withTradey = structuredClone(list);
  withTradey.packages.push({ id: 'tradey-custom', product: 'tradey', name: 'Tradey', netMinor: null });
  assert.equal(readShopPrices(withTradey).get('workslip-drift'), 189600);
  assert.equal(readShopPrices(withTradey).has('tradey-custom'), false);
});

test('the pages do not hardcode a Workslip amount, and Tradey and Shippy stay out of the shop', async () => {
  for (const file of ['index.html', 'products/workslip/index.html', 'da/index.html', 'da/products/workslip/index.html']) {
    const html = await readFile(file, 'utf8');
    assert.doesNotMatch(html, /1\.896|1,896|1896|2\.370|2,370|2370/);
    assert.match(html, /https:\/\/shop\.mrsoftware\.dk\/shop\/mr-software\/\?pakke=workslip-drift/);
  }
  for (const file of ['products/tradey/index.html', 'products/shippy/index.html', 'da/products/tradey/index.html', 'da/products/shippy/index.html']) {
    const html = await readFile(file, 'utf8');
    assert.doesNotMatch(html, /shop\.mrsoftware\.dk/);
  }
  const shippy = await readFile('products/shippy/index.html', 'utf8');
  assert.match(shippy, /DKK 95,000 excl\. VAT/);
});

test('reads v1 catalog items for card-priced packages and skips quote-only items', () => {
  const catalog = {
    version: 'v1',
    currency: 'DKK',
    priceBasis: 'excluding_vat',
    vatRateBp: 2500,
    items: [
      { id: 'workslip-core', product: 'workslip', name: 'Core', checkoutMode: 'card', netMinor: 89900, vatMinor: 22475, grossMinor: 112375 },
      { id: 'workslip-drift', product: 'workslip', name: 'Drift', checkoutMode: 'card', netMinor: 189600, vatMinor: 47400, grossMinor: 237000 },
      { id: 'shippy-track', product: 'shippy', name: 'Track', checkoutMode: 'card', netMinor: 199500, vatMinor: 49875, grossMinor: 249375 },
      { id: 'tradey-custom', product: 'tradey', name: 'Tradey', checkoutMode: 'quote', netMinor: null, vatMinor: null, grossMinor: null },
    ],
  };
  const prices = readShopPrices(catalog);
  assert.equal(prices.get('workslip-core'), 89900);
  assert.equal(prices.get('workslip-drift'), 189600);
  assert.equal(prices.get('shippy-track'), 199500);
  assert.equal(prices.has('tradey-custom'), false);
});
