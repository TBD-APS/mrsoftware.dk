import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { addedVat, formatNetMinor, readShopPrices } from '../js/shop-prices.js';
import { EMPTY_SHOP_CATALOG } from './ux/fixtures.mjs';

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
  // The old list is checked as a whole: a null-priced Workslip package or an id without
  // the workslip- prefix makes the whole list unusable.
  const nullWorkslip = structuredClone(list);
  nullWorkslip.packages.push({ id: 'workslip-plus', product: 'workslip', name: 'Plus', netMinor: null });
  assert.equal(readShopPrices(nullWorkslip), null);
  const oddId = structuredClone(list);
  oddId.packages[0].id = 'core';
  assert.equal(readShopPrices(oddId), null);
});

const workslipAmounts = /1\.896|1,896|1896|2\.370|2,370|2370|\b899\b|1\.123,75|1123,75|1\.123|2\.444|2,444|2444|3\.055|3,055|3055/;

test('the public Workslip links request a quote without exposing the private shop', async () => {
  for (const file of ['index.html', 'products/workslip/index.html', 'da/index.html', 'da/products/workslip/index.html']) {
    const html = await readFile(file, 'utf8');
    // Net and gross amounts for every Workslip plan: Drift, Core and Complete.
    assert.doesNotMatch(html, workslipAmounts);
    assert.doesNotMatch(html, /shop\.mrsoftware\.dk|shop-prices\.js/);
    const contact = file.startsWith('da/') ? '/da/contact/' : '/contact/';
    // The homepages show the Drift plan twice (hero and pricing teaser); the product pages list all three plans.
    const expectedPlans = {
      'index.html': ['drift', 'drift'],
      'da/index.html': ['drift', 'drift'],
      'products/workslip/index.html': ['core', 'drift', 'complete'],
      'da/products/workslip/index.html': ['core', 'drift', 'complete'],
    };
    const plans = expectedPlans[file];
    const links = [...html.matchAll(/href="([^"]*#book-demo-workslip)"/g)].map(match => match[1]);
    assert.deepEqual(links, plans.map(plan => `${contact}?pakke=workslip-${plan}#book-demo-workslip`));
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

test('one unusable v1 catalog item is left out without blanking the other prices', () => {
  const catalog = {
    version: 'v1',
    currency: 'DKK',
    priceBasis: 'excluding_vat',
    vatRateBp: 2500,
    items: [
      { id: 'workslip-drift', product: 'workslip', name: 'Drift', checkoutMode: 'card', netMinor: 189600, vatMinor: 47400, grossMinor: 237000 },
      { id: 'hosting-support', product: 'hosting', name: 'Hosting & Support', checkoutMode: 'card', netMinor: 10000, vatMinor: 2500, grossMinor: 12500 },
      { id: 'workslip-invoice', product: 'workslip', name: 'Invoice', checkoutMode: 'invoice', netMinor: 10000, vatMinor: 2500, grossMinor: 12500 },
      { id: 'shippy-track', product: 'shippy', name: 'Track', checkoutMode: 'card', netMinor: 199500, vatMinor: 1, grossMinor: 199501 },
    ],
  };
  const prices = readShopPrices(catalog);
  assert.deepEqual([...prices], [['workslip-drift', 189600]]);
});

test('the UX fixture answers with a valid empty catalog', () => {
  const prices = readShopPrices(JSON.parse(JSON.stringify(EMPTY_SHOP_CATALOG)));
  assert.ok(prices instanceof Map);
  assert.equal(prices.size, 0);
});

test('the forbidden public amounts cover Core and Complete as well as Drift', () => {
  for (const amount of ['1.896 kr.', '2.370', '899 kr.', '1.123,75', '2.444 kr.', '3.055']) assert.match(amount, workslipAmounts);
});

test('a ?pakke= Workslip link prefills the message without the hash and without Object.hasOwn', async () => {
  // The browser loads book-demo.js as a module; this vm harness runs plain scripts.
  const source = (await readFile('js/book-demo.js', 'utf8')).replace(/^import .*from '\/js\/delight\/index\.js';\s*/m, '');
  const run = ({ search, hash = '', hasOwn = true }) => {
    const message = { value: '', maxLength: 2000, rows: 5 };
    const product = { value: '', addEventListener() {}, removeEventListener() {} };
    const listeners = {};
    const form = {
      elements: { message, product },
      querySelector: () => null,
      addEventListener: (type, handler) => { listeners[type] = handler; },
    };
    const context = vm.createContext({
      document: { querySelector: selector => selector === '#book-demo-form' ? form : {}, querySelectorAll: () => [], documentElement: { lang: 'en' } },
      window: { location: { search, hash } },
      history: { state: null, replaceState() {} },
      sessionStorage: { getItem: () => null, removeItem() {} },
      URLSearchParams,
    });
    if (!hasOwn) vm.runInContext('delete Object.hasOwn', context);
    vm.runInContext(source, context);
    return { message: message.value, product: product.value, submit: typeof listeners.submit };
  };
  assert.deepEqual(run({ search: '?pakke=workslip-core' }), { message: 'I am interested in Workslip Core.', product: 'workslip', submit: 'function' });
  assert.deepEqual(run({ search: '?pakke=workslip-drift', hash: '#book-demo-workslip', hasOwn: false }), { message: 'I am interested in Workslip Drift.', product: 'workslip', submit: 'function' });
  assert.deepEqual(run({ search: '?pakke=toString' }), { message: '', product: '', submit: 'function' });
  assert.deepEqual(run({ search: '?pakke=workslip-core', hash: '#book-demo-shippy' }), { message: '', product: 'shippy', submit: 'function' });
});
