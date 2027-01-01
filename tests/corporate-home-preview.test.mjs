import {test} from 'node:test';
import assert from 'node:assert/strict';
import {corporatePreviewCatalogue,corporatePreviewFields,corporatePreviewUrl,corporatePreviewPeer,corporatePreviewSignal,corporateDraftMessage} from '../cms/corporate-home-preview.mjs';
const nonce='11111111-1111-4111-8111-111111111111';
const session={nonce,locale:'da',version:null,sequence:1};
const fields=Object.fromEntries(corporatePreviewFields.map(f=>[f.id,'']));
test('corporate frame URL accepts only exact locale and fresh nonce; peers must match source and origin',()=>{
  assert.equal(corporatePreviewUrl('da',nonce),'https://mrsoftware.dk/cms-preview/da/#'+nonce);
  for(const locale of ['sv','da/../en','https://foreign.invalid',null])assert.equal(corporatePreviewUrl(locale,nonce),null);
  assert.equal(corporatePreviewUrl('en','bad'),null);
  const frame={};assert.equal(corporatePreviewPeer({origin:'https://mrsoftware.dk',source:frame},frame),true);
  for(const origin of ['https://www.mrsoftware.dk','https://hernordic.com','https://mrsoftware.dk.evil.invalid','null'])assert.equal(corporatePreviewPeer({origin,source:frame},frame),false);
  assert.equal(corporatePreviewPeer({origin:'https://mrsoftware.dk',source:{}},frame),false);
});
test('only exact current frame signals and the 21 versioned plain text fields can cross the protocol',()=>{
  const id=corporatePreviewFields[0].id;
  const ready={type:'mr-preview-ready',protocol:1,nonce,locale:'da',source:'stale'};
  assert.equal(corporatePreviewSignal(ready,session,['mr-preview-ready']),true);
  for(const source of [null,'fresh','unknown'])assert.equal(corporatePreviewSignal({...ready,source},session,['mr-preview-ready']),false);
  const signal={type:'mr-preview-select',protocol:1,nonce,locale:'da',version:null,sequence:1,id};
  assert.equal(corporatePreviewSignal(signal,session,['mr-preview-select']),true);
  for(const wrong of [{nonce:'foreign'},{sequence:0},{locale:'en'},{version:nonce},{id:'other'},{private:'token'}])assert.equal(corporatePreviewSignal({...signal,...wrong},session,['mr-preview-select']),false);
  assert.equal(corporateDraftMessage(session,{...fields,[id]:'<img onerror=alert(1)>'},null).catalogueVersion,corporatePreviewCatalogue);
  for(const data of [{...fields,token:'secret'},{...fields,[id]:{html:'x'}},{...fields,[id]:'x'.repeat(1000)}])assert.equal(corporateDraftMessage(session,data,null),null);
  assert.equal(corporatePreviewFields.length,21);
});
