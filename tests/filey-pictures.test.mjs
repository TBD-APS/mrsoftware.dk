import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { canAskForPictures, pictureRegistration, wishWords } from '../cms/filey-pictures.mjs';
import { backoffice, editorialDocument, signedIn, startEditorialRuntime } from './helpers/editorial-runtime.mjs';
import { fileyPicturesFixture } from './helpers/filey-pictures.mjs';

const roles = { ...editorialDocument, entry: 'authy-roles' };
const story = text => ({ kind: 'story', heading: text, body: 'Hver person har én rolle.' });
const alt = { da: 'Sara har rollen Medarbejder.', en: 'Sara has the role Employee.' };

async function start(t, options) {
  const filey = await fileyPicturesFixture(options);
  const { workers, issueJwt } = await startEditorialRuntime(t, { pictures: filey });
  const worker = workers.get('authoring');
  const [editor, publisher] = await Promise.all([issueJwt('site-editor'), issueJwt('site-publisher')]);
  const send = (path, body, { actor = editor, mode, method = 'POST' } = {}) => worker.fetch(backoffice + path, {
    method, headers: { ...signedIn(actor), ...(mode && { 'X-Fixture-Mode': mode }), ...(body && { 'Content-Type': 'application/json' }), 'X-Requested-With': 'MRSoftware' },
    ...(body && { body: JSON.stringify(body) }),
  });
  const api = async (action, body, status = 200, options) => {
    const response = await send('/api/cms/v1/' + action, { document: roles, ...body }, options);
    const answer = await response.json();
    assert.equal(response.status, status, JSON.stringify(answer));
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    return status === 200 ? answer : answer.error.code;
  };
  const mcp = async (method, params, options) => (await (await send('/mcp/cms', { jsonrpc: '2.0', id: 1, method, params }, options)).json()).result;
  const tool = async (name, args) => {
    const { content, isError } = await mcp('tools/call', { name: 'cms_v1_' + name, arguments: { document: roles, ...args } });
    return { isError: isError === true, ...JSON.parse(content[0].text) };
  };
  return { filey, worker, editor, publisher, send, api, mcp, tool };
}

test('a wish is reduced to the words that say what the picture shows', () => {
  assert.deepEqual(wishWords('Jeg vil gerne have et nyt billede af roller'), ['roller']);
  assert.deepEqual(wishWords('Please find me a new picture of the key vault, key vault!'), ['key', 'vault']);
  assert.deepEqual(wishWords('NØGLEBOKS på dansk'), ['nøgleboks', 'dansk']);
  assert.deepEqual(wishWords('et nyt billede, tak'), []);
  assert.deepEqual(wishWords(''), []);
});

test('the connection is absent, complete or refused, never half set', async () => {
  const { settings } = await fileyPicturesFixture();
  const env = { ...settings, CMS_AUTHORING_ENABLED: 'true', EDITORIAL_CMS_MEDIA: {} };
  assert.equal(pictureRegistration({}), null);
  assert.equal(pictureRegistration(env).clientId, settings.CMS_FILEY_MACHINE_CLIENT_ID);
  assert.equal(canAskForPictures(env, ['edit', 'read']), true);
  for (const name of Object.keys(settings)) assert.equal(canAskForPictures({ ...env, [name]: undefined }, ['edit', 'read']), false, name);
  for (const name of Object.keys(settings).filter(name => name !== 'CMS_FILEY_PRIVATE_JWK')) {
    assert.throws(() => pictureRegistration({ ...env, [name]: '' }), name);
    assert.throws(() => pictureRegistration({ ...env, [name]: 'not-an-id' }), name);
  }
  for (const key of ['not json', '{}', JSON.stringify({ ...JSON.parse(settings.CMS_FILEY_PRIVATE_JWK), d: undefined })]) {
    assert.equal(canAskForPictures({ ...env, CMS_FILEY_PRIVATE_JWK: key }, ['edit']), false);
  }
  assert.equal(canAskForPictures(env, ['publish', 'read']), false);
  assert.equal(canAskForPictures({ ...env, CMS_AUTHORING_ENABLED: 'false' }, ['edit']), false);
  assert.equal(canAskForPictures({ ...env, EDITORIAL_CMS_MEDIA: undefined }, ['edit']), false);
});

test('an editor asks for a picture, chooses one and saves it as a draft', { timeout: 60000 }, async t => {
  const { filey, worker, editor, send, api } = await start(t);
  const found = await api('pictures', { wish: 'Jeg vil have et nyt billede af roller' });
  assert.deepEqual([found.match, found.words, found.total], ['wish', ['roller'], 2]);
  const [picture] = found.items;
  assert.deepEqual(Object.keys(picture).sort(), ['approvedAt', 'bytes', 'contentType', 'height', 'id', 'name', 'preview', 'tooLarge', 'width']);
  assert.deepEqual(filey.state.requests, ['?q=roller']);

  // The English word finds nothing, so the answer falls back to what the part is called.
  const part = await api('pictures', { wish: 'a drawing of permissions' });
  assert.deepEqual([part.match, part.words, part.total], ['part', ['permissions'], 2]);
  assert.deepEqual(filey.state.requests.slice(1), ['?q=permissions', '?q=roller%20roles']);
  const newest = await api('pictures', { wish: 'katte', document: { ...roles, entry: 'authy-key-vault' } });
  assert.deepEqual([newest.match, newest.total], ['newest', 3]);
  assert.equal(filey.state.authy.exchanges, 1, 'one machine token serves the following reads');

  const preview = await send(`/api/cms/v1/pictures/${picture.id}/preview`, null, { method: 'GET' });
  assert.deepEqual([preview.status, preview.headers.get('Content-Type'), preview.headers.get('Cache-Control')], [200, 'image/webp', 'private, no-store']);

  const copied = await api('picture-copy', { picture: picture.id });
  assert.match(copied.key, /^authy-roles\/image\/[a-f0-9-]{36}$/);
  assert.equal((await api('picture-copy', { picture: picture.id })).key, copied.key, 'the same picture is stored once');
  const stored = await worker.fetch(backoffice + '/api/cms/v1/media/' + copied.key, { headers: signedIn(editor) });
  const bytes = Buffer.from(await stored.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), filey.state.pictures[0].item.sha256);

  const before = await api('read', {});
  assert.deepEqual([before.version, before.draft], [null, null], 'choosing a picture changes no document');
  await api('draft', { expectedVersion: null, idempotencyKey: crypto.randomUUID(), content: { da: story('Roller'), en: story('Roles') }, media: { image: { key: copied.key, alt } } });
  const after = await api('read', {});
  assert.deepEqual(after.draft.media, { image: { key: copied.key, alt } });
  assert.equal(after.publishedRevision, null);
});

test('asking for pictures is refused without the role, the connection or a valid request', { timeout: 60000 }, async t => {
  const { filey, publisher, send, api } = await start(t);
  const wish = 'roller';
  const { id: picture } = (await api('pictures', { wish })).items[0];
  const calls = filey.state.requests.length;
  assert.equal(await api('pictures', { wish }, 403, { actor: publisher }), 'forbidden');
  assert.equal(await api('pictures', { wish }, 401, { actor: null }), 'sign_in_required');
  assert.equal((await send(`/api/cms/v1/pictures/${picture}/preview`, null, { method: 'GET', actor: publisher })).status, 403);
  assert.equal((await send(`/api/cms/v1/pictures/${picture}/preview`, null, { method: 'GET', mode: 'filey-off' })).status, 403);
  assert.equal((await send(`/api/cms/v1/pictures/${picture}/preview`, {})).status, 405);
  assert.equal(await api('pictures', { wish }, 403, { mode: 'draft-off' }), 'feature_disabled');
  for (const mode of ['filey-off', 'filey-partial', 'media-off']) assert.equal(await api('pictures', { wish }, 503, { mode }), 'pictures_not_connected', mode);
  assert.equal(await api('pictures', { wish: 'x'.repeat(201) }, 400), 'invalid_request');
  assert.equal(await api('pictures', { wish, extra: 1 }, 400), 'invalid_request');
  assert.equal(await api('pictures', {}, 400), 'invalid_request');
  assert.equal(await api('picture-copy', { picture: '../library' }, 400), 'invalid_request');
  assert.equal(await api('pictures', { wish, document: { ...roles, entry: 'home-page' } }, 404), 'unknown_entry');
  assert.equal(await api('picture-copy', { picture, document: { ...roles, entry: 'unknown' } }, 404), 'unknown_entry');
  assert.equal(filey.state.requests.length, calls, 'a refused request never reaches Filey');
});

test('a picture that is withdrawn, changed or unreachable is not stored', { timeout: 60000 }, async t => {
  const { filey, api } = await start(t);
  const { id: picture } = (await api('pictures', { wish: 'roller' })).items[0];
  filey.state.wrongBytes = true;
  assert.equal(await api('picture-copy', { picture }, 503), 'pictures_unavailable');
  filey.state.wrongBytes = false;
  filey.state.offline = true;
  assert.equal(await api('picture-copy', { picture }, 503), 'pictures_unavailable');
  assert.equal(await api('pictures', { wish: 'roller' }, 503), 'pictures_unavailable');
  filey.state.offline = false;
  // Authy turned the connection off: Filey refuses the token, and no new one is issued.
  filey.state.authy.revoked = true;
  assert.equal(await api('pictures', { wish: 'roller' }, 503), 'pictures_unavailable');
  assert.equal(await api('pictures', { wish: 'roller' }, 503), 'pictures_unavailable');
  filey.state.authy.revoked = false;
  assert.equal((await api('pictures', { wish: 'roller' })).total, 2);
  filey.state.pictures[0].item.bytes = 11 * 1024 ** 2;
  assert.equal((await api('pictures', { wish: 'roller' })).items[0].tooLarge, true);
  filey.state.pictures[0].item.contentType = 'image/svg+xml';
  assert.equal(await api('picture-copy', { picture }, 415), 'media_unsupported');
  assert.equal(await api('pictures', { wish: 'roller' }, 503), 'pictures_unavailable');
  filey.state.pictures[0].item.contentType = 'image/webp';
  delete filey.state.pictures[0].item.id;
  assert.equal(await api('pictures', { wish: 'roller' }, 503), 'pictures_unavailable');
  filey.state.pictures.splice(0);
  assert.equal(await api('picture-copy', { picture }, 404), 'picture_not_found');
  assert.deepEqual((({ match, total, items }) => ({ match, total, items }))(await api('pictures', { wish: 'roller' })), { match: 'newest', total: 0, items: [] });
});

test('an MCP client finds a picture, copies it and saves it in a confirmed draft', { timeout: 60000 }, async t => {
  const { api, mcp, tool } = await start(t);
  const { tools } = await mcp('tools/list', {});
  const byName = name => tools.find(item => item.name === 'cms_v1_' + name);
  assert.deepEqual([byName('pictures').annotations.readOnlyHint, byName('picture-copy').annotations.readOnlyHint, byName('picture-copy').annotations.destructiveHint], [true, false, false]);
  assert.deepEqual(byName('pictures').inputSchema.required, ['document', 'wish']);
  assert.ok(byName('draft').inputSchema.properties.media);
  const hidden = await mcp('tools/list', {}, { mode: 'filey-off' });
  assert.ok(!hidden.tools.some(item => item.name.startsWith('cms_v1_picture')));

  const { items } = await tool('pictures', { wish: 'roller' });
  const { key } = await tool('picture-copy', { picture: items[0].id });
  const draft = { expectedVersion: null, content: { da: story('Roller'), en: story('Roles') }, media: { image: { key, alt } } };
  const proposed = await tool('draft', draft);
  assert.equal(proposed.status, 'confirmation_required');
  assert.deepEqual(proposed.preview.media, { published: null, proposed: { image: { key, alt } } });
  assert.equal((await api('read', {})).version, null);
  const confirmed = { idempotencyKey: crypto.randomUUID(), confirmationToken: proposed.confirmationToken };
  const changed = await tool('draft', { ...draft, media: { image: { key, alt: { ...alt, da: 'Noget andet' } } }, ...confirmed });
  assert.deepEqual([changed.isError, changed.error.code], [true, 'confirmation_invalid']);
  assert.equal((await tool('draft', { ...draft, ...confirmed })).isError, false);
  assert.deepEqual((await api('read', {})).draft.media, { image: { key, alt } });
  assert.equal((await tool('draft', { ...draft, media: { image: { key: 'authy-groups' + key.slice('authy-roles'.length), alt } } })).error.code, 'invalid_content');
});
