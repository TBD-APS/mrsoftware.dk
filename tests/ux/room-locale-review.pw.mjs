import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const files = new Map([
  ['/cms/', ['index.html', 'text/html']],
  ...['section-templates.js','room-editor.js','room-contract.js','room-rich-text.js','room-modules.js','room-visual.js','room-product.js','site-preview.js','shop-frame.js','open-backoffice.js'].map(file=>['/cms/assets/_astro/'+file,[file,'text/javascript']]),
  ['/cms/assets/_astro/room-editor.css',['room-editor.css','text/css']],
]);
const ids=['cms_2b3zvb6f','cms_a6d8pmjn'];
const catalogueVersion='dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63';
const context={catalogueVersion,organizationId:'1f6cd8b0-dff1-4f38-94b0-073cc61c93eb',applicationId:'shoppy',installationId:'0cf85498-bd8b-5a2e-8d7a-41f971d13909'};
const revision='44444444-4444-4444-8444-444444444401',first='44444444-4444-4444-8444-444444444402',second='44444444-4444-4444-8444-444444444403';
const texts={da:['Dansk rubrik','Dansk indledning'],en:['English heading','English lead']};
const fields=ids.map((id,i)=>({id,label:i===0?'Overskrift':'Indledning',kind:'plain',maxLength:1200,
  defaults:{da:{text:texts.da[i]},en:{text:texts.en[i]}}}));
const content={schemaVersion:'v2',catalogueVersion,...Object.fromEntries(['da','en'].map(lang=>[lang,{fields:Object.fromEntries(ids.map((id,i)=>[id,{kind:'plain',text:texts[lang][i]}]))}]))};
async function editor(page,handle){
  const server=createServer(async(req,res)=>{
    const file=files.get(req.url);if(!file)return res.writeHead(404).end();
    res.writeHead(200,{'content-type':file[1],'content-security-policy':"default-src 'self'; form-action 'none'"});
    res.end(await readFile(new URL('../../cms/room-browser/'+file[0],import.meta.url)));
  }).listen(0,'127.0.0.1');await once(server,'listening');
  await page.route('**/api/cms/room/*',async route=>{
    const op=new URL(route.request().url()).pathname.split('/').at(-1);
    if(op==='open')return route.fulfill({json:{context,canEdit:true,canPublish:true,canReviewLocales:true,record:{catalogueVersion,fields,version:revision,draft:{info:{id:revision},content}}}});
    if(op==='room-modules-read')return route.fulfill({json:{version:null,draft:null,publishedRevision:null,canRollback:false}});
    if(op==='room-media-list')return route.fulfill({json:{assets:[]}});
    return handle(op,route,route.request().postDataJSON());
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/cms/');return server;
}
const close=async server=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));};

test('native Room editor keeps modules and publication while private candidate review survives retry, correction and reload',async({page})=>{
  const raw=['Svensk rubrik','Svensk inledning'];let edits=[...raw],saved=null,lost=false,stale=false;const recordKeys=[];const calls=[];
  let started, releaseFirst;const firstStarted=new Promise(resolve=>{started=resolve;});const firstReply=new Promise(resolve=>{releaseFirst=resolve;});
  const provenance={sourceVersion:revision,sourceRevision:revision,catalogueVersion,policyVersion:'a'.repeat(64),locale:'sv',translator:'argos',
    providerJobId:revision,providerRequestSha256:'b'.repeat(64),providerResultSha256:'c'.repeat(64),rawProposalSha256:'d'.repeat(64)};
  const server=await editor(page,async(op,route,body)=>{
    calls.push(op);expect(body.context).toEqual(context);expect(body.locale).toBe('sv');
    if(op==='locale-review-read')return route.fulfill({json:{version:saved,draft:saved?{id:saved,content:{...provenance,fields:ids.map((fieldId,i)=>({fieldId,sourceSha256:'e'.repeat(64),raw:raw[i],edited:edits[i]}))}}:null,stale,reviewOnly:true,reviewRequired:true}});
    if(op==='locale-review-record'){
      expect(body).toMatchObject({expectedVersion:revision,revision,expectedReviewVersion:null});
      expect(Object.keys(body).sort()).toEqual(['context','expectedReviewVersion','expectedVersion','key','locale','revision']);
      recordKeys.push(body.key);saved=first;
      if(!lost){lost=true;started();await firstReply;return route.abort();}
      return route.fulfill({json:{version:first,revision:first,sourceRevision:revision}});
    }
    expect(op).toBe('locale-review-edit');expect(body).toMatchObject({expectedReviewVersion:first,reviewRevision:first,edited:{[ids[0]]:'Korrigerad rubrik',[ids[1]]:raw[1]}});
    expect(Object.keys(body).sort()).toEqual(['context','edited','expectedReviewVersion','key','locale','reviewRevision']);
    edits=ids.map(id=>body.edited[id]);saved=second;return route.fulfill({json:{version:second,revision:second,sourceRevision:revision}});
  });
  try{
    const panel=page.locator('#room-locale-review');
    await expect(panel).toBeVisible();await expect(page.locator('#room-modules')).toBeVisible();
    await expect(page.getByRole('button',{name:'Udgiv',exact:true})).toBeVisible();
    await panel.locator('summary').click();
    await expect(panel.getByLabel('Nyt sprog').locator('option')).toHaveCount(5);
    const propose=panel.getByRole('button',{name:'Foreslå og gem privat'});
    await expect(propose).toBeEnabled();await propose.click();await firstStarted;
    // Closing and reopening the card must not replace an in-flight write or its retry key.
    await panel.locator('summary').click();await panel.locator('summary').click();
    await expect(panel.getByRole('button',{name:'Arbejder…'})).toBeDisabled();
    releaseFirst();await expect(propose).toBeEnabled();await propose.click();
    await expect(panel.getByText('Maskinforslaget er gemt privat.',{exact:false})).toBeVisible();
    expect(recordKeys).toHaveLength(2);expect(new Set(recordKeys).size).toBe(1);
    await panel.getByLabel('Overskrift · Privat rettelse').fill('Korrigerad rubrik');
    await expect(panel.getByRole('region',{name:'Privat preview af de to tekster'}).getByRole('heading')).toHaveText('Korrigerad rubrik');
    await panel.getByRole('button',{name:'Gem privat rettelse'}).click();
    await expect(panel.getByText('Privat rettelse gemt. Intet er udgivet.')).toBeVisible();
    await page.reload();await panel.locator('summary').click();
    await expect(panel.getByLabel('Overskrift · Privat rettelse')).toHaveValue('Korrigerad rubrik');
    await expect(panel.getByText('Oprindeligt maskinforslag: Svensk rubrik')).toBeVisible();
    await expect(panel.getByRole('button',{name:/Udgiv/})).toHaveCount(0);
    await expect(page.locator('#cms-fields textarea[data-locale]')).toHaveCount(4);
    await page.locator('#cms-fields textarea[data-locale=da]').first().fill('Ændret dansk kladde');
    await expect(panel.getByText('Gem dansk og engelsk først.')).toBeVisible();
    await expect(panel.getByRole('button',{name:'Foreslå oversættelse'})).toBeDisabled();
    stale=true;await page.reload();await panel.locator('summary').click();
    await expect(panel.getByText('Kildeteksten er ændret.',{exact:false})).toBeVisible();
    await expect(panel.getByRole('button',{name:'Gem privat rettelse'})).toBeDisabled();
    expect(calls.every(op=>['locale-review-read','locale-review-record','locale-review-edit'].includes(op))).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{releaseFirst();await close(server);}
});

test('native Room editor falls back to escaped read-only proposal when durable review is disabled',async({page})=>{
  const operations=[];
  const server=await editor(page,(op,route,body)=>{
    operations.push(op);
    if(op==='locale-review-read')return route.fulfill({status:404,json:{error:{code:'unknown_operation'}}});
    expect(op).toBe('locale-proposal');expect(body).toEqual({context,locale:'sv',expectedVersion:revision,revision});
    return route.fulfill({json:{reviewOnly:true,reviewRequired:true,document:'page-room-home',catalogueVersion,expectedVersion:revision,sourceRevision:revision,
      sourceLocale:'en',locale:'sv',provider:'argos',providerJobId:revision,requestSha256:'a'.repeat(64),resultSha256:'b'.repeat(64),
      fields:ids.map((fieldId,i)=>({fieldId,sourceDa:texts.da[i],sourceEn:texts.en[i],sourceSha256:'c'.repeat(64),proposal:i===0?'<img src=x onerror=alert(1)>':'Svensk inledning'}))}});
  });
  try{
    const panel=page.locator('#room-locale-review');await panel.locator('summary').click();
    await expect(panel.getByText('Privat gemning er ikke aktiv endnu.',{exact:false})).toBeVisible();
    await panel.getByRole('button',{name:'Foreslå oversættelse'}).click();
    const preview=panel.getByRole('region',{name:'Privat preview af de to tekster'});
    await expect(preview.getByRole('heading')).toHaveText('<img src=x onerror=alert(1)>');
    await expect(preview.locator('img')).toHaveCount(0);
    await panel.getByLabel('Overskrift · Privat rettelse').fill('Svensk rubrik');
    await expect(preview.getByRole('heading')).toHaveText('Svensk rubrik');
    await expect(panel.getByText('Oprindeligt maskinforslag: <img src=x onerror=alert(1)>',{exact:true})).toBeVisible();
    await expect(panel.getByRole('button',{name:'Gem privat rettelse'})).toHaveCount(0);
    expect(operations).toEqual(['locale-review-read','locale-proposal']);
  }finally{await close(server);}
});


test('native Room editor reopens escaped raw evidence without allowing invalid corrections to save',async({page})=>{
  const raw='<img src=x onerror=alert(1)>';const calls=[];
  const provenance={sourceVersion:revision,sourceRevision:revision,catalogueVersion,policyVersion:'a'.repeat(64),locale:'sv',translator:'argos',
    providerJobId:revision,providerRequestSha256:'b'.repeat(64),providerResultSha256:'c'.repeat(64),rawProposalSha256:'d'.repeat(64)};
  const server=await editor(page,(op,route,body)=>{
    calls.push(op);expect(op).toBe('locale-review-read');expect(body.locale).toBe('sv');
    return route.fulfill({json:{version:first,draft:{id:first,content:{...provenance,fields:ids.map((fieldId,i)=>({fieldId,sourceSha256:'e'.repeat(64),raw:i===0?raw:'Svensk inledning',edited:i===0?'Korrigerad rubrik':'Svensk inledning'}))}},stale:false,reviewOnly:true,reviewRequired:true}});
  });
  try{
    const panel=page.locator('#room-locale-review');await panel.locator('summary').click();
    await expect(panel.getByText('Oprindeligt maskinforslag: '+raw,{exact:true})).toBeVisible();
    await expect(panel.locator('img')).toHaveCount(0);
    const correction=panel.getByLabel('Overskrift · Privat rettelse');
    await expect(correction).toHaveValue('Korrigerad rubrik');
    const save=panel.getByRole('button',{name:'Gem privat rettelse'});
    await expect(save).toBeEnabled();await correction.fill(raw);
    await expect(save).toBeDisabled();
    await expect(panel.getByRole('region',{name:'Privat preview af de to tekster'}).getByRole('heading')).toHaveText(raw);
    await expect(panel.locator('img')).toHaveCount(0);
    expect(calls).toEqual(['locale-review-read']);
  }finally{await close(server);}
});
