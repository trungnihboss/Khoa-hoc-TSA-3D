import {fmt} from './protocols.mjs';
const paths={
 flask:'M8 3h8M10 3v6L3.6 19.2A1.2 1.2 0 0 0 4.6 21h14.8a1.2 1.2 0 0 0 1-1.8L14 9V3M7 14h10',
 arrow:'M6 18 18 6m-9 0h9v9',down:'m6 9 6 6 6-6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 cube:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
 atom:'M12 11a1 1 0 1 0 .01 0M4 4c4-4 20 12 16 16S0 8 4 4Zm16 0C16 0 0 16 4 20S24 8 20 4Z',
 zoom:'M10 3a7 7 0 1 0 .01 0M15.2 15.2 21 21M7 10h6m-3-3v6',
 less:'M10 3a7 7 0 1 0 .01 0M15.2 15.2 21 21M7 10h6',
 wide:'M8 4H4v4m12-4h4v4M8 20H4v-4m12 4h4v-4',
 pour:'m3 10 7-7 8 8-7 7a2 2 0 0 1-3 0l-5-5a2 2 0 0 1 0-3ZM4 9l7-7M4 14h11m5 0c-1 2-3 4-3 5a3 3 0 0 0 6 0c0-1-2-3-3-5Z',
 stir:'m17 3-6 14M4 12c-5 9 21 9 16 0M4 9q3-2 6-1m5 .8q3-1 5 0',
 reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
 pause:'M7 5h3v14H7zM14 5h3v14h-3z',
 play:'m7 4 12 8-12 8Z',stop:'M6 6h12v12H6z',
 hand:'M9 12V4a1.5 1.5 0 1 1 3 0v7-3a1.5 1.5 0 0 1 3 0v3-2a1.5 1.5 0 0 1 3 0v3-1a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-2q-3 0-5-3l-5-6q-1-3 2-2l4 4z',
 table:'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
 idea:'M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8zM10 21h4',
 help:'M12 2a10 10 0 1 0 .01 0M9 9a3 3 0 1 1 4 3q-1 .4-1 2M12 17h.01',
 close:'m6 6 12 12M6 18 18 6',drop:'M12 2c-3 5-8 9-8 13a8 8 0 1 0 16 0c0-4-5-8-8-13ZM8 14q0 4 4 4',
 heat:'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0M12 10v7M18 6h2m-2 4h2',
 bolt:'M13 2 4 14h7l-1 8 10-13h-8Z',
 plus:'M12 5v14M5 12h14',
 book:'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22zM4 5.5V20M8 7h8M8 11h6',
 save:'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
 flame:'M12 3c2 3.5 5 5.5 5 10a5 5 0 1 1-10 0c0-2.5 1.5-5 3-6.5 0 2 1 3 2 3.5 0-2.5 0-4.5 0-7z',
 trash:'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14',
 compare:'M4 18l5-6 4 3 7-9M4 14l5-3 4 2 7-5',
 tube:'M7 20V8a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v12',
 sidebar:'M3 4h18v16H3zM15 4v16',
 fold:'M4 6h16M4 12h16M8 18l4-3 4 3',
 full:'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
};
export const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
export function plot(svg,b){
 const p=b.spec,min=p.min,max=p.max,xmin=p.xmin||0;
 const xmax=p.xmin?p.xmax:!p.xmax?p.amount:b.x<=p.xmax?p.xmax:Math.ceil(b.x/10)*10;
 const X=x=>32+Math.min(1,(x-xmin)/(xmax-xmin))*292,Y=y=>137-(Math.max(min,Math.min(max,y))-min)*123/(max-min);
 const series=b.id==='cell'?[]:b.history;
 const d=series.map(({x,y},i)=>(i?'L':'M')+X(x).toFixed(2)+' '+Y(y).toFixed(2)).join(' ');
 const last=b.history.at(-1)||{x:0,y:0};
 const x=X(last.x),y=Y(last.y);
 const ticks=p.ticks||[0,3.5,7,10.5,14];
 let g='<defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".21"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".01"/></linearGradient></defs>';
 for(const tick of ticks){
  const h=Y(tick);
  g+=`<path class="grid" d="M32 ${h}H324"/><text text-anchor="end" x="24" y="${h+3}">${String(tick).replace('.',',')}</text>`;
 }
 const ticksX=b.id==='cell'?6:4;
 for(let i=0;i<=ticksX;i++)g+=`<text x="${X(xmin+(xmax-xmin)*i/ticksX)}" y="155" text-anchor="middle">${String(xmin+(xmax-xmin)*i/ticksX).replace('.',',')}</text>`;
 g+='<path d="M32 14V137H324" fill="none" stroke="var(--faint)" stroke-opacity=".55"/>';
 if(b.id==='titrate'&&b.poured>=b.equivalence-1e-7)g+=`<path d="M${X(b.equivalence)} 14V137" stroke="var(--orange)" stroke-width="1.3" stroke-dasharray="4 3"/><text x="${X(b.equivalence)-4}" y="15" text-anchor="end">Vₜđ</text>`;
 if(b.id==='cell'){
   const readings=new Map(b.history.map(t=>[t.x,t.y]));
   for(const [xt,yt]of readings)g+=`<circle cx="${X(xt)}" cy="${Y(yt)}" r="3" fill="var(--sky)"/>`;
   if(b.value!==null)g+=`<circle cx="${x}" cy="${y}" r="6" stroke="var(--accent)" stroke-width="2" fill="none"/>`;
 }else if(b.history.length){
   g+=`<path d="${d} L${x} 137 L32 137Z" fill="url(#area)"/>
   <path d="${d}" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" fill="none"/>
   <circle cx="${x}" cy="${y}" r="8" fill="var(--accent)" opacity=".18"/><circle r="4" cx="${x}" cy="${y}" fill="var(--accent)"/>`;
 }
 svg.innerHTML=g;
}
export function micro(canvas,b){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 if(canvas.width!==w*2||canvas.height!==h*2){canvas.width=w*2;canvas.height=h*2}
 const c=canvas.getContext('2d');
 c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
 const {aq,solid,gas}=b.b;
 const Na='#fed36e',Cl='#79e4b9',red='#ff826e',blue='#7fcaff',pale='#efefff';
 let list=[['H⁺',red,aq.HCl],['OH⁻',blue,aq.NaOH],['Cl⁻',Cl,(aq.HCl||0)+(aq.NaCl||0)],['Na⁺',Na,(aq.NaOH||0)+(aq.NaCl||0)],['H₂O',pale,b.b.formedWater]];
 if(b.id==='cell')list=[['Cu²⁺',blue,aq.CuSO4],['SO₄²⁻',Cl,aq.CuSO4]];
 if(b.id==='precip')list=[['Ag⁺',pale,aq.AgNO3],['Cl⁻',Cl,aq.NaCl],['Na⁺',Na,(aq.NaCl||0)+(aq.NaNO3||0)],['NO₃⁻',red,(aq.AgNO3||0)+(aq.NaNO3||0)],['AgCl↓',pale,solid.AgCl,'solid']];
 if(b.id==='salt')list.push(['NaCl↓',pale,solid.NaCl,'solid']);
 if(b.id==='gas')list=[['H⁺',red,aq.HCl],['HCO₃⁻',blue,aq.NaHCO3],['Cl⁻',Cl,(aq.HCl||0)+(aq.NaCl||0)],['Na⁺',Na,(aq.NaHCO3||0)+(aq.NaCl||0)],['CO₂↑',pale,gas.CO2,'gas']];
 if(b.id==='dye')list=[['H₂O',blue,1],['Màu','#be98ff',(aq.dye||0)/.0003,'dye']];
 const legend=document.getElementById('species');
 const str=list.filter(t=>t[2]>1e-12).map(([id,col])=>`<span><i style="background:${col}"></i>${id}</span>`).join('');
 if(legend.innerHTML!==str)legend.innerHTML=str;
 const unit=Math.max(1e-12,...list.map(t=>t[2]||0));
 const cols=w>510?8:6,rows=w>510?5:4;
 const x0=22,y0=w>510?124:112,gw=(w-x0*2)/cols,gh=(h-y0-51)/rows;
 const r=Math.max(6,Math.min(20,gw*.34,gh*.36));
 let n=0;
 for(let j=0;j<list.length;j++){
  const [id,col,amount,state]=list[j];
  if(!(amount>1e-12))continue;
  const count=Math.max(1,Math.round((cols*rows/4)*amount/unit));
  for(let i=0;i<count;i++,n++){
    const k=(n*13)%(cols*rows),t=b.time*(1+1.8*b.stir);
    let x=x0+gw*(.5+k%cols+.2*Math.sin(i*19.3+t+j*4));
    let y=y0+gh*(.5+Math.floor(k/cols)+.22*Math.cos(t*1.3+i*5+j*3));
    if(state==='solid'){y=y*(1-b.settled)+(h-55-i%2*r)*b.settled;x=30+(w-60)*(i+.5)/count}
    if(state==='gas')y=y0+gh*rows*(1-(b.time*.37+i*.37)%1);
    if(state==='dye'){x=x*(1-b.unmixed)+(w*.45+i*r*.7)*b.unmixed;y=y*(1-b.unmixed)+(y0+i%2*r)*b.unmixed}
    const g=c.createRadialGradient(x-r*.28,y-r*.4,r*.12,x,y,r);
    g.addColorStop(0,'#f0fbff');g.addColorStop(.35,col);g.addColorStop(1,col+'8a');
    c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
    c.fillStyle='#071728';c.font='bold '+Math.min(13,r*(id.length>3?.56:.81))+'px Segoe UI';c.textAlign='center';c.textBaseline='middle';c.fillText(id,x,y);
  }
 }
}
