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
  da: { kind: 'hero', heading: 'Software til VVS', emphasis: 'og fragt.', cta: { label: 'Bed om en gennemgang', path: '/da/contact/#book-demo' } },
  en: { kind: 'hero', heading: 'Software for plumbing', emphasis: 'and freight.', cta: { label: 'Request a walkthrough', path: '/contact/#book-demo' } },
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

async function startWorkers(t) {
  const [publicScript, privateScript, { privateKey, publicKey }] = await Promise.all([
    bundle(`
      import app from './worker.mjs';
      import da from './da/index.html';
      import en from './index.html';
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
              if (path !== '/' && path !== '/da/') return new Response(null, { status: 404 });
              const headers = { 'Content-Type': 'text/html; charset=utf-8', ETag: '"bundled"' };
              if (source.headers.get('If-None-Match') === '"bundled"') return new Response(null, { status: 304, headers });
              return new Response(source.method === 'HEAD' ? null : path === '/da/' ? da : en, { headers });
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
            'publish-off': { CMS_PUBLISH_ENABLED: undefined },
            'role-removed': { CMS_PUBLISHER_SUBJECTS: 'other-publisher' },
            offline: { EDITORIAL_CMS: undefined },
          };
          return app.fetch(new Request(request, { headers }), { ...env, ...settings[mode] }, context);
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
  const base = { modules: true, d1Databases: { EDITORIAL_CMS: 'synthetic-editorial-only' } };
  const privateNames = ['authoring', 'second-authoring'];
  const publicNames = ['reader-a', 'reader-b', 'reader-cold'];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    ...privateNames.map(name => ({
      ...base, name, script: privateScript, compatibilityDate: '2026-10-23', bindings: settings,
      compatibilityFlags: ['nodejs_compat'],
      outboundService: request => {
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
  const workers = new Map(await Promise.all([...privateNames, ...publicNames].map(async name => [name, await runtime.getWorker(name)])));
  const issueJwt = (subject, claims = {}) => new SignJWT({
    email: `${subject}@example.test`, ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).setSubject(subject).setIssuer(settings.ACCESS_ISSUER)
    .setAudience(claims.audience ?? settings.ACCESS_AUDIENCE).setIssuedAt().setExpirationTime('15m').sign(privateKey);
  return { workers, issueJwt };
}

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
});
