import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArticleFrameRenderer, readArticlePreviewLaunch, createArticleBrokerRequest} from '../cms/room-browser/room-article-frame.js';
import {isArticleAccessRefusal} from '../cms/room-browser/room-articles.js';
const binding={site:'the-room',installationId:'11111111-1111-4111-8111-111111111111'};
const proof={id:'article',editToken:'22222222-2222-4222-8222-222222222222',version:7};
const url='https://hernordic.com/_private/cms-article-preview/'+'a'.repeat(64);
const launch={binding,...proof,url};
const ticket='a'.repeat(64),challenge='b'.repeat(64);
const authorizeFrame=async input=>({...input,draft:{}});
test('only exact private frame launch ticket and reviewed revision are accepted',()=>{
  assert.equal(readArticlePreviewLaunch(launch,binding,proof),url);
  for(const candidate of [ {...launch,url:'https://henordic.com'+new URL(url).pathname}, {...launch,url:'https://hernordic.com/articles/article/'},
    {...launch,url:url+'?token=x'}, {...launch,url:url+'#fragment'}, {...launch,url:url.replace('https://','https://user@')},
    {...launch,version:6}, {...launch,editToken:'33333333-3333-4333-8333-333333333333'}, {...launch,binding:{...binding,site:'he-nordic'}},
    {...launch,body:'forged'}, {...launch,binding:{...binding,actor:'foreign'}}, {...launch,url:'http://hernordic.com'+new URL(url).pathname}]) assert.equal(readArticlePreviewLaunch(candidate,binding,proof),null);
  assert.throws(()=>createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{edit:true},openFrame(){},authorizeFrame(){}}));
  assert.throws(()=>createArticleFrameRenderer({binding,verifiedBinding:{...binding,installationId:proof.editToken},scope:{read:true},openFrame(){},authorizeFrame(){}}));
});

test('private article transport admits only canonical same-origin response and preserves verified broker rejection',async()=>{
  const cms='https://cms.hernordic.com', expected=cms+'/api/cms/room/room-articles-preview';
  const create=(url,redirected=false,status=200,body={binding,...proof,draft:{}})=>({url,redirected,status,ok:status===200,headers:new Headers({'Content-Type':'application/json'}),json:async()=>body});
  assert.throws(()=>createArticleBrokerRequest({origin:'https://henordic.com',request(){}}));
  const call=createArticleBrokerRequest({origin:cms,request:async(url,init)=>{assert.equal(url,expected);assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');assert.equal(init.headers['X-Requested-With'],'MRSoftware');return create(url);}});
  assert.deepEqual(await call('preview',{binding,...proof}),{binding,...proof,draft:{}});
  await assert.rejects(call('publish',{}),/invalid_request/);
  for(const operation of ['launch','authorize']){const target=cms+'/api/cms/room/room-articles-'+operation;const scoped=createArticleBrokerRequest({origin:cms,request:async(url,init)=>{assert.equal(url,target);assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');return create(url);}});assert.deepEqual(await scoped(operation,{binding,...proof}),{binding,...proof,draft:{}});}
  for(const candidate of [create('https://foreign.test/'),create(expected,true),create(expected+'/')]){
    const denied=createArticleBrokerRequest({origin:cms,request:async()=>candidate});await assert.rejects(denied('preview',{}),/invalid_response/);
  }
  const invalid=createArticleBrokerRequest({origin:cms,request:async(url)=>create(url,false,400,{error:{code:'invalid_request'}})});
  await assert.rejects(invalid('mutate',{}),/invalid_request/);
});
test('one frame per stage; replacement, abort and detach cancel even while launch broker is pending',async()=>{
  const win=new EventTarget();win.setTimeout=setTimeout;win.clearTimeout=clearTimeout;let observers=[];
  win.MutationObserver=class{constructor(callback){this.callback=callback;this.targets=new Map();}observe(node,options){if(!observers.includes(this))observers.push(this);this.targets.set(node,options);}disconnect(){this.targets.clear();observers=observers.filter(x=>x!==this);}};
  const stage={isConnected:true,children:[],append(frame){frame.parentNode=this;this.children.push(frame);}};
  stage.ownerDocument={defaultView:win,createElement(){const frame={style:{},setAttribute(){},contentWindow:{postMessage(){}},remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(item=>item!==this);this.parentNode=null;}}};return frame;}};
  const parent={parentNode:stage.ownerDocument}, otherParent={parentNode:stage.ownerDocument};stage.parentNode=parent;
  const dispatch=(frame,type)=>win.dispatchEvent(Object.assign(new Event('message'),{origin:'https://hernordic.com',source:frame.contentWindow,data:{type,...proof,ticket,challenge}}));
  const render=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},openFrame:async()=>launch,authorizeFrame});
  const first=render(stage,{},proof);await new Promise(resolve=>setImmediate(resolve));const old=stage.children[0];dispatch(old,'room-article-preview-ready');await new Promise(resolve=>setImmediate(resolve));dispatch(old,'room-article-preview-rendered');await first;
  const rejected=new AbortController();rejected.abort();await assert.rejects(render(stage,{},proof,rejected.signal),/preview_cancelled/);await assert.rejects(render(stage,{},{...proof,version:0}),/stale_version/);assert.deepEqual(stage.children,[old]);
  assert.deepEqual([...observers[0].targets.keys()],[stage,parent,stage.ownerDocument]);assert.ok([...observers[0].targets.values()].every(options=>options.childList===true && !options.subtree));
  stage.parentNode=otherParent;observers[0].callback();assert.deepEqual([...observers[0].targets.keys()],[stage,otherParent,stage.ownerDocument]);assert.deepEqual(stage.children,[old]);
  const controller=new AbortController(),second=render(stage,{},proof,controller.signal);assert.equal(stage.children.length,0);await new Promise(resolve=>setImmediate(resolve));assert.equal(stage.children.length,1);
  const current=stage.children[0];assert.notEqual(current,old);dispatch(current,'room-article-preview-ready');await new Promise(resolve=>setImmediate(resolve));dispatch(current,'room-article-preview-rendered');await second;controller.abort();assert.equal(stage.children.length,0);
  let release;const delayed=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},openFrame:()=>new Promise(resolve=>{release=resolve;}),authorizeFrame});
  const aborter=new AbortController(),pending=delayed(stage,{},proof,aborter.signal);await new Promise(resolve=>setImmediate(resolve));aborter.abort();await assert.rejects(pending,/preview_cancelled/);release(launch);assert.equal(stage.children.length,0);
  let receivedSignal, late;
  const timed=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},timeoutMs:25,openFrame:(_,signal)=>{receivedSignal=signal;return new Promise(resolve=>{late=resolve;});},authorizeFrame});
  await assert.rejects(timed(stage,{},proof),/preview_unavailable/);assert.equal(receivedSignal.aborted,true);assert.equal(receivedSignal.reason.message,'preview_unavailable');late(launch);await new Promise(resolve=>setImmediate(resolve));assert.equal(stage.children.length,0);
  const handshake=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},timeoutMs:25,openFrame:async()=>launch,authorizeFrame});
  const waiting=handshake(stage,{},proof);await new Promise(resolve=>setImmediate(resolve));assert.equal(stage.children.length,1);dispatch(stage.children[0],'room-article-preview-ready');await assert.rejects(waiting,/preview_unavailable/);assert.equal(stage.children.length,0);
  let authorizationSignal,releaseAuthorization,sent=0;
  const pendingAuthorization=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},timeoutMs:25,openFrame:async()=>launch,
    authorizeFrame:(input,signal)=>{authorizationSignal=signal;return new Promise(resolve=>{releaseAuthorization=()=>resolve({...input,draft:{}});});}});
  const authorizing=pendingAuthorization(stage,{},proof);await new Promise(resolve=>setImmediate(resolve));const admittedFrame=stage.children[0];admittedFrame.contentWindow.postMessage=()=>{sent++;};
  dispatch(admittedFrame,'room-article-preview-ready');assert.ok(authorizationSignal);await assert.rejects(authorizing,/preview_unavailable/);assert.equal(authorizationSignal.aborted,true);
  releaseAuthorization();await new Promise(resolve=>setImmediate(resolve));assert.equal(sent,0);assert.equal(stage.children.length,0);
  let rejectLateLaunch;const notices=[];
  const lostAccess=createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{read:true},openFrame:()=>new Promise((resolve,reject)=>{rejectLateLaunch=reject;}),authorizeFrame});
  const cancelledLaunch=new AbortController(),gone=lostAccess(stage,{},proof,cancelledLaunch.signal,error=>notices.push(error));await new Promise(resolve=>setImmediate(resolve));
  cancelledLaunch.abort();await assert.rejects(gone,/preview_cancelled/);
  const actualDeny=createArticleBrokerRequest({origin:'https://cms.hernordic.com',request:async url=>{const response=new Response('not json',{status:401});Object.defineProperty(response,'url',{value:url});return response;}});
  await actualDeny('launch',{}).catch(rejectLateLaunch);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(notices.length,1);assert.equal(isArticleAccessRefusal(notices[0]),true);assert.equal(stage.children.length,0);
  const detached=delayed(stage,{},proof);await new Promise(resolve=>setImmediate(resolve));stage.isConnected=false;for(const observer of [...observers])observer.callback();await assert.rejects(detached,/preview_cancelled/);release(launch);assert.equal(stage.children.length,0);
});
test('canonical access-refusal status closes read even with malformed response; a message or foreign response is not authority',async()=>{
  const cms='https://cms.hernordic.com', expected=cms+'/api/cms/room/room-articles-mutate';
  const response=(status,url=expected)=>{const out=new Response('not json',{status});Object.defineProperty(out,'url',{value:url});return out;};
  for(const [status,label] of [[401,'sign_in_required'],[403,'forbidden']]){
    const call=createArticleBrokerRequest({origin:cms,request:async()=>response(status)});
    await assert.rejects(call('mutate',{}),error=>error.message===label && isArticleAccessRefusal(error));
  }
  const foreign=createArticleBrokerRequest({origin:cms,request:async()=>response(403,'https://foreign.invalid/')});
  await assert.rejects(foreign('mutate',{}),error=>error.message==='invalid_response' && !isArticleAccessRefusal(error));
  const plain=createArticleBrokerRequest({origin:cms,request:async()=>{throw Error('forbidden');}});
  await assert.rejects(plain('mutate',{}),error=>error.message==='forbidden' && !isArticleAccessRefusal(error));
});
