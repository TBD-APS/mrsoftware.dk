export function landscape(compact){
 const len=compact?830:1440, cx=len/2, by=162, L=compact?270:380, R=len-L, left=compact?335:552, right=len-left, span=right-left;
 const tag=(x,y,body,scale=1)=>'<g transform="translate('+x+' '+y+') scale('+scale+')">'+body+'</g>';
 const path=(d,c='')=>'<path d="'+d+'" '+c+'/>';
 const box=(x,y,w,h,fill='#fff',r=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
 const store=tag(len-209,by,`
   ${box(0,-77,134,76,'#ece8e2')}${box(-5,-84,144,8)}
   ${box(13,-44,67,43)}${box(87,-44,33,43)}
   ${path('M18 -38h56v30H18zM94 -38h19v30H94zM96 -18h4M0 -58h134M6 -73v11m6 -11v11m6 -11v11')}
   <path d="M-5 -57H139l8 13H-13Z" fill="#ffffff"/>
   ${Array.from({length:10},(_,i)=>'<path d="M'+(-13+i*16)+' -44h16v3q-8 12 -16 0z" fill="'+(i%2?'#fff':'#8a1c2c')+'"/>').join('')}
   ${path('M28 -17l9 -9m-4 12 10 -10M104 -26l5 -5')}
 `);
 const warehouse=tag(51,by,`
    <path d="M0 0v-70l51 -22 51 22v70z" fill="white"/>
    <path d="M-6 -69L51 -95l57 26v6L51 -89 -6 -63z" fill="#ece8e2"/>
    ${box(102,-63,60,63,'#e7e4df')}${box(102,-67,64,5)}
    ${box(14,-48,74,48,'#edeae7')}${box(19,-44,64,44,'#fff')}
    ${path('M23 -38h56m-56 7h56m-56 7h56m-56 7h56m-56 7h56M36 -69h30v10H36zM46 -69v10m10 -10v10')}
    ${box(111,-49,41,20)}${path('M121 -48v18m10 -18v18m10 -18v18M110 -40h42')}
    ${[0,1,2].map((i)=>tag([83,106,94][i],i===2?-20:0,box(0,-19,22,19,'#e3ceac')+box(9,-19,4,19,'#8a1c2c',0))).join('')}
 `);
 const trees=(x,h)=>tag(x,by,`<path d="M0 -15C-28 -13 -14 -69 0 -69S27 -14 0 -15" fill="#ebece5"/>${path('M0 0v-51m0 22 -8 -9M0 -40l6 -6')}`,h);
 const cloud=(x,y,r)=>tag(x,y,path('M0 0h75q0 -13 -16 -12c-4 -18 -27 -22 -35 -3Q7 -18 0 0Z','stroke="#bfbdb9" fill="#fff"'),r);
 const tower=x=>tag(x,by,path('M-8 13l4 -137h8l4 137Z','fill="#edeae7"')+path('M-4 -116h8M-5 -70H5M-6 -18H6'));
 let cables='';for(let i=1;i<16;i++){const u=i/16,x=left+u*span, y=49+4*u*(1-u)*69;cables+=path('M'+x+' '+y+'V161')}
 for(let j=1;j<8;j++){const v=j/8,x=left-(left-L)*v, y=49+108*(2*v-v*v);cables+=path('M'+x+' '+y+'V161M'+(len-x)+' '+y+'V161')}
 const bridge=`<g stroke="#c0bdb9" stroke-width="1.25">${cables}</g>
   ${path('M'+L+' 157Q'+((L+left)/2)+' 157 '+left+' 49 Q'+cx+' 187 '+right+' 49Q'+((right+R)/2)+' 157 '+R+' 157','stroke="#a59f99" stroke-width="2"')}
   ${tower(left)}${tower(right)}
   ${box(L,by,R-L,7,'#e3e1dd')}
   ${path('M'+L+' 169v11m'+(R-L)+' -11v11M'+(cx-42)+' 187h67m8 0h22m-86 7h35m-125 -13h100m58 0h77','stroke="#bdbab6"')}
 `;
 const van=`<g id="van" transform="translate(0 162)">
   <ellipse cx="46" cy="2.5" rx="50" ry="3" fill="#1c1c1c1f" stroke="none"/>
   <g id="cab">
    ${box(1,-50,60,43,'#fff',3)}
    ${box(1,-15,60,5,'#8a1c2c',0)}
    <path d="M61 -39h18q3 0 6 6l8 15 7 3v10H60Z" fill="#8a1c2c"/>
    <path d="M68 -34h11l8 15H68Z" fill="#f3f5f7"/>
    ${path('M67 -14h5m21 4h6','stroke="white"')}${box(0,-8,101,4,'#323234')}
    <image href="/assets/images/brand/mr-mark.svg" x="14" y="-40" width="31" height="16"/>
    ${path('M-5 -14h-14m12 -15h-21m14 -13h9','stroke="#8a1c2c" stroke-width="1.6" id="speed"')}
   </g>
   ${[18,80].map(x=>tag(x,-7,`<circle r="8" fill="#252629"/><circle r="4.3" fill="#fff"/><path class="rim" d="M0 -3v6M-3 0h6" stroke-width="1.25"/>`)).join('')}
 </g>`;
 const scenery=compact?trees(236,.75)+trees(len-33,.8):trees(280,.81)+trees(315,1.05)+trees(340,.65)+trees(1090,.9)+trees(1116,.63)+trees(1400,.83)+trees(1375,.58)+trees(26,.7);
 return `<svg class="route" width="${len}" height="205" viewBox="0 0 ${len} 205" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
 <g stroke="#504d4b" stroke-width="1.8" stroke-linejoin="round" fill="none">
 <g id="clouds">${cloud(244,47,.87)}${cloud(cx-73,74,.56)}${cloud(len-321,69,.81)}${compact?'':cloud(970,43,.62)+cloud(433,96,.44)}</g>
 ${bridge}${scenery}${warehouse}${store}
 ${path('M0 162H'+len,'stroke-width="2" stroke="#96918a"')}
 <path id="travelled" d="M0 162H${len}" stroke="#8a1c2c" stroke-width="3" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
 ${van}
 <g transform="translate(${len-143} 47)"><g id="deliveryMark"><circle r="15" fill="#8a1c2c" stroke="none"/><path d="M-6 0l4 4 9-9" stroke="white" stroke-width="2.5"/></g></g>
 </g></svg>`;
}
