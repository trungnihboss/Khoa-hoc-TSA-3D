import {graphs} from "./graph.mjs";
import {approx,clamp,current,pairs,displayNumber} from "./journey.mjs";

const f=displayNumber;
const round=n=>Math.round(n*100)/100;
const pt=(x,y)=>round(x)+" "+round(y);
const path=(d,c,more="")=>`<path class="${c}" d="${d}" ${more}/>`;
const label=(x,y,value,c="tick",anchor="middle")=>
  `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" class="${c}">${value}</text>`;
const dot=(x,y,c,r=5,more="")=>
  `<circle cx="${round(x)}" cy="${round(y)}" r="${r}" class="${c}" ${more}/>`;
const seg=(x1,y1,x2,y2)=>"M"+pt(x1,y1)+"L"+pt(x2,y2);

// Keep numeric labels at screen-pixel size on both phone and desktop.
// Bounds must include every plotted sample, the vertex and any saved reference.
export function axesFor(v,math,calc,base=null,sweep=false,band=null){
  if(!math)return v.reverse
    ?{x:[0,6],y:[0,12],dx:1,dy:2,xName:"I (A)",yName:"U (V)"}
    :{x:[0,12],y:[0,6],dx:2,dy:1,xName:"U (V)",yName:"I (A)"};
  const ys=[0];
  if(band)ys.push(...band.map(x=>graphs.parabola.evaluate(v,x)));
  for(const curve of [v,base].filter(Boolean)){
    ys.push(curve.k,...pairs(curve,calc).map(p=>p[1]));
    if(sweep)ys.push(curve.k+curve.a*9);
  }
  const low=Math.min(...ys),high=Math.max(...ys);
  let tick=3,bottom=-6,top=calc?12:9;
  if(low<=bottom||high>=top){
    const nice=[2,3,4,5,6,8,10,12,15,20,25,30,40];
    tick=nice.find(t=>Math.ceil((high+1)/t)-Math.floor((low-1)/t)<=6)||50;
    bottom=Math.floor((low-1)/tick)*tick;
    top=Math.ceil((high+1)/tick)*tick;
    while((top-bottom)/tick<5){
      if(-bottom<top)bottom-=tick;
      else top+=tick;
    }
  }
  return {x:[-6,6],y:[bottom,top],dx:2,dy:tick,xName:"x",yName:"y"};
}

export function chartFrame(width,math,axes){
  const w=Math.max(Math.round(width),230);
  const h=Math.round(math?clamp(.56*w,226,355):clamp(.39*w+6,190,252));
  const l=math?35:29,r=w-(math?20:24),t=math?31:26,b=h-(math?29:44);
  const [x0,x1]=axes.x,[y0,y1]=axes.y;
  const X=x=>l+(x-x0)/(x1-x0)*(r-l);
  const Y=y=>b-(y-y0)/(y1-y0)*(b-t);
  const dataX=px=>x0+(px-l)/(r-l)*(x1-x0);
  const dataY=py=>y0+(b-py)/(b-t)*(y1-y0);
  return {w,h,l,r,t,b,X,Y,dataX,dataY,...axes};
}

function grid(g,math){
  const {w,h,l,r,t,b,X,Y,x,y,dx,dy}=g;
  let mesh="",ticks="";
  const minor=math&&w>390?dx/2:dx;
  for(let n=x[0];n<=x[1];n+=minor){
    mesh+=seg(X(n),t,X(n),b);
    if(n%dx===0)ticks+=label(X(n),b+19,f(n));
  }
  for(let n=y[0];n<=y[1];n+=dy){
    mesh+=seg(l,Y(n),r,Y(n));
    if(math||n!==0)ticks+=label(l-9,Y(n)+4,f(n),"tick","end");
  }
  const axes=seg(l,Y(0),r,Y(0))+seg(X(0),b,X(0),t);
  const names=label(l-3,15,g.yName,"axis-name","start")+
    (math?label(w-3,b+19,g.xName,"axis-name","end"):label(r,h-4,g.xName,"axis-name","end"));
  return path(mesh,"mesh")+path(axes,"axis")+ticks+names;
}

// A quadratic Bézier with affine x(t) reproduces a(x-h)^2+k exactly.
export function bezier(v,g){
  const [x,z]=g.x,m=(x+z)/2;
  const y=t=>graphs.parabola.evaluate(v,t);
  const c=2*y(m)-(y(x)+y(z))/2;
  return [[g.X(x),g.Y(y(x))],[g.X(m),g.Y(c)],[g.X(z),g.Y(y(z))]];
}
function arc(v,g){
  const [p,c,q]=bezier(v,g);
  return "M"+pt(...p)+"Q"+pt(...c)+" "+pt(...q);
}
function parabola(g,v,base,calc,band){
  const {X,Y,t,b,w}=g;
  const mid=X(v.h),yV=Y(v.k),sign=Math.sign(v.a);
  let shade="",curves="",top="";
  if(band){
    const x=X(band[0]),width=X(band[1])-x;
    shade=`<rect x="${x}" y="${t}" width="${width}" height="${b-t}" class="domain"/>`+
      path(seg(x,t,x,b)+seg(x+width,t,x+width,b),"bounds");
    top+=label(x+width/2,b-6,"Miền x","annotation");
  }
  if(base){
    const different=v.a!==base.a||v.h!==base.h||v.k!==base.k;
    if(different){
      curves+=path(arc(base,g),"reference");
      // A prior vertex is enough to track the translation. Drawing both chords
      // when the curve also changed obscures the live pair on narrow screens.
      top+=dot(X(base.h),Y(base.k),"prior",4);
    }else if(!calc&&v.d!==base.d){
      const ly=Y(base.k+base.a*base.d**2);
      curves+=path(seg(X(base.h-base.d),ly,X(base.h+base.d),ly),"reference");
      for(const x of [base.h-base.d,base.h+base.d])top+=dot(X(x),ly,"prior",4);
    }
  }
  const data=pairs(v,calc,band);
  if(!calc&&!band){
    const left=X(data[0][0]),right=X(data[2][0]),y=Y(data[0][1]);
    shade+=path(seg(left,y,left,b)+seg(right,y,right,b),"projection");
    curves+=path(seg(left,y,right,y),"chord");
    if(mid-left>=28&&Math.abs(yV-y)>12&&(!base||base.h===v.h||w>450)){
      const ty=clamp(y-sign*7+(sign<0?10:0),t+12,b-4);
      top+=label((mid+left)/2,ty,"d","distance")+label((mid+right)/2,ty,"d","distance");
    }
  }
  curves+=path(seg(mid,t,mid,b),"symmetry");
  if(band){
    curves+=path(arc(v,g),"reference")+path(arc(v,{...g,x:band}),"live");
  }else curves+=path(arc(v,g),"glow")+path(arc(v,g),"live");
  const tag="x = "+f(v.h);
  top+=`<g transform="translate(${round(mid)} 13)"><rect x="-38" y="-11" width="76" height="22" rx="6" class="axis-tag"/>${label(0,4,tag,"axis-label")}</g>`;
  data.forEach(([x,y],i)=>{
    const x0=X(x),y0=Y(y);
    const color=calc?"sample":i===1?"vertex":i===0?"side-a":"side-b";
    const name=calc?"":i===1?"V":i===0?"A":"B";
    top+=dot(x0,y0,"marker "+color,5.6,`data-x="${x}" data-y="${y}"`);
    if(name){
      const nearLeft=x0<g.l+19;
      const offset=(i===1||nearLeft?sign:-sign)*17;
      const xLabel=i===1?x0+11:nearLeft?x0+4:clamp(x0+(i===0||band?-13:13),g.l+5,w-12);
      const yLabel=clamp(y0+offset+4,t+12,b-2);
      top+=label(xLabel,yLabel,name,"letter "+color);
    }
  });
  return shade+`<g clip-path="url(#frame-clip)">${curves}</g>`+top;
}
function ohm(g,v,base){
  const {X,Y,b,l,r}=g;
  const x=q=>X(v.reverse?current(q):q.u),y=q=>Y(v.reverse?q.u:current(q));
  const line=q=>seg(l,b,x({...q,u:12}),y({...q,u:12}));
  const sx=x(v),sy=y(v);
  let out="";
  if(base){
    if(v.r!==base.r)out+=path(line(base),"reference");
    out+=path(seg(x(base),b,x(base),y(base))+seg(x(base),y(base),l,y(base)),"projection");
    out+=dot(x(base),y(base),"prior",5);
  }
  if(v.u>0){
    out+=path(`M${pt(l,b)}L${pt(sx,b)}L${pt(sx,sy)}Z`,"domain");
    out+=path(seg(l,b,sx,b)+seg(sx,b,sx,sy),"rise");
    out+=path(seg(l,sy,sx,sy),"projection");
    if(sx-l>=54 && b-sy>38){
      out+=label((l+sx)/2,b-7,v.reverse?"ΔI":"ΔU","annotation");
      const outer=r-sx>37;
      out+=label(sx+(outer?7:-7),(b+sy)/2+4,v.reverse?"ΔU":"ΔI","annotation",outer?"start":"end");
    }
  }
  out+=path(line(v),"glow")+path(line(v),"live");
  out+=dot(sx,sy,"marker vertex",5.5,`data-x="${v.reverse?current(v):v.u}" data-y="${v.reverse?v.u:current(v)}"`);
  return out;
}
export function plot(svg,lab,width,sweep=false){
  const v=lab.data,base=lab.baseline;
  const frame=chartFrame(width,lab.math,axesFor(v,lab.math,lab.calc,base,sweep,lab.testing?lab.step.band:null));
  const {w,h,l,t,r,b}=frame;
  const title=lab.math?"Parabol, trục đối xứng và các điểm đánh dấu":
    (v.reverse?"Hiệu điện thế theo cường độ dòng điện":"Cường độ dòng điện theo hiệu điện thế");
  const body=lab.math?parabola(frame,v,base,lab.calc,lab.testing?lab.step.band:null):ohm(frame,v,base);
  svg.setAttribute("viewBox",`0 0 ${w} ${h}`);
  svg.innerHTML=`<title>${title}</title><defs><clipPath id="frame-clip"><rect x="${l-4}" y="${t}" width="${r-l+8}" height="${b-t}"/></clipPath></defs>`+
    grid(frame,lab.math)+body;
  return frame;
}

// Conventional current goes from the longer (+) battery plate through the resistor
// and the ideal series ammeter to the shorter (−) plate. Dots illustrate direction.
export function circuit(svg,v,width){
  const w=Math.max(230,Math.round(width)),small=w<390;
  const h=small?139:143;
  const l=small?19:40,r=w-l,t=small?39:43,b=h-28;
  const cx=w/2,rx=l+(r-l)*.295,ax=l+(r-l)*.746,hw=clamp(.10*w,23,51);
  const a=small?20:23;
  const coil=Array.from({length:6},(_,i)=>"L"+pt(rx-hw+hw*(2*i+1)/6,t+(i%2?10:-10))).join("");
  const wire=`M${pt(cx-8,b)}H${l}V${t}H${rx-hw}${coil}L${pt(rx+hw,t)}H${ax-a}M${pt(ax+a,t)}H${r}V${b}H${cx+8}`;
  const amps=current(v);
  const battery=seg(cx-8,b-19,cx-8,b+19)+seg(cx+8,b-10,cx+8,b+10);
  const arrow=path(`M${l-6} ${(t+b)/2+3}l6 -7 6 7`,"sense");
  svg.setAttribute("viewBox",`0 0 ${w} ${h}`);
  svg.innerHTML=`<title>Mạch nối tiếp, nguồn ${f(v.u)} V, điện trở ${f(v.r)} Ω, ampe kế ${approx(amps)}${f(amps)} A</title>`+
    path(wire,"wire")+path(wire,"charge",'id="flow"')+path(battery,"cell")+
    path(`M${pt(rx-hw,t)}${coil}L${pt(rx+hw,t)}`,"coil")+
    label(rx,t-20,"R = "+f(v.r)+" Ω","resistor")+
    dot(ax,t,"meter-body",a)+label(ax,t+6,"A","ammeter")+
    label(ax,t+a+17,approx(amps)+f(amps)+" A","amp-read")+
    label(cx-25,b-9,"+","pole")+label(cx+24,b-9,"−","pole")+
    label(cx+25,b+20,"U = "+f(v.u)+" V","voltage","start")+
    (v.u>0?arrow:"");
  return svg.querySelector("#flow");
}
