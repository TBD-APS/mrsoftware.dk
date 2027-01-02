import {theRoom} from './room-shops.mjs';
import {articleOutput, articleRole, reviewedArticleShop} from './room-article-gateway.mjs';
import {articleLaunchInput, ArticleTicketError} from './room-article-preview-tickets.mjs';
import {readArticlePreviewLaunch} from './room-browser/room-article-frame.js';
import {readJson} from '../commercial/server/validation.mjs';

// Source-only server transport for the unmounted Platformy ticket dispatcher. No default fetch,
// Cosmos credential, route activation, environment switch or production constructor is supplied.
const origin=theRoom.cmsOrigin;
const backendPattern=/^https:\/\/ca-the-room-cms-prod\.internal\.[a-z][a-z0-9-]+\.swedencentral\.azurecontainerapps\.io$/;
const statuses=new Map([['sign_in_required',401],['forbidden',403],['invalid_request',400],['invalid_content',400],['stale_version',409],['preview_unavailable',503],['authy_unavailable',503],['store_unavailable',503]]);
const exact=(value,names)=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===names.length && names.every(name=>Object.hasOwn(value,name));
const canonical=value=>value===null || typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const unavailable=()=>new ArticleTicketError('preview_unavailable',503);
const forbidden=()=>new ArticleTicketError('forbidden',403);
const callerCancelled=()=>new DOMException('Request cancelled','AbortError');
const stale=()=>new ArticleTicketError('stale_version',409);
async function bounded(signal,work){
  if(signal.aborted)throw signal.reason;
  let abort;
  try{return await Promise.race([Promise.resolve().then(()=>{if(signal.aborted)throw signal.reason;return work();}),new Promise((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});})]);}
  finally{signal.removeEventListener('abort',abort);}
}
export function createRoomArticleTicketRemote({backendOrigin,fetcher,timeoutMs=6000}={}){
  if(typeof backendOrigin!=='string' || !backendPattern.test(backendOrigin) || new URL(backendOrigin).origin!==backendOrigin || typeof fetcher!=='function' || !Number.isInteger(timeoutMs) || timeoutMs<1 || timeoutMs>10000)throw forbidden();
  async function send(operation,context,input,projected){
    const {shop,config,identity,token,scope,signal}=context??{};
    if(!reviewedArticleShop(shop,config) || !articleRole(identity,theRoom.organization) || scope?.read!==true || typeof token!=='string' || !token || token.length>16384 || !Number.isSafeInteger(identity.exp) || identity.exp*1000<=Date.now() || !(signal instanceof AbortSignal))throw forbidden();
    if(signal.aborted)throw callerCancelled();
    const request=articleLaunchInput(operation==='issue'?'room-articles-launch':'room-articles-authorize',input);
    if(!request)throw new ArticleTicketError('invalid_request',400);
    const revision={binding:request.binding,id:request.id,editToken:request.editToken,version:request.version};
    if(!articleOutput('room-articles-preview',projected,revision,scope))throw stale();
    const url=new URL('/api/cms/v2/room-article-ticket-'+operation,backendOrigin);
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]);
    try{
      const response=await bounded(deadline,()=>fetcher(url,{method:'POST',redirect:'error',signal:deadline,headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(request)}));
      if(!response || response.url!==url.href || response.redirected || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw unavailable();
      const result=await bounded(deadline,()=>readJson(response,{limit:96*1024}));
      if(deadline.aborted)throw deadline.reason;
      if(!response.ok){const code=result?.error?.code;if(exact(result,['error']) && exact(result.error,['code']) && statuses.get(code)===response.status)throw new ArticleTicketError(code,response.status);throw unavailable();}
      if(operation==='issue'){
        if(!readArticlePreviewLaunch(result,revision.binding,revision))throw unavailable();
        return result;
      }
      if(!exact(result,['binding','id','editToken','version','ticket','challenge','draft']) || result.ticket!==request.ticket || result.challenge!==request.challenge ||
        !articleOutput('room-articles-preview',{binding:result.binding,id:result.id,editToken:result.editToken,version:result.version,draft:result.draft},revision,scope) || canonical(result.draft)!==canonical(projected.draft))throw stale();
      return result;
    }catch(error){if(signal.aborted)throw callerCancelled();if(error instanceof ArticleTicketError)throw error;throw unavailable();}
  }
  return Object.freeze({issue:(context,input,projected)=>send('issue',context,input,projected),authorize:(context,input,projected)=>send('authorize',context,input,projected)});
}
