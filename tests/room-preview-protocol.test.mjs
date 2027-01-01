import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomDraftFrameSource, roomDraftPreviewAllowed, roomDraftPreviewOrigin, roomDraftPreviewPeer } from '../cms/room-browser/room-contract.js';
import { roomDraftPreviewUrl, roomPreviewTextFields, roomPreviewHandshake, roomSectionPreviewUrl } from '../cms/room-browser/site-preview.js';
import { roomSectionHasPreview, roomSectionKinds } from '../cms/room-browser/room-contract.js';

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

test('every picker kind has a preview address on the canonical shop', () => {
  assert.equal(roomSectionKinds.length, 14);
  for (const kind of roomSectionKinds) {
    assert.equal(roomSectionHasPreview(kind), true);
    assert.equal(roomSectionPreviewUrl(roomDraftPreviewOrigin, kind, 'da', 'her-nordic', 'ivory').href,
      roomDraftPreviewOrigin + '/?cms-preview#section/' + kind + '/da/her-nordic/ivory');
  }
  assert.equal(roomSectionHasPreview('ghost'), false);
  assert.equal(roomSectionPreviewUrl('https://preview.example.invalid', 'story', 'da', 'her-nordic', 'ivory'), null);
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
  assert.deepEqual(fields({[lead]: 'To\r\nlinjer'}), {lead: 'To linjer'}, 'the shop shows both on one line');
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

test('editable renderer replies cannot mutate anything beyond the current, confirmed draft fields', async () => {
  const {roomEditReply}=await import('../cms/room-browser/shop-frame.js');
  const id='11111111-1111-4111-8111-111111111111';
  const sent={route:'home/da',version:3,tools:true,fields:{'hero headline':{max:100,line:true}},
    sections:{[id]:{place:1,count:2,name:'Fixture'}}};
  const ack={type:'room-edit-rendered',route:'home/da',version:3};
  const intent={type:'room-edit-intent',route:'home/da',version:3,action:'text',field:'hero headline',value:'Ny kladde'};
  assert.deepEqual(roomEditReply(ack,sent,false),{type:'rendered'});
  assert.equal(roomEditReply({...ack,version:2},sent,false),null);
  const refusal={type:'room-edit-rejected',route:sent.route,version:sent.version};
  assert.deepEqual(roomEditReply(refusal,sent,false),{type:'rejected'});
  assert.equal(roomEditReply({...refusal,version:2},sent,false),null);
  assert.equal(roomEditReply({...refusal,route:'product/da'},sent,false),null);
  assert.equal(roomEditReply(intent,sent,false),null);
  assert.deepEqual(roomEditReply(intent,sent,true),{type:'text',field:'hero headline',value:'Ny kladde'});
  const heading={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Rolig',marks:[{type:'italic'}]}]}]};
  const rich={...sent,fields:{[id+' heading']:{max:100,line:true}}};
  assert.deepEqual(roomEditReply({...intent,field:id+' heading',value:heading},rich,true),{type:'text',field:id+' heading',value:heading});
  assert.equal(roomEditReply({...intent,field:id+' heading',value:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Fed',marks:[{type:'bold'}]}]}]}},rich,true),null);
  for(const change of [{route:'product/da'},{version:2},{field:'hidden field'},{value:'<script>'},{value:'a'.repeat(101)},{action:'publish'},{extra:'unknown'}])
    assert.equal(roomEditReply({...intent,...change},sent,true),null);
  assert.equal(roomEditReply(intent,{...sent,tools:false},true),null);
  const move={type:'room-edit-intent',route:'home/da',version:3,action:'down',block:id};
  assert.deepEqual(roomEditReply(move,sent,true),{type:'section',block:id,action:'down'});
  assert.equal(roomEditReply({...move,action:'up'},sent,true),null);
  assert.equal(roomEditReply({...move,block:'unknown'},sent,true),null);
  assert.equal(roomEditReply({...move,action:'picture',path:'items.0.token'},sent,true),null);
});

test('the real storefront frame admits menu and footer label edits on the links route', async () => {
  const {roomEditReply,shopPages}=await import('../cms/room-browser/shop-frame.js');
  assert.deepEqual(shopPages,['home','product','links']);
  const sent={route:'links/da',version:2,tools:true,sections:{},fields:Object.fromEntries(
    ['menuProducts','menuUniverse','footerProducts','footerArticles','footerContact']
      .map(key=>['labels '+key,{max:32,line:true}]))};
  const intent={type:'room-edit-intent',route:'links/da',version:2,action:'text',field:'labels menuProducts',value:'Varer'};
  assert.deepEqual(roomEditReply(intent,sent,true),{type:'text',field:'labels menuProducts',value:'Varer'});
  assert.deepEqual(roomEditReply({...intent,field:'labels footerContact',value:'Skriv til os'},sent,true),
    {type:'text',field:'labels footerContact',value:'Skriv til os'});
  assert.equal(roomEditReply({...intent,value:'a'.repeat(33)},sent,true),null);
  assert.equal(roomEditReply({...intent,route:'home/da'},sent,true),null);
  assert.equal(roomEditReply({...intent,field:'labels footerTerms'},sent,true),null);
  assert.equal(roomEditReply({...intent,field:'hero headline'},sent,true),null);
  assert.equal(roomEditReply({...intent,action:'settings',block:'11111111-1111-4111-8111-111111111111'},sent,true),null);
});

test('a later snapshot waits until the first committed acknowledgment, then sends only the newest queued version', async () => {
  const {roomEditFlight}=await import('../cms/room-browser/shop-frame.js');
  const flight=roomEditFlight();
  flight.queue();
  const first=flight.take();
  assert.equal(first,1);
  assert.equal(flight.canEdit,false);
  // Two changes arrive before the child has mounted and installed its update listener.
  flight.queue();flight.queue();
  assert.equal(flight.take(),null);
  assert.equal(flight.acknowledge(99),false);
  assert.equal(flight.acknowledge(first),true);
  assert.equal(flight.pending,true);
  assert.equal(flight.canEdit,false);
  const next=flight.take();
  assert.equal(next,2);
  assert.equal(flight.acknowledge(first),false);
  assert.equal(flight.acknowledge(next),true);
  assert.equal(flight.canEdit,true);
  assert.equal(flight.take(),null);
  // A refused snapshot leaves older content visible, but its field mappings are no longer authoritative.
  assert.equal(flight.refuse(next),false);
  assert.equal(flight.canEdit,true,'a late refusal cannot lock the committed version');
  flight.queue();assert.equal(flight.take(),3);
  assert.equal(flight.canEdit,false);
  assert.equal(flight.refuse(next),false,'a delayed refusal cannot discard the current in-flight draft');
  assert.equal(flight.refuse(3),true);
  assert.equal(flight.canEdit,false);
  assert.equal(flight.acknowledge(3),false);
  assert.equal(flight.take(),null);
  const {roomEditReply}=await import('../cms/room-browser/shop-frame.js');
  const shown={route:'home/da',version:next,tools:true,fields:{'fixture items.0.text':{max:100,line:false}},sections:{}};
  const stale={type:'room-edit-intent',route:shown.route,version:next,action:'text',field:'fixture items.0.text',value:'Old row'};
  assert.equal(roomEditReply(stale,shown,flight.canEdit),null,'a refused snapshot locks the last displayed row even at its old version');
  flight.queue();assert.equal(flight.take(),4);
  assert.equal(flight.refuse(3),false,'duplicate refusal for v3 does not invalidate v4');
  assert.equal(flight.acknowledge(next),false);
  assert.equal(flight.canEdit,false);
  assert.equal(flight.acknowledge(4),true);
  assert.equal(flight.canEdit,true);
  assert.equal(roomEditReply(stale,{...shown,version:4},flight.canEdit),null,'a stale row index is denied even when the current snapshot is unlocked');
  assert.deepEqual(roomEditReply({...stale,version:4},{...shown,version:4},flight.canEdit),
    {type:'text',field:'fixture items.0.text',value:'Old row'});
  flight.reset();flight.queue();
  assert.equal(flight.take(),5,'a fresh frame does not reuse an old version');
  assert.equal(flight.acknowledge(next),false);
});
