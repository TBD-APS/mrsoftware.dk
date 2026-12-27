import {plot} from './mappy/checkpoints.js';

const get=id=>document.getElementById(id);
const form=get('find'), submit=get('lookup'), clear=get('clear'), message=get('message');
const permission=form.querySelector('[type=checkbox]');
const number=get('parcel-number'), postal=get('parcel-postal'), carrier=get('carrier');
const history=get('history'), stops=history.querySelector('.mp-stops'), svg=history.querySelector('svg');
const words=JSON.parse(get('tracking').dataset.labels);
const format=new Intl.DateTimeFormat(document.documentElement.lang || 'en',{dateStyle:'medium',timeStyle:'short'});
const stages=['Scan','InfoReceived','PickedUp','InTransit','AvailableForPickup','OutForDelivery',
  'DeliveryFailure','Delivered','Exception','Expired'];
const label=stage=>words.stages[stages.indexOf(stage)] ?? words.stages[0];
let pending;

function resetResult(){
  pending?.abort();
  pending=undefined;
  submit.disabled=false;
  message.textContent='';
  get('precision').textContent='';
  history.hidden=true;
  stops.replaceChildren();
  svg.replaceChildren();
}
function reset(){
  resetResult();
  form.reset();
  clear.hidden=true;
}

function render(result){
  const events=result.events.filter(e=>typeof e?.at==='string' && Number.isFinite(Date.parse(e.at)));
  const summary=[result.carrier,label(result.status)].filter(Boolean).join(' · ');
  message.textContent=events.length?summary:summary+' · '+words.empty;
  if(!events.length)return;
  history.hidden=false;
  svg.removeAttribute('hidden');
  const chart=plot(svg,events);
  svg.toggleAttribute('hidden',!chart.pins.some(Boolean));
  const buttons=[];
  function choose(index){
    chart.select(index);
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    get('precision').textContent=words[chart.pins[index]?.source ?? 'noPoint'];
  }
  events.forEach((event,index)=>{
    const button=document.createElement('button');
    button.type='button';
    const title=document.createElement('strong');
    title.textContent=[event.city,event.country].filter(Boolean).join(', ') || words.noPoint;
    const time=document.createElement('time');
    time.dateTime=event.at;
    time.textContent=format.format(new Date(event.at));
    button.append(title,label(event.stage),time);
    button.addEventListener('click',()=>choose(index));
    buttons.push(button);
    stops.prepend(button);
  });
  choose(events.length-1);
  stops.scrollTop=0;
}

form.addEventListener('input',event=>{
  if(event.target!==permission) permission.checked=false;
  resetResult();
  clear.hidden=false;
});
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(pending)return;
  resetResult();
  clear.hidden=false;
  const authorized=permission.checked;
  permission.checked=false;
  const controller=pending=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),35000);
  submit.disabled=true;
  message.textContent=words.busy;
  try {
    const response=await fetch('/tracking/v1/parcel',{
      method:'POST',headers:{'content-type':'application/json','x-mr-parcel':'1'},
      body:JSON.stringify({number:number.value,postalCode:postal.value,carrier:carrier.value,
        authorized}),
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal
    });
    const data=await response.json();
    if(controller!==pending)return;
    if(response.ok && data.version===1 && Array.isArray(data.events)) render(data);
    else message.textContent=['invalid','unknown','empty','limit'].includes(data.error)?words[data.error]:words.unavailable;
  } catch {
    if(controller===pending){
      resetResult();
      message.textContent=words.unavailable;
    }
  } finally {
    clearTimeout(timeout);
    if(controller===pending) {
      submit.disabled=false;
      pending=undefined;
    }
  }
});
clear.addEventListener('click',()=>{reset();number.focus();});
window.addEventListener('pagehide',reset);
reset();
get('script-required').hidden=true;
