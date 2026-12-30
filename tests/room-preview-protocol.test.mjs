import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomDraftFrameSource, roomDraftPreviewAllowed, roomDraftPreviewOrigin, roomDraftPreviewPeer } from '../cms/room-browser/room-contract.js';
import { roomDraftPreviewUrl, roomPreviewTextFields } from '../cms/room-browser/site-preview.js';

test('unsaved draft preview allows only the exact canonical storefront origin', () => {
  const canonical = 'https://hernordic.com';
  assert.equal(roomDraftPreviewOrigin, canonical);
  assert.equal(roomDraftFrameSource(canonical), canonical);
  assert.equal(roomDraftPreviewUrl(canonical, 'article', 'da', 'fixture-article').href,
    canonical + '/?cms-preview#article/da/fixture-article');
  for (const origin of [undefined, null, '', 'https://theroom.mrsoftware.dk', 'https://www.hernordic.com',
    'https://preview.example.invalid', 'http://hernordic.com', 'https://hernordic.com.example.invalid',
    'https://hernordic.com/', 'https://hernordic.com:443', 'https://hernordic.com@preview.example.invalid']) {
    assert.equal(roomDraftPreviewAllowed(origin), false, String(origin));
    assert.equal(roomDraftFrameSource(origin), "'none'", String(origin));
    assert.equal(roomDraftPreviewUrl(origin, 'home', 'da'), null, String(origin));
  }
});

test('the parent accepts messages only from the actual canonical preview iframe', () => {
  const frame = {}, other = {};
  assert.equal(roomDraftPreviewPeer({origin: roomDraftPreviewOrigin, source: frame}, frame), true);
  assert.equal(roomDraftPreviewPeer({origin: roomDraftPreviewOrigin, source: other}, frame), false);
  assert.equal(roomDraftPreviewPeer({origin: 'https://preview.example.invalid', source: frame}, frame), false);
  assert.equal(roomDraftPreviewPeer({origin: 'https://theroom.mrsoftware.dk', source: frame}, frame), false);
  assert.equal(roomDraftPreviewPeer({origin: roomDraftPreviewOrigin, source: null}, null), false);
});

test('the draft text protocol omits missing fields without swallowing intentionally empty text', () => {
  const headline = 'cms_2b3zvb6f', lead = 'cms_a6d8pmjn';
  const fields = values => roomPreviewTextFields(id => values[id]);
  assert.deepEqual(fields({}), {});
  assert.deepEqual(fields({[headline]: '', [lead]: 'Fixture intro'}), {headline: '', lead: 'Fixture intro'});
  assert.deepEqual(fields({[lead]: ''}), {lead: ''});
  assert.deepEqual(fields({[headline]: 'Fixture headline'}), {headline: 'Fixture headline'});
  assert.deepEqual(fields({[headline]: null, [lead]: 1}), {});
  assert.deepEqual(fields({[headline]: '', [lead]: ''}), {headline: '', lead: ''});
});
