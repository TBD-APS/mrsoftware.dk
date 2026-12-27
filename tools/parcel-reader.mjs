import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {carriers,coordinate,instant,issue,kinds,readReply,unavailable,validate} from './parcel-contract.mjs';

// Server-only adapter for 17TRACK v2.4. One explicit lookup, no subscription,
// provider fan-out, automatic retry or association with a public vehicle.
const endpoint = 'https://api.17track.net/track/v2.4/getRealTimeTrackInfo';
function checkpoint(raw) {
  const at=instant(raw?.time_utc) ?? instant(raw?.time_iso);
  if (!at) return null;
  const a=raw.address, coords=a?.coordinates;
  const lat=coordinate(coords?.latitude,90), lon=coordinate(coords?.longitude,180);
  const city=typeof a?.city==='string' && /^[\p{L}\p{M} .’'-]{1,60}$/u.test(a.city) ? a.city.trim() : '';
  const country=typeof a?.country==='string' && /^[a-zA-Z]{2}$/.test(a.country.trim()) ? a.country.trim().toUpperCase() : '';
  const stage=[raw.stage,typeof raw.sub_status==='string' && raw.sub_status.split('_')[0]].find(s=>kinds.has(s)) ?? 'Scan';
  // Never send shipment addresses, phone numbers, courier text, URLs, signatures or precise GPS.
  return {at,stage,city,country,point:lat!==null && lon!==null && (lat||lon) ? [lon,lat] : null};
}

export function projectHistory(reply,number,expectedCarrier) {
  const {accepted,rejected}=reply?.data ?? {};
  if (reply?.code!==0 || !Array.isArray(accepted) || !Array.isArray(rejected)) return unavailable();
  if (accepted.length===0 && rejected.length===1 && rejected[0]?.number===number
      && rejected[0]?.error?.code===-18019903) return issue('unknown',404);
  if (accepted.length!==1 || rejected.length || accepted[0]?.number!==number) return unavailable();
  const carrier=accepted[0].carrier;
  if (expectedCarrier!==undefined && carrier!==expectedCarrier) return unavailable();
  const label=Object.values(carriers).find(c=>c.id===carrier)?.label;
  const info=accepted[0].track_info;
  if (!info || typeof info!=='object') return unavailable();
  const status=info.latest_status?.status;
  if (status==='NotFound') return issue('unknown',404);
  const providers=info.tracking?.providers ?? [];
  if (!Array.isArray(providers)) return unavailable();
  const events=new Map();
  const located=new Set();
  function add(raw) {
    const event=checkpoint(raw);
    if (!event) return;
    // The provider list can repeat latest_event without its address. Keep the
    // richer copy and preserve distinct named stops with the same timestamp.
    const key=event.at+'/'+event.stage;
    const hasPlace=Boolean(event.point || event.city || event.country);
    if (hasPlace) {
      located.add(key);
      events.delete(key);
    } else if (located.has(key)) return;
    const id=hasPlace?JSON.stringify([key,event.city,event.country]):key;
    const old=events.get(id);
    if (!old || (!old.point && event.point)) events.set(id,event);
  }
  for(const provider of providers) {
    if (!Array.isArray(provider?.events)) continue;
    for(const entry of provider.events) add(entry);
  }
  add(info.latest_event);
  const timeline=Array.from(events.values()).sort((a,b)=>a.at.localeCompare(b.at));
  if (!timeline.length && !kinds.has(status)) return issue('empty',404);
  return Response.json({version:1,source:'17TRACK',carrier:label,status:kinds.has(status)?status:'Scan',events:timeline});
}

// One budget per process. Configure a separate account with a provider-side cap,
// no existing registrations, and no webhooks. Fail closed on partial configuration.
export function createParcelReader({env,fetcher=fetch,now=Date.now}) {
  const key=env.MR_PARCEL_17TRACK_KEY, limit=Number(env.MR_PARCEL_DAILY_LIMIT);
  if (env.MR_PARCEL_ENABLED!=='true' || typeof key!=='string' || !/^[!-~]{12,256}$/.test(key)
      || !Number.isSafeInteger(limit) || limit<1 || limit>10000) return null;
  const instantMode=env.MR_PARCEL_INSTANT==='true';
  const unitCost=instantMode?10:1;
  if (limit<unitCost) return null;
  let pending=0, pauseUntil=0;
  const times=[];
  return async function lookup({method,headers,body}) {
    const item=validate({method,headers,body});
    if (item instanceof Response) return item;
    const t=now();
    while(times.length && times[0]<=t-86400000) times.shift();
    if (pending>=3 || t<pauseUntil || (times.length+1)*unitCost>limit || times.at(-5)>t-60000 || times.at(-3)>t-1000) return issue('limit',429);
    if(instantMode) item.cacheLevel=1;
    times.push(t);
    pending++;
    try {
      const result=await fetcher(endpoint, {method:'POST', redirect:'error', signal:AbortSignal.timeout(32000),
        headers:{'content-type':'application/json','17token':key},body:JSON.stringify([item])});
      if (result.status===429) {
        const retry=Number(result.headers.get('retry-after'));
        pauseUntil=Math.max(pauseUntil,now()+Math.max(60,Number.isFinite(retry)?retry:60)*1000);
        return issue('limit',429);
      }
      if (!result.ok) return unavailable();
      return projectHistory(await readReply(result),item.number,item.carrier);
    } catch {return unavailable();}
    finally {pending--;}
  };
}

// Internal ingress only. No account data, provider secrets or raw diagnostics
// are included in responses or logs. Browser requests terminate on the host.
export function createReaderServer(options) {
  const lookup=createParcelReader(options);
  if(!lookup) throw Error('Parcel reader requires explicit enablement, credential and quota');
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Type','application/json');
    if(req.url==='/health' && req.method==='GET') return res.end('{"status":"ok"}');
    if(req.url!=='/v1/parcel') {
      res.statusCode=404;
      return res.end('{}');
    }
    try {
      const chunks=[];
      let size=0;
      for await(const part of req) {
        if((size+=part.byteLength)>256) {
          res.statusCode=413;
          return res.end('{"error":"invalid"}');
        }
        chunks.push(part);
      }
      const result=await lookup({method:req.method,headers:req.headers,body:Buffer.concat(chunks)});
      res.statusCode=result.status;
      res.end(await result.text());
    } catch {
      res.statusCode=503;
      res.end('{"error":"unavailable"}');
    }
  });
}
export function readerPort(value) {
  const port=Number(value?.trim() || '8080');
  if(!Number.isInteger(port) || port<1 || port>65535) throw Error('Invalid reader port');
  return port;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  createReaderServer({env:process.env}).listen(readerPort(process.env.PORT),process.env.HOST||'127.0.0.1');
}
