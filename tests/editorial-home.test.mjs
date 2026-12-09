import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const fixtures = JSON.parse(await readFile(new URL('../vendor/boney/cms-v1/fixtures.json', import.meta.url)));
const document = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };

test('Worker previews and serves exact localized revisions, rolls back and falls back to static content', async t => {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('./helpers/editorial-home-worker.mjs', import.meta.url))],
    loader: { '.html': 'text' }, bundle: true, format: 'esm', platform: 'browser', write: false,
  });
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-09-02',
  }));
  t.after(() => runtime.dispose());
  const send = (path, init) => runtime.dispatchFetch('https://mrsoftware.dk' + path, init);
  const call = async (operation, args, actor = 'editor', protocol = 'api') => {
    const name = protocol === 'api' ? operation : 'cms_v1_' + operation;
    return (await send('/__fixture/' + protocol + '/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: actor, 'X-Fixture-Confirmed': 'yes' },
      body: JSON.stringify({ document, ...args }),
    })).json();
  };
  const change = (operation, prior, id, revision = prior.revision) =>
    call(operation, { expectedVersion: prior.version, idempotencyKey: id, revision }, 'publisher', 'mcp');
  const draft = await call('draft', { expectedVersion: null, idempotencyKey: 'draft-001', content: fixtures.hero });
  assert.equal((await call('preview', { revision: draft.revision }, 'reader', 'mcp')).locales[0].proposed.heading, fixtures.hero.da.heading);
  assert.deepEqual(await call('read', {}, 'anonymous'), { error: { code: 'sign_in_required' } });
  const freshPage = await send('/');
  assert.equal(freshPage.headers.get('X-Cms-Home-Revision'), null);
  const staticHome = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const staticHeading = staticHome.match(/<h1 id="hero-heading">[\s\S]*?<\/h1>/)?.[0];
  assert.ok(staticHeading, 'the static homepage has a hero heading');
  assert.equal(await freshPage.text(), staticHome);
  const approved = await change('approve', draft, 'approve-1');
  assert.equal((await send('/da/')).headers.get('X-Cms-Home-Revision'), null);
  const first = await change('publish', approved, 'publish-1');
  assert.deepEqual(first, await change('publish', approved, 'publish-1'));
  for (const [locale, route] of [['da', '/da/'], ['en', '/']]) {
    const response = await send(route, { headers: { 'If-None-Match': '"static-version"' } });
    assert.equal(response.headers.get('X-Cms-Home-Revision'), first.revision);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const html = await response.text();
    assert.ok(html.includes(fixtures.hero[locale].heading));
    assert.ok(html.includes(`href="${fixtures.hero[locale].cta.path}">${fixtures.hero[locale].cta.label}</a>`));
  }
  const changed = {
    da: { ...fixtures.hero.da, heading: 'En nyere godkendt overskrift' },
    en: { ...fixtures.hero.en, heading: 'A newer approved heading' },
  };
  const second = await call('draft', { expectedVersion: first.version, idempotencyKey: 'draft-002', content: changed });
  const secondApproval = await change('approve', second, 'approve-2');
  const latest = await call('draft', {
    expectedVersion: secondApproval.version, idempotencyKey: 'draft-003', content: fixtures.hero, reason: 'Keep for later',
  });
  const secondPublish = await change('publish', latest, 'publish-2', second.revision);
  const from = (reader, route, method = 'GET') => send(route, {
    method, headers: { 'X-Fixture-Reader': reader },
  });
  const serving = async (reader, revision, copy) => {
    for (const [locale, route] of [['da', '/da/'], ['en', '/']]) {
      const page = await from(reader, route);
      assert.equal(page.headers.get('X-Cms-Home-Revision'), revision);
      const html = await page.text();
      assert.ok(html.includes(copy[locale].heading));
      assert.equal((await from(reader, route, 'HEAD')).headers.get('X-Cms-Home-Revision'), revision);
    }
  };
  await serving('first', second.revision, changed);
  await serving('second', second.revision, changed);
  await call('rollback', {
    expectedVersion: secondPublish.version, expectedPublishedRevision: second.revision,
    revision: first.revision, idempotencyKey: 'rollback-1', reason: 'Restore initial copy',
  }, 'publisher', 'mcp');
  const history = await call('read', {}, 'reader');
  assert.equal(history.draft.info.id, latest.revision);
  assert.equal(history.draft.info.parent, second.revision);
  assert.equal(history.audit.at(-1).reason, 'Restore initial copy');
  await serving('first', first.revision, fixtures.hero);
  await send('/__fixture/unavailable', { method: 'POST' });
  // Only the first reader observed the rollback before losing the store.
  for (const reader of ['first', 'second', 'cold']) {
    for (const route of ['/da/', '/']) {
      const page = await from(reader, route);
      assert.equal(page.headers.get('X-Cms-Home-Revision'), null);
      const html = await page.text();
      assert.ok(!html.includes(changed.da.heading) && !html.includes(changed.en.heading));
      assert.ok(!html.includes(fixtures.hero.da.heading) && !html.includes(fixtures.hero.en.heading));
      assert.equal((await from(reader, route, 'HEAD')).headers.get('X-Cms-Home-Revision'), null);
    }
  }
  await send('/__fixture/available', { method: 'POST' });
  for (const reader of ['first', 'second', 'cold']) await serving(reader, first.revision, fixtures.hero);
  const caseDocument = { ...document, entry: 'workslip-case' };
  const caseContent = Object.fromEntries(Object.entries(fixtures.story).map(([locale, { media, ...block }]) => [locale, {
    ...block, link: { label: block.heading, path: fixtures.hero[locale].cta.path },
  }]));
  const caseDraft = await call('draft', { document: caseDocument, expectedVersion: null, idempotencyKey: 'case-001', content: caseContent });
  const caseApproval = await call('approve', {
    document: caseDocument, expectedVersion: caseDraft.version, revision: caseDraft.revision, idempotencyKey: 'case-002',
  }, 'publisher');
  await call('publish', {
    document: caseDocument, expectedVersion: caseApproval.version, revision: caseDraft.revision, idempotencyKey: 'case-003',
  }, 'publisher');
  const pageWithCase = await send('/da/');
  assert.equal(pageWithCase.headers.get('X-Cms-Case-Revision'), caseDraft.revision);
  const caseHtml = await pageWithCase.text();
  assert.ok(caseHtml.includes(caseContent.da.body));
  assert.ok(caseHtml.includes(`href="${caseContent.da.link.path}">${caseContent.da.link.label}</a>`));
  for (const { entry, content } of fixtures.invalid) {
    const invalid = entry === 'home' ? document : caseDocument;
    const current = await call('read', { document: invalid });
    assert.deepEqual(await call('draft', {
      document: invalid, expectedVersion: current.version, idempotencyKey: 'invalid-01', content,
    }), { error: { code: 'invalid_content' } });
  }

  await send('/__fixture/corrupt', { method: 'POST' });
  const fallback = await send('/');
  assert.equal(fallback.headers.get('X-Cms-Home-Revision'), null);
  assert.equal(fallback.headers.get('X-Cms-Case-Revision'), caseDraft.revision);
  assert.ok((await fallback.text()).includes(staticHeading));
  await send('/__fixture/unavailable', { method: 'POST' });
  const unavailable = await send('/da/');
  assert.ok(!(await unavailable.text()).includes(caseContent.da.heading));
  assert.equal(unavailable.headers.get('X-Cms-Case-Revision'), null);
  assert.equal(unavailable.headers.get('X-Cms-Home-Revision'), null);
  assert.equal((await send('/')).headers.get('X-Cms-Home-Revision'), null);
  assert.equal((await runtime.dispatchFetch('https://dashboard.mrsoftware.dk/')).headers.get('ETag'), '"static-version"');
});

test('an editor image stops the map film loop, and an editor film replaces it', async () => {
  const { applyEditorialHome } = await import('../cms/editorial-home.mjs');
  const rewrite = heroMedia => {
    const handlers = [];
    applyEditorialHome({ on: (selector, handler) => handlers.push([selector, handler]) }, null, null, { heroMedia });
    const figure = new Map([['data-hero-loop', '/assets/hero/editorial/home-map.000000000000.mp4']]);
    const element = {
      setAttribute: (name, value) => figure.set(name, value), removeAttribute: name => figure.delete(name),
      remove() {}, setInnerContent() {},
    };
    for (const [selector, handler] of handlers) if (selector === '.hero-media[data-hero-loop]') handler.element(element);
    return figure.get('data-hero-loop');
  };
  const id = '0123abcd-0123-4567-89ab-0123456789ab';
  const image = { key: `home-hero/image/${id}`, alt: { en: 'A dock' } };
  assert.equal(rewrite({ image }), undefined);
  assert.equal(rewrite({ image, video: { key: `home-hero/video/${id}` } }), `/cms-media/home-hero/video/${id}`);
  assert.equal(rewrite({}), '/assets/hero/editorial/home-map.000000000000.mp4');
});
