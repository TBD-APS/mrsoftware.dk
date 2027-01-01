import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildAzureHomeCatalogue } from '../tools/platform-azure-home-catalogue.mjs';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';
import { createPublicHomeReader, createPublicHomeRelay, homeRevisionHeader, projectPlatformPublicHome, PublicHomeUnavailable, publishedHomeVisible } from '../tools/azure-home-publication.mjs';
import { publicHomePaths } from '../tools/azure-locales.mjs';

const seed = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const specs = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
const catalogueVersion = 'a'.repeat(64);
const revision = '12345678-4321-4678-8765-123456789012';
const payload = () => ({revision, catalogueVersion, fields: Object.fromEntries(['da', 'en'].map(locale => [locale,
  Object.fromEntries(specs.map(spec => [spec.id, {...spec.defaults[locale]}]))]))});
const field = specs.find(spec => spec.label === 'Intro · Overskrift').id;

test('the public projection cannot leak a draft or other private fields', () => {
  const value = payload();
  assert.throws(() => projectPlatformPublicHome({...value, draft: 'private'}, catalogueVersion), /envelope/);
  value.fields.da[field] = {kind: 'plain', text: 'Public', draft: 'private'};
  assert.throws(() => projectPlatformPublicHome(value, catalogueVersion), /text/);
  value.fields.da[field] = {kind: 'plain', text: '<em>No markup</em>'};
  assert.throws(() => projectPlatformPublicHome(value, catalogueVersion), /text/);
});

test('a relay outage and an explicit withdrawal remain distinct, including on cold start', async () => {
  let now = 0, current = 503;
  const options = {now: () => now, ttl: 3, maxStale: 12};
  const relay = createPublicHomeRelay('https://private.cms.invalid', catalogueVersion,
    async () => current === 200 ? Response.json(payload()) : new Response(null, {status: current}), options);
  const reader = createPublicHomeReader(catalogueVersion, () => relay(), options);

  await assert.rejects(reader('en'), PublicHomeUnavailable);
  current = 404;
  now = 3;
  assert.equal(await reader('en'), null);
  current = 503;
  now = 6;
  assert.equal((await relay()).status, 503, 'a stale 404 must not be replayed as a withdrawal');
  await assert.rejects(reader('en'), PublicHomeUnavailable);
  current = 200;
  now = 9;
  assert.equal((await reader('en')).revision, revision);
  assert.equal((await reader('en')).source, 'published');
  current = 503;
  now = 13;
  assert.equal((await relay()).status, 200, 'the relay retains the last published value past its refresh TTL');
  assert.equal((await reader('da')).revision, revision);
  assert.equal((await reader('da')).source, 'stale', 'the relay propagated its older snapshot age');
  now = 20;
  const coldReader = createPublicHomeReader(catalogueVersion, () => relay(), options);
  assert.equal((await coldReader('en')).revision, revision);
  assert.equal((await coldReader('en')).source, 'stale');
  now = 22;
  await assert.rejects(coldReader('en'), PublicHomeUnavailable, 'reading a stale relay must not renew its age');
  assert.equal((await relay()).status, 503, 'the relay stale window is bounded');
  current = 404;
  now = 23;
  assert.equal((await relay()).status, 404);
  assert.equal(await reader('en'), null);
});

test('both CMS browser image triggers cover the renderer copied to the runtime image', async () => {
  const renderer = 'tools/azure-minimum-pages.mjs';
  const dockerfile = await readFile(new URL('../Dockerfile.azure-platform-cms', import.meta.url), 'utf8');
  assert.ok(dockerfile.split('\n').some(line => line.startsWith('COPY ') && line.split(' ').includes(renderer)));
  const workflow = await readFile(new URL('../.github/workflows/cms-browser-azure.yml', import.meta.url), 'utf8');
  for (const event of ['pull_request', 'push']) {
    const trigger = workflow.split(`\n  ${event}:\n`)[1]?.split(/\n(?:  \w+:|\w+:)/)[0];
    assert.ok(trigger?.includes(`\n      - '${renderer}'\n`), `${event} must build and check the CMS image`);
  }
});

test('both public routes serve the published CMS revision, with bounded fallback and withdrawal', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'home-publication-'));
  t.after(() => rm(temp, {recursive: true, force: true}));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, {profile: 'minimum'});
  let current = null, now = 0, calls = 0;
  const allow = {now: () => now, ttl: 3, maxStale: 12};
  const relay = createPublicHomeRelay('https://private.cms.invalid', catalogueVersion, async (url, opts) => {
    assert.equal(url.href, 'https://private.cms.invalid/api/cms/public-home');
    assert.equal(opts.redirect, 'error');
    assert.deepEqual(opts.headers, {Accept: 'application/json'});
    calls++;
    return current === null ? new Response(null, {status: 404}) : current === 'outage'
      ? new Response(null, {status: 503}) : Response.json(current);
  }, allow);
  const homepage = createPublicHomeReader(catalogueVersion, (url, opts) => {
    assert.equal(url, 'https://cms.mrsoftware.dk/api/website/published-home');
    assert.equal(opts.redirect, 'error');
    return relay();
  }, allow);
  const server = createAzurePublicOrigin(bundle, {profile: 'minimum', homepage});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const first = await fetch(base + '/da/');
  assert.equal(first.headers.get(homeRevisionHeader), null);
  now = 4;
  current = payload();
  current.fields.da[field].text = 'Ny dansk forside';
  current.fields.en[field].text = 'New English homepage';
  const [da, en, sv] = await Promise.all([fetch(base + '/da/'), fetch(base + '/'), fetch(base + '/sv/')]);
  assert.equal(da.headers.get(homeRevisionHeader), revision);
  assert.equal(en.headers.get(homeRevisionHeader), revision);
  assert.equal(sv.headers.get(homeRevisionHeader), revision);
  assert.match(await da.text(), /Ny dansk forside/);
  assert.match(await en.text(), /New English homepage/);
  assert.match(await sv.text(), /<html lang="sv"/);
  assert.equal(calls, 2, 'the language requests use one internal read');
  // An agent that asks for Markdown gets the same published revision as Markdown.
  const markdown = await fetch(base + '/da/', {headers: {Accept: 'text/markdown'}});
  assert.equal(markdown.headers.get(homeRevisionHeader), revision);
  assert.equal(markdown.headers.get('content-type'), 'text/markdown; charset=utf-8');
  assert.equal(markdown.headers.get('vary'), 'Accept, Accept-Encoding');
  assert.match(await markdown.text(), /Ny dansk forside/);
  current = 'outage';
  now = 9;
  assert.equal((await fetch(base + '/')).headers.get(homeRevisionHeader), revision);
  now = 18;
  assert.equal((await fetch(base + '/')).headers.get(homeRevisionHeader), null);
  current = payload();
  now = 22;
  assert.equal((await fetch(base + '/')).headers.get(homeRevisionHeader), revision);
  current = null;
  now = 27;
  assert.equal((await fetch(base + '/')).headers.get(homeRevisionHeader), null);
});

test('the editor only confirms live once every public language returns the exact receipt', async () => {
  const calls = [];
  const verify = (url, opts) => {
    calls.push(url);
    assert.equal(opts.method, 'HEAD');
    return Promise.resolve(new Response(null, {headers: {[homeRevisionHeader]: revision}}));
  };
  assert.equal(await publishedHomeVisible(revision, verify), true);
  assert.deepEqual(calls, [...publicHomePaths]);
  assert.equal(await publishedHomeVisible(revision, url => Promise.resolve(new Response(null,
    {headers: url.endsWith('/da/') ? {} : {[homeRevisionHeader]: revision}}))), false);
});
