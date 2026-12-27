import {carriers,coordinate,instant,issue,kinds,readReply,unavailable,validate} from './parcel-contract.mjs';

const internal=/^https:\/\/ca-mrsoftware-parcels\.internal\.[a-z0-9-]+\.[a-z0-9-]+\.azurecontainerapps\.io$/;
const messages={400:'invalid',429:'limit'};
const stage=value=>kinds.has(value) || value==='Scan';

// Rebuild a small public response at the site boundary. Never relay arbitrary
// reader fields, provider headers, redirect targets or upstream error bodies.
function history(data,item){
  if(data?.version!==1 || data.source!=='17TRACK' || !stage(data.status) || !Array.isArray(data.events)) return unavailable();
  const carrier=Object.values(carriers).find(c=>c.label===data.carrier);
  if(item.carrier && item.carrier!==carrier?.id) return unavailable();
  const events=[];
  for(const event of data.events){
    const {at,city,country,point=null}=event;
    if(!stage(event.stage) || instant(at)!==at || !at || at<events.at(-1)?.at
        || typeof country!=='string' || (country && !/^[A-Z]{2}$/.test(country))
        || typeof city!=='string' || !/^[\p{L}\p{M} .’'-]{0,60}$/u.test(city)) return unavailable();
    if(point!==null && (!Array.isArray(point) || point.length!==2 || !point.every(Number.isFinite)
        || coordinate(point[0],180)!==point[0] || coordinate(point[1],90)!==point[1])) return unavailable();
    events.push({at,stage:event.stage,city,country,point});
  }
  return Response.json({version:1,source:'17TRACK',carrier:carrier?.label,status:data.status,events});
}
export function createParcelProxy({env,fetcher=fetch}){
  const origin=env.MR_PARCEL_READER_ORIGIN;
  if(env.MR_PARCEL_ENABLED!=='true' || typeof origin!=='string' || !internal.test(origin))return null;
  return async request=>{
    const item=validate(request);
    if(item instanceof Response)return item;
    try {
      const result=await fetcher(origin+'/v1/parcel',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(33500),
        headers:{'content-type':'application/json','x-mr-parcel':'1',origin:request.headers.origin},
        body:request.body
      });
      if(Object.hasOwn(messages,result.status))return issue(messages[result.status],result.status);
      if(![200,404].includes(result.status))return unavailable();
      const data=await readReply(result);
      if(result.status===404)return ['unknown','empty'].includes(data?.error)?issue(data.error,404):unavailable();
      return history(data,item);
    } catch {return unavailable();}
  };
}
