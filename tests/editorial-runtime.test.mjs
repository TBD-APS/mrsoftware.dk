import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('..', import.meta.url));
const backoffice = 'https://backoffice.mrsoftware.dk';
const company = 'https://mrsoftware.dk';
const document = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };
const baseline = {
  da: { kind: 'hero', heading: 'Spar tid i', emphasis: 'forsyningskæden.', cta: { label: 'Bed om en gennemgang', path: '/da/contact/#book-demo' } },
  en: { kind: 'hero', heading: 'Save time across', emphasis: 'your supply chain.', cta: { label: 'Request a walkthrough', path: '/contact/#book-demo' } },
};
const withHeading = heading => ({ ...baseline, da: { ...baseline.da, heading } });

async function bundle(source) {
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: root }, bundle: true, format: 'esm', platform: 'browser', write: false,
    loader: { '.html': 'text' }, external: ['node:crypto'],
    plugins: [{ name: 'synthetic-private-inputs', setup(builder) {
      builder.onResolve({ filter: /(?:private-dashboard|commercial-asset-policy)\.json$/ }, ({ path }) => ({ path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
        contents: path.includes('private-dashboard') ? '{"kind":"private-snapshot","files":{}}' : '{"protectedAssets":[]}',
        loader: 'json',
      }));
    } }],
  });
  return outputFiles[0].text;
}

async function startWorkers(t, { translator, queueTransport } = {}) {
  const [publicScript, privateScript, { privateKey, publicKey }] = await Promise.all([
    bundle(`
      import app from './worker.mjs';
      import da from './da/index.html';
      import en from './index.html';
      import workslipEn from './products/workslip/index.html';
      import workslipDa from './da/products/workslip/index.html';
      import choicesDa from './da/stories/the-choices/index.html';
      import choicesEn from './stories/the-choices/index.html';
      const pages = {
        '/': en, '/da/': da,
        '/products/workslip/': workslipEn, '/da/products/workslip/': workslipDa,
        '/stories/the-choices/': choicesEn, '/da/stories/the-choices/': choicesDa,
      };
      export default {
        fetch(request, env, context) {
          const enabled = request.headers.get('X-Fixture-Mode') !== 'disabled';
          const offline = request.headers.get('X-Fixture-Mode') === 'offline';
          return app.fetch(request, { ...env,
            CMS_PUBLIC_ENABLED: enabled ? env.CMS_PUBLIC_ENABLED : undefined,
            EDITORIAL_CMS: { withSession(key) {
              if (offline || key !== 'first-primary') throw new Error('No authoritative read');
              return env.EDITORIAL_CMS.withSession(key);
            } },
            ASSETS: { fetch(source) {
              const path = new URL(source.url).pathname;
              if (!Object.hasOwn(pages, path)) return new Response(null, { status: 404 });
              const headers = { 'Content-Type': 'text/html; charset=utf-8', ETag: '"bundled"' };
              if (source.headers.get('If-None-Match') === '"bundled"') return new Response(null, { status: 304, headers });
              return new Response(source.method === 'HEAD' ? null : pages[path], { headers });
            } },
          }, context);
        },
      };
    `),
    bundle(`
      import app from './commercial/worker.mjs';
      export default {
        fetch(request, env, context) {
          const mode = request.headers.get('X-Fixture-Mode');
          // Miniflare validates the proxy request's Origin before invoking the Worker.
          const origin = request.headers.get('X-Fixture-Origin');
          const headers = new Headers(request.headers);
          if (origin) headers.set('Origin', origin);
          headers.delete('X-Fixture-Origin');
          const settings = {
            disabled: { CMS_BACKOFFICE_ENABLED: undefined },
            'draft-off': { CMS_AUTHORING_ENABLED: undefined },
            'translation-off': { CMS_TRANSLATION_TOKEN: undefined },
            'publish-off': { CMS_PUBLISH_ENABLED: undefined },
            'role-removed': { CMS_PUBLISHER_SUBJECTS: 'other-publisher' },
            offline: { EDITORIAL_CMS: undefined },
          };
          const assets = { fetch(source) {
            if (new URL(source.url).pathname !== '/backoffice/cms/live/templates/workslip-page/fields.json') {
              return new Response(null, { status: 404 });
            }
            return Response.json({
              paths: { da: '/da/products/workslip/', en: '/products/workslip/' },
              fields: {
                da: [{ id: 'hero-heading', text: 'Registrér arbejdet på stedet.' }, { id: 'features-heading', text: 'Sagen, fra arbejdssted til kontor.' }],
                en: [{ id: 'hero-heading', text: 'Record work on site.' }, { id: 'features-heading', text: 'The job record, from field to office.' }],
              },
            });
          } };
          return app.fetch(new Request(request, { headers }), { ...env, ASSETS: assets, ...settings[mode] }, context);
        },
      };
    `),
    generateKeyPair('RS256'),
  ]);
  const jwk = { ...await exportJWK(publicKey), alg: 'RS256', kid: 'cms-fixture' };
  const settings = {
    BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', DEMO_HOST: 'demos.mrsoftware.dk',
    ACCESS_ISSUER: 'https://cms-fixture.cloudflareaccess.com', ACCESS_AUDIENCE: 'cms-backoffice-fixture',
    ALLOWED_EMAILS: 'sales-only@example.test', CMS_EDITOR_SUBJECTS: 'site-editor',
    CMS_PUBLISHER_SUBJECTS: 'site-publisher,other-publisher', CMS_CONFIRMATION_KEY: '01'.repeat(32),
    CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_PUBLISH_ENABLED: 'true',
  };
  const base = { modules: true, d1Databases: { EDITORIAL_CMS: 'synthetic-editorial-only' },
    r2Buckets: { EDITORIAL_CMS_MEDIA: 'synthetic-editorial-media' } };
  const translationOrigin = 'https://translation.example.test';
  const translationToken = 'cms-translation-fixture';
  const privateNames = ['authoring', 'second-authoring'];
  const publicNames = ['reader-a', 'reader-b', 'reader-cold'];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    ...privateNames.map(name => ({
      ...base, name, script: privateScript, compatibilityDate: '2026-10-23',
      bindings: { ...settings, ...(translator && { CMS_TRANSLATION_ORIGIN: translationOrigin, CMS_TRANSLATION_TOKEN: translationToken }), ...(queueTransport && { CMS_ARGOS_QUEUE_ENABLED: 'true', CMS_ARGOS_CLIENT_ID: '22222222-3333-4444-5555-666666666666', CMS_ARGOS_CLIENT_SECRET: 'cms-argos-fixture' }) },
      compatibilityFlags: ['nodejs_compat'],
      outboundService: request => {
        if (queueTransport && (/^https:\/\/(login\.microsoftonline\.com|stargoscmsp103ca4\.queue\.core\.windows\.net)\//.test(request.url))) return queueTransport(request);
        if (translator && request.url === `${translationOrigin}/v1/translate`) {
          assert.equal(request.headers.get('Authorization'), `Bearer ${translationToken}`);
          return translator(request);
        }
        assert.equal(request.url, `${settings.ACCESS_ISSUER}/cdn-cgi/access/certs`);
        return Response.json({ keys: [jwk] });
      },
    })),
    ...publicNames.map(name => ({
      ...base, name, script: publicScript, compatibilityDate: '2026-09-02', bindings: { CMS_PUBLIC_ENABLED: 'true' },
    })),
  ] }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('EDITORIAL_CMS', 'authoring');
  const migration = await readFile(new URL('../cms/migrations/0001_editorial_documents.sql', import.meta.url), 'utf8');
  await db.prepare(migration).run();
  const ledger = await readFile(new URL('../cms/migrations/0002_editorial_translation_jobs.sql', import.meta.url), 'utf8');
  for (const statement of ledger.split(';').map(text => text.trim()).filter(Boolean)) await db.prepare(statement).run();
  const workers = new Map(await Promise.all([...privateNames, ...publicNames].map(async name => [name, await runtime.getWorker(name)])));
  const issueJwt = (subject, claims = {}) => new SignJWT({
    email: `${subject}@example.test`, ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).setSubject(subject).setIssuer(settings.ACCESS_ISSUER)
    .setAudience(claims.audience ?? settings.ACCESS_AUDIENCE).setIssuedAt().setExpirationTime('15m').sign(privateKey);
  return { workers, issueJwt };
}

test('a visual draft saves its media with the text and only the published revision serves the files', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const privatePath = '/api/cms/v1/media/';
  const upload = (kind, body, type, jwt) => authoring.fetch(backoffice + privatePath + 'home-hero/' + kind, {
    method: 'POST', body, headers: { 'Content-Type': type, 'X-Requested-With': 'MRSoftware', 'X-Upload-Length': String(body.length),
      ...(jwt && { 'Cf-Access-Jwt-Assertion': jwt }) },
  });
  const request = (action, args, jwt = editor) => authoring.fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', body: JSON.stringify({ document, ...args }), headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', 'Cf-Access-Jwt-Assertion': jwt,
    },
  });
  const editThroughMcp = async args => {
    const send = async input => {
      const response = await authoring.fetch(backoffice + '/mcp/cms', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Cf-Access-Jwt-Assertion': editor },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cms_v1_draft', arguments: { document, ...input } } }),
      });
      assert.equal(response.status, 200);
      return JSON.parse((await response.json()).result.content[0].text);
    };
    const review = await send(args);
    assert.equal(review.status, 'confirmation_required');
    return send({ ...args, confirmationToken: review.confirmationToken });
  };
  const commit = async (action, args) => {
    const preview = await request(action, args, publisher);
    assert.equal(preview.status, 200);
    const { confirmationToken } = await preview.json();
    const result = await request(action, { ...args, confirmationToken }, publisher);
    assert.equal(result.status, 200);
    return result.json();
  };

  const image = await readFile(new URL('../assets/hero/editorial/home-wide.f1c7605de7cc.webp', import.meta.url));
  const video = await readFile(new URL('../assets/hero/editorial/home.dd5793f1f454.mp4', import.meta.url));
  // Access and role checks can respond before the client finishes sending a
  // file. Keep those requests bodyless and exercise actual transfer below.
  const noMedia = new Uint8Array();
  assert.equal((await upload('image', noMedia, 'image/webp')).status, 401);
  assert.equal((await upload('image', noMedia, 'image/webp', publisher)).status, 403);
  assert.equal((await upload('image', image.subarray(0, 12), 'image/jpeg', editor)).status, 415);
  const uploaded = await Promise.all([upload('image', image, 'image/webp', editor), upload('video', video, 'video/mp4', editor)]);
  for (const response of uploaded) assert.equal(response.status, 201);
  const [{ key: imageKey }, { key: videoKey }] = await Promise.all(uploaded.map(response => response.json()));
  const publicPath = '/cms-media/';
  assert.equal((await website.fetch(company + publicPath + imageKey)).status, 404);
  assert.equal((await authoring.fetch(backoffice + privatePath + imageKey)).status, 401);
  const preview = await authoring.fetch(backoffice + privatePath + imageKey, { headers: { 'Cf-Access-Jwt-Assertion': editor } });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), image);

  const media = { image: { key: imageKey, alt: { da: 'En trailer på rampen', en: 'A trailer at the dock' } }, video: { key: videoKey } };
  const args = { expectedVersion: null, idempotencyKey: 'visual-draft', content: baseline, media };
  const prepared = await request('draft', args);
  assert.equal(prepared.status, 200);
  const first = await prepared.json();
  assert.deepEqual(await (await request('draft', args)).json(), first);
  const conflicting = { ...args, media: { ...media, image: { ...media.image, alt: { da: 'En anden tekst', en: 'Different text' } } } };
  assert.equal((await request('draft', conflicting)).status, 409);
  const latest = await editThroughMcp({ expectedVersion: first.version, content: withHeading('Forsidens nye kladde'), idempotencyKey: 'visual-mcp-copy' });
  const read = await (await request('read', {})).json();
  assert.deepEqual(read.draft.media, media);
  assert.equal(read.draft.info.id, latest.revision);
  assert.equal((await website.fetch(company + publicPath + videoKey)).status, 404);

  const revision = latest.revision;
  const approved = await commit('approve', { expectedVersion: latest.version, revision, idempotencyKey: 'visual-approve' });
  const published = await commit('publish', { expectedVersion: approved.version, revision, idempotencyKey: 'visual-publish' });
  const live = await (await website.fetch(company + '/da/')).text();
  assert.ok(live.includes('Forsidens nye kladde'));
  assert.ok(live.includes(`src="${publicPath}${imageKey}"`));
  assert.ok(live.includes(`data-hero-video="${publicPath}${videoKey}"`));
  assert.match(live, /alt="En trailer på rampen"/);
  const range = await website.fetch(company + publicPath + videoKey, { headers: { Range: 'bytes=0-31' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('Content-Range'), `bytes 0-31/${video.length}`);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), video.subarray(0, 32));
  const head = await website.fetch(company + publicPath + imageKey, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Length'), String(image.length));
  await commit('withdraw', { expectedVersion: published.version, expectedPublishedRevision: published.publishedRevision,
    idempotencyKey: 'visual-withdraw', reason: 'Finish the synthetic release check' });
  assert.equal((await website.fetch(company + publicPath + imageKey)).status, 404);
});

test('signed website CMS roles confirm exact revisions across the Worker API, MCP and public D1 readers', { timeout: 30000 }, async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher, otherPublisher, salesOnly, dashboard] = await Promise.all([
    issueJwt('site-editor'), issueJwt('site-publisher'), issueJwt('other-publisher'), issueJwt('sales-only'),
    issueJwt('site-editor', { audience: 'dashboard-fixture' }),
  ]);
  const post = (path, body, jwt, { host = backoffice, worker = 'authoring', mode, headers = {} } = {}) => workers.get(worker).fetch(host + path, {
    method: 'POST', redirect: 'manual', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware',
      ...(jwt && { 'Cf-Access-Jwt-Assertion': jwt }), ...(mode && { 'X-Fixture-Mode': mode }), ...headers,
    },
  });
  const rawApi = (action, args, actor, options) => post('/api/cms/v1/' + action, { document, ...args }, actor, options);
  const api = async (action, args, actor, options, status = 200) => {
    const response = await rawApi(action, args, actor, options);
    const body = await response.text();
    assert.equal(response.status, status, body);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store', body);
    return JSON.parse(body);
  };
  const rpc = (method, params, actor, options) => post('/mcp/cms', { jsonrpc: '2.0', id: 1, method, params }, actor, {
    ...options, headers: { Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25', ...options?.headers },
  });
  const mcp = async (action, args, actor, options) => {
    const response = await rpc('tools/call', { name: `cms_v1_${action}`, arguments: { document, ...args } }, actor, options);
    assert.equal(response.status, 200);
    const { result } = await response.json();
    const value = JSON.parse(result.content[0].text);
    assert.equal(result.isError === true, Boolean(value.error));
    return value;
  };
  const page = (reader, path, { mode, method = 'GET', conditional = false } = {}) => workers.get(reader).fetch(company + path, {
    method, headers: { ...(mode && { 'X-Fixture-Mode': mode }), ...(conditional && { 'If-None-Match': '"bundled"' }) },
  });
  const expectCode = async (response, code) => assert.deepEqual(await response, { error: { code } });
  const expectPage = async (reader, revision, heading, options = {}) => {
    for (const [locale, path] of [['da', '/da/'], ['en', '/']]) {
      const result = await page(reader, path, options);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('Cache-Control'), 'no-store');
      assert.equal(result.headers.get('X-Cms-Home-Revision'), revision);
      const html = await result.text();
      const expected = locale === 'da' ? heading : baseline.en.heading;
      assert.ok(html.includes(`<h1 id="hero-heading"><span>${expected}</span> <em>${baseline[locale].emphasis}</em></h1>`));
      assert.ok(html.includes(`href="${baseline[locale].cta.path}">${baseline[locale].cta.label}</a>`));
    }
  };
  const draftArgs = (version, key, content) => ({ expectedVersion: version, idempotencyKey: key, content });
  const changeArgs = (version, revision, key) => ({ expectedVersion: version, revision, idempotencyKey: key });
  const confirm = (args, { confirmationToken }) => ({ ...args, idempotencyKey: args.idempotencyKey ?? crypto.randomUUID(), confirmationToken });
  const commit = async (call, action, args, actor = publisher) => {
    const preview = await call(action, args, actor);
    assert.equal(preview.status, 'confirmation_required', JSON.stringify(preview));
    return call(action, confirm(args, preview), actor);
  };

  await expectCode(api('read', {}, null, {}, 401), 'sign_in_required');
  await expectCode(api('read', {}, dashboard, {}, 401), 'sign_in_required');
  await expectCode(api('read', {}, salesOnly, {}, 403), 'forbidden');
  await expectCode(api('read', {}, editor, { host: 'https://demos.mrsoftware.dk' }, 404), 'unknown_operation');
  await expectCode(api('read', {}, editor, { mode: 'disabled' }, 404), 'unknown_operation');
  await expectCode(api('read', {}, editor, { mode: 'offline' }, 503), 'store_unavailable');
  await expectCode(api('read', {}, editor, { headers: { 'X-Fixture-Origin': 'https://dashboard.mrsoftware.dk' } }, 403), 'forbidden');
  await expectCode(api('read', {}, editor, { headers: { 'X-Requested-With': '' } }, 403), 'forbidden');
  await expectCode(api('read', { document: { ...document, scope: { ...document.scope, site: 'another-site' } } }, editor, {}, 403), 'forbidden');
  const duplicate = await post('/api/cms/v1/read', '{"document":null,"\\u0064ocument":' + JSON.stringify(document) + '}', editor);
  assert.equal(duplicate.status, 400);
  await expectCode(duplicate.json(), 'invalid_request');
  const tooLarge = await post('/api/cms/v1/read', JSON.stringify({ document }) + ' '.repeat(16_384), editor);
  assert.equal(tooLarge.status, 413);
  const initialization = await rpc('initialize', { protocolVersion: '2025-11-25' }, editor);
  assert.equal((await initialization.json()).result.protocolVersion, '2025-11-25');
  const initialized = await post('/mcp/cms', { jsonrpc: '2.0', method: 'notifications/initialized' }, editor);
  assert.equal(initialized.status, 202);
  const tools = (await (await rpc('tools/list', {}, editor)).json()).result.tools;
  assert.ok(tools.find(tool => tool.name === 'cms_v1_publish').inputSchema.properties.confirmationToken);
  const draftContent = tools.find(tool => tool.name === 'cms_v1_draft').inputSchema.properties.content;
  assert.equal(draftContent.type, 'object');
  assert.equal(draftContent.additionalProperties, false);
  assert.deepEqual(Object.keys(draftContent.properties), ['da', 'en']);
  assert.equal(draftContent.anyOf, undefined);
  assert.equal((await rpc('tools/list', {}, editor, { headers: { 'X-Fixture-Origin': 'https://example.test' } })).status, 403);
  assert.equal((await rpc('tools/list', {}, editor, { headers: { 'MCP-Protocol-Version': 'invalid' } })).status, 400);
  assert.equal((await workers.get('reader-a').fetch(company + '/api/cms/v1/read', { method: 'POST' })).status, 404);

  const firstCopy = withHeading('Syntetisk VVS-overskrift ét');
  const firstArgs = draftArgs(null, 'first-draft', firstCopy);
  await expectCode(api('draft', firstArgs, publisher, {}, 403), 'forbidden');
  await expectCode(api('draft', firstArgs, editor, { mode: 'draft-off' }, 403), 'feature_disabled');
  const first = await api('draft', firstArgs, editor, { headers: { 'X-Fixture-Origin': backoffice } });
  assert.deepEqual(await api('draft', firstArgs, editor, { worker: 'second-authoring' }), first);
  const firstPreview = await mcp('preview', { revision: first.revision }, editor);
  assert.deepEqual(firstPreview.locales.map(({ proposed }) => proposed), [firstCopy.da, firstCopy.en]);
  await expectPage('reader-a', null, baseline.da.heading);

  const approvalArgs = changeArgs(first.version, first.revision, 'first-approval');
  await expectCode(api('approve', approvalArgs, editor, {}, 403), 'forbidden');
  await expectCode(mcp('approve', approvalArgs, editor), 'forbidden');
  await expectCode(api('approve', approvalArgs, publisher, { mode: 'publish-off' }, 403), 'feature_disabled');
  const approved = await commit(api, 'approve', approvalArgs);
  const firstPublishArgs = changeArgs(approved.version, first.revision);
  const publishPreview = await mcp('publish', firstPublishArgs, publisher);
  assert.equal(publishPreview.preview.revision, first.revision);
  assert.equal(publishPreview.preview.expectedVersion, approved.version);
  assert.equal(publishPreview.preview.locales[0].proposed.heading, firstCopy.da.heading);
  assert.equal((await api('read', {}, editor)).version, approved.version);
  await expectPage('reader-b', null, baseline.da.heading);
  const confirmed = confirm(firstPublishArgs, publishPreview);
  await expectCode(mcp('publish', confirmed, editor), 'forbidden');
  const removedRole = await rpc('tools/call', { name: 'cms_v1_publish', arguments: { document, ...confirmed } }, publisher, { mode: 'role-removed' });
  assert.equal(removedRole.status, 403);
  await expectCode(removedRole.json(), 'forbidden');
  await expectCode(mcp('publish', confirmed, publisher, { mode: 'publish-off' }), 'feature_disabled');
  await expectCode(mcp('publish', confirmed, otherPublisher), 'confirmation_invalid');
  await expectCode(api('publish', confirmed, publisher, {}, 403), 'confirmation_invalid');
  await expectCode(mcp('publish', { ...confirmed, revision: crypto.randomUUID() }, publisher), 'confirmation_invalid');
  const published = await mcp('publish', confirmed, publisher, { worker: 'second-authoring' });
  assert.equal(published.publishedRevision, first.revision);
  assert.deepEqual(await mcp('publish', confirmed, publisher), published);
  await expectCode(mcp('publish', { ...confirmed, idempotencyKey: 'different-key' }, publisher), 'stale_version');
  await expectPage('reader-a', first.revision, firstCopy.da.heading, { conditional: true });
  const disabled = await page('reader-a', '/da/', { mode: 'disabled', conditional: true });
  assert.equal(disabled.status, 304);
  assert.equal(disabled.headers.get('X-Cms-Home-Revision'), null);

  const secondCopy = withHeading('Syntetisk VVS-overskrift to');
  const secondArgs = draftArgs(published.version, 'second-draft', secondCopy);
  const secondPreview = await mcp('draft', secondArgs, editor);
  assert.equal((await api('read', {}, editor)).draft.info.id, first.revision);
  const second = await mcp('draft', confirm(secondArgs, secondPreview), editor);
  const secondApproval = await commit(mcp, 'approve', changeArgs(second.version, second.revision, 'second-approval'));
  const latest = await api('draft', draftArgs(secondApproval.version, 'latest-draft', withHeading('Kun kladde')), editor);
  const secondPublished = await commit(api, 'publish', changeArgs(latest.version, second.revision, 'second-publish'));
  for (const reader of ['reader-a', 'reader-b']) await expectPage(reader, second.revision, secondCopy.da.heading);

  const rollback = await commit(api, 'rollback', {
    ...changeArgs(secondPublished.version, first.revision, 'rollback-1'), expectedPublishedRevision: second.revision, reason: 'Restore the first heading',
  });
  assert.equal(rollback.publishedRevision, first.revision);
  // Reader B last saw v2, and the cold reader had never looked up a publication.
  await expectPage('reader-a', first.revision, firstCopy.da.heading);
  for (const reader of ['reader-a', 'reader-b', 'reader-cold']) {
    await expectPage(reader, null, baseline.da.heading, { mode: 'offline' });
    await expectPage(reader, first.revision, firstCopy.da.heading);
    assert.equal((await page(reader, '/da/', { method: 'HEAD' })).headers.get('X-Cms-Home-Revision'), first.revision);
  }

  const withdrawal = await commit(mcp, 'withdraw', {
    expectedVersion: rollback.version, expectedPublishedRevision: first.revision, idempotencyKey: 'withdraw-1', reason: 'Return to bundled copy',
  });
  assert.equal(withdrawal.publishedRevision, null);
  assert.deepEqual(await mcp('publish', confirmed, publisher), published);
  for (const reader of ['reader-a', 'reader-b', 'reader-cold']) {
    await expectPage(reader, null, baseline.da.heading, { mode: 'offline' });
    await expectPage(reader, null, baseline.da.heading);
  }
  await expectCode(mcp('rollback', {
    ...changeArgs(withdrawal.version, first.revision, 'rollback-2'), expectedPublishedRevision: first.revision, reason: 'Stale rollback',
  }, publisher), 'stale_version');
  const state = await api('read', {}, editor, { worker: 'second-authoring' });
  assert.equal(state.draft.info.id, latest.revision);
  assert.equal(state.draft.content.da.heading, 'Kun kladde');
  assert.equal(state.draft.info.parent, second.revision);
  assert.deepEqual(state.audit.slice(-2).map(({ action, actor }) => ({ action, actor })), [
    { action: 'rollback', actor: 'site-publisher' }, { action: 'withdraw', actor: 'site-publisher' },
  ]);

  const concurrent = await Promise.all([
    rawApi('draft', draftArgs(state.version, 'racing-first', firstCopy), editor),
    rawApi('draft', draftArgs(state.version, 'racing-second', secondCopy), editor, { worker: 'second-authoring' }),
  ]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409]);
  await expectCode(concurrent.find(({ status }) => status === 409).json(), 'stale_version');
  const winner = await concurrent.find(({ status }) => status === 200).json();
  assert.equal((await api('read', {}, editor)).version, winner.version);

  const product = { ...document, entry: 'workslip-page' };
  const fields = {
    da: { kind: 'fields', fields: [{ id: 'hero-heading', text: 'Tid & opgaver' }] },
    en: { kind: 'fields', fields: [] },
  };
  const catalog = await mcp('read', { document: product }, editor);
  assert.equal(catalog.page.fields.da[0].id, 'hero-heading');
  const unknown = { ...fields, da: { kind: 'fields', fields: [{ id: 'unknown-field', text: 'Other copy' }] } };
  await expectCode(mcp('draft', { document: product, ...draftArgs(null, 'product-invalid', unknown) }, editor), 'invalid_content');
  assert.equal((await api('read', { document: product }, editor)).version, null);
  const productDraft = await commit(mcp, 'draft', { document: product, ...draftArgs(null, 'product-draft', fields) }, editor);
  const productPath = '/da/products/workslip/';
  assert.equal((await page('reader-a', productPath)).headers.get('X-Cms-Page-Revision'), null);
  const productApproval = await commit(api, 'approve', { document: product, ...changeArgs(productDraft.version, productDraft.revision, 'product-approve') });
  const productPublication = await commit(api, 'publish', { document: product, ...changeArgs(productApproval.version, productDraft.revision, 'product-publish') });
  const productHtml = await page('reader-b', productPath, { conditional: true });
  assert.equal(productHtml.headers.get('X-Cms-Page-Revision'), productDraft.revision);
  assert.match(await productHtml.text(), /<span style="--i:0">Tid<\/span> <span style="--i:1">&amp;<\/span> <span style="--i:2">opgaver<\/span>/u);
  assert.match(await (await page('reader-a', '/products/workslip/')).text(), /<span style="--i:0">Record<\/span>/u);
  assert.equal((await page('reader-a', '/da/')).headers.get('X-Cms-Page-Revision'), null);
  await commit(mcp, 'withdraw', {
    document: product, expectedVersion: productPublication.version, expectedPublishedRevision: productDraft.revision,
    idempotencyKey: 'product-withdraw', reason: 'Restore bundled Workslip copy',
  });
  assert.equal((await page('reader-cold', productPath)).headers.get('X-Cms-Page-Revision'), null);
});

test('translation suggestions share API and MCP permissions and rollback reads the saved translation', async t => {
  const requests = [];
  let available = true;
  const { workers, issueJwt } = await startWorkers(t, { translator: async request => {
    assert.equal(request.headers.get('Cf-Access-Jwt-Assertion'), null);
    requests.push(await request.json());
    return available ? Response.json({ translations: ['A saved translation'] }) : new Response(null, { status: 503 });
  } });
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const product = { ...document, entry: 'workslip-page' };
  const post = (path, body, actor, mode) => workers.get('authoring').fetch(backoffice + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware',
      'Cf-Access-Jwt-Assertion': actor, ...(mode && { 'X-Fixture-Mode': mode }),
    },
  });
  const api = async (action, args = {}, actor = editor, { status = 200, mode } = {}) => {
    const response = await post('/api/cms/v1/' + action, { document: product, ...args }, actor, mode);
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  };
  const mcp = async (method, params, mode) => {
    const response = await post('/mcp/cms', { jsonrpc: '2.0', id: 1, method, params }, editor, mode);
    assert.equal(response.status, 200);
    return (await response.json()).result;
  };
  const change = async (action, args, actor = publisher) => {
    const prepared = await api(action, args, actor);
    assert.equal(prepared.status, 'confirmation_required');
    return api(action, { ...args, confirmationToken: prepared.confirmationToken, idempotencyKey: crypto.randomUUID() }, actor);
  };
  const translate = { expectedVersion: null, sourceLocale: 'da', fields: [{ id: 'features-heading', text: 'En gemt oversættelse' }] };
  const hidden = await mcp('tools/list', {}, 'translation-off');
  assert.ok(!hidden.tools.some(tool => tool.name === 'cms_v1_translate'));
  const advertised = (await mcp('tools/list', {})).tools.find(tool => tool.name === 'cms_v1_translate');
  assert.equal(advertised.annotations.readOnlyHint, true);
  assert.deepEqual(await api('translate', translate, publisher, { status: 403 }), { error: { code: 'forbidden' } });
  assert.deepEqual(await api('translate', translate, editor, { status: 403, mode: 'draft-off' }), { error: { code: 'feature_disabled' } });
  await api('translate', { ...translate, document: { ...product, scope: { ...product.scope, tenant: 'another-tenant' } } }, editor, { status: 403 });
  assert.deepEqual(await api('translate', { ...translate, fields: [{ id: 'unlisted', text: 'Secret' }] }, editor, { status: 400 }),
    { error: { code: 'invalid_request' } });
  assert.equal(requests.length, 0);

  const suggestion = await api('translate', translate);
  assert.deepEqual(suggestion, { version: null, locale: 'en', fields: [{ id: 'features-heading', text: 'A saved translation' }] });
  const proposed = await mcp('tools/call', { name: 'cms_v1_translate', arguments: { document: product, ...translate } });
  assert.deepEqual(JSON.parse(proposed.content[0].text), suggestion);
  assert.deepEqual(requests, Array(2).fill({ from: 'da', to: 'en', texts: ['En gemt oversættelse'] }));
  assert.equal((await api('read')).version, null);
  available = false;
  assert.deepEqual(await api('translate', translate, editor, { status: 503 }), { error: { code: 'translation_unavailable' } });
  assert.equal((await api('read')).version, null);

  const block = fields => ({ kind: 'fields', fields });
  const publish = async (expectedVersion, content) => {
    const args = { document: product, expectedVersion, content, idempotencyKey: crypto.randomUUID() };
    const draftCall = async argumentsForTool => {
      const { content, isError } = await mcp('tools/call', { name: 'cms_v1_draft', arguments: argumentsForTool });
      assert.equal(Boolean(isError), false, content[0].text);
      return JSON.parse(content[0].text);
    };
    const prepared = await draftCall(args);
    assert.equal(prepared.status, 'confirmation_required');
    assert.deepEqual(Object.fromEntries(prepared.preview.locales.map(({ locale, proposed }) => [locale, proposed])), content);
    const draft = await draftCall({ ...args, confirmationToken: prepared.confirmationToken });
    const approval = await change('approve', { expectedVersion: draft.version, revision: draft.revision });
    const { version } = await change('publish', { expectedVersion: approval.version, revision: draft.revision });
    return { version, revision: draft.revision };
  };
  const first = await publish(null, { da: block(translate.fields), en: block(suggestion.fields) });
  assert.deepEqual(await api('translate', translate, editor, { status: 409 }), { error: { code: 'stale_version' } });
  const second = await publish(first.version, {
    da: block([{ id: 'features-heading', text: 'Nyere dansk tekst' }]),
    en: block([{ id: 'features-heading', text: 'Newer English copy' }]),
  });
  await change('rollback', {
    expectedVersion: second.version, expectedPublishedRevision: second.revision, revision: first.revision,
    reason: 'Restore the reviewed translation',
  });
  for (const [path, text] of [
    ['/da/products/workslip/', 'En gemt oversættelse'],
    ['/products/workslip/', 'A saved translation'],
  ]) {
    const response = await workers.get('reader-cold').fetch(company + path);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), first.revision);
    assert.match(await response.text(), new RegExp('id="features-heading"[^>]*>' + text + '</h2>', 'u'));
  }
  assert.equal(requests.length, 3);
});

test('Choices uses the Boney template on both existing routes through the same API and MCP', async t => {
  const { workers, issueJwt } = await startWorkers(t);
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const page = { ...document, entry: 'the-choices' };
  const paths = { da: '/da/stories/the-choices/', en: '/stories/the-choices/' };
  const send = async (operation, args, actor, transport) => {
    const body = { document: page, ...args };
    const isMcp = transport === 'mcp';
    const response = await authoring.fetch(backoffice + (isMcp ? '/mcp/cms' : `/api/cms/v1/${operation}`), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', 'Cf-Access-Jwt-Assertion': actor },
      body: JSON.stringify(isMcp ? { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: `cms_v1_${operation}`, arguments: body } } : body),
    });
    const result = await response.json();
    return isMcp ? JSON.parse(result.result.content[0].text) : result;
  };
  const confirm = async (operation, args, actor = publisher, transport = 'api') => {
    const preview = await send(operation, args, actor, transport);
    assert.equal(preview.status, 'confirmation_required');
    return send(operation, { ...args, confirmationToken: preview.confirmationToken }, actor, transport);
  };
  const copy = heading => Object.fromEntries(Object.entries(paths).map(([locale, path]) => [locale, {
    kind: 'page', id: page.entry, path, template: { id: 'hero-story', version: 'v1' }, blocks: [
      { id: 'hero', content: { ...baseline[locale], heading } },
      { id: 'story', content: { kind: 'story', heading: 'Editorial story', body: 'Fewer emails & one order',
        link: baseline[locale].cta, media: { variant: 'choices-workflow', alt: 'Warehouse, orders & paperwork' } } },
    ],
  }]));
  const fallback = {};
  for (const [locale, path] of Object.entries(paths)) fallback[locale] = await (await website.fetch(company + path)).text();
  const draft = (content, expectedVersion = null) => ({ content, expectedVersion, idempotencyKey: crypto.randomUUID() });
  const publish = async revision => {
    const args = { expectedVersion: revision.version, revision: revision.revision };
    const approved = await confirm('approve', { ...args, idempotencyKey: crypto.randomUUID() });
    return confirm('publish', { ...args, expectedVersion: approved.version, idempotencyKey: crypto.randomUUID() });
  };

  const firstCopy = copy('Editorial heading');
  const wrongPath = { ...firstCopy, da: { ...firstCopy.da, path: paths.en } };
  assert.deepEqual(await send('draft', draft(wrongPath), editor, 'api'), { error: { code: 'invalid_content' } });
  const first = await confirm('draft', draft(firstCopy), editor, 'mcp');
  assert.equal((await send('preview', { revision: first.revision }, editor, 'api')).locales[0].proposed.path, paths.da);
  assert.equal(await (await website.fetch(company + paths.da)).text(), fallback.da);
  const firstPublication = await publish(first);
  assert.equal(firstPublication.publishedRevision, first.revision);
  for (const [locale, path] of Object.entries(paths)) {
    const response = await website.fetch(company + path, { headers: { 'If-None-Match': '"bundled"' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), first.revision);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('ETag'), null);
    const html = await response.text();
    assert.ok(html.includes('Editorial heading') && html.includes('Fewer emails &amp; one order'));
    assert.ok(html.includes('Warehouse, orders &amp; paperwork'));
    for (const pattern of [/<link rel="canonical"[^>]+>/, /<a class="language-switch"[^>]+>[^<]+<\/a>/, /<footer[\s\S]+?<\/footer>/]) {
      assert.equal(html.match(pattern)?.[0], fallback[locale].match(pattern)?.[0]);
    }
    assert.equal((await website.fetch(company + path, { method: 'HEAD' })).headers.get('X-Cms-Page-Revision'), first.revision);
  }
  const second = await send('draft', draft(copy('Second editorial heading'), firstPublication.version), editor, 'api');
  const secondPublication = await publish(second);
  const rollback = await confirm('rollback', { expectedVersion: secondPublication.version, expectedPublishedRevision: second.revision,
    revision: first.revision, reason: 'Restore the first revision', idempotencyKey: crypto.randomUUID() }, publisher, 'mcp');
  assert.equal(rollback.publishedRevision, first.revision);
  assert.equal((await website.fetch(company + paths.da)).headers.get('X-Cms-Page-Revision'), first.revision);
  const offline = await website.fetch(company + paths.da, { headers: { 'X-Fixture-Mode': 'offline' } });
  assert.equal(offline.headers.get('X-Cms-Page-Revision'), null);
  assert.equal(await offline.text(), fallback.da);
  await confirm('withdraw', { expectedVersion: rollback.version, expectedPublishedRevision: first.revision,
    reason: 'Use bundled copy', idempotencyKey: crypto.randomUUID() });
  assert.equal(await (await website.fetch(company + paths.en)).text(), fallback.en);
});

test('the private queue tool requires confirmation and previews only the originating draft', { timeout: 30000 }, async t => {
  const jobId = '12345678-2222-4333-8444-555555555555';
  let enqueued = 0;
  let acknowledged = 0;
  const { workers, issueJwt } = await startWorkers(t, { queueTransport: async request => {
    const url = new URL(request.url);
    if (url.hostname === 'login.microsoftonline.com') {
      assert.equal(new URLSearchParams(await request.text()).get('client_secret'), 'cms-argos-fixture');
      return Response.json({ access_token: 'fixture-token', token_type: 'Bearer' });
    }
    assert.equal(request.headers.get('Authorization'), 'Bearer fixture-token');
    if (request.method === 'POST') {
      enqueued++;
      const encoded = (await request.text()).match(/<MessageText>([^<]+)<\/MessageText>/)[1];
      assert.deepEqual(JSON.parse(Buffer.from(encoded, 'base64')), {
        version: 1, jobId, request: { from: 'da', to: 'en', texts: ['Sælg æbler'] },
      });
      return new Response(null, { status: 201 });
    }
    if (request.method === 'DELETE') {
      acknowledged++;
      return new Response(null, { status: 204 });
    }
    const encoded = Buffer.from(JSON.stringify({ version: 1, jobId, result: { translations: ['Sell apples'] } })).toString('base64');
    return new Response('<QueueMessagesList><QueueMessage><MessageId>12345678-1111-4333-8444-555555555555</MessageId><PopReceipt>YQ==</PopReceipt><MessageText>' + encoded + '</MessageText></QueueMessage></QueueMessagesList>');
  } });
  const worker = workers.get('authoring');
  const editor = await issueJwt('site-editor');
  const publisher = await issueJwt('site-publisher');
  const headers = token => ({ 'Cf-Access-Jwt-Assertion': token, 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' });
  const api = (action, input, actor = editor) => worker.fetch(backoffice + '/api/cms/v1/' + action, {
    method: 'POST', headers: headers(actor), body: JSON.stringify(input),
  });
  const mcp = async (action, args) => {
    const response = await worker.fetch(backoffice + '/mcp/cms', { method: 'POST', headers: headers(editor), body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cms_v1_' + action, arguments: args },
    }) });
    return JSON.parse((await response.json()).result.content[0].text);
  };
  const draft = await api('draft', { document, expectedVersion: null, idempotencyKey: '13245678-2222-4333-8444-555555555555', content: baseline });
  assert.equal(draft.status, 200);
  const { version } = await draft.json();
  const args = { jobId, document, expectedVersion: version, sourceLocale: 'da', fields: [{ id: 'heading', text: 'Sælg æbler' }] };
  const review = await mcp('translation-start', args);
  assert.equal(review.status, 'confirmation_required');
  assert.equal(enqueued, 0);
  const submitted = await mcp('translation-start', { ...args, confirmationToken: review.confirmationToken });
  assert.equal(submitted.status, 'queued', JSON.stringify(submitted));
  assert.equal(enqueued, 1);
  assert.equal((await api('translation-status', { jobId }, publisher)).status, 403);
  const result = await api('translation-collect', { jobId });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { status: 'ready', jobId, version, locale: 'en', fields: [{ id: 'heading', text: 'Sell apples' }] });
  assert.equal(acknowledged, 1);
  const unchanged = await (await api('read', { document })).json();
  assert.equal(unchanged.version, version);
  assert.equal(unchanged.publishedRevision, null);
});
