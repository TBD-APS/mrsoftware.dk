import test from 'node:test';
import assert from 'node:assert/strict';
import {createParcelReader,projectHistory} from '../tools/parcel-reader.mjs';

const env={MR_PARCEL_ENABLED:'true',MR_PARCEL_DAILY_LIMIT:'9',MR_PARCEL_17TRACK_KEY:'local-contract-fixture'};
const number='EX123456789ZZ';
const headers={origin:'https://mrsoftware.dk','x-mr-parcel':'1','content-type':'application/json'};
const request=(fields={})=>({headers,method:'POST',body:Buffer.from(JSON.stringify({number,authorized:true,...fields}))});
const at='2026-03-16T08:24:00Z';
const first={time_utc:at, stage:'PickedUp',address:{city:'Hamburg',country:'DE',street:'PRIVATE',postal_code:'PRIVATE',
  coordinates:{latitude:'53.5510846',longitude:'9.9936819'}},description:'PRIVATE'};
const last={time_utc:'2026-03-17T17:10:00Z', sub_status:'Delivered_Other',location:'PRIVATE'};
const reply=()=>({code:0,data:{accepted:[{number,carrier:123,track_info:{latest_status:{status:'Delivered'},
  latest_event:last,shipping_info:{recipient_address:{street:'PRIVATE',coordinates:{longitude:12,latitude:42}}},
  tracking:{providers:[{events:[last,first]},{events:[first]}]}}}],rejected:[]}});
test('opt-in, budget and dedicated key are all required',()=>{
  for (const key of Object.keys(env)) assert.equal(createParcelReader({env:{...env,[key]:''}}),null);
});
test('a single standard query returns only coarsened, chronological carrier events', async()=>{
  let calls=0;
  const read=createParcelReader({env,fetcher:async(url,init)=>{
    ++calls;
    assert.equal(url,'https://api.17track.net/track/v2.4/getRealTimeTrackInfo');
    assert.equal(init.redirect,'error');
    assert.equal(init.method,'POST');
    assert.equal(init.headers['17token'],env.MR_PARCEL_17TRACK_KEY);
    assert.deepEqual(JSON.parse(init.body),[{number,destination_postal_code:'8000',cacheLevel:0}]);
    return Response.json(reply());
  }});
  const response=await read(request({postalCode:'8000'}));
  const result=await response.json();
  assert.equal(calls,1);
  assert.deepEqual(result,{version:1,source:'17TRACK',status:'Delivered',events:[
    {stage:'PickedUp',at:'2026-03-16T08:24:00.000Z',city:'Hamburg',country:'DE',point:[10,53.6]},
    {stage:'Delivered',at:'2026-03-17T17:10:00.000Z',city:'',country:'',point:null}
  ]});
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|EX123|8000|53.551/);
});
test('invalid submissions, demo IDs and cross-site calls never spend quota',async()=>{
  let calls=0;
  const read=createParcelReader({env,fetcher:()=>{calls++}});
  for(const payload of [{number:'MR-10482'},{number:'bad'},{number:'../../11234'},{number:'x'.repeat(257)},
      {cacheLevel:1},{number:['EX100000']},{authorized:false},{postalCode:[]},{postalCode:'@'}]) {
    assert.equal((await read(request(payload))).status,400);
  }
  assert.equal((await read({...request(),method:'GET'})).status,405);
  for(const override of [{origin:'https://unrelated.invalid'}, {'x-mr-parcel':undefined},{'sec-fetch-site':'cross-site'}])
    assert.equal((await read({...request(),headers:{...headers,...override}})).status,403);
  assert.equal(calls,0);
});
test('wrong or ambiguous shipment, malformed events and unsupported carriers never yield a fabricated location',async()=>{
  assert.equal(projectHistory(reply(),'OTHER999').status,503);
  const two=reply();two.data.accepted.push(two.data.accepted[0]);
  assert.equal(projectHistory(two,number).status,503);
  const unknown=projectHistory({code:0,data:{accepted:[],rejected:[{number,error:{code:-18019903,message:'PRIVATE'}}]}},number);
  assert.deepEqual(await unknown.json(),{error:'unknown'});
  const data=reply(),info=data.data.accepted[0].track_info;
  info.tracking.providers=[{events:[{time_iso:'not a date'}, {...first,address:{city:'<script>',coordinates:{latitude:'',longitude:'2'}}}]}];
  const result=await projectHistory(data,number).json();
  assert.ok(result.events.every(e=>e.point===null && !e.city));
});
test('one hard provider timeout or 429 never triggers retries or error body disclosure',async()=>{
  let n=0,t=0;
  const read=createParcelReader({env:{...env,MR_PARCEL_DAILY_LIMIT:'2'},now:()=>t,fetcher:async()=>{
    n++;
    if (n===1) return new Response('PRIVATE',{status:429,headers:{'retry-after':'120'}});
    throw Error('PRIVATE');
  }});
  assert.equal((await read(request())).status,429);
  t=90000;
  assert.equal((await read(request())).status,429);
  assert.equal(n,1);
  t=125000;
  assert.deepEqual(await (await read(request())).json(),{error:'unavailable'});
  assert.equal((await read(request())).status,429);
  assert.equal(n,2);
});
test('manual choices select one specific carrier and require a matching reply',async()=>{
  for (const [carrier,id] of Object.entries({postnord:4011,gls:100005,dao:100148,bring:100423})){
    let sent;
    const read=createParcelReader({env,fetcher:async(url,init)=>{
      sent=JSON.parse(init.body);
      const data=reply();
      data.data.accepted[0].carrier=id;
      return Response.json(data);
    }});
    const result=await read(request({carrier}));
    assert.equal(result.status,200);
    assert.deepEqual(sent,[{number,carrier:id,cacheLevel:0}]);
    assert.ok((await result.json()).carrier);
    assert.equal(projectHistory(reply(),number,id).status,503);
  }
  const read=createParcelReader({env,fetcher:()=>{throw Error('no carrier')}});
  for (const carrier of [1,{},'constructor','toString','random',null]) assert.equal((await read(request({carrier}))).status,400);
});
test('only the operator can select instant tracking, and one request consumes ten quota units',async()=>{
  let actual;
  const service=createParcelReader({env:{...env,MR_PARCEL_INSTANT:'true',MR_PARCEL_DAILY_LIMIT:'10'},
    fetcher:async(url,init)=>{actual=JSON.parse(init.body);return Response.json(reply());}});
  assert.equal((await service(request())).status,200);
  assert.equal(actual[0].cacheLevel,1);
  assert.equal((await service(request())).status,429);
});
test('the public site only contacts a fixed internal reader and never relays unexpected fields',async()=>{
  const {createParcelProxy}=await import('../tools/parcel-proxy.mjs');
  for(const origin of ['https://other.invalid','https://ca-mrsoftware-parcels.internal.demo.test.azurecontainerapps.io/path','http://localhost:3000','']){
    assert.equal(createParcelProxy({env:{...env,MR_PARCEL_READER_ORIGIN:origin}}),null);
  }
  let call;
  const data=await projectHistory(reply(),number).json();
  data.internal='PRIVATE';
  data.events[0].street='PRIVATE';
  const proxy=createParcelProxy({env:{MR_PARCEL_ENABLED:'true',MR_PARCEL_READER_ORIGIN:'https://ca-mrsoftware-parcels.internal.mock.test.azurecontainerapps.io'},
    fetcher:async(url,init)=>{call=init;return Response.json(data,{headers:{'Set-Cookie':'private'}});}});
  const response=await proxy({...request(),headers:{...headers,cookie:'PRIVATE',authorization:'PRIVATE'}});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('set-cookie'),null);
  assert.doesNotMatch(await response.text(),/PRIVATE/);
  assert.deepEqual(call.headers,headers);
  delete data.events[0].point;
  assert.equal((await (await proxy(request())).json()).events[0].point,null);
  data.events[0].point=[11.123456,55];
  assert.equal((await proxy(request())).status,503);
});
test('latest_event can complete an address-less scan without duplicating a stop',async()=>{
  const data=reply(),info=data.data.accepted[0].track_info;
  info.latest_event={...last,address:{city:'Taulov',country:'dk'}};
  const result=await projectHistory(data,number).json();
  assert.equal(result.events.length,2);
  assert.equal(result.events.at(-1).city,'Taulov');
  assert.equal(result.events.at(-1).country,'DK');
});
test('empty port uses the deployment default and zero cannot bind a random port',async()=>{
  const {readerPort}=await import('../tools/parcel-reader.mjs');
  for(const port of [undefined,'',' '])assert.equal(readerPort(port),8080);
  assert.equal(readerPort('8081'),8081);
  for(const port of ['0','65536','abc'])assert.throws(()=>readerPort(port));
});
test('UTF-8 JSON works and missing provider bodies fail without disclosure',async()=>{
  const reader=createParcelReader({env,fetcher:async()=>new Response(null,{status:204})});
  for(const mime of ['application/json; charset=utf-8','application/json;Charset="UTF-8"']){
    const result=await reader({...request(),headers:{...headers,'content-type':mime}});
    assert.deepEqual(await result.json(),{error:'unavailable'});
  }
  assert.equal((await reader({...request(),headers:{...headers,'content-type':'application/json; charset=utf-16'}})).status,415);
});
