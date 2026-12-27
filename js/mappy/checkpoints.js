import {cities,land} from './earth.js';

// Ordered, public-safe carrier events only. No account data, tile servers,
// tracking numbers or vehicles enter this component.
export function locate({point,city,country}) {
  // Treat the [0,0] placeholder as missing. Either axis can still be zero.
  if(Array.isArray(point) && point.length===2 && point.every(Number.isFinite)
      && Math.abs(point[0])<=180 && Math.abs(point[1])<=90 && (point[0] || point[1]))
    return {point,source:'area'};
  if(typeof country!=='string' || typeof city!=='string') return null;
  const key=country.trim().toUpperCase()+' '+city.trim().toUpperCase();
  return Object.hasOwn(cities,key) ? {point:cities[key],source:'city'} : null;
}

// Cut the world in its largest empty longitude interval so a shipment across
// the date line stays together. The same transform projects land and scans.
export function layout(events) {
  const geo=events.map(locate);
  const known=geo.filter(Boolean);
  if (!known.length) return {pins:geo,world:null};
  const lons=known.map(p=>p.point[0]).sort((a,b)=>a-b);
  let cut=lons[0], gap=cut+360-lons.at(-1);
  for(let i=1;i<lons.length;i++) {
    if(lons[i]-lons[i-1]>gap){gap=lons[i]-lons[i-1];cut=lons[i];}
  }
  const left=cut,right=cut+360-gap;
  const lats=known.map(p=>p.point[1]);
  const top=Math.max(...lats),bottom=Math.min(...lats);
  const mid=(top+bottom)/2;
  const factor=Math.max(.2,Math.cos(mid*Math.PI/180));
  const sy=Math.min(98,320/Math.max(.1,top-bottom),620/Math.max(.1,(right-left)*factor));
  const sx=sy*factor;
  const dx=380-sx*(left+right)/2,dy=218+mid*sy;
  const pins=geo.map(g=>g && ({
    x:dx+sx*(g.point[0]<cut?g.point[0]+360:g.point[0]),y:dy-sy*g.point[1],source:g.source
  }));
  return {pins,world:`translate(${dx} ${dy}) scale(${sx/100} ${sy/100})`};
}
function node(tag,attrs) {
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,value] of Object.entries(attrs)) item.setAttribute(name,String(value));
  return item;
}

// A missing point breaks the line. No marker is shown for an unlocated event.
export function plot(svg,events) {
  const {world,pins}=layout(events);
  svg.replaceChildren();
  if (!world) return {pins,select(){}};
  const earth=node('g',{transform:world});
  for(const offset of [-36000,0,36000,72000]) {
    earth.append(node('path',{class:'mo-land',d:land,transform:`translate(${offset} 0)`,'vector-effect':'non-scaling-stroke'}));
  }
  svg.append(earth,node('path',{class:'mo-grid',d:'M0 110H760M0 220H760M0 330H760M152 0V440M304 0V440M456 0V440M608 0V440'}));
  const lines=node('g',{class:'mo-lines'}),dots=node('g',{class:'mp-dots'});
  svg.append(lines,dots);
  const legs=pins.map((p,i)=>{
    if (!p) return;
    dots.append(node('circle',{class:'mo-dot',cx:p.x,cy:p.y,r:9}));
    const prev=pins[i-1];
    if(!prev || Math.abs(prev.x-p.x)<1 && Math.abs(prev.y-p.y)<1) return;
    const line=node('line',{x1:prev.x,y1:prev.y,x2:p.x,y2:p.y});
    lines.append(line);
    return line;
  });
  const selected=node('g',{class:'mp-selected'});
  selected.append(node('circle',{r:39,fill:'currentColor',opacity:.18}),node('circle',{r:26,class:'mo-disc'}),
    node('path',{d:'M-12 -7L0 -14 12 -7V7L0 14 -12 7ZM-12 -7L0 0 12 -7M0 0V14M-6 -10L6 -3',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linejoin':'round'}));
  const title=node('text',{class:'mp-caption','text-anchor':'middle'});
  svg.append(selected,title);
  function select(index) {
    const pin=pins[index];
    legs.forEach((leg,i)=>leg?.classList.toggle('mp-later',i>index));
    title.textContent='';
    selected.setAttribute('display',pin?'inline':'none');
    if(!pin)return;
    selected.setAttribute('transform',`translate(${pin.x} ${pin.y})`);
    title.textContent=events[index].city || events[index].country || '';
    title.setAttribute('y',pin.y>328?pin.y-55:pin.y+69);
    if(title.getComputedTextLength()>680) title.textContent=events[index].country || '';
    const half=Math.min(340,title.getComputedTextLength()/2)+12;
    title.setAttribute('x',Math.max(half,Math.min(760-half,pin.x)));
  }
  // Match the newest timeline row even when it has no location. An older
  // scan must not be presented as the current package position.
  select(pins.length-1);
  return {pins,select};
}
