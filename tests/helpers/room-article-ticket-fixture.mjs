import assert from 'node:assert/strict';
import {SignJWT,generateKeyPair,jwtVerify} from 'jose';
import {syntheticAuthy} from './authy-tokens.mjs';
import {settingsFor,secondShop} from './room-second-shop.mjs';
import {theRoom} from '../../cms/room-shops.mjs';
import {withRoomTextCms} from '../../cms/platform-cms.mjs';
import {createRoomArticleTickets} from '../../cms/room-article-preview-tickets.mjs';
import {blankArticle} from '../../cms/room-browser/room-articles.js';

const binding={site:'the-room',installationId:theRoom.installation};
const target={organizationId:theRoom.organization,applicationId:'shoppy',installationId:theRoom.installation};
const serviceTarget={...target,site:binding.site,clientId:theRoom.client};
const proof={binding,id:'article',editToken:'11111111-1111-4111-8111-111111111111',version:7};
const draft={...blankArticle(),slug:'article',title:'Private fixture title',intro:'Intro',body:[{type:'paragraph',text:'Private draft only'}]};
const actor='22222222-2222-4222-8222-222222222222', other='33333333-3333-4333-8333-333333333333';
const grant=(role='admin')=>({org:theRoom.organization,role});
const code=async response=>[response.status,(await response.json()).error?.code];

// Synthetic signed browser cookie uses the actual existing Authy verifier + introspection adapter.
// A separate synthetic renderer-service attestation uses its own key and exact target/origin claim.
export async function fixture({enabled=true,privateArticles=true,proofOverride=proof,draftOverride=draft,ttlMs=3000}={}) {
  const authy=await syntheticAuthy({clientId:theRoom.client}); const actorCookie=await authy.token({sub:actor,authy_roles:[grant()]});
  const {privateKey,publicKey}=await generateKeyPair('RS256');
  const serviceIssuer='https://renderer.fixture.invalid', serviceAudience='fixture-article-ticket-redeem';
  const serviceToken=(claims={})=>new SignJWT({iss:serviceIssuer,aud:serviceAudience,sub:'synthetic-her-renderer',rendererOrigin:theRoom.page.origin,cmsOrigin:theRoom.cmsOrigin,target:serviceTarget,...claims})
    .setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('1m').sign(privateKey);
  const verifyRenderer=async attestation=>{try {const {payload}=await jwtVerify(attestation,publicKey,{issuer:serviceIssuer,audience:serviceAudience,algorithms:['RS256'],requiredClaims:['exp','iat','sub']});
    return payload.sub==='synthetic-her-renderer'?{rendererOrigin:payload.rendererOrigin,cmsOrigin:payload.cmsOrigin,target:payload.target}:null;}catch{return null;}};
  const store=new Map();let now=Date.now();
  const tickets=createRoomArticleTickets({ttlMs,clock:()=>now,verifyRenderer,store:{
    async create(key,entry){if(store.has(key))return false;store.set(key,entry);return true;}, async read(key){return store.get(key);},
    async compareAndSwap(key,expected,next){if(store.get(key)!==expected)return false;store.set(key,next);return true;},
  }});
  const env=settingsFor(theRoom), calls=[];let current={...proofOverride,draft:structuredClone(draftOverride)}, permissions=['read','edit'];
  const handler=withRoomTextCms(()=>new Response(null,{status:404}),{authy:authy.adapter,backendOrigin:env.PLATFORM_CMS_PRIVATE_BACKEND,privateArticles,
    articlePreviewTickets:enabled?tickets:null,fetcher:async(url,request)=>{
      assert.equal(url.origin,env.PLATFORM_CMS_PRIVATE_BACKEND);const op=url.pathname.split('/').at(-1); calls.push({op,input:JSON.parse(request.body)});
      if(op==='sites')return Response.json({sites:[{target,domains:[new URL(theRoom.page.origin).host],catalogueVersion:theRoom.catalogueVersion,permissions}]});
      assert.equal(op,'room-articles-preview');return Response.json(current);
    }});
  const send=(op,body=proofOverride,token=actorCookie,headers={})=>handler(new Request(theRoom.cmsOrigin+'/api/cms/room/'+op,{method:'POST',headers:{Origin:theRoom.cmsOrigin,'Content-Type':'application/json','X-Requested-With':'MRSoftware',Cookie:'__Host-room-cms='+token,...headers},body:JSON.stringify(body)}),env);
  const issue=async()=>{const response=await send('room-articles-launch');assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');const launch=await response.json();return {launch,ticket:new URL(launch.url).pathname.split('/').at(-1)};};
  const open=async()=>{const issued=await issue();const redeemed=await tickets.redeem(issued.ticket,await serviceToken());return {...issued,redeemed,request:{...proofOverride,...redeemed.launch}};};
  return {authy,actorCookie,serviceToken,tickets,store,send,issue,open,calls,setCurrent:v=>{current=v;},setPermissions:v=>{permissions=v;},advance:ms=>{now+=ms;}};
}
