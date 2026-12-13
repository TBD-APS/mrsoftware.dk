import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { collectEditorialFields } from '../tools/editorial-fields.mjs';
import {
  backoffice,
  company,
  editorialDocument,
  signedIn,
  startEditorialRuntime,
} from './helpers/editorial-runtime.mjs';

const homepage = { ...editorialDocument, entry: 'home-page' };
const paths = { da: '/da/', en: '/' };
const homeCatalogue = { paths, fields: {} };
for (const [locale, path] of Object.entries(paths)) {
  const html = await readFile(new URL('..' + path + 'index.html', import.meta.url), 'utf8');
  homeCatalogue.fields[locale] = collectEditorialFields(html);
}

test('every homepage field survives draft, preview, publication and withdrawal in both languages', { timeout: 30_000 }, async t => {
  const { workers, issueJwt } = await startEditorialRuntime(t, { homeCatalogue });
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const authoring = workers.get('authoring');
  const website = workers.get('reader-a');
  const api = async (action, args = {}, actor = editor) => {
    const response = await authoring.fetch(backoffice + '/api/cms/v1/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware', ...signedIn(actor) },
      body: JSON.stringify({ document: homepage, ...args }),
    });
    const body = await response.text();
    assert.equal(response.status, 200, body);
    return JSON.parse(body);
  };
  const confirm = async (action, args) => {
    const inspection = await api(action, args, publisher);
    assert.equal(inspection.status, 'confirmation_required', JSON.stringify(inspection));
    return api(action, { ...args, confirmationToken: inspection.confirmationToken }, publisher);
  };
  const readPublic = async locale => {
    const response = await website.fetch(company + paths[locale]);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    return response;
  };
  const expectBundled = async locale => {
    const response = await readPublic(locale);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), null);
    assert.deepEqual(collectEditorialFields(await response.text()), catalogue.page.fields[locale]);
  };

  const catalogue = await api('read');
  assert.ok(catalogue.page.fields.da.length >= 117);
  assert.deepEqual(
    catalogue.page.fields.da.map(({ id }) => id).sort(),
    catalogue.page.fields.en.map(({ id }) => id).sort(),
  );
  const content = Object.fromEntries(['da', 'en'].map(locale => [locale, {
    kind: 'fields',
    fields: catalogue.page.fields[locale].map(({ id }) => ({ id, text: `${locale.toUpperCase()} browser ${id}` })),
  }]));
  for (const locale of ['da', 'en']) await expectBundled(locale);

  const args = { expectedVersion: null, content, idempotencyKey: 'all-homepage-fields' };
  assert.ok(Buffer.byteLength(JSON.stringify({ document: homepage, ...args })) > 16 * 1024);
  const draft = await api('draft', args);
  assert.equal((await api('read')).draft.info.id, draft.revision);
  const preview = await api('preview', { revision: draft.revision });
  assert.deepEqual(Object.fromEntries(preview.locales.map(({ locale, proposed }) => [locale, proposed])), content);
  for (const locale of ['da', 'en']) await expectBundled(locale);

  const approved = await confirm('approve', {
    expectedVersion: draft.version,
    revision: draft.revision,
    idempotencyKey: 'approve-all-homepage-fields',
  });
  const published = await confirm('publish', {
    expectedVersion: approved.version,
    revision: draft.revision,
    idempotencyKey: 'publish-all-homepage-fields',
  });
  assert.equal(published.publishedRevision, draft.revision);

  for (const locale of ['da', 'en']) {
    const response = await readPublic(locale);
    assert.equal(response.headers.get('X-Cms-Page-Revision'), draft.revision);
    // Publishing replaces the words while preserving the original field types.
    const expected = catalogue.page.fields[locale].map((field, index) => ({
      ...field, text: content[locale].fields[index].text,
    }));
    assert.deepEqual(collectEditorialFields(await response.text()), expected);
  }

  await confirm('withdraw', {
    expectedVersion: published.version,
    expectedPublishedRevision: draft.revision,
    idempotencyKey: 'withdraw-all-homepage-fields',
    reason: 'Restore the bundled homepage after the complete field check',
  });
  for (const locale of ['da', 'en']) await expectBundled(locale);
});

test('only draft saves accept up to 64 KiB on the API and MCP transports', { timeout: 30_000 }, async t => {
  const { workers, issueJwt } = await startEditorialRuntime(t, { homeCatalogue });
  const editor = await issueJwt('site-editor');
  const post = (path, body) => workers.get('authoring').fetch(backoffice + path, {
    method: 'POST', body,
    headers: {
      'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware',
      ...signedIn(editor, path === '/mcp/cms' ? 'bearer' : 'cookie'),
    },
  });
  const sized = (value, bytes) => {
    const json = JSON.stringify(value);
    return json + ' '.repeat(bytes - Buffer.byteLength(json));
  };
  const draft = {
    document: homepage, expectedVersion: null, idempotencyKey: 'full-draft',
    content: { da: { kind: 'fields', fields: [{ id: 'hero-kicker', text: 'Øget overblik' }] } },
  };
  const tool = (name, args) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const apiPath = '/api/cms/v1/draft';
  const mcpDraft = tool('cms_v1_draft', draft);
  const read = { document: homepage };
  // The decoder strips a UTF-8 byte order mark, but it still counts on the wire.
  const ping = { jsonrpc: '2.0', id: 2, method: 'ping' };
  const overLimit = '\uFEFF' + sized(ping, 16 * 1024 - 2);
  assert.equal((await post('/mcp/cms', overLimit)).status, 413);
  for (const [path, message, limit] of [
    ['/api/cms/v1/read', read, 16 * 1024],
    ['/mcp/cms', tool('cms_v1_read', read), 16 * 1024],
    ['/mcp/cms', mcpDraft, 64 * 1024],
    [apiPath, draft, 64 * 1024],
  ]) {
    const oversized = await post(path, sized(message, limit + 1));
    assert.equal(oversized.status, 413, path);
    const allowed = await post(path, sized(message, limit));
    assert.equal(allowed.status, 200, path);
    if (message === mcpDraft) {
      const { result } = await allowed.json();
      assert.equal(JSON.parse(result.content[0].text).status, 'confirmation_required');
    }
  }
});
