import test from 'node:test';
import assert from 'node:assert/strict';
import { withRoomTextCms, withPlatformCms } from '../cms/platform-cms.mjs';
import { theRoom } from '../cms/room-shops.mjs';
import { secondShop, settingsFor, ownerAuthy } from './helpers/room-second-shop.mjs';
import { blankArticle } from '../cms/room-browser/room-articles.js';
import { fakeAuthy, settings as corporateSettings } from './helpers/platform-cms-fixture.mjs';

const binding = {site:theRoom.page.site,installationId:theRoom.installation};
const target = {organizationId:theRoom.organization,applicationId:'shoppy',installationId:theRoom.installation};
const revision = '11111111-1111-4111-8111-111111111111', nextRevision='11111111-1111-4111-8111-111111111112';
const mutationKey='22222222-2222-4222-8222-222222222201';
const person='33333333-3333-4333-8333-333333333301';
const source = {...blankArticle(),slug:'article',title:'Private article',intro:'Intro'};
const row = {id:'article',slug:'article',locale:'da',status:'draft',version:2,editToken:revision,draft:source,
  published:null,reviewedAt:null,reviewedBy:null,updatedBy:'fixture',updatedAt:'2026-01-01T00:00:00Z',needsReview:false};
const summary = {id:row.id,slug:row.slug,locale:row.locale,status:row.status,version:row.version,title:source.title};
const grant = role => ({org:theRoom.organization,role});
const code = async response => [response.status,(await response.json()).error?.code];
const makePost = (shop, operation, body, headers = {}, origin = shop.cmsOrigin) => new Request(origin + '/api/cms/room/' + operation,{
  method:'POST',body:JSON.stringify(body),headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'MRSoftware',
    Cookie:'__Host-room-cms=fixture-token',Authorization:'Bearer ignored',...headers}});
function setup({enabled=true,identity={sub:person,authy_roles:[grant('admin')]},permissions=['read','edit','publish'],active=true,
  sites, scope={read:true,edit:true,review:true,publish:false,archive:false},override,shop=theRoom}={}) {
  const calls=[],checks=[];
  const env=settingsFor(shop);
  const authy={...ownerAuthy(shop),validate:async(token,config)=>{checks.push(['validate',token,config.target]);return token==='fixture-token'?identity:null;},
    active:async(token,config)=>{checks.push(['active',token,config.target]);return active;}};
  const handler=withRoomTextCms(()=>new Response(null,{status:404}), {authy,backendOrigin:env.PLATFORM_CMS_PRIVATE_BACKEND,shop,privateArticles:enabled,
    fetcher:async(url,request)=>{
      const op=url.pathname.split('/').at(-1);const input=JSON.parse(request.body);calls.push({op,input});
      assert.equal(url.origin,env.PLATFORM_CMS_PRIVATE_BACKEND);assert.equal(url.pathname,'/api/cms/v2/'+op);
      assert.equal(request.redirect,'manual');assert.deepEqual(request.headers,{Authorization:'Bearer fixture-token','Content-Type':'application/json',Accept:'application/json'});
      if(op==='sites')return Response.json({sites:sites??[{target,domains:[new URL(theRoom.page.origin).host],catalogueVersion:theRoom.catalogueVersion,permissions}]});
      const supplied=override?.(op,input);if(supplied)return supplied;
      if(op==='room-articles-list')return Response.json({binding,scope,items:[summary]});
      if(op==='room-articles-read')return Response.json({binding,entry:row});
      if(op==='room-articles-preview')return Response.json({binding,id:row.id,editToken:row.editToken,version:row.version,draft:row.draft});
      if(op==='room-articles-mutate')return Response.json({binding,mutationKey:input.mutation.key,entry:{...row,editToken:nextRevision,
        status:input.mutation.action==='review'?'in_review':'draft',...(input.mutation.action==='create'?{id:input.mutation.id,version:1,draft:input.mutation.input}:input.mutation.action==='edit'?{version:3,draft:input.mutation.input}:{})}});
      assert.fail('Unexpected operation '+op);
    }});
  return {calls,checks,send:(op,body={binding},headers={},origin=shop.cmsOrigin,settings=env)=>handler(makePost(shop,op,body,headers,origin),settings),env};
}
const edit = {binding,mutation:{key:mutationKey,action:'edit',id:row.id,expectedToken:revision,input:{...source,title:'New draft'}}};
const review = {binding,mutation:{key:mutationKey,action:'review',id:row.id,expectedToken:revision}};

test('private article collection is default-off and unavailable to another shop or corporate CMS',async()=>{
  const off=setup({enabled:false});
  for(const name of ['list','read','preview','mutate','publish','archive','import','projection']) {
    assert.deepEqual(await code(await off.send('room-articles-'+name,{binding},{},theRoom.cmsOrigin,{...off.env,ROOM_ARTICLES:'true',RoomArticles:'true'})),[404,'unknown_operation']);
  }
  assert.deepEqual(off.calls,[]);assert.deepEqual(off.checks,[]);
  const other=setup({shop:secondShop,identity:{sub:secondShop.owner,authy_roles:[{org:secondShop.organization,role:'admin'}]}});
  assert.deepEqual(await code(await other.send('room-articles-list',{binding:{site:secondShop.page.site,installationId:secondShop.installation}})),[404,'unknown_operation']);
  assert.deepEqual(other.calls,[]);
  const handler=withPlatformCms(()=>new Response(null,{status:404}),{privateArticles:true,authy:fakeAuthy,fetcher:()=>assert.fail('corporate must not proxy articles')});
  const response=await handler(new Request('https://backoffice.mrsoftware.dk/api/cms/platform/room-articles-list',{method:'POST',body:JSON.stringify({binding}),headers:{Origin:'https://backoffice.mrsoftware.dk','Content-Type':'application/json','X-Requested-With':'MRSoftware',Cookie:'__Host-mr-platform-cms=cms-fixture-token'}}),{...corporateSettings,BACKOFFICE_HOST:'backoffice.mrsoftware.dk'});
  assert.deepEqual(await code(response),[404,'unknown_operation']);
});

test('only current whole-org browser session and exact directory target can read private articles',async()=>{
  for(const identity of [{sub:theRoom.owner},{sub:theRoom.owner,authy_roles:[{...grant('admin'),filial:person}]},
    {sub:person,authy_roles:[grant('admin'),grant('employee')]},{sub:person,authy_kind:'public',authy_roles:[grant('admin')]},
    {sub:person,authy_roles:[{org:person,role:'admin'}]}]){
    const fixture=setup({identity});const response=await fixture.send('room-articles-list');assert.ok([401,403].includes(response.status));assert.deepEqual(fixture.calls,[]);
  }
  const inactive=setup({active:false});assert.deepEqual(await code(await inactive.send('room-articles-list')),[401,'sign_in_required']);assert.deepEqual(inactive.calls,[]);
  const noCookie=setup();assert.deepEqual(await code(await noCookie.send('room-articles-list',{binding},{Cookie:''})),[401,'sign_in_required']);assert.deepEqual(noCookie.calls,[]);
  const forged=setup();assert.deepEqual(await code(await forged.send('room-articles-list',{binding:{...binding,installationId:revision}})),[400,'invalid_request']);
  assert.deepEqual(await code(await forged.send('room-articles-list',{binding},{Origin:'https://foreign.test'})),[403,'forbidden']);assert.deepEqual(forged.calls,[]);
  const foreign=setup({sites:[{target:{...target,installationId:revision},domains:[new URL(theRoom.page.origin).host],catalogueVersion:theRoom.catalogueVersion,permissions:['read','edit']}]});
  assert.deepEqual(await code(await foreign.send('room-articles-list')),[403,'forbidden']);assert.deepEqual(foreign.calls.map(x=>x.op),['sites']);
  const wrongDomain=setup({sites:[{target,domains:['foreign.example'],catalogueVersion:theRoom.catalogueVersion,permissions:['read']}]});
  assert.deepEqual(await code(await wrongDomain.send('room-articles-list',{binding},{},theRoom.cmsOrigin,{...wrongDomain.env,ROOM_PUBLIC_ORIGIN:'https://foreign.example'})),[403,'forbidden']);
  assert.deepEqual(wrongDomain.calls.map(x=>x.op),[]);
  const port=setup({sites:[{target,domains:['hernordic.com:8443'],catalogueVersion:theRoom.catalogueVersion,permissions:['read']}]});
  assert.deepEqual(await code(await port.send('room-articles-list',{binding},{},theRoom.cmsOrigin,{...port.env,ROOM_PUBLIC_ORIGIN:'https://hernordic.com:8443'})),[403,'forbidden']);assert.deepEqual(port.calls,[]);
  const duplicate=setup({sites:Array(2).fill({target,domains:[new URL(theRoom.page.origin).host],catalogueVersion:theRoom.catalogueVersion,permissions:['read']})});
  assert.deepEqual(await code(await duplicate.send('room-articles-list')),[403,'forbidden']);assert.deepEqual(duplicate.calls.map(x=>x.op),['sites']);
});

test('article reads project exact private response and intersect backend scope with directory and roles',async()=>{
  const fixture=setup({identity:{sub:person,authy_roles:[grant('employee')]},permissions:['read']});
  const list=await fixture.send('room-articles-list');assert.equal(list.status,200);assert.equal(list.headers.get('Cache-Control'),'private, no-store');assert.equal(list.headers.get('X-Robots-Tag'),'noindex, nofollow');
  assert.deepEqual(await list.json(),{binding,scope:{read:true,edit:false,review:false,publish:false,archive:false},items:[summary]});
  assert.deepEqual(await(await fixture.send('room-articles-read',{binding,id:row.id})).json(),{binding,entry:row});
  assert.deepEqual(await(await fixture.send('room-articles-preview',{binding,id:row.id,editToken:revision,version:2})).json(),{binding,id:row.id,editToken:revision,version:2,draft:source});
  const before=fixture.calls.length;assert.deepEqual(await code(await fixture.send('room-articles-mutate',edit)),[403,'forbidden']);assert.deepEqual(fixture.calls.slice(before).map(x=>x.op),['sites']);
  const wrong=setup({override:(op)=>op==='room-articles-preview'?Response.json({binding,id:row.id,editToken:nextRevision,version:2,draft:source}):null});
  assert.deepEqual(await code(await wrong.send('room-articles-preview',{binding,id:row.id,editToken:revision,version:2})),[503,'platform_unavailable']);
  const leak=setup({override:op=>op==='room-articles-read'?Response.json({binding,entry:{...row,credentials:'unused'}}):null});
  assert.deepEqual(await code(await leak.send('room-articles-read',{binding,id:row.id})),[503,'platform_unavailable']);
  const release=setup({scope:{read:true,edit:true,review:true,publish:true,archive:false}});
  assert.deepEqual(await code(await release.send('room-articles-list')),[503,'platform_unavailable']);
});

test('current Platformy publication review flag preserves metadata while withholding unvalidated legacy content',async()=>{
  const old={version:1,input:{...source,title:'Legacy private text',body:[{type:'unsupported',personalNote:'Never forward'}]},publishedAt:'2026-01-01T00:00:00Z',reviewedAt:null,reviewedBy:null,sourceReportedReviewedAt:null,needsReview:true};
  const fixture=setup({override:op=>op==='room-articles-read'?Response.json({binding,entry:{...row,published:old}}):null});
  const response=await fixture.send('room-articles-read',{binding,id:row.id});assert.equal(response.status,200);
  const result=await response.json();assert.deepEqual(result.entry.draft,source);assert.deepEqual(result.entry.published,{...old,input:{slug:row.slug,locale:row.locale},contentWithheld:true});
  assert.doesNotMatch(JSON.stringify(result),/Never forward|Legacy private text/);
  const approved={...old,input:source,needsReview:false};
  const valid=setup({override:op=>op==='room-articles-read'?Response.json({binding,entry:{...row,published:approved}}):null});
  assert.deepEqual((await(await valid.send('room-articles-read',{binding,id:row.id})).json()).entry.published,approved);
  const unknown=setup({override:op=>op==='room-articles-read'?Response.json({binding,entry:{...row,published:{...old,credentials:'secret'}}}):null});
  assert.deepEqual(await code(await unknown.send('room-articles-read',{binding,id:row.id})),[503,'platform_unavailable']);
  const foreign=setup({override:op=>op==='room-articles-read'?Response.json({binding,entry:{...row,published:{...old,input:{slug:'wrong',locale:'da'}}}}):null});
  assert.deepEqual(await code(await foreign.send('room-articles-read',{binding,id:row.id})),[503,'platform_unavailable']);
  const edited=setup({override:(op,input)=>op==='room-articles-mutate'?Response.json({binding,mutationKey:input.mutation.key,entry:{...row,draft:input.mutation.input,editToken:nextRevision,version:3,published:old}}):null});
  const mutated=await edited.send('room-articles-mutate',edit);assert.equal(mutated.status,200);
  const after=(await mutated.json()).entry;assert.deepEqual(after.draft,edit.mutation.input);assert.deepEqual(after.published,result.entry.published);
});

test('only mapped draft and admin review actions reach backend: never publication, archive, numeric action, target or credential',async()=>{
  const employee=setup({identity:{sub:person,authy_roles:[grant('employee')]}});
  assert.deepEqual((await(await employee.send('room-articles-list')).json()).scope,{read:true,edit:true,review:false,publish:false,archive:false});
  const updated=await employee.send('room-articles-mutate',edit);assert.equal(updated.status,200);assert.equal((await updated.json()).mutationKey,mutationKey);assert.deepEqual(employee.calls.at(-1),{op:'room-articles-mutate',input:edit});
  assert.deepEqual(await code(await employee.send('room-articles-mutate',review)),[403,'forbidden']);
  const admin=setup();assert.equal((await admin.send('room-articles-mutate',review)).status,200);assert.deepEqual(admin.calls.at(-1),{op:'room-articles-mutate',input:review});
  const before=admin.calls.length;
  for (const action of ['publish','archive','import',5]) assert.deepEqual(await code(await admin.send('room-articles-mutate',{binding,mutation:{...review.mutation,action}})),[400,'invalid_request']);
  assert.deepEqual(await code(await admin.send('room-articles-mutate',{...edit,target})),[400,'invalid_request']);
  assert.deepEqual(await code(await admin.send('room-articles-mutate',{binding,mutation:{...edit.mutation,token:'secret'}})),[400,'invalid_request']);
  for (const op of ['publish','archive','import','projection']) assert.deepEqual(await code(await admin.send('room-articles-'+op)),[404,'unknown_operation']);
  assert.equal(admin.calls.length,before);
  // Even a signed admin and global directory edit cannot write while the private collection authoring switch is off.
  const readOnly=setup({scope:{read:true,edit:false,review:false,publish:false,archive:false}});
  assert.deepEqual(await code(await readOnly.send('room-articles-mutate',edit)),[403,'forbidden']);
  assert.deepEqual(readOnly.calls.map(x=>x.op),['sites','room-articles-list']);
  const noReview=setup({scope:{read:true,edit:true,review:false,publish:false,archive:false}});
  assert.deepEqual(await code(await noReview.send('room-articles-mutate',review)),[403,'forbidden']);
  assert.deepEqual(noReview.calls.map(x=>x.op),['sites','room-articles-list']);
  const stale=setup({override:op=>op==='room-articles-mutate'?Response.json({error:{code:'idempotency_conflict'}},{status:409}):null});
  assert.deepEqual(await code(await stale.send('room-articles-mutate',edit)),[409,'idempotency_conflict']);
});

test('reviewed DNS names admit ASCII case only, no path or whitespace aliases',async()=>{
  const domain=new URL(theRoom.page.origin).host;
  for(const name of [domain.toUpperCase(),domain,' '+domain,domain+'/',domain+'.', 'https://'+domain,'henordic.com']){
    const f=setup({sites:[{target,domains:[name],catalogueVersion:theRoom.catalogueVersion,permissions:['read']}]});
    const result=await f.send('room-articles-list');assert.equal(result.status,[domain,domain.toUpperCase()].includes(name)?200:403,name);
  }
});