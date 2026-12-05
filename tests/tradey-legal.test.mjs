import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from '../tradey-legal/src/index.js';

const html = '<link rel="stylesheet" href="/css/site.css"><img src="/assets/images/brand/mr-mark.svg">';

async function withFetch(handler, respond) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return respond(input, init);
  };
  try {
    return { response: await handler(), calls };
  } finally {
    globalThis.fetch = original;
  }
}

test('the three legal paths proxy mrsoftware.dk and keep asset links on that host', async () => {
  for (const path of ['/privacy-policy', '/terms-of-service/', '/data-deletion']) {
    const { response, calls } = await withFetch(
      () => worker.fetch(new Request(`https://tradey.cloud${path}`)),
      () => new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
    const expected = path.replace(/\/$/, '') + '/';
    assert.equal(calls[0].url, `https://mrsoftware.dk${expected}`);
    const body = await response.text();
    assert.match(body, /href="https:\/\/mrsoftware.dk\/css\/site.css"/);
    assert.match(body, /src="https:\/\/mrsoftware.dk\/assets\/images\/brand\/mr-mark.svg"/);
    assert.equal(body.includes('href="/'), false);
  }
});

test('a deeper legal path keeps its suffix and a foreign path never calls upstream', async () => {
  const nested = await withFetch(
    () => worker.fetch(new Request('https://tradey.cloud/privacy-policy/extra?lang=da')),
    () => new Response('plain', { status: 200, headers: { 'content-type': 'text/plain' } }),
  );
  assert.equal(nested.calls[0].url, 'https://mrsoftware.dk/privacy-policy/extra?lang=da');
  assert.equal(nested.response.headers.get('content-type'), 'text/plain');
  assert.equal(await nested.response.text(), 'plain');

  const missed = await withFetch(
    () => worker.fetch(new Request('https://tradey.cloud/health')),
    () => { throw new Error('upstream must not be called'); },
  );
  assert.equal(missed.response.status, 404);
  assert.equal(missed.calls.length, 0);
});

test('the legal worker config stays off the company site deploy', async () => {
  const legal = JSON.parse(await readFile(new URL('../tradey-legal/wrangler.jsonc', import.meta.url), 'utf8'));
  const site = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(legal.name, 'tradey-legal');
  assert.equal(legal.workers_dev, false);
  assert.equal(legal.preview_urls, false);
  assert.deepEqual(legal.routes.map(route => route.pattern), [
    'tradey.cloud/privacy-policy*',
    'tradey.cloud/terms-of-service*',
    'tradey.cloud/data-deletion*',
  ]);
  assert.equal(legal.routes.every(route => route.zone_name === 'tradey.cloud'), true);
  assert.equal(site.name, 'mrsoftware');
  assert.deepEqual(site.routes.map(route => route.pattern), ['mrsoftware.dk/*']);
});
