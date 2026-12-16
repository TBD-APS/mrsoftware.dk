import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditPages, budgets, medianRun, summarize, violations } from '../tools/lighthouse.mjs';
import { startSite } from '../tools/ux-site.mjs';

const result = () => ({ categories: Object.fromEntries(Object.keys(budgets).map(key => [key, { score: 1 }])), audits: {} });

test('the new Danish page is measured even when it did not exist in the comparison base', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lighthouse-pages-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await auditPages(root), ['/', '/products/shippy/', '/research/']);
  assert.deepEqual(await auditPages(), ['/', '/products/shippy/', '/research/', '/da/']);
  await mkdir(join(root, 'da'));
  await writeFile(join(root, 'da/index.html'), '<h1>Danish homepage</h1>');
  assert.deepEqual(await auditPages(root), await auditPages());
});

test('missing categories and runtime failures cannot produce a passing Lighthouse gate', () => {
  assert.throws(() => summarize({ ...result(), runtimeError: { code: 'NO_FCP' } }), /did not complete/);
  for (const score of [undefined, null, NaN, -1, 1.1]) {
    const input = result(); input.categories.seo.score = score;
    assert.throws(() => summarize(input), /invalid Lighthouse category: seo/);
  }
  assert.ok(violations({ scores: {} }).length > 0);
});

test('a completed audit enforces each category budget and keeps useful failure identifiers', () => {
  const input = result();
  input.categories.performance.score = 0.84;
  input.audits['color-contrast'] = { score: 0, title: 'Text has insufficient contrast', details: { items: [{ snippet: 'page content' }] } };
  const report = summarize(input);
  assert.deepEqual(violations(report), ['performance: 0.84; minimum 0.9']);
  assert.deepEqual(report.failedAudits, [{ id: 'color-contrast', title: 'Text has insufficient contrast', score: 0 }]);
  assert.deepEqual(violations(summarize(result())), []);
});

test('stored summaries exclude request headers, cookies, source snippets, full URLs and raw traces', () => {
  const input = { ...result(), requestedUrl: 'https://example.invalid/private-query', networkRequests: [{ headers: { example: 'do-not-copy' } }], trace: { marker: 'do-not-copy' } };
  input.audits.example = { score: 0, title: 'A failed audit', details: { items: [{ snippet: 'do-not-copy' }] } };
  const output = JSON.stringify(summarize(input));
  assert.doesNotMatch(output, /do-not-copy|example\.invalid|headers|snippet|trace/);
});

test('failures retain selectors and query-free source identity for diagnosis', () => {
  const input = result();
  input.audits.example = { score: 0, title: 'Example failure', details: { items: [
    { node: { type: 'node', selector: '.hero .lead', snippet: 'do-not-copy' } },
    { sourceLocation: { type: 'source-location', url: 'https://static.example.test/script.js?example=do-not-copy', line: 7 } },
    { sourceLocation: { type: 'source-location', url: 'https://example.test/cdn-cgi/challenge-platform/do-not-copy/main.js?example=do-not-copy', line: 0 } },
  ] } };
  const report = summarize(input);
  assert.deepEqual(report.failedAudits[0].nodes, ['.hero .lead']);
  assert.deepEqual(report.failedAudits[0].sources, [{ host: 'static.example.test', file: 'script.js', line: 7 },
    { host: 'example.test', file: 'main.js', line: 0, component: 'cloudflare-challenge' }]);
  assert.doesNotMatch(JSON.stringify(report), /do-not-copy|https:|snippet/);
});

test('deprecated browser features count only when they come from the code of the site', () => {
  const cloudflare = 'https://mrsoftware.dk/cdn-cgi/challenge-platform/scripts/precursor/main.js?ray=example';
  const live = (urls, deprecations = 0) => {
    const input = result();
    input.categories['best-practices'] = { score: 0.81, auditRefs: [{ id: 'deprecations', weight: 5 }, { id: 'is-on-https', weight: 5 },
      { id: 'errors-in-console', weight: 1 }, { id: 'charset', weight: 15 }, { id: 'redirects-http', weight: 1 }, { id: 'js-libraries', weight: 0 }] };
    input.audits = { deprecations: { score: deprecations, title: 'Uses deprecated APIs', details: { items: urls.map(url => ({ value: 'Deprecated.',
      ...(url ? { source: { type: 'source-location', url, line: 0 } } : {}) })) } },
    'is-on-https': { score: 1 }, 'errors-in-console': { score: 1 }, charset: { score: 1 }, 'redirects-http': { score: null }, 'js-libraries': { score: null } };
    return input;
  };
  const report = summarize(live([cloudflare, cloudflare]));
  assert.equal(report.scores['best-practices'], 1);
  // The finding stays in the stored summary, so it is still visible.
  assert.deepEqual(report.failedAudits.map(audit => [audit.id, audit.sources[0].component]), [['deprecations', 'cloudflare-challenge']]);
  for (const urls of [[cloudflare, 'https://mrsoftware.dk/js/site.js'], ['https://mrsoftware.dk/js/site.js'], [cloudflare, null], [],
    ['https://example.test/cdn-cgi/challenge-platform-copy/main.js'], ['https://mrsoftware.dk/js/site.js?from=/cdn-cgi/challenge-platform/']]) {
    assert.equal(summarize(live(urls)).scores['best-practices'], 0.81, JSON.stringify(urls));
  }
  // Another failed audit still lowers the score.
  const other = live([cloudflare]); other.audits['errors-in-console'].score = 0;
  assert.equal(summarize(other).scores['best-practices'], 0.95);
});

test('a missed budget is gated on the median of three runs, never on the highest one', () => {
  const sample = performance => ({ scores: { performance, accessibility: 1, 'best-practices': 1, seo: 1 } });
  const low = sample(0.83), middle = sample(0.9), high = sample(0.95);
  assert.equal(medianRun([low, middle, high]), middle);
  assert.equal(medianRun([high, low, middle]), middle);
  assert.equal(medianRun([low]), low);
  // Two samples keep the lower score, so a confirmation cannot turn one miss into a pass.
  assert.equal(medianRun([low, high]), low);
  // An incomplete run is the weakest sample and cannot lift a completed one above the gate.
  const incomplete = { error: 'Lighthouse could not complete.', scores: {} };
  assert.equal(medianRun([incomplete, low, high]), low);
  assert.equal(violations(medianRun([low, middle, high])).length, 0);
  assert.deepEqual(violations(medianRun([low, incomplete, low])), ['performance: 0.83; minimum 0.9']);
});

test('the measured files are compressed like on the live site, and only when the browser accepts it', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lighthouse-compression-'));
  const page = '<h1>Homepage</h1>'.repeat(200), picture = Buffer.alloc(2000, 7);
  await mkdir(join(root, 'dashboard'));
  for (const name of ['index.html', 'app.js', 'code-graph.js', 'styles.css']) await writeFile(join(root, 'dashboard', name), '');
  await writeFile(join(root, 'index.html'), page);
  await writeFile(join(root, 'photo.webp'), picture);
  const compressed = await startSite({ publicRoot: root, compress: true }), plain = await startSite({ publicRoot: root });
  t.after(async () => { await compressed.close(); await plain.close(); await rm(root, { recursive: true, force: true }); });
  const get = async (site, path, encoding) => {
    const response = await fetch(`http://127.0.0.1:${new URL(site.base).port}${path}`, { headers: { 'Accept-Encoding': encoding } });
    return { encoding: response.headers.get('content-encoding'), body: Buffer.from(await response.arrayBuffer()) };
  };
  assert.deepEqual(await get(compressed, '/', 'gzip, br'), { encoding: 'br', body: Buffer.from(page) });
  assert.deepEqual(await get(compressed, '/', 'identity'), { encoding: null, body: Buffer.from(page) });
  assert.deepEqual(await get(compressed, '/photo.webp', 'gzip, br'), { encoding: null, body: picture });
  assert.deepEqual(await get(plain, '/', 'gzip, br'), { encoding: null, body: Buffer.from(page) });
});
