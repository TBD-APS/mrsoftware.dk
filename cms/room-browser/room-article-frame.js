// Unmounted source. The authenticated broker must mint one opaque, revision-bound private frame ticket;
// it must not return a URL chosen by the draft or use the public article path as a preview.
import { acceptsArticleScope, readArticleBrokerResponse } from './room-articles.js';
const origin = 'https://hernordic.com';
const ticketPath = /^\/_private\/cms-article-preview\/[a-f0-9]{64}$/;
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const key = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
const validProof = proof => key(proof?.id) && uuid(proof?.editToken) && Number.isSafeInteger(proof?.version) && proof.version >= 1;
const sameProof = (one, other) => validProof(one) && one.id === other.id && one.editToken === other.editToken && one.version === other.version;
const exactMessage = (data, type, proof) => data?.type === type && Object.keys(data).length === 4 && sameProof(data, proof);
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
    if(!['list','read','preview','mutate'].includes(operation))throw Error('invalid_request');
    const url=new URL('/api/cms/room/room-articles-'+operation,cmsOrigin).href;
    const response=await request(url,{method:'POST',redirect:'error',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'MRSoftware'},body:JSON.stringify(body),signal});
    if(!response || response.url!==url || response.redirected)throw Error('invalid_response');
    return readArticleBrokerResponse(response,operation);
  };
}

export function createArticleFrameRenderer({binding, verifiedBinding, scope, openFrame, timeoutMs = 10000} = {}) {
  if (!acceptsArticleScope(binding, scope, verifiedBinding) || typeof openFrame !== 'function') throw new Error('forbidden');
  // Copy only the exact reviewed server binding, never access a token or a user-selectable origin.
  const target = Object.freeze({site: verifiedBinding.site, installationId: verifiedBinding.installationId});
  return async (stage, draft, proof, signal) => {
    if (!stage?.isConnected || !validProof(proof) || signal?.aborted) throw new Error('stale_version');
    const selected = Object.freeze({id:proof.id, editToken:proof.editToken, version:proof.version});
    const launch = await openFrame({binding:target,...selected}, signal);
    const url = readArticlePreviewLaunch(launch, target, selected);
    if (!url || signal?.aborted || !stage.isConnected) throw new Error('forbidden');
    const win = stage.ownerDocument.defaultView, frame = stage.ownerDocument.createElement('iframe');
    const packet = {type:'room-article-preview', binding:target,...selected,draft:structuredClone(draft)};
    frame.title = 'Privat artikelforhåndsvisning'; frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin'); frame.style.width='100%'; frame.style.minHeight='900px';
    await new Promise((resolve,reject) => {
      let sent = false, settled = false;
      const finish = error => {
        if (settled) return; settled=true; win.clearTimeout(timer); win.removeEventListener('message',receive);
        signal?.removeEventListener('abort',cancel);
        if (error) { frame.remove(); reject(error); } else resolve();
      };
      const cancel = () => finish(new Error('stale_version'));
      const receive = event => {
        if (event.origin !== origin || event.source !== frame.contentWindow || signal?.aborted || !stage.isConnected) return;
        if (!sent && exactMessage(event.data,'room-article-preview-ready',selected)) {
          sent=true; frame.contentWindow.postMessage(packet, origin); return;
        }
        if (sent && exactMessage(event.data,'room-article-preview-rendered',selected)) finish();
      };
      const timer=win.setTimeout(()=>finish(new Error('preview_unavailable')),timeoutMs);
      win.addEventListener('message',receive); signal?.addEventListener('abort',cancel,{once:true});
      frame.src=url; stage.append(frame);
      if (signal?.aborted) cancel();
    });
  };
}
