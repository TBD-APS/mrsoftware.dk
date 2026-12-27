import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,test} from '@playwright/test';
import {localeHome,publicLocales} from '../../tools/azure-locales.mjs';
import {createAzurePublicOrigin} from '../../tools/azure-public-origin.mjs';
import {createReaderServer} from '../../tools/parcel-reader.mjs';
import {packageAzurePublic} from '../../tools/package-azure-public.mjs';

const readerEnv={MR_PARCEL_ENABLED:'true',MR_PARCEL_DAILY_LIMIT:'10',MR_PARCEL_17TRACK_KEY:'local-contract-fixture'};
const path='/da/products/shippy/track/', api='/tracking/v1/parcel';
const sent=[];
async function fixture(url,init){
  const [item]=JSON.parse(init.body);
  sent.push(item);
  if(item.number==='NONE0000') return Response.json({code:0,data:{accepted:[],rejected:[
    {number:item.number,error:{code:-18019903,message:'private'}}
  ]}});
  if(item.number==='FAIL0000') return new Response('private',{status:500});
  const events=[
    {time_utc:'2026-03-16T08:24:00Z',stage:'PickedUp',address:{city:'Hamburg',country:'DE'}},
    {time_utc:'2026-03-17T05:10:00Z',stage:'InTransit',address:{city:'Odense',country:'DK'}},
    {time_utc:'2026-03-17T12:15:00Z',stage:'OutForDelivery',address:{city:'København',country:'DK',
      coordinates:{latitude:'55.675',longitude:'12.568'}}}
  ];
  if(item.number==='NOPIN0000') for(const event of events) delete event.address;
  if(item.number==='MISS0000') events.push({time_utc:'2026-03-17T13:40:00Z',stage:'Delivered'});
  return Response.json({code:0,data:{accepted:[{number:item.number,carrier:item.carrier??4011,
    track_info:{latest_status:{status:events.at(-1).stage},latest_event:events.at(-1),tracking:{providers:[
      {events:events.slice(0,1)},{events:events.slice(1).reverse()}]}}}],rejected:[]}});
}
let temp,server,origin,reader,seconds=0;
test.beforeAll(async()=>{
  temp=await mkdtemp(join(tmpdir(),'parcel-site-'));
  const root=join(temp,'bundle');
  await packageAzurePublic(root,undefined,{profile:'minimum'});
  reader=createReaderServer({env:readerEnv,fetcher:fixture,now:()=>++seconds*1001});
  reader.listen(0,'127.0.0.1');
  await once(reader,'listening');
  const env={MR_PARCEL_ENABLED:'true',MR_PARCEL_READER_ORIGIN:'https://ca-mrsoftware-parcels.internal.mock.test.azurecontainerapps.io'};
  const parcelFetcher=(url,init)=>{
    if(url!==env.MR_PARCEL_READER_ORIGIN+'/v1/parcel')throw Error('wrong destination');
    return fetch('http://127.0.0.1:'+reader.address().port+'/v1/parcel',init);
  };
  server=createAzurePublicOrigin(root,{profile:'minimum',env,parcelFetcher,indexPublic:true});
  // Model the canonical HTTPS origin while driving the local Node server.
  server.prependListener('request',req=>{
    req.headers.host='mrsoftware.dk';
    if(req.headers.origin===origin)req.headers.origin='https://mrsoftware.dk';
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;
});
test.afterAll(async()=>{
  if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  if(reader)await new Promise(resolve=>{reader.close(resolve);reader.closeAllConnections();});
  if(temp)await rm(temp,{recursive:true,force:true});
});

test('one private POST, selectable scans and no stale or simulated route',async({page})=>{
  sent.length=0;
  const calls=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>calls.push(req));
  const result=await page.goto(origin+path);
  expect(result.headers()['content-security-policy']).toContain("connect-src 'self'");
  expect(result.headers()['cache-control']).toContain('no-store');
  expect(result.headers()['x-robots-tag']).toContain('noindex');
  const input=page.locator('#parcel-number'), checkbox=page.getByRole('checkbox');
  const submit=page.locator('#lookup'), history=page.locator('#history');
  await input.fill('EX123456789ZZ');
  await page.locator('#carrier').selectOption('gls');
  await page.locator('#parcel-postal').fill('2100');
  await submit.click();
  expect(sent).toHaveLength(0);
  await checkbox.check();
  const post=page.waitForResponse(r=>r.url()===origin+api);
  await submit.click();
  const response=await post;
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-store');
  expect(await response.text()).not.toMatch(/EX123456789ZZ|2100|55.675|local-contract/);
  expect(sent).toEqual([{number:'EX123456789ZZ',destination_postal_code:'2100',carrier:100005,cacheLevel:0}]);
  await expect(page.locator('#message')).toHaveText('GLS · Ude til levering');
  await expect(history.locator('button')).toHaveCount(3);
  await expect(history.locator('.mo-lines line')).toHaveCount(2);
  await expect(page.locator('#precision')).toHaveText('Omtrentligt område');
  await expect(history.locator('.mp-caption')).toHaveText('København');
  await history.getByRole('button',{name:/Odense/}).click();
  await expect(history.locator('.mp-caption')).toHaveText('Odense');
  await expect(page.locator('#precision')).toHaveText('Bymidte');
  await expect(history.locator('.mp-later')).toHaveCount(1);
  expect(sent).toHaveLength(1);
  await expect(checkbox).not.toBeChecked();
  expect(await page.evaluate(()=>[localStorage.length,sessionStorage.length,document.cookie])).toEqual([0,0,'']);
  await input.fill('MISS0000');
  await expect(history).toBeHidden();
  await checkbox.check();
  await submit.click();
  await expect(page.locator('#message')).toHaveText('GLS · Leveret');
  await expect(history.locator('.mp-selected')).toBeHidden();
  await expect(page.locator('#precision')).toContainText('Ingen kortposition');
  await input.fill('NOPIN0000');
  await checkbox.check();
  await submit.click();
  await expect(history.locator('button')).toHaveCount(3);
  await expect(history.locator('svg')).toBeHidden();
  await expect(page.locator('#precision')).toContainText('Ingen kortposition');
  for(const [code,notice] of [['NONE0000','Ingen pakke fundet'],['FAIL0000','midlertidigt'],['MR-10482','Kontrollér']]){
    await input.fill(code);
    await checkbox.check();
    await submit.click();
    await expect(page.locator('#message')).toContainText(notice);
    await expect(history).toBeHidden();
    await expect(history.locator('button')).toHaveCount(0);
  }
  await page.locator('#clear').click();
  await expect(input).toHaveValue('');
  await expect(checkbox).not.toBeChecked();
  await expect(page.locator('#parcel-postal')).toHaveValue('');
  expect(sent).toHaveLength(5);
  expect(calls.every(r=>new URL(r.url()).origin===origin && !/[?]|EX123456789ZZ|2100/.test(r.url()))).toBe(true);
  for(const req of calls.filter(r=>r.method()!=='GET')){
    expect(req.url()).toBe(origin+api);
    expect(req.headers().referer??'').toBe('');
  }
  expect(errors).toEqual([]);
});
test('all Shippy pages link to an isolated localised form only when enabled',async({page,request})=>{
  await page.setViewportSize({width:320,height:760});
  for(const locale of publicLocales){
    const base=origin+localeHome(locale);
    const shippy=base+'products/shippy/';
    const response=await request.get(shippy);
    expect(await response.text()).toContain('href="'+localeHome(locale)+'products/shippy/track/"');
    expect(await (await request.get(base+'privacy-policy/')).text()).toContain('17TRACK');
    await page.goto(shippy+'track/');
    await expect(page.locator('html')).toHaveAttribute('lang',locale);
    await expect(page.locator('#lookup')).toBeEnabled();
    await expect(page.locator('script')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  expect((await request.get(origin+path+'?number=EX123456789ZZ')).status()).toBe(404);
  expect((await request.get(origin+api)).status()).toBe(405);
  expect((await request.post(origin+api,{data:{}})).status()).toBe(403);
});

test('without scripts the form explains how to enable tracking and has no named fields',async({browser})=>{
  const page=await browser.newPage({javaScriptEnabled:false});
  try {
    await page.goto(origin+path);
    await expect(page.getByText('Slå JavaScript til for at slå pakken op.')).toBeVisible();
    await expect(page.locator('#lookup')).toBeDisabled();
    await expect(page.locator('#find [name]')).toHaveCount(0);
  } finally {await page.close();}
});
