import assert from 'node:assert/strict';
import test from 'node:test';
import { preparePicture, prepareFilm } from '../commercial/src/scripts/site-media-files.mjs';

test('failed phone render releases the full picture and the original film', async t => {
  const created = [], released = [];
  t.mock.method(URL, 'createObjectURL', () => { const id = 'blob:' + created.length; created.push(id); return id; });
  t.mock.method(URL, 'revokeObjectURL', id => released.push(id));
  const originalDocument = globalThis.document, originalBitmap = globalThis.createImageBitmap;
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    if (originalBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originalBitmap;
  });
  globalThis.createImageBitmap = async () => ({ width: 1600, height: 900, close() {} });
  globalThis.document = { createElement(tag) {
    if (tag === 'video') return {
      videoWidth: 1600, videoHeight: 900,
      addEventListener(type, fn) { if (type === 'seeked') queueMicrotask(fn); },
    };
    return {
      getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob(done, type) { done(this.width === 900 ? null : new Blob(['fixture'], { type })); },
    };
  } };
  await assert.rejects(preparePicture({}, 1600), /kan ikke læses/);
  await assert.rejects(prepareFilm(new File(['synthetic'], 'film.mp4', { type: 'video/mp4' }), 1600), /kan ikke læses/);
  assert.equal(created.length, 3);
  assert.deepEqual(released.sort(), created.sort());
});
