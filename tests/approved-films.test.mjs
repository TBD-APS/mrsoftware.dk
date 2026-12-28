import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicMedia } from '../tools/azure-public-media.mjs';
import { picture, publishedList, siteMediaStorage } from './helpers/site-media-fixture.mjs';

function example() {
  const film = picture('film', { film: true });
  const storage = siteMediaStorage(publishedList({ 'roady-film': film, 'home-start': picture('other') }));
  return { film, ...storage.settings };
}

test('absent, revoked or wrong-slot approval hides the film and denies direct reads while images work', async () => {
  const { film, ...settings } = example();
  for (const approvedFilms of [undefined, '', settings.approvedFilms.replace('roady-film', 'home-demo')]) {
    const media = createPublicMedia({ ...settings, approvedFilms });
    assert.deepEqual(Object.keys(await media.places()), ['home-start']);
    for (const range of [undefined, 'bytes=0-0', 'bytes=12-'])
      assert.equal((await media.file(film.film, { range })).status, 404);
    assert.equal((await media.file(film.picture.file)).status, 404);
  }
  for (const approvedFilms of [' ', settings.approvedFilms + ';' + settings.approvedFilms,
    settings.approvedFilms.replace(':1000:', ':30001:'), settings.approvedFilms.replace(':64:', ':25165825:'),
    settings.approvedFilms.replace('silent-v1', 'raw'), settings.approvedFilms.replace('roady-film', 'home-hero')])
    assert.throws(() => createPublicMedia({ ...settings, approvedFilms }), /approved film/);
});

test('verification blocks wrong length, substituted bytes and missing version before any range response', async () => {
  const { film, ...settings } = example();
  for (const mode of ['size', 'wrong', 'tag', 'short']) {
    const media = createPublicMedia({ ...settings, fetcher: async (url, init) => {
      if (!String(url).endsWith(film.film)) return settings.fetcher(url, init);
      const headers = { 'Content-Length': mode === 'size' ? '65' : '64' };
      if (mode !== 'tag') headers.ETag = '"v1"';
      return new Response(Buffer.alloc(mode === 'short' ? 63 : 64), { headers });
    } });
    assert.equal((await media.file(film.film, { range: 'bytes=0-0' })).status, 404);
  }
});

test('verified ranges use conditional storage reads, recheck after replacement and never serve the new bytes', async () => {
  const { film, ...settings } = example();
  let checks = 0, mode = 'ok';
  const media = createPublicMedia({ ...settings, fetcher: async (url, init) => {
    if (String(url).endsWith(film.film)) {
      if (!init.headers['If-Match']) {
        checks++;
        assert.equal(init.headers.Range, undefined);
      } else {
        assert.equal(init.headers['If-Match'], '"fixture-v1"');
        if (mode === 'conflict') return new Response(null, { status: 412 });
        if (mode === 'changed') return new Response('private', { status: 206, headers: { ETag: '"v2"' } });
      }
    }
    return settings.fetcher(url, init);
  } });
  const read = () => media.file(film.film, { range: 'bytes=0-0' });
  assert.deepEqual((await Promise.all([read(), read()])).map(r => r.status), [206, 206]);
  assert.equal(checks, 1);
  mode = 'conflict';
  assert.equal((await read()).status, 404);
  mode = 'changed';
  const denied = await read();
  assert.equal(denied.status, 404);
  assert.doesNotMatch(await denied.text(), /private/);
  mode = 'ok';
  assert.equal((await read()).status, 206);
  assert.equal(checks, 3);
});
