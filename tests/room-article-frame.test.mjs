import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArticleFrameRenderer, readArticlePreviewLaunch, createArticleBrokerRequest} from '../cms/room-browser/room-article-frame.js';
const binding={site:'the-room',installationId:'11111111-1111-4111-8111-111111111111'};
const proof={id:'article',editToken:'22222222-2222-4222-8222-222222222222',version:7};
const url='https://hernordic.com/_private/cms-article-preview/'+'a'.repeat(64);
const launch={binding,...proof,url};
test('only exact private frame launch ticket and reviewed revision are accepted',()=>{
  assert.equal(readArticlePreviewLaunch(launch,binding,proof),url);
  for(const candidate of [ {...launch,url:'https://henordic.com'+new URL(url).pathname}, {...launch,url:'https://hernordic.com/articles/article/'},
    {...launch,url:url+'?token=x'}, {...launch,url:url+'#fragment'}, {...launch,url:url.replace('https://','https://user@')},
    {...launch,version:6}, {...launch,editToken:'33333333-3333-4333-8333-333333333333'}, {...launch,binding:{...binding,site:'he-nordic'}},
    {...launch,body:'forged'}, {...launch,url:'http://hernordic.com'+new URL(url).pathname}]) assert.equal(readArticlePreviewLaunch(candidate,binding,proof),null);
  assert.throws(()=>createArticleFrameRenderer({binding,verifiedBinding:binding,scope:{edit:true},openFrame(){}}));
  assert.throws(()=>createArticleFrameRenderer({binding,verifiedBinding:{...binding,installationId:proof.editToken},scope:{read:true},openFrame(){}}));
});

test('private article transport admits only canonical same-origin response and preserves verified broker rejection',async()=>{
  const cms='https://cms.hernordic.com', expected=cms+'/api/cms/room/room-articles-preview';
  const create=(url,redirected=false,status=200,body={binding,...proof,draft:{}})=>({url,redirected,status,ok:status===200,headers:new Headers({'Content-Type':'application/json'}),json:async()=>body});
  assert.throws(()=>createArticleBrokerRequest({origin:'https://henordic.com',request(){}}));
  const call=createArticleBrokerRequest({origin:cms,request:async(url,init)=>{assert.equal(url,expected);assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');assert.equal(init.headers['X-Requested-With'],'MRSoftware');return create(url);}});
  assert.deepEqual(await call('preview',{binding,...proof}),{binding,...proof,draft:{}});
  await assert.rejects(call('publish',{}),/invalid_request/);
  for(const candidate of [create('https://foreign.test/'),create(expected,true),create(expected+'/')]){
    const denied=createArticleBrokerRequest({origin:cms,request:async()=>candidate});await assert.rejects(denied('preview',{}),/invalid_response/);
  }
  const invalid=createArticleBrokerRequest({origin:cms,request:async(url)=>create(url,false,400,{error:{code:'invalid_request'}})});
  await assert.rejects(invalid('mutate',{}),/invalid_request/);
});