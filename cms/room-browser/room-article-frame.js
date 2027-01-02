// Unmounted source. The authenticated broker must mint one opaque, revision-bound private frame ticket;
// it must not return a URL chosen by the draft or use the public article path as a preview.
import { acceptsArticleScope, readArticleBrokerResponse, isArticleAccessRefusal } from './room-articles.js';
const origin = 'https://hernordic.com';
const ticketPath = /^\/_private\/cms-article-preview\/[a-f0-9]{64}$/;
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const key = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
const validProof = proof => key(proof?.id) && uuid(proof?.editToken) && Number.isSafeInteger(proof?.version) && proof.version >= 1;
const sameProof = (one, other) => validProof(one) && one.id === other.id && one.editToken === other.editToken && one.version === other.version;
const digest = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const exactMessage = (data, type, proof, ticket, challenge) => data?.type===type && Object.keys(data).length===6 && sameProof(data,proof) && data.ticket===ticket && digest(data.challenge) && (!challenge || data.challenge===challenge);
const same = (left,right) => Object.is(left,right) || (left && right && typeof left==='object' && typeof right==='object' && Array.isArray(left)===Array.isArray(right) && Object.keys(left).length===Object.keys(right).length && Object.keys(left).every(key=>Object.hasOwn(right,key)&&same(left[key],right[key])));
export function readArticlePreviewLaunch(launch, binding, proof) {
  if (!validProof(proof) || !launch || Object.keys(launch).length !== 5 || !sameProof(launch, proof) ||
    Object.keys(launch.binding??{}).length!==2 || launch.binding?.site !== binding.site || launch.binding?.installationId !== binding.installationId || typeof launch.url !== 'string') return null;
  try { const url = new URL(launch.url); return url.origin === origin && !url.username && !url.password && !url.search && !url.hash &&
    ticketPath.test(url.pathname) && url.href === launch.url ? url.href : null; } catch { return null; }
}

// A future authenticated mount supplies its same-origin transport. This module has no production entry or default fetch.
// The operation and endpoint cannot be chosen by draft content; only the real canonical response is trusted.
export function createArticleBrokerRequest({request, origin:pageOrigin}={}) {
  const cmsOrigin='https://cms.hernordic.com';
  if(pageOrigin!==cmsOrigin || typeof request!=='function')throw Error('forbidden');
  return async(operation,body,signal)=>{
    if(!['list','read','preview','mutate','launch','authorize'].includes(operation))throw Error('invalid_request');
    const url=new URL('/api/cms/room/room-articles-'+operation,cmsOrigin).href;
    const response=await request(url,{method:'POST',redirect:'error',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'MRSoftware'},body:JSON.stringify(body),signal});
    if(!response || response.url!==url || response.redirected)throw Error('invalid_response');
    return readArticleBrokerResponse(response,operation);
  };
}

// A stage owns at most one live frame, including a previously acknowledged render.
const activeFrames=new WeakMap();
const cancelled=()=>Error('preview_cancelled');
export function createArticleFrameRenderer({binding, verifiedBinding, scope, openFrame, authorizeFrame, timeoutMs = 10000} = {}) {
  if (!acceptsArticleScope(binding, scope, verifiedBinding) || typeof openFrame !== 'function' || typeof authorizeFrame !== 'function') throw new Error('forbidden');
  if(!Number.isInteger(timeoutMs) || timeoutMs<=0 || timeoutMs>60_000)throw Error('invalid_request');
  const target=Object.freeze({site:verifiedBinding.site,installationId:verifiedBinding.installationId});
  return async(stage,draft,proof,signal,onAccessRefusal)=>{
    // A disconnected stage is invalidated; a pre-rejected replacement on a still-valid stage is not.
    if(!stage?.isConnected){activeFrames.get(stage)?.dispose();throw cancelled();}
    if(signal?.aborted)throw cancelled();
    if(!validProof(proof))throw Error('stale_version');
    activeFrames.get(stage)?.dispose();
    const document=stage.ownerDocument, win=document.defaultView, controller=new AbortController();
    let frame=null,observer=null,deadline=null,disposed=false,ancestors=[];
    const expires=performance.now()+timeoutMs;
    const dispose=(reason=cancelled())=>{
      if(disposed)return;disposed=true;win.clearTimeout(deadline);controller.abort(reason);frame?.remove();observer?.disconnect();signal?.removeEventListener('abort',externalAbort);
      if(activeFrames.get(stage)?.dispose===dispose)activeFrames.delete(stage);
    };
    const externalAbort=()=>dispose();
    const timeout=()=>dispose(Error('preview_unavailable'));
    activeFrames.set(stage,{dispose});signal?.addEventListener('abort',externalAbort,{once:true});
    deadline=win.setTimeout(timeout,timeoutMs);
    // Watch only direct children on the stage/ancestor chain, including after ack. Rebind on connected reparenting.
    const refreshObservation=()=>{
      if(!stage.isConnected || stage.ownerDocument!==document || frame && frame.parentNode!==stage){dispose();return;}
      const chain=[];for(let node=stage;node;node=node.parentNode??node.host??null)chain.push(node);
      if(chain.length===ancestors.length && chain.every((node,index)=>node===ancestors[index]))return;
      observer.disconnect();ancestors=chain;for(const node of chain)observer.observe(node,{childList:true});
    };
    observer=new win.MutationObserver(refreshObservation);refreshObservation();
    // A real late broker access refusal may outlive local frame cancellation. The editor owns
    // the authenticated mount lifetime and discards notices from a previous mount.
    const accessRefused=error=>{if(isArticleAccessRefusal(error) && typeof onAccessRefusal==='function'){try{onAccessRefusal(error);}catch{}}};
    const selected=Object.freeze({id:proof.id,editToken:proof.editToken,version:proof.version});
    try{
      if(signal?.aborted || !stage.isConnected){dispose();throw cancelled();}
      const original=structuredClone(draft);
      // Race broker completion against cancellation even if a transport ignores its abort signal.
      const launch=await new Promise((resolve,reject)=>{
        const abort=()=>reject(controller.signal.reason);controller.signal.addEventListener('abort',abort,{once:true});
        Promise.resolve().then(()=>{if(controller.signal.aborted)throw controller.signal.reason;return openFrame({binding:target,...selected},controller.signal);})
          .then(resolve,error=>{accessRefused(error);reject(error);}).finally(()=>controller.signal.removeEventListener('abort',abort));
      });
      if(performance.now()>=expires)timeout();
      if(controller.signal.aborted)throw controller.signal.reason;if(!stage.isConnected)throw cancelled();
      const url=readArticlePreviewLaunch(launch,target,selected);if(!url)throw Error('forbidden');
      frame=stage.ownerDocument.createElement('iframe');
      const ticket=new URL(url).pathname.split('/').at(-1);
      frame.title='Privat artikelforhåndsvisning';frame.referrerPolicy='no-referrer';
      frame.setAttribute('sandbox','allow-scripts allow-same-origin');frame.style.width='100%';frame.style.minHeight='900px';
      await new Promise((resolve,reject)=>{
        let sent=false,settled=false,ready=false,challenge=null;
        const finish=error=>{if(settled)return;settled=true;win.removeEventListener('message',receive);controller.signal.removeEventListener('abort',abort);if(error)reject(error);else resolve();};
        const abort=()=>finish(controller.signal.reason);
        const receive=async event=>{
          if(performance.now()>=expires){timeout();return;}
          if(controller.signal.aborted || !stage.isConnected || event.origin!==origin || event.source!==frame.contentWindow)return;
          if(!ready && exactMessage(event.data,'room-article-preview-ready',selected,ticket)){
            ready=true;challenge=event.data.challenge;
            try {
              // Reauthorize the exact current saved body after authenticated renderer readiness.
              const authorized=await authorizeFrame({binding:target,...selected,ticket,challenge},controller.signal);
              if(performance.now()>=expires)timeout();
              if(settled || controller.signal.aborted || !stage.isConnected || frame.parentNode!==stage)return;
              if(!authorized || Object.keys(authorized).length!==7 || !sameProof(authorized,selected) || Object.keys(authorized.binding??{}).length!==2 || authorized.binding?.site!==target.site ||
                authorized.binding?.installationId!==target.installationId || authorized.ticket!==ticket || authorized.challenge!==challenge || !same(authorized.draft,original))throw Error('stale_version');
              sent=true;frame.contentWindow.postMessage({type:'room-article-preview',binding:target,...selected,ticket,challenge,draft:structuredClone(authorized.draft)},origin);
            }catch(error){accessRefused(error);finish(error);}
            return;
          }
          if(sent && exactMessage(event.data,'room-article-preview-rendered',selected,ticket,challenge))finish();
        };
        win.addEventListener('message',receive);controller.signal.addEventListener('abort',abort,{once:true});frame.src=url;stage.append(frame);
        if(controller.signal.aborted)abort();
      });
      win.clearTimeout(deadline);deadline=null;
    }catch(error){dispose();throw error;}
  };
}