// 17TRACK's carrier directory. Keep numeric IDs out of browser input.
export const carriers=Object.freeze({
  postnord:{id:4011,label:'PostNord Danmark'}, gls:{id:100005,label:'GLS'},
  dao:{id:100148,label:'dao'}, bring:{id:100423,label:'Bring'}
});
export const kinds = new Set(['InfoReceived','PickedUp','InTransit','AvailableForPickup','OutForDelivery',
  'DeliveryFailure','Delivered','Exception','Expired']);
export const issue = (error,status) => Response.json({error},{status});
export const unavailable = () => issue('unavailable',503);
export const coordinate = (n,limit) => {
  if (typeof n === 'string' && /^-?\d{1,3}(?:\.\d+)?$/.test(n)) n=Number(n);
  return Number.isFinite(n) && Math.abs(n)<=limit ? Math.round(n*10)/10 : null;
};
export function instant(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(raw)) return null;
  const n=Date.parse(raw);
  return Number.isFinite(n) ? new Date(n).toISOString() : null;
}
export async function readReply(response) {
  if (!response.body) return null;
  const chunks=[];
  let size=0;
  for await (const part of response.body) {
    if ((size+=part.byteLength)>1024*1024) throw Error('Oversize response');
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function parse(body) {
  if (!Buffer.isBuffer(body) || body.byteLength>256) return;
  let fields;
  try { fields=JSON.parse(body.toString('utf8')); } catch { return; }
  if (typeof fields?.number!=='string' || fields.authorized!==true
      || Object.keys(fields).some(k=>!['number','postalCode','authorized','carrier'].includes(k))) return;
  const choice=fields.carrier===undefined?'auto':fields.carrier;
  if(typeof choice!=='string' || (choice!=='auto' && !Object.hasOwn(carriers,choice))) return;
  const number=fields.number.trim().replaceAll(' ','');
  const postalCode=typeof fields.postalCode==='string'?fields.postalCode.trim():'';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{5,39}$/.test(number) || !/\d/.test(number) || /^MR-10482$/i.test(number)
      || (fields.postalCode!==undefined && typeof fields.postalCode!=='string')
      || (postalCode && !/^[a-zA-Z0-9][a-zA-Z0-9 -]{1,11}$/.test(postalCode))) return;
  return {number,...(choice==='auto'?{}:{carrier:carriers[choice].id}),...(postalCode?{destination_postal_code:postalCode}:{}),cacheLevel:0};
}

export function validate({method,headers,body}) {
  if(method!=='POST') return issue('method',405);
  if(headers.origin!=='https://mrsoftware.dk' || headers['x-mr-parcel']!=='1'
     || (headers['sec-fetch-site'] && headers['sec-fetch-site']!=='same-origin')) return issue('origin',403);
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(headers['content-type']??'')) return issue('format',415);
  const item=parse(body);
  if(!item) return issue('invalid',400);
  return item;
}
