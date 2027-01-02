import {test} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {withRoomTextCms,roomShopOrigin} from '../cms/platform-cms.mjs';
import {reviewedShops,roomShops,theRoom} from '../cms/room-shops.mjs';
import {settingsFor} from './helpers/room-second-shop.mjs';

const quote = {quoteOnly:true,shopClient:null,deploymentKey:'mr-software',installationKey:'shoppy/quote-fixture-test',cmsOrigin:'https://cms.quote.fixture.test',
  organization:'77777777-7777-4777-8777-777777777701',installation:'77777777-7777-4777-8777-777777777702',
  client:'77777777-7777-4777-8777-777777777703',owner:'77777777-7777-4777-8777-777777777704',
  catalogueVersion:'d819e2b61e96fd467efccf015d4fe74f1123303a78616f98ea80f51ebf6861e4',
  page:{site:'mr-software-quote',brand:'MR Software',origin:'https://shop.mrsoftware.dk',danishOnly:true,document:'page-mr-software-quote',
    text:{heading:'cms_7q2w9tmk',listLabel:'cms_8s3h6nvp'}}};
// Fictional registry entry only; deploymentKey is the short reviewed root key,
// not an installation ID or a provisioned resource.
const quoteSettings=()=>{
  const backend='https://ca-mr-software-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  return {...settingsFor(quote),PLATFORM_CMS_PRIVATE_BACKEND:backend,
    ROOM_CMS_PRIVATE_BACKEND_SHA256:createHash('sha256').update(backend).digest('hex')};
};
const {document}=quote.page;
const target={organizationId:quote.organization,applicationId:'shoppy',installationId:quote.installation};
const context={...target,catalogueVersion:quote.catalogueVersion};
const revision='77777777-7777-4777-8777-777777777705';
const owner={sub:quote.owner,authy_roles:[{org:quote.organization,role:'admin'}]};
const fields={cms_7q2w9tmk:{kind:'plain',text:'Find den rigtige pakke'},cms_8s3h6nvp:{kind:'plain',text:'Softwarepakker'}};
const draft={context,document,expectedVersion:null,idempotencyKey:'quote-fixture-001',
  content:{schemaVersion:'v2',catalogueVersion:quote.catalogueVersion,da:{fields}}};
const catalogue={site:'mr-software',currency:'DKK',vatRateBp:2500,priceBasis:'excluding_vat',featuredId:'roady-custom',source:'fixture',
  items:[{id:'roady-custom',sku:'ROADY-CUSTOM',product:'roady',name:'Roady',title:'Roady',description:'Transport',
    fulfillmentKind:'software',billingInterval:'one_time',checkoutMode:'quote',netMinor:0,vatMinor:0,grossMinor:0,
    quoteUrl:'https://mrsoftware.dk/da/products/roady/',unexpected:'not forwarded'}]};
function fixture({identity=owner,settings={},catalog=catalogue,active=true}={}) {
  const calls=[];
  const env={...quoteSettings(),...settings};
  let saved=null;
  const handle=withRoomTextCms(()=>new Response(null,{status:404}),{
    shop:quote,backendOrigin:env.PLATFORM_CMS_PRIVATE_BACKEND,
    authy:{validate:async(token,config)=>token==='owner'&&config.clientId===quote.client?identity:null,active:async()=>active},
    fetcher:async(url,init)=>{
      calls.push({url:String(url),init});
      if (url.origin===quote.page.origin) {
        assert.equal(url.pathname,'/api/v1/shop/mr-software/catalog');
        assert.equal(init.method,'GET'); assert.equal(init.credentials,'omit'); assert.equal(init.redirect,'error');
        assert.deepEqual(init.headers,{Accept:'application/json'});
        return Response.json(catalog);
      }
      assert.equal(url.origin,env.PLATFORM_CMS_PRIVATE_BACKEND);
      assert.equal(init.headers.Authorization,'Bearer owner');
      const input=JSON.parse(init.body);
      switch(url.pathname.split('/').at(-1)){
        case 'sites':return Response.json({sites:[{target,domains:['shop.mrsoftware.dk'],catalogueVersion:quote.catalogueVersion,permissions:['read','edit','publish']}]});
        case 'read':assert.deepEqual(input,{target,document});return Response.json({catalogueVersion:quote.catalogueVersion,version:saved?revision:null,draft:saved});
        case 'draft':assert.deepEqual(input,{target,document,catalogueVersion:quote.catalogueVersion,
          expectedVersion:null,idempotencyKey:draft.idempotencyKey,content:draft.content});
          saved={info:{id:revision},content:input.content};return Response.json({version:revision,revision});
        case 'preview':assert.deepEqual(input,{target,document,revision});return Response.json({revision,catalogueVersion:quote.catalogueVersion,locales:[{locale:'da',proposed:fields}]});
        default:assert.fail('Unapproved operation');
      }
    },
  });
  const send=(op,body={},cookie='__Host-quote-cms=owner')=>handle(new Request(quote.cmsOrigin+'/api/cms/quote/'+op,{
    method:'POST',headers:{Origin:quote.cmsOrigin,'X-Requested-With':'MRSoftware','Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)}),env);
  return {send,calls};
}
test('quote is a reviewed distinct installation, never a shipped identity',()=>{
  assert.equal(reviewedShops([theRoom,quote]).length,2);
  assert.deepEqual(roomShops,[theRoom]);
  for (const change of [{shopClient:theRoom.shopClient},{quoteOnly:false},{client:theRoom.client},{installation:theRoom.installation},{deploymentKey:theRoom.page.site},{deploymentKey:'mr-software-quote'},{deploymentKey:undefined},{deploymentKey:'bad.*'}])
    assert.throws(()=>reviewedShops([theRoom,{...quote,...change}]));
  for (const change of [{danishOnly:false},{origin:'https://evil.test'},{document:'page-room-home'},{groups:{x:{}}}])
    assert.throws(()=>reviewedShops([theRoom,{...quote,page:{...quote.page,...change}}]));
});
test('quote origin distinguishes malformed configuration from a valid unreviewed host',()=>{
  const env={ROOM_SHOP:quote};
  for (const value of ['not-an-origin','http://shop.mrsoftware.dk','https://shop.mrsoftware.dk/path'])
    assert.throws(()=>roomShopOrigin({...env,ROOM_PUBLIC_ORIGIN:value}), /ROOM_PUBLIC_ORIGIN must be an https origin/);
  assert.throws(()=>roomShopOrigin({...env,ROOM_PUBLIC_ORIGIN:'https://another.example.test'}), /Quote origin must repeat its reviewed address/);
  assert.equal(roomShopOrigin({...env,ROOM_PUBLIC_ORIGIN:quote.page.origin}),quote.page.origin);
  assert.equal(roomShopOrigin(env),quote.page.origin);
});
test('private quote open, save, reopen, preview only',async()=>{
  const {send,calls}=fixture();
  const opened=await (await send('open')).json();
  assert.equal(opened.canPublish,false);assert.equal(opened.canEdit,true);assert.equal(opened.canReviewLocales,false);
  assert.deepEqual(opened.context,context);assert.equal(opened.catalogue.items[0].unexpected,undefined);
  assert.equal((await send('draft',draft)).status,200);
  assert.deepEqual((await (await send('open')).json()).record.draft.content,draft.content);
  const preview=await (await send('preview',{context,document,revision})).json();
  assert.deepEqual(preview,{target,document,result:{revision,catalogueVersion:quote.catalogueVersion,locales:[{locale:'da',proposed:fields}]}});
  const count=calls.length;
  for (const op of ['publish-room','rollback-room','room-modules-read','room-media-list','translate','suggest','publish-preview'])
    assert.equal((await send(op,{context,document,revision})).status,404);
  assert.equal((await send('preview',{context:{...context,installationId:theRoom.installation},document,revision})).status,409);
  assert.equal((await send('draft',{...draft,document:'page-room-home'})).status,400);
  assert.equal(calls.length,count);
  assert.equal((await send('draft',{...draft,content:{...draft.content,en:{fields}}})).status,400);
});
test('wrong role, cookie, legacy client or host denied and no outbound fetch',async()=>{
  for (const identity of [{sub:quote.owner},{...owner,authy_kind:'machine'},{...owner,authy_roles:[{org:theRoom.organization,role:'admin'}]},
    {...owner,authy_roles:[{org:quote.organization,role:'admin',filial:'branch'}]},{...owner,sub:theRoom.owner}]) {
    const {send,calls}=fixture({identity});assert.equal((await send('open')).status,401);assert.equal(calls.length,0);
  }
  for(const settings of [{AUTHY_CLIENT_ID:theRoom.shopClient},{AUTHY_CLIENT_ID:''},{ROOM_PUBLIC_ORIGIN:'https://evil.test'},{PLATFORM_CMS_INSTALLATION_ID:theRoom.installation}]){
    const {send,calls}=fixture({settings});assert.equal((await send('open')).status,503);assert.equal(calls.length,0);
  }
  const {send,calls}=fixture();assert.equal((await send('open',{},'__Host-room-cms=owner')).status,401);assert.equal(calls.length,0);
  assert.equal((await fixture({active:false}).send('open')).status,401);
  const malformed={...catalogue,items:[{...catalogue.items[0],checkoutMode:'card',netMinor:100}]};
  const opened=await (await fixture({catalog:malformed}).send('open')).json();
  assert.equal(opened.canEdit,true);assert.equal(opened.catalogue,null);
});
import {request} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAzurePlatformCmsOrigin} from '../tools/azure-platform-cms-origin.mjs';
test('exact quote bundle host serves no Room or public projection and refuses mixed bundles',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quote-browser-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const shopList=reviewedShops([theRoom,quote]),env=quoteSettings();
  const html='<html data-quote-cms-bundle="text-v1"><body>Quote editor</body></html>';
  await writeFile(join(dir,'index.html'),html);
  await writeFile(join(dir,'assets.json'),'[]');
  const lookup=[];
  const options={shops:shopList,readInstallation:async key=> { lookup.push(key); return null; },authy:{validate:async()=>owner,active:async()=>true},fetcher:async()=>assert.fail('Unapproved provider call')};
  const server=await createAzurePlatformCmsOrigin(dir,env,options);
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  function send(path,host=new URL(quote.cmsOrigin).host){
    return new Promise((resolve,reject)=>request({host:'127.0.0.1',port:server.address().port,path,
      headers:{Host:host,Cookie:'__Host-quote-cms=owner',Accept:'application/json'}},response=>{
        const parts=[];response.on('data',part=>parts.push(part));response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(parts).toString()}));
      }).on('error',reject).end());
  }
  const page=await send('/cms/');
  assert.equal(page.status,200);assert.equal(page.body,html);assert.deepEqual(lookup,[]);assert.match(page.headers['content-security-policy'],/frame-src 'none';/);
  for(const path of ['/api/cms/room-published','/api/cms/room-modules-published','/cms-media/anything','/api/cms/room/open'])
    assert.equal((await send(path)).status,404);
  assert.equal((await send('/cms/',new URL(theRoom.cmsOrigin).host)).status,404);
  await assert.rejects(createAzurePlatformCmsOrigin(dir,settingsFor(theRoom),options),/isolated bundle/);
  await assert.rejects(createAzurePlatformCmsOrigin(dir,{...env,PLATFORM_CMS_PRIVATE_BACKEND:'https://ca-other.internal.fixture1.swedencentral.azurecontainerapps.io'},options),/exact private CMS origin/);
  const oldBackend=settingsFor(quote);
  await assert.rejects(createAzurePlatformCmsOrigin(dir,{...env,PLATFORM_CMS_PRIVATE_BACKEND:oldBackend.PLATFORM_CMS_PRIVATE_BACKEND,
    ROOM_CMS_PRIVATE_BACKEND_SHA256:oldBackend.ROOM_CMS_PRIVATE_BACKEND_SHA256},options),/exact private CMS origin/);
  await writeFile(join(dir,'index.html'),html.replace('data-quote-','data-room-'));
  await assert.rejects(createAzurePlatformCmsOrigin(dir,env,options),/isolated bundle/);
});
