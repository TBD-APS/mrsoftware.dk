import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { acceptsArticleScope, articleAddress, articleMutation, articleSite, blankArticle, blankBlock } from '../cms/room-browser/room-articles.js';
import { theRoom } from '../cms/room-shops.mjs';
const token = '10000000-0000-4000-8000-000000000001';
const requestKey = '10000000-0000-4000-8000-000000000002';

test('article source admits only exact reviewed HER installation and server read scope', () => {
  assert.deepEqual(articleSite, {site:theRoom.page.site});
  const verified={...articleSite,installationId:theRoom.installation};
  assert.equal(acceptsArticleScope(verified,{read:true},verified),true);
  assert.equal(acceptsArticleScope({...verified,site:'he-nordic'},{read:true,edit:true},verified),false);
  assert.equal(acceptsArticleScope({...verified,installationId:token},{read:true},verified),false);
  assert.equal(acceptsArticleScope(verified,{edit:true,publish:true},verified),false);
  assert.equal(acceptsArticleScope(verified,{read:true}),false);
  assert.equal(articleAddress('valid-slug','da'),'/articles/valid-slug/');
  assert.equal(articleAddress('valid-slug','en'),'/en/articles/valid-slug/');
  assert.equal(articleAddress('../private','en'),null);
  assert.equal(articleAddress('valid-slug','nb'),null);
});

test('mutations retain exact full typed document and require idempotency key and saved token', () => {
  const body={...blankArticle('en'),slug:'new-article',title:'Title',intro:'Intro',body:[{...blankBlock('model'),assetId:'a'.repeat(64)+'.glb',alt:'3D model'}],relatedContentIds:['related'],seoTitle:'SEO'};
  const edit=articleMutation('edit','article',token,body,requestKey);
  assert.deepEqual(edit.input,body);
  body.body[0].alt='Later edit'; assert.equal(edit.input.body[0].alt,'3D model');
  assert.throws(()=>articleMutation('edit','article',null,body,requestKey));
  assert.throws(()=>articleMutation('create','article',token,body,requestKey));
  assert.throws(()=>articleMutation('publish','article',token,body,requestKey));
  assert.throws(()=>articleMutation('publish','article',token,null,'invalid'));
  assert.throws(()=>articleMutation('edit','article',token,{...body,body:[{type:'unknown'}]},requestKey));
  assert.deepEqual(articleMutation('review','article',token,null,requestKey),{key:requestKey,action:'review',id:'article',expectedToken:token});
});

test('article module stays unmounted and excluded from production CMS bundle', async () => {
  for(const path of ['../cms/room-browser/index.html','../cms/room-browser/room-editor.js','../tools/package-azure-platform-cms-room.mjs']) {
    const source=await readFile(new URL(path,import.meta.url),'utf8'); assert.doesNotMatch(source,/room-articles\.js|mountRoomArticles|room-article-frame\.js|room-article-preview-tickets\.mjs|room-article-ticket-remote\.mjs/);
  }
  const source=await readFile(new URL('../cms/room-browser/room-articles.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\bfetch\s*\(|localStorage|sessionStorage|innerHTML\s*=/);
});
