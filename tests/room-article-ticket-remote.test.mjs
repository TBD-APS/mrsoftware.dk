import test from 'node:test';
import assert from 'node:assert/strict';
import {syntheticAuthy} from './helpers/authy-tokens.mjs';
import {settingsFor} from './helpers/room-second-shop.mjs';
import {theRoom} from '../cms/room-shops.mjs';
import {withRoomTextCms} from '../cms/platform-cms.mjs';
import {createRoomArticleTicketRemote} from '../cms/room-article-ticket-remote.mjs';
import {blankArticle} from '../cms/room-browser/room-articles.js';
const binding={site:'the-room',installationId:theRoom.installation};
const target={organizationId:theRoom.organization,applicationId:'shoppy',installationId:theRoom.installation};
const proof={binding,id:'article',editToken:'11111111-1111-4111-8111-111111111111',version:7};
const draft={...blankArticle(),slug:'article',title:'Private exact fixture',intro:'Intro',body:[{type:'paragraph',text:'Saved'}]};
const ticket='a'.repeat(64),challenge='b'.repeat(64),launch={...proof,url:theRoom.page.origin+'/_private/cms-article-preview/'+ticket};
const code=async response=>[response.status,(await response.json()).error?.code];
async function fixture({enabled=true,timeoutMs=6000}={}){
  const authy=await syntheticAuthy({clientId:theRoom.client}),token=await authy.token({sub:'22222222-2222-4222-8222-222222222222',authy_roles:[{org:theRoom.organization,role:'admin'}]});
  const env=settingsFor(theRoom),calls=[],remoteCalls=[];let fault=null; const entered=Promise.withResolvers(), release=Promise.withResolvers();
  const remote=createRoomArticleTicketRemote({backendOrigin:env.PLATFORM_CMS_PRIVATE_BACKEND,timeoutMs,fetcher:async(url,request)=>{
    const op=url.pathname.split('/').at(-1);remoteCalls.push({op,input:JSON.parse(request.body)});
    assert.equal(url.origin,env.PLATFORM_CMS_PRIVATE_BACKEND);assert.equal(request.headers.Authorization,'Bearer '+token);assert.equal(request.headers.Origin,theRoom.cmsOrigin);assert.equal(request.redirect,'error');
    const input=JSON.parse(request.body);let body=op==='room-article-ticket-issue'?launch:{...input,draft};let status=200;
    if(fault==='held'){entered.resolve();await release.promise;}
    if(fault==='timeout')await new Promise(resolve=>setTimeout(resolve,35));
    if(fault==='revoked'){status=401;body={error:{code:'sign_in_required'}};}
    if(fault==='stale')body={...body,version:6};
    if(fault==='changed-body')body={...body,draft:{...draft,title:'Different'}};
    if(fault==='extra')body={...body,actor:'foreign'};
    const response=Response.json(body,{status});Object.defineProperty(response,'url',{value:fault==='foreign-response'?'https://foreign.invalid/':url.href});
    if(fault==='redirect')Object.defineProperty(response,'redirected',{value:true});return response;
  }});
  const handler=withRoomTextCms(()=>new Response(null,{status:404}),{authy:authy.adapter,backendOrigin:env.PLATFORM_CMS_PRIVATE_BACKEND,privateArticles:true,articlePreviewTickets:enabled?remote:null,fetcher:async(url,request)=>{
    const op=url.pathname.split('/').at(-1);calls.push(op);if(op==='sites')return Response.json({sites:[{target,domains:[new URL(theRoom.page.origin).host],catalogueVersion:theRoom.catalogueVersion,permissions:['read','edit']}]});
    assert.equal(op,'room-articles-preview');return Response.json({...proof,draft});
  }});
  const send=(op,body=proof,origin=theRoom.cmsOrigin,signal)=>handler(new Request(theRoom.cmsOrigin+'/api/cms/room/'+op,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'MRSoftware',Cookie:'__Host-room-cms='+token},body:JSON.stringify(body),signal}),env);
  return {authy,token,send,calls,remoteCalls,entered,release,fault:value=>{fault=value;}};
}
test('remote HTTP adapter is explicitly injected, forwards only exact signed browser selection to reviewed private backend',async()=>{
  assert.throws(()=>createRoomArticleTicketRemote({backendOrigin:'https://henordic.com',fetcher(){}}));
  const off=await fixture({enabled:false});assert.deepEqual(await code(await off.send('room-articles-launch')),[404,'unknown_operation']);assert.equal(off.remoteCalls.length,0);
  const f=await fixture();
  assert.deepEqual(await code(await f.send('room-articles-launch',proof,'https://cms.henordic.com')),[403,'forbidden']);assert.equal(f.remoteCalls.length,0);
  const issued=await f.send('room-articles-launch');assert.equal(issued.status,200);assert.equal(issued.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(await issued.json(),launch);
  const request={...proof,ticket,challenge},authorized=await f.send('room-articles-authorize',request);assert.equal(authorized.status,200);assert.deepEqual(await authorized.json(),{...request,draft});
  assert.deepEqual(f.remoteCalls,[{op:'room-article-ticket-issue',input:proof},{op:'room-article-ticket-authorize',input:request}]);
  assert.deepEqual(f.calls,['sites','room-articles-preview','sites','room-articles-preview']);
  const previous=f.remoteCalls.length;f.authy.revoke(f.token);assert.deepEqual(await code(await f.send('room-articles-authorize',request)),[401,'sign_in_required']);assert.equal(f.remoteCalls.length,previous);
});
test('remote transport denies foreign/redirected, leaked/mismatched response, backend revocation and late deadline',async()=>{
  const f=await fixture(),request={...proof,ticket,challenge};
  for(const fault of ['foreign-response','redirect','extra']){f.fault(fault);assert.deepEqual(await code(await f.send('room-articles-launch')),[503,'preview_unavailable']);}
  for(const fault of ['stale','changed-body','extra']){f.fault(fault);assert.deepEqual(await code(await f.send('room-articles-authorize',request)),[409,'stale_version']);}
  f.fault('revoked');assert.deepEqual(await code(await f.send('room-articles-authorize',request)),[401,'sign_in_required']);
  const late=await fixture({timeoutMs:5});late.fault('timeout');assert.deepEqual(await code(await late.send('room-articles-launch')),[503,'preview_unavailable']);
});

test('caller cancellation is sanitized and distinct from a private transport deadline',async()=>{
  const f=await fixture(); const aborted=new AbortController(); aborted.abort(new Error('private reason'));
  const cancelled=error=>error.name==='AbortError' && error.message==='Request cancelled';
  await assert.rejects(f.send('room-articles-launch',proof,theRoom.cmsOrigin,aborted.signal),cancelled);
  assert.equal(f.remoteCalls.length,0);
  f.fault('held');const live=new AbortController();const pending=f.send('room-articles-launch',proof,theRoom.cmsOrigin,live.signal);
  await f.entered.promise;live.abort(new Error('private reason'));await assert.rejects(pending,cancelled);f.release.resolve();
  assert.equal(f.remoteCalls.length,1);
});