import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommercialHarness } from './helpers/commercial.mjs';

const secret = 'shop-quote-secret-1';
const order = {
  sessionId: 'cs_test_paidorder',
  cvr: '46743091',
  companyName: 'MR software I/S',
  email: 'Buyer@Example.test',
  packageId: 'workslip-drift',
};

function shop(h, body, options = {}) {
  return h.call('POST', '/api/shop/quotes', body, {
    ...options,
    headers: { 'X-Shop-Quote-Secret': secret, ...(options.headers ?? {}) },
    env: { SHOP_QUOTE_SECRET: secret, ...(options.env ?? {}) },
    omitHeaders: ['X-Requested-With', 'Origin', ...(options.omitHeaders ?? [])],
  });
}

test('a paid shop order drafts one setup quote and leaves the setup amount empty', async t => {
  const h = await createCommercialHarness(t, { clock: () => new Date('2030-01-01T00:00:00.000Z') });
  assert.equal((await shop(h, order, { env: { SHOP_QUOTE_SECRET: undefined } })).status, 503);
  assert.equal((await shop(h, order, { env: { SHOP_QUOTE_SECRET: 'short' } })).status, 503);
  assert.equal((await shop(h, order, { headers: { 'X-Shop-Quote-Secret': 'not-the-shop-secret' } })).status, 401);
  assert.equal((await shop(h, order, { host: h.env.BACKOFFICE_HOST })).status, 404);
  assert.equal((await h.call('GET', '/api/shop/quotes', undefined, { env: { SHOP_QUOTE_SECRET: secret } })).status, 405);
  for (const packageId of ['tradey-custom', 'shippy-track', 'workslip-missing']) {
    assert.equal((await shop(h, { ...order, packageId })).status, 400, packageId);
  }
  assert.equal((await shop(h, { ...order, grossMinor: 237000 })).status, 400);
  assert.equal(await h.count('sales_quotes'), 0);

  const created = await shop(h, order);
  assert.equal(created.status, 201);
  assert.equal(created.body.created, true);
  assert.match(created.body.quoteId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(Object.keys(created.body).sort(), ['created', 'quoteId']);
  assert.equal(JSON.stringify(created.body).includes(secret), false);

  const quote = (await h.call('GET', `/api/backoffice/quotes/${created.body.quoteId}`)).body.item;
  assert.equal(quote.monthlyMinor, 189600);
  assert.equal(quote.setupMinor, null);
  assert.equal(quote.status, 'draft');
  assert.equal(quote.currency, 'DKK');
  assert.equal(quote.validUntil, '2030-01-31');
  assert.equal(quote.notes, '');
  assert.equal(quote.snapshot.package.id, 'workslip-drift');
  assert.equal(quote.snapshot.package.monthlyMinor, 189600);
  assert.equal(quote.snapshot.customer.cvr, '46743091');
  assert.equal(quote.snapshot.customer.name, 'MR software I/S');
  assert.deepEqual(quote.snapshot.customer.contacts, [{ name: '', email: 'buyer@example.test', phone: '' }]);
  assert.equal(JSON.stringify(quote).includes(secret), false);

  const state = (await h.call('GET', '/api/backoffice/state')).body;
  assert.equal(state.customers.length, 1);
  assert.equal(state.opportunities.length, 1);
  assert.equal(state.opportunities[0].stage, 'quote');
  assert.equal(state.opportunities[0].product, 'workslip');
  assert.equal(state.opportunities[0].title, 'Workslip Drift setup');
  assert.equal(state.opportunities[0].nextFollowUp, null);
  const shopEvents = state.events.filter(event => event.actor?.type === 'shop-payment');
  assert.ok(shopEvents.length >= 1);
  assert.ok(shopEvents.every(event => event.actor.email === undefined));

  const replay = await shop(h, { ...order, email: 'buyer@example.test' });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.created, false);
  assert.equal(replay.body.quoteId, created.body.quoteId);
  assert.equal(await h.count('sales_quotes'), 1);
  assert.equal(await h.count('sales_customers'), 1);
  assert.equal(await h.count('sales_shop_orders'), 1);

  assert.equal((await shop(h, { ...order, companyName: 'Other company' })).status, 409);
  assert.equal(await h.count('sales_quotes'), 1);

  const core = await shop(h, { ...order, sessionId: 'cs_test_corepack', packageId: 'workslip-core' });
  assert.equal(core.status, 201);
  assert.equal((await h.call('GET', `/api/backoffice/quotes/${core.body.quoteId}`)).body.item.monthlyMinor, 89900);
  assert.equal((await h.call('GET', `/api/backoffice/quotes/${core.body.quoteId}`)).body.item.setupMinor, null);
  const complete = await shop(h, { ...order, sessionId: 'cs_test_complete', packageId: 'workslip-complete' });
  assert.equal(complete.status, 201);
  assert.equal((await h.call('GET', `/api/backoffice/quotes/${complete.body.quoteId}`)).body.item.monthlyMinor, 244400);

  const second = await shop(h, { ...order, sessionId: 'cs_test_secondpay', email: 'finance@example.test' });
  assert.equal(second.status, 201);
  assert.notEqual(second.body.quoteId, created.body.quoteId);
  assert.equal(await h.count('sales_customers'), 1);
  const customer = (await h.call('GET', `/api/backoffice/customers/${state.customers[0].id}`)).body.item;
  assert.equal(customer.name, 'MR software I/S');
  assert.equal(customer.cvr, '46743091');
  assert.deepEqual(customer.contacts.map(contact => contact.email).sort(), ['buyer@example.test', 'finance@example.test']);
  const edited = await h.call('PUT', `/api/backoffice/customers/${customer.id}`, {
    name: customer.name, contacts: customer.contacts, notes: 'Called them.', revision: customer.revision,
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.item.cvr, '46743091');
  assert.deepEqual(edited.body.item.contacts.map(contact => contact.email).sort(), ['buyer@example.test', 'finance@example.test']);

  const today = await h.call('GET', '/api/backoffice/today?date=2030-11-20');
  assert.equal(today.status, 200);
  assert.equal(today.body.enquiries.items.length, 0);
  assert.deepEqual(today.body.quotes.items.map(item => item.id).sort(), [created.body.quoteId, core.body.quoteId, complete.body.quoteId, second.body.quoteId].sort());
});

test('the shop quote route works while the sales screens are off', async t => {
  const h = await createCommercialHarness(t, { legacySales: false, clock: () => new Date('2030-01-01T00:00:00.000Z') });
  const saved = await shop(h, order);
  assert.equal(saved.status, 201);
  const row = await h.db.prepare('SELECT document FROM sales_quotes WHERE id = ?').bind(saved.body.quoteId).first();
  const item = JSON.parse(row.document);
  assert.equal(item.monthlyMinor, 189600);
  assert.equal(item.setupMinor, null);
  assert.equal(item.snapshot.customer.cvr, '46743091');
  assert.equal((await h.call('GET', `/api/backoffice/quotes/${saved.body.quoteId}`)).status, 404);
});
