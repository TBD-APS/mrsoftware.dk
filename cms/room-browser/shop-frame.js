import {roomDraftPreviewOrigin,roomDraftPreviewPeer} from './room-contract.js';
import {readRoomRichText, roomRichField, roomRichPlain} from './room-rich-text.js';
import {roomDraftPreviewUrl} from './site-preview.js';

export const shopPages=['home','product','links'];
const exact=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const text=(value,max,line)=>typeof value==='string' && value.length<=max && !(line?/[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u:/[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/u).test(value);

// A frame never owns editing permissions. Accept only current displayed fields and actions; no save or publish protocol.
export function roomEditReply(message,sent,confirmed) {
  if(!sent||message?.route!==sent.route||message.version!==sent.version)return null;
  if(exact(message,['type','route','version'])&&message.type==='room-edit-rendered')return {type:'rendered'};
  if(exact(message,['type','route','version'])&&message.type==='room-edit-rejected')return {type:'rejected'};
  if(!confirmed||!sent.tools||message?.type!=='room-edit-intent')return null;
  if(message.action==='text'&&exact(message,['type','route','version','action','field','value'])&&typeof message.field==='string'&&Object.hasOwn(sent.fields,message.field)){
    const field=sent.fields[message.field];
    const rich=roomRichField(String(message.field).split(' ')[1]??'');
    if(text(message.value,field.max,field.line)||rich&&typeof message.value==='object'&&readRoomRichText(message.value,rich,field.max)&&roomRichPlain(message.value).length<=field.max)
      return {type:'text',field:message.field,value:message.value};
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
    // A refused draft leaves the old view visible, not the old field mapping authoritative.
    refuse(value){if(value!==inflight||!inflight)return false;inflight=accepted=0;return true;},
    get pending(){return queued;},
    get canEdit(){return !!accepted&&!inflight&&!queued;},
    reset(){inflight=accepted=0;queued=false;}
  };
}

// The shop's page, for looking at a draft and for writing on it. It is cross-origin, so the shop cannot reach the CMS document,
// its cookies or its authenticated requests. No draft goes to any other origin, even if a template supplied its address.
export function openShopPage(url,title,receive) {
  if(url?.origin!==roomDraftPreviewOrigin)return null;
  const frame=document.createElement('iframe');
  const listen=event=>{if(roomDraftPreviewPeer(event,frame.contentWindow))receive(event.data);};
  frame.title=title;
  frame.setAttribute('sandbox','allow-scripts allow-same-origin');frame.referrerPolicy='no-referrer';
  frame.src=url.href;
  window.addEventListener('message',listen);
  const quiet=()=>window.removeEventListener('message',listen);
  return {frame,quiet,post:message=>frame.contentWindow.postMessage(message,roomDraftPreviewOrigin),remove(){quiet();frame.remove();}};
}

export function mountShopFrame({on,gone}) {
  const area=document.getElementById('shop-live'),stage=area.querySelector('.shop-stage'),note=area.querySelector('.shop-stage-note'),panel=area.querySelector('aside');
  const width=document.querySelector('[data-shop-width]');
  // `sent` is the draft on its way, and `shown` the latest one the shop has put on the page.
  let page=null,view=null,ready=false,sending=false,timer,noted,parts={hero:{},modules:null},sent=null,shown=null,showing=null,waiting=false;
  const flight=roomEditFlight();
  const say=(text,time)=>{clearTimeout(noted);waiting=false;note.textContent=text;note.hidden=!text;if(time)noted=setTimeout(say,time,'');};
  const hold=text=>{say(text);waiting=true;};
  const arm=()=>{clearTimeout(timer);timer=setTimeout(fail,20000);};
  function discard(){clearTimeout(timer);page?.remove();page=null;ready=false;sent=shown=showing=null;flight.reset();}
  // The simple editor takes over with the same draft. The shop's page can be opened again from there.
  function fail(){if(!view)return;view=null;discard();gone();}
  function start(origin) {
    page=openShopPage(roomDraftPreviewUrl(origin,view.page,view.locale),'Butikkens side med kladden',receive);
    if(!page)return fail();
    stage.append(page.frame);fit();arm();
  }
  function send() {
    flight.queue();
    if(sending)return;sending=true;
    queueMicrotask(()=>{
      sending=false;
      if(!view||!parts.modules)return;
      if(!page){start(parts.modules.origin);return;}
      if(!ready)return;
      const version=flight.take();if(version===null)return;
      const {hero={},fields:heroFields={}}=parts.hero;
      const {blocks,slots,labels,groups,media,fields,sections,tools}=parts.modules;
      sent={type:'room-edit-draft',route:view.page+'/'+view.locale,version,blocks,slots,
        ...(labels===undefined?{}:{labels}),...(groups===undefined?{}:{groups}),...(view.page==='home'?hero:{}),tools,media,
        fields:{...fields,...(view.page==='home'?heroFields:{})},sections};
      try{page.post(sent);arm();}
      catch{fail();}
    });
  }
  function bring() {
    if(!showing||!flight.canEdit||!Object.hasOwn(shown.sections,showing))return;
    page.post({type:'room-edit-show',route:shown.route,version:shown.version,block:showing});
    showing=null;
  }
  function receive(message) {
    if(message==='room-ready'&&!ready){ready=true;send();return;}
    if(message==='room-invalid'){
      // A malformed frame entry or old renderer can refuse initial loading. A bare string cannot identify a newer update.
      if(!shown)return fail();
      return;
    }
    const reply=roomEditReply(message,sent,flight.canEdit);
    if(!reply)return;
    if(reply.type==='rejected'){
      // The page still has the preceding draft; do not accept edits against stale field mappings.
      if(!flight.refuse(sent.version))return;
      if(!shown)return fail();
      clearTimeout(timer);sent=shown;
      if(flight.pending)return send();
      return hold('Butikken viser den forrige kladde. Ret i Forenklet editor, og prøv igen.');
    }
    if(reply.type!=='rendered')return on[reply.type]?.(reply);
    if(!flight.acknowledge(sent.version))return;
    clearTimeout(timer);shown=sent;
    if(flight.pending)return send();
    if(waiting)say('');
    bring();
  }
  function fit() {
    if(!page)return;
    const {clientWidth,clientHeight}=stage;if(!clientWidth)return;
    const wide=width.value==='phone'?Math.min(390,clientWidth):Math.max(1280,clientWidth);
    const scale=Math.min(1,clientWidth/wide);
    Object.assign(page.frame.style,{width:wide+'px',height:clientHeight/scale+'px',transform:scale<1?'scale('+scale+')':'',left:Math.max(0,(clientWidth-wide*scale)/2)+'px'});
  }
  new ResizeObserver(fit).observe(stage);
  panel.querySelector('button').addEventListener('click',()=>on.close());
  return {
    open(next){
      const shows=Boolean(next)&&shopPages.includes(next.page)&&['da','en'].includes(next.locale);
      const moved=shows&&(view?.page!==next.page||view?.locale!==next.locale);
      document.body.toggleAttribute('data-live',shows);area.hidden=!shows;
      if(!shows){view=null;discard();return false;}
      if(moved){discard();parts={hero:{},modules:null};view=next;hold('Henter butikkens side…');arm();}
      return true;
    },
    update(part,value){if(!view)return;parts[part]=value;send();},
    fit,
    show(block){showing=block;bring();},
    say,
    panel(title,content){panel.hidden=!title;panel.querySelector('h2').textContent=title??'';if(content&&content.parentElement!==panel)panel.append(content);}
  };
}
