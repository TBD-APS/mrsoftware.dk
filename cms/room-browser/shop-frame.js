import {roomDraftPreviewOrigin,roomDraftPreviewPeer} from './room-contract.js';
import {roomDraftPreviewUrl} from './site-preview.js';

export const shopPages=['home','product'];
const exact=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const text=(value,max,line)=>typeof value==='string' && value.length<=max && !(line?/[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u:/[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/u).test(value);

// A frame never owns editing permissions. Accept only current displayed fields and actions; no save or publish protocol.
export function roomEditReply(message,sent,confirmed) {
  if(!sent||message?.route!==sent.route||message.version!==sent.version)return null;
  if(exact(message,['type','route','version'])&&message.type==='room-edit-rendered')return {type:'rendered'};
  if(!confirmed||!sent.tools||message?.type!=='room-edit-intent')return null;
  if(message.action==='text'&&exact(message,['type','route','version','action','field','value'])&&typeof message.field==='string'&&Object.hasOwn(sent.fields,message.field)){
    const field=sent.fields[message.field];
    if(text(message.value,field.max,field.line))return {type:'text',field:message.field,value:message.value};
  }
  if(typeof message.block!=='string'||!Object.hasOwn(sent.sections,message.block))return null;
  const section=sent.sections[message.block];
  if(message.action==='picture'&&exact(message,['type','route','version','action','block','path'])&&typeof message.path==='string'&&/^(?:images\.[0-9]{1,2}|items\.[0-9]{1,2}\.image)$/.test(message.path))
    return {type:'picture',block:message.block,path:message.path};
  if(exact(message,['type','route','version','action','block'])&&
      (message.action==='settings'||message.action==='up'&&section.place>1||message.action==='down'&&section.place<section.count))
    return {type:'section',block:message.block,action:message.action};
  return null;
}

// Only one snapshot may be in flight. Updates before the renderer mounts are
// coalesced and wait for its committed acknowledgment, without renewing its deadline.
export function roomEditFlight() {
  let version=0,inflight=0,accepted=0,queued=false;
  return {
    queue(){queued=true;},
    take(){if(!queued||inflight)return null;queued=false;inflight=++version;return inflight;},
    acknowledge(value){if(value!==inflight||!inflight)return false;accepted=value;inflight=0;return true;},
    get pending(){return queued;},
    get canEdit(){return !!accepted&&!inflight&&!queued;},
    reset(){inflight=accepted=0;queued=false;}
  };
}

export function mountShopFrame({on,gone}) {
  const area=document.getElementById('shop-live'),stage=area.querySelector('.shop-stage'),note=area.querySelector('.shop-stage-note'),panel=area.querySelector('aside');
  const width=document.querySelector('[data-shop-width]');
  let frame=null,view=null,broken=false,ready=false,scale=1,sending=false,timer,parts={hero:{},modules:null},sent=null,showing=null;
  const flight=roomEditFlight();
  const say=text=>{note.textContent=text;note.hidden=!text;};
  const arm=()=>{clearTimeout(timer);timer=setTimeout(fail,20000);};
  function discard(){clearTimeout(timer);frame?.remove();frame=null;ready=false;sent=null;flight.reset();showing=null;}
  function fail(){if(broken)return;broken=true;discard();gone();}
  function start(origin) {
    const url=roomDraftPreviewUrl(origin,view.page,view.locale);
    if(!url||url.origin!==roomDraftPreviewOrigin)return fail();
    frame=document.createElement('iframe');
    frame.title='Butikkens side med kladden';
    // Cross-origin: the shop cannot access the CMS document, cookies or authenticated request functions.
    frame.setAttribute('sandbox','allow-scripts allow-same-origin');frame.referrerPolicy='no-referrer';
    frame.src=url.href;stage.append(frame);fit();arm();
  }
  function send() {
    flight.queue();
    if(sending)return;sending=true;
    queueMicrotask(()=>{
      sending=false;
      if(!view||broken||!parts.modules)return;
      if(parts.modules.origin!==roomDraftPreviewOrigin)return fail();
      if(!frame){start(parts.modules.origin);return;}
      if(!ready)return;
      const version=flight.take();if(version===null)return;
      const {hero={},fields:heroFields={}}=parts.hero;
      const {blocks,labels,media,fields,sections,tools}=parts.modules;
      const draft={type:'room-edit-draft',route:view.page+'/'+view.locale,version,blocks,
        ...(labels===undefined?{}:{labels}),...(view.page==='home'?hero:{}),tools,scale,media,
        fields:{...fields,...(view.page==='home'?heroFields:{})},sections};
      sent=draft;
      try{frame.contentWindow.postMessage(draft,roomDraftPreviewOrigin);arm();}
      catch{fail();}
    });
  }
  window.addEventListener('message',event=>{
    if(!frame||broken||!roomDraftPreviewPeer(event,frame.contentWindow))return;
    if(event.data==='room-ready'&&!ready){ready=true;send();return;}
    if(event.data==='room-invalid')return fail();
    const reply=roomEditReply(event.data,sent,flight.canEdit);
    if(!reply)return;
    if(reply.type==='rendered'){
      if(!flight.acknowledge(sent.version))return;
      clearTimeout(timer);
      if(flight.pending){send();return;}
      say('');
      if(showing&&Object.hasOwn(sent.sections,showing)){
        frame.contentWindow.postMessage({type:'room-edit-show',route:sent.route,version:sent.version,block:showing},roomDraftPreviewOrigin);
        showing=null;
      }
      return;
    }
    on[reply.type]?.(reply);
  });
  function fit() {
    if(!frame)return;
    const {clientWidth,clientHeight}=stage;if(!clientWidth)return;
    const wide=width.value==='phone'?Math.min(390,clientWidth):Math.max(1280,clientWidth);
    const next=Math.min(1,clientWidth/wide);
    Object.assign(frame.style,{width:wide+'px',height:clientHeight/next+'px',transform:next<1?'scale('+next+')':'',left:Math.max(0,(clientWidth-wide*next)/2)+'px'});
    if(next!==scale){scale=next;send();}
  }
  new ResizeObserver(fit).observe(stage);
  panel.querySelector('button').addEventListener('click',()=>on.close());
  return {
    open(next){
      const shown=Boolean(next)&&!broken&&shopPages.includes(next.page)&&['da','en'].includes(next.locale);
      const moved=shown&&(view?.page!==next.page||view?.locale!==next.locale);
      document.body.toggleAttribute('data-live',shown);area.hidden=!shown;
      if(!shown){view=null;discard();return false;}
      if(moved){discard();parts={hero:{},modules:null};view=next;say('Henter butikkens side…');arm();}
      return true;
    },
    update(part,value){if(!view||broken)return;parts[part]=value;send();},
    fit,
    show(block){
      if(typeof block!=='string')return;
      showing=block;
      if(frame&&flight.canEdit&&Object.hasOwn(sent.sections,block)){
        frame.contentWindow.postMessage({type:'room-edit-show',route:sent.route,version:sent.version,block},roomDraftPreviewOrigin);
        showing=null;
      }
    },
    say,
    panel(title,content){panel.hidden=!title;panel.querySelector('h2').textContent=title??'';if(content&&content.parentElement!==panel)panel.append(content);}
  };
}
