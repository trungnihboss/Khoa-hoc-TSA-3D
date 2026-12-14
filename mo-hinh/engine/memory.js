(function(g){
'use strict';
const {variables}=g.TSAKeys;
const defaults=()=>({angle:'DEG',io:'MathI/MathO',digits:10,format:'NORM1',eng:false,mixed:false,polar:false,freq:false,complexRoots:true,two:true,repeat:true,mark:'.',group:false,contrast:5,language:'VI'});
const empty=()=>Object.fromEntries([...variables,'Ans','PreAns'].map(v=>[v,0]));
const raw=x=>typeof x==='number'?x:x.value;
const decimal=x=>typeof x==='number'?g.TSAModes.fmt(x):x.decimal||g.TSAModes.fmt(x.value);
const exact=x=>typeof x==='number'?g.TSAModes.fmt(x):x.exact||decimal(x);
function answer(s,v){
  if(!Number.isFinite(raw(v)))throw Error('Math ERROR');
  const m=s.memory;
  if(s.mode==='calc')m.PreAns=m.Ans;
  m.Ans=v;
  if(v.remainder!=null){m.E=v.quotient;m.F=v.remainder}
  if(v.theta!=null){m.x=v.r;m.y=v.theta}
  else if(v.x!=null&&v.y!=null){m.x=v.x;m.y=v.y}
}
function change(s,mode){
  if(s.mode!==mode){
    s.memory.PreAns=0;
    for(const k of Object.keys(s.memory))if(s.memory[k]?.im)s.memory[k]=raw(s.memory[k]);
    s.history=[];s.hist=-1;
  }
  s.mode=mode;
}
function fraction(s){
  const m=String(s).match(/^(-?)(\d+)\/(\d+)$/);
  if(!m)return null;
  const [,sign,a,b]=m;
  return {sign,n:BigInt(a),d:BigInt(b)};
}
function mixed(s){
  const q=fraction(s);
  if(!q||q.n<q.d)return s;
  return q.sign+String(q.n/q.d)+' '+String(q.n%q.d)+'/'+q.d;
}
function recurring(s){
  const q=fraction(s);if(!q)return null;
  let digits='',r=q.n%q.d;const seen=new Map();
  while(r&&!seen.has(r)&&digits.length<16){seen.set(r,digits.length);r*=10n;digits+=String(r/q.d);r%=q.d}
  if(!r||!seen.has(r))return null;
  return q.sign+String(q.n/q.d)+'.'+digits.slice(0,seen.get(r))+'['+digits.slice(seen.get(r))+']';
}
function dms(v){
  const sec=Math.round(Math.abs(v)*3600*1e6)/1e6;
  return (v<0?'−':'')+Math.floor(sec/3600)+'° '+Math.floor(sec%3600/60)+'′ '+Number((sec%60).toFixed(6))+'″';
}
function display(s){
  const {result:r,settings:t}=s;
  if(!r)return '';
  if(s.special)return s.special;
  if(r.text!==undefined)return r.text;
  if(r.remainder!=null)return r.quotient+'  R = '+r.remainder;
  if(r.theta!=null)return 'r = '+r.rExact+'   θ = '+r.thetaExact;
  if(r.x!=null&&r.y!=null)return 'x = '+r.xExact+'   y = '+r.yExact;
  if(r.dms&&!s.approx)return r.dms.text;
  if(t.polar&&s.mode==='complex'){
    const angle=Math.atan2(r.im||0,r.value)*(t.angle==='RAD'?1:(t.angle==='GRA'?200:180)/Math.PI);
    return g.TSAModes.fmt(Math.hypot(r.im||0,r.value))+'∠'+g.TSAModes.fmt(angle);
  }
  let value=s.approx||r.precision==='approximate'?decimal(r):exact(r);
  if((s.mixed??t.mixed)&&!s.approx)value=mixed(value);
  if(t.eng&&!r.im&&r.value&&s.approx){
    const exp=Math.floor(Math.log10(Math.abs(r.value))/3)*3;
    const symbol=Object.keys(g.TSAKeys.eng).find(k=>g.TSAKeys.eng[k]===exp);
    if(symbol)value=g.TSAModes.fmt(r.value/(10**exp))+' '+symbol;
  }
  if(t.group&&/^-?\d+(\.\d+)?$/.test(value))value=value.replace(/\d+(?=\.|$)/,(m)=>m.replace(/\B(?=(\d{3})+(?!\d))/g,' '));
  return t.mark===','?value.replaceAll('.',','):value;
}
g.TSAMemory={defaults,empty,raw,decimal,exact,answer,change,mixed,recurring,dms,display};
})(globalThis);
