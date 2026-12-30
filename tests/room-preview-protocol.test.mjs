import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomDraftFrameSource, roomDraftPreviewAllowed, roomDraftPreviewOrigin, roomDraftPreviewPeer } from '../cms/room-browser/room-contract.js';
import { roomDraftPreviewUrl, roomPreviewTextFields, roomPreviewHandshake } from '../cms/room-browser/site-preview.js';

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


test('article preview refuses missing or malformed selection instead of opening a broken frame', () => {
  for (const slug of [undefined, '', null, '../article', 'wrong?query', 'a'.repeat(81)])
    assert.equal(roomDraftPreviewUrl(roomDraftPreviewOrigin, 'article', 'da', slug), null);
  assert.equal(roomDraftPreviewUrl(roomDraftPreviewOrigin, 'home', 'da').href, roomDraftPreviewOrigin + '/?cms-preview#home/da');
  assert.equal(roomDraftPreviewUrl(roomDraftPreviewOrigin, 'article', 'da', 'fixture-article').hash, '#article/da/fixture-article');
});

function previewClock() {
  let now = 0, id = 0;
  const timers = new Map(), events = [];
  const handshake = roomPreviewHandshake({
    send: () => events.push('sent'), rendered: () => events.push('rendered'), failed: () => events.push('failed'),
    schedule(callback, limit) { timers.set(++id, {callback, at: now + limit}); return id; },
    cancel(key) { timers.delete(key); },
  });
  return {handshake, events, pending: () => timers.size, advance(ms) {
    now += ms;
    for (const [key, timer] of timers) if (timer.at <= now) { timers.delete(key); timer.callback(); }
  }};
}

test('a cold preview gets an independent render deadline and submits only once', () => {
  const {handshake, events, advance, pending} = previewClock();
  assert.equal(pending(), 0, 'No timeout before the frame begins loading');
  handshake.start();
  advance(29000);
  handshake.receive('room-rendered'); // An out-of-order success cannot release the failure guard.
  assert.deepEqual(events, []);
  handshake.receive('room-ready');
  advance(14000);
  handshake.receive('room-ready');
  assert.deepEqual(events, ['sent'], 'Duplicate ready neither sends again nor resets the deadline');
  handshake.receive('room-rendered');
  advance(30000);
  assert.deepEqual(events, ['sent', 'rendered']);
  assert.equal(pending(), 0);
});

test('both readiness and rendering time out, and invalid or closed previews cannot restart', () => {
  const waiting = previewClock();
  waiting.handshake.start();
  waiting.advance(30000);
  waiting.handshake.receive('room-ready');
  assert.deepEqual(waiting.events, ['failed']);
  assert.equal(waiting.pending(), 0);

  const render = previewClock();
  render.handshake.start();
  render.handshake.receive('room-ready');
  render.advance(14000);
  render.handshake.receive('room-ready');
  render.advance(1000);
  render.handshake.receive('room-rendered');
  assert.deepEqual(render.events, ['sent', 'failed']);
  assert.equal(render.pending(), 0);

  const invalid = previewClock();
  invalid.handshake.start();
  invalid.handshake.receive('room-invalid');
  invalid.handshake.receive('room-ready');
  assert.deepEqual(invalid.events, ['failed']);
  const disposed = previewClock();
  disposed.handshake.start();
  disposed.handshake.close();
  disposed.advance(60000);
  disposed.handshake.receive('room-ready');
  assert.deepEqual(disposed.events, []);
  assert.equal(disposed.pending(), 0);
});
