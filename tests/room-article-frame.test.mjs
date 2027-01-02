import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArticleFrameRenderer, readArticlePreviewLaunch} from '../cms/room-browser/room-article-frame.js';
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
