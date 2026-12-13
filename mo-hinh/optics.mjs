// Orthographic projection of a vertical tank. All lengths in metres.
export function drawTank(canvas, depth, miniature = false, tilt = 0.245) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(devicePixelRatio || 1,2);
  canvas.width = Math.round(w*dpr);
  canvas.height = Math.round(h*dpr);
  const c = canvas.getContext("2d");
  const scale = Math.min(w/(miniature ? 24 : 34), (h-(miniature ? 0 : 38))/16.8);
  const center = w/2, base = (h-(miniature ? 0 : 38))/2+scale*4.55;
  const blue = "#72d7ff", amber = "#ffc769";
  const P = (x,y,z) => [center+x*scale,base+(y*Math.sin(tilt)-z*Math.cos(tilt))*scale];
  const ring = (r,z,lo=0,hi=2*Math.PI) => Array.from({length:101},(_,i)=>{
    const a=lo+(hi-lo)*i/100;
    return P(r*Math.cos(a),r*Math.sin(a),z);
  });
  function path(pts,color,fill,width=1,dash=[]) {
    c.beginPath();
    c.moveTo(...pts[0]);
    for(const p of pts.slice(1)) c.lineTo(...p);
    if(fill){c.fillStyle=fill;c.fill()}
    if(color){c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke()}
  }
  function disc(p,r,color) {
    c.beginPath();c.arc(...p,r,0,2*Math.PI);c.fillStyle=color;c.fill();
  }
  function gradient(line,colors) {
    const g=c.createLinearGradient(...line);
    for (const [where,color] of colors) g.addColorStop(where,color);
    return g;
  }
  function halo(p,r,colors) {
    const g=c.createRadialGradient(...p,0,...p,r);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    disc(p,r,g);
  }
  function shell(r,low,high,fill,stroke) {
    path([...ring(r,low,0,Math.PI),...ring(r,high,Math.PI,0),P(r,0,low)],stroke,fill);
  }
  c.scale(dpr,dpr);
  halo(P(0,0,4),scale*16,["#1d4c69","#102b43","#09182a00"]);
  for(let n=-36;n<36;n+=2){
    path([P(n-36,-36,0),P(n+36,36,0)],"#73bde51c");
    path([P(n+36,-36,0),P(n-36,36,0)],"#73bde51c");
  }
  const b=20/depth;
  const plate=Math.max(8.5,b+.75);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y])=>P(x*plate,y*plate,10));
  path(corners,"#88bcdc99","#5a97ba38");
  for(let i=-8;i<=8;i+=2){
    path([P(i,-plate,10),P(i,plate,10)],"#89ccec28");
    path([P(-plate,i,10),P(plate,i,10)],"#89ccec28");
  }
  path(ring(b,10),"#85b9df","#060e1efa",1.2);
  path(ring(b,10,0,Math.PI),"#c4e9ff",null,1.2);
  path([P(0,0,10),P(b,0,10)],"#b8d3ee",null,1,[4,4]);
  disc(P(0,0,10),2,"#e2f7ff");
  path(ring(6,0),"#62a9cf","#143f58",1.6);
  path(ring(6,7.4),"#a9e0f899",null,1.4);
  const side=[center-6*scale,0,center+6*scale,0];
  shell(6,0,depth,gradient(side,[[0,"#30c2edb0"],[.1,"#00aff7bd"],[.44,"#076cc6bb"],[.85,"#087ad9cf"],[1,"#34ddf1bd"]]),blue);
  path(ring(6,depth),"#97f6ff","#18ced4b8",1.5);
  for(let n=0;n<14;n++){
    path(ring(2.4+n*.25,depth,.7+n*.22,1.15+n*.22),"#ccfdff66",null,.8);
  }
  path([P(0,0,0),P(0,0,10)],"#b2d3e590",null,1,[3,4]);
  path([P(-b,0,10),P(0,0,0),P(b,0,10)],null,"#05132377");
  for(let i=0;i<24;i++){
    const a=i/24*Math.PI*2;
    const point = r=>[r*Math.cos(a),r*Math.sin(a)];
    path([P(0,0,0),P(...point(2),depth),P(...point(b),10)],"#ffc97034",null,.75);
  }
  for(const s of [-1,1]){
    path([P(0,0,0),P(2*s,0,depth)],amber,null,2);
    path([P(2*s,0,depth),P(b*s,0,10)],amber,null,1.6,[6,4]);
    disc(P(b*s,0,10),2.7,amber);
  }
  shell(2,depth-.13,depth,"#dd7325","#fba34b");
  path(ring(2,depth),"#ffecac","#ffb455",1.3);
  shell(6,0,7.4,gradient(side,[[0,"#b8f2ff50"],[.045,"#ffffff03"],[.09,"#bfedff36"],[.14,"#ffffff09"],[.65,"#b4eaff04"],[.91,"#ffffff1b"],[.98,"#a5cdff06"],[1,"#b4edff5e"]]),"#ade2f786");
  path(ring(6,7.38,0,Math.PI),"#c5efff",null,1.4);
  for(let i=0;i<=12;i++){
    const z=.5+i*.5;
    path([P(-5.75,1.7,z),P(-5.75+(i%2?.43:.23),1.7,z)],"#cceefbb0");
  }
  halo(P(0,0,0),scale*1.6,["#fff8cd","#ffb62a69","#ffb62a00"]);
  disc(P(0,0,0),scale*.24,"#fffcd0");
  if(miniature)return;
  const fontSize=Math.min(14,Math.max(11,w/50));
  function leader(p,x,y,txt,color) {
    const right=x>center,shift=right?1:-1;
    c.font="550 "+fontSize+"px Segoe UI, sans-serif";
    c.textAlign=right?"left":"right";
    const textWidth=c.measureText(txt).width;
    const end=right ? Math.min(w-textWidth-10,x) : Math.max(textWidth+10,x);
    path([p,[end-shift*13,y],[end,y]],color+"a6");
    disc(p,2.2,color);
    c.fillStyle=color;c.fillText(txt,end+shift*6,y+4);
  }
  const unit=n=>n.toLocaleString("vi-VN",{maximumFractionDigits:2});
  leader(P(-b*.78,-b*.61,10),center-9.3*scale,P(0,0,10)[1]-1.1*scale,"b = "+unit(b)+" m","#d8ebff");
  leader(P(1.4,-1.4,depth),center+8.2*scale,P(0,0,depth)[1]-1.1*scale,"Phao",amber);
  leader(P(-5.7,1.87,depth),center-8*scale,P(0,0,depth)[1]+scale,"h = "+unit(depth)+" m","#73f4ef");
  leader(P(0,0,0),center+7*scale,base+1.3*scale,"Nguồn S","#ffe5aa");
}
