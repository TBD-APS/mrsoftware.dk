import test from 'node:test';
import assert from 'node:assert/strict';
import {SignJWT,generateKeyPair,jwtVerify} from 'jose';
import {syntheticAuthy} from './helpers/authy-tokens.mjs';
import {settingsFor,secondShop} from './helpers/room-second-shop.mjs';
import {theRoom} from '../cms/room-shops.mjs';
import {withRoomTextCms} from '../cms/platform-cms.mjs';
import {createRoomArticleTickets,ArticleTicketError} from '../cms/room-article-preview-tickets.mjs';
import {blankArticle} from '../cms/room-browser/room-articles.js';

const binding={site:'the-room',installationId:theRoom.installation};
const target={organizationId:theRoom.organization,applicationId:'shoppy',installationId:theRoom.installation};
const serviceTarget={...target,site:binding.site,clientId:theRoom.client};
const proof={binding,id:'article',editToken:'11111111-1111-4111-8111-111111111111',version:7};
const draft={...blankArticle(),slug:'article',title:'Private fixture title',intro:'Intro',body:[{type:'paragraph',text:'Private draft only'}]};
const actor='22222222-2222-4222-8222-222222222222', other='33333333-3333-4333-8333-333333333333';
const grant=(role='admin')=>({org:theRoom.organization,role});
const code=async response=>[response.status,(await response.json()).error?.code];

import {fixture} from './helpers/room-article-ticket-fixture.mjs';

test('private ticket issuer is unavailable unless an explicit injected dependency and actual signed CMS scope are present',async()=>{
  for(const options of [{enabled:false},{privateArticles:false}]){const off=await fixture(options);assert.deepEqual(await code(await off.send('room-articles-launch')),[404,'unknown_operation']);assert.equal(off.store.size,0);assert.equal(off.calls.length,0);}
  const f=await fixture();
  const wrongAudience=await f.authy.token({sub:actor,aud:secondShop.client,authy_roles:[grant()]});
  assert.deepEqual(await code(await f.send('room-articles-launch',proof,wrongAudience)),[401,'sign_in_required']);
  const branch=await f.authy.token({sub:actor,authy_roles:[{...grant(),filial:other}]});
  // Non-owner branch-only grants never pass the outer browser sign-in policy.
  assert.deepEqual(await code(await f.send('room-articles-launch',proof,branch)),[401,'sign_in_required']);
  // The legacy browser owner bypass is not authority for the private article collection.
  const ownerBranch=await f.authy.token({sub:theRoom.owner,authy_roles:[{...grant(),filial:other}]});
  assert.deepEqual(await code(await f.send('room-articles-launch',proof,ownerBranch)),[403,'forbidden']);
  assert.equal(f.calls.length,0);
  assert.deepEqual(await code(await f.send('room-articles-launch',{...proof,binding:{...binding,installationId:other}})),[400,'invalid_request']);
  assert.deepEqual(await code(await f.send('room-articles-launch',proof,f.actorCookie,{Origin:'https://foreign.invalid'})),[403,'forbidden']);
  assert.equal(f.store.size,0);
});

test('one-time renderer redemption and same signed browser live reauthorization bind exact revision without leaking session or body',async()=>{
  const f=await fixture();const {launch,ticket}=await f.issue();
  assert.deepEqual(Object.keys(launch).sort(),['binding','editToken','id','url','version']);
  assert.match(launch.url,/^https:\/\/hernordic\.com\/_private\/cms-article-preview\/[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(launch),/Private draft|actor|session|organizationId/);
  const privateState=JSON.stringify([...f.store]);assert.doesNotMatch(privateState,/Private draft only|Private fixture title/);assert.ok(!privateState.includes(f.actorCookie));assert.ok(![...f.store.keys()].includes(ticket));
  await assert.rejects(f.tickets.redeem(ticket,'forged'),err=>err instanceof ArticleTicketError&&err.code==='forbidden');
  await assert.rejects(f.tickets.redeem(ticket,await f.serviceToken({target:{...serviceTarget,installationId:other}})),err=>err.code==='forbidden');
  await assert.rejects(f.tickets.redeem(ticket,await f.serviceToken({rendererOrigin:'https://henordic.com'})),err=>err.code==='forbidden');
  const service=await f.serviceToken();const redemptions=await Promise.allSettled([f.tickets.redeem(ticket,service),f.tickets.redeem(ticket,service)]);
  assert.equal(redemptions.filter(result=>result.status==='fulfilled').length,1);assert.equal(redemptions.find(result=>result.status==='rejected').reason.code,'stale_version');
  const redeem=redemptions.find(result=>result.status==='fulfilled').value;assert.deepEqual(redeem.selection,{id:proof.id,editToken:proof.editToken,version:proof.version});
  assert.deepEqual(redeem.binding,binding);assert.match(redeem.launch.challenge,/^[a-f0-9]{64}$/);assert.doesNotMatch(JSON.stringify(redeem),/Private draft|actor|session|organizationId/);
  await assert.rejects(f.tickets.redeem(ticket,await f.serviceToken()),err=>err.code==='stale_version');
  const request={...proof,...redeem.launch};
  const changedSession=await f.authy.token({sub:actor,authy_roles:[grant()]});
  assert.deepEqual(await code(await f.send('room-articles-authorize',request,changedSession)),[403,'forbidden']);
  const changedActor=await f.authy.token({sub:other,authy_roles:[grant()]});
  assert.deepEqual(await code(await f.send('room-articles-authorize',request,changedActor)),[403,'forbidden']);
  assert.deepEqual(await code(await f.send('room-articles-authorize',{...request,challenge:'f'.repeat(64)})),[403,'forbidden']);
  assert.deepEqual(await code(await f.send('room-articles-authorize',{...request,actor:other})),[400,'invalid_request']);
  const responses=await Promise.all([f.send('room-articles-authorize',request),f.send('room-articles-authorize',request)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const authorized=responses.find(r=>r.ok);assert.equal(authorized.headers.get('Cache-Control'),'private, no-store');const body=await authorized.json();assert.deepEqual(body,{...request,draft});assert.ok(!JSON.stringify(body).includes(f.actorCookie));
  assert.deepEqual(await code(await f.send('room-articles-authorize',request)),[409,'stale_version']);
  assert.ok(f.authy.calls.filter(call=>call.path==='/introspect').length>=7);
});

test('revoked, scope-reduced, expired, changed-body and stale-revision requests fail closed; references are never guessed',async()=>{
  const f=await fixture();const opened=await f.open();
  f.authy.revoke(f.actorCookie);assert.deepEqual(await code(await f.send('room-articles-authorize',opened.request)),[401,'sign_in_required']);
  const missingScope=await fixture();const active=await missingScope.open();missingScope.setPermissions([]);
  assert.deepEqual(await code(await missingScope.send('room-articles-authorize',active.request)),[403,'forbidden']);
  const expired=await fixture();const old=await expired.issue();expired.advance(3001);
  await assert.rejects(expired.tickets.redeem(old.ticket,await expired.serviceToken()),err=>err.code==='stale_version');
  const late=await fixture();const lateOpen=await late.open();late.advance(3001);
  assert.deepEqual(await code(await late.send('room-articles-authorize',lateOpen.request)),[409,'stale_version']);
  const changed=await fixture();const prior=await changed.open();changed.setCurrent({...proof,draft:{...draft,title:'Different body same revision'}});
  assert.deepEqual(await code(await changed.send('room-articles-authorize',prior.request)),[409,'stale_version']);
  changed.setCurrent({...proof,version:8,draft});assert.deepEqual(await code(await changed.send('room-articles-authorize',prior.request)),[409,'stale_version']);
  const media=await fixture();for(const unsupported of [{...draft,heroAssetId:'a'.repeat(64)},{...draft,relatedProductIds:[other]},{...draft,relatedContentIds:['secret-article']},{...draft,body:[{type:'model',assetId:'b'.repeat(64)+'.glb',alt:'Model'}]}]){
    media.setCurrent({...proof,draft:unsupported});assert.deepEqual(await code(await media.send('room-articles-launch')),[422,'preview_unavailable']);
  }
  assert.equal(media.store.size,0);
});
