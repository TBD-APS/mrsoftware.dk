import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createPublicMedia } from '../tools/azure-public-media.mjs';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { picture, publishedList, siteMediaStorage } from './helpers/site-media-fixture.mjs';

test('warm media requests follow every slot and stop on removal or a failed manifest refresh', async t => {
  let now = 1_000_000;
  const clip = picture('shared', { film: true });
  const two = publishedList({ 'home-demo': clip, 'roady-film': clip });
  const storage = siteMediaStorage(two, {}, { now: () => now });
  const media = createPublicMedia({ ...storage.settings, now: () => now });
  const app = createAzurePublicOrigin('.', { profile: 'minimum', media, env: {} });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => { app.close(); app.closeAllConnections(); });
  const cache = new Map();
  async function proxy(file, method, range) {
    const key = [file, method, range].join('/');
    const hit = cache.get(key);
    if (hit && hit.until > now) return hit.response.clone();
    const response = await fetch('http://127.0.0.1:' + app.address().port + '/media/' + file,
      { method, headers: range ? { Range: range } : {} });
    const policy = response.headers.get('cache-control') ?? '';
    const age = Number(/max-age=(\d+)/.exec(policy)?.[1] ?? 0);
    if (age && !/no-store|no-cache|private/.test(policy)) cache.set(key, { response: response.clone(), until: now + age * 1000 });
    return response;
  }
  async function check(visible) {
    for (const [file, method, range] of [[clip.picture.file, 'GET'], [clip.film, 'GET'], [clip.film, 'HEAD'],
      [clip.film, 'GET', 'bytes=0-0'], [clip.film, 'GET', 'bytes=1-']]) {
      const answer = await proxy(file, method, range);
      assert.equal(answer.status, visible ? (range ? 206 : 200) : 404, method + ' ' + (range ?? file));
      const data = await answer.arrayBuffer();
      if (method === 'HEAD') assert.equal(data.byteLength, 0);
      if (visible && range === 'bytes=0-0') assert.equal(data.byteLength, 1);
    }
  }
  await check(true);
  storage.publish(publishedList({ 'roady-film': clip }));
  now += 11_000;
  await check(true);
  assert.deepEqual(Object.keys(await media.places()), ['roady-film']);
  storage.publish(publishedList({}));
  now += 11_000;
  await check(false);
  storage.publish(two);
  now += 11_000;
  await check(true);
  storage.fail('list');
  now += 11_000;
  await check(false);
  assert.equal(await media.places(), null);
  storage.recover();
  now += 11_000;
  await check(true);
});
