/* TSA Casio Engine · operations on structured data. No DOM or storage. */
(function (g) {
'use strict';
const fail = (why='Math ERROR') => { throw new Error(why) };
const check = (v,why) => { if (!v) fail(why) };
const num = v => { check(Number.isFinite(v) && Math.abs(v)<1e100); return v };
const integer = (v,min,max) => { check(Number.isInteger(v)&&v>=min&&v<=max,'Range ERROR'); return v };
const size = (v,lo,hi) => check(Array.isArray(v)&&v.length>=lo&&v.length<=hi,'Dimension ERROR');
const fmt = v => v==null ? '—' : typeof v==='number' ? String(+num(v).toPrecision(10)) : String(v);
const show = v => Array.isArray(v) ? v.map(x=>Array.isArray(x)?x.map(fmt).join('   '):fmt(x)).join(Array.isArray(v[0])?'\n':'   ') : fmt(v);
const out = (value,text=show(value),extras={})=>({value,text,...extras});
const series = (n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const scale = (xs,k)=>xs.map(x=>num(x*k));
const sum = a=>a.reduce((v,w)=>v+w,0);
const dot = (a,b)=>sum(a.map((x,i)=>x*b[i]));
const trans = A=>A[0].map((_,i)=>A.map(r=>r[i]));
function matrixData(A) {
  size(A,1,4);
  return A.map(row=>{size(row,1,4); check(row.length===A[0].length,'Dimension ERROR');return row.map(num)});
}
function vectorData(A) { size(A,2,3);return A.map(num) }
function mul(A,B) {
  check(A[0].length===B.length,'Dimension ERROR');
  const T=trans(B);return A.map(row=>T.map(col=>num(dot(row,col))));
}
const ident=n=>series(n,i=>series(n,j=>+(i===j)));
function reduce(A,cols,full=true) {
  // Partial pivoting. Rank test is relative to each original column.
  const m=A.map(row=>row.slice()), n=m.length;
  let rank=0,det=1;
  for(let j=0;j<cols&&rank<n;j++){
    let k=rank;
    for(let i=rank+1;i<n;i++) if(Math.abs(m[i][j])>Math.abs(m[k][j])) k=i;
    const tol=Number.EPSILON*32*Math.max(...A.map(row=>Math.abs(row[j])));
    if(Math.abs(m[k][j])<=tol){for(let i=rank;i<n;i++)m[i][j]=0; continue}
    if(k!==rank){[m[k],m[rank]]=[m[rank],m[k]];det=-det}
    const pivot=m[rank][j]; det*=pivot;
    m[rank]=m[rank].map(x=>x/pivot);m[rank][j]=1;
    for(let i=full?0:rank+1;i<n;i++) if(i!==rank){
      const f=m[i][j];
      m[i]=m[i].map((x,c)=>x-f*m[rank][c]);m[i][j]=0;
    }
    rank++;
  }
  return {rank,det:rank===n?det:0,m};
}
function linear({A,B}){
  A=matrixData(A);const n=A.length;
  check(n===A[0].length,'Dimension ERROR');size(B,n,n);B=B.map(num);
  const {m,rank}=reduce(A.map((r,i)=>[...r,B[i]]),n);
  if(rank<n){
    const none=m.slice(rank).some(r=>Math.abs(r[n])>64*Number.EPSILON*Math.max(...B.map(Math.abs)));
    return out(null,none?'Vô nghiệm':'Vô số nghiệm',{status:none?'none':'infinite'});
  }
  const ans=m.map(r=>num(r[n]));
  return out(ans,ans.map((x,i)=>'xyzt'[i]+' = '+fmt(x)).join('\n'),{status:'unique',residual:Math.max(...A.map((r,i)=>Math.abs(dot(r,ans)-B[i])))});
}
function matrix({A,B,op,n}){
  A=matrixData(A);const d=A.length;
  if(op==='transpose')return out(trans(A));
  if(op==='scale')return out(A.map(r=>scale(r,num(n))));
  if(op==='rref'||op==='ref')return out(reduce(A,A[0].length,op==='rref').m);
  if(['add','subtract','multiply'].includes(op)){
    B=matrixData(B);if(op==='multiply')return out(mul(A,B));
    check(A.length===B.length&&A[0].length===B[0].length,'Dimension ERROR');
    return out(A.map((r,i)=>r.map((x,j)=>num(x+(op==='add'?1:-1)*B[i][j]))));
  }
  check(d===A[0].length,'Dimension ERROR');
  if(op==='det')return out(num(reduce(A,d).det));
  if(op==='inv'){
    const I=ident(d),{m,rank}=reduce(A.map((r,i)=>r.concat(I[i])),d);
    check(rank===d);return out(m.map(r=>r.slice(d).map(num)));
  }
  if(op==='power'){
    integer(n,-20,20);if(n<0){A=matrix({A,op:'inv'}).value;n=-n}
    let R=ident(d);while(n-->0)R=mul(R,A);return out(R);
  }
  fail('Syntax ERROR');
}
function vector({op,A,B,n,angle='DEG'}){
  A=vectorData(A);const len=Math.hypot(...A);
  if(op==='norm')return out(len);
  if(op==='unit'){check(len>0);return out(scale(A,1/len))}
  if(op==='scale')return out(scale(A,num(n)));
  B=vectorData(B);size(B,A.length,A.length);
  if(op==='add'||op==='subtract')return out(A.map((x,i)=>num(x+(op==='add'?1:-1)*B[i])));
  if(op==='dot')return out(num(dot(A,B)));
  if(op==='angle'){
    const den=len*Math.hypot(...B);check(den>0);
    return out(Math.acos(Math.max(-1,Math.min(1,dot(A,B)/den)))*(angle==='RAD'?1:(angle==='GRA'?200:180)/Math.PI));
  }
  if(op==='cross'){
    if(A.length===2){A.push(0);B.push(0)}
    return out(series(3,i=>num(A[(i+1)%3]*B[(i+2)%3]-A[(i+2)%3]*B[(i+1)%3])));
  }
  fail('Syntax ERROR');
}

// Isolate real roots on monotone intervals, including even multiplicities at stationary points.
const at=(c,x)=>c.reduce((v,a)=>v*x+a,0);
const derivative=c=>c.slice(0,-1).map((a,i)=>a*(c.length-1-i));
const closeToZero=(c,x)=>Math.abs(at(c,x))<=64*Number.EPSILON*at(c.map(Math.abs),Math.abs(x));
const dedup=xs=>xs.sort((a,b)=>a-b).filter((x,i,a)=>!i||Math.abs(x-a[i-1])>1e-12*Math.max(Math.abs(x),Math.abs(a[i-1])));
function realRoots(c){
  if(c.length===2)return [-c[1]/c[0]];
  if(c.length===3){
    const [a,b,k]=c,D=b*b-4*a*k;
    if(Math.abs(D)<=8*Number.EPSILON*(b*b+Math.abs(4*a*k)))return [-b/(2*a)];
    if(D<0)return [];
    const q=-(b+(b<0?-1:1)*Math.sqrt(D))/2;
    return dedup([q/a,k/q]);
  }
  const limit=2*Math.max(...c.slice(1).map((a,i)=>Math.abs(a/c[0])**(1/(i+1))));
  if(!limit)return [0];
  const xs=[-limit,...realRoots(derivative(c)).filter(x=>Math.abs(x)<limit),limit];
  const roots=xs.filter(x=>closeToZero(c,x));
  for(let i=1;i<xs.length;i++){
    let lo=xs[i-1],hi=xs[i];
    if(roots.includes(lo)||roots.includes(hi)||Math.sign(at(c,lo))===Math.sign(at(c,hi)))continue;
    for(let j=0;j<400;j++){
      const m=(lo+hi)/2,f=at(c,m);
      if(m===lo||m===hi)break;
      if(f===0){lo=hi=m;break}
      if(Math.sign(f)===Math.sign(at(c,lo)))lo=m;else hi=m;
    }
    roots.push((lo+hi)/2);
  }
  return dedup(roots);
}
function poly({coeff,realOnly=false}){
  size(coeff,3,5);coeff=coeff.map(num);check(coeff[0]!==0,'Hệ số đầu phải khác 0');
  const c=coeff.map(x=>x/coeff[0]);check(c.every(Number.isFinite),'Range ERROR');
  const real=realRoots(c).map(x=>num(x===0?0:x));
  let q=c.slice();const roots=[];
  for(const x of real.slice().sort((a,b)=>Math.abs(a)-Math.abs(b))){
    let t=c,mult=0;
    do {
      const u=[q[0]];
      for(let i=1;i<q.length-1;i++) u.push(q[i]+x*u[i-1]);
      q=u;roots.push({re:x,im:0});mult++;t=derivative(t);
    } while(q.length>1&&t.length>1&&closeToZero(t,x));
  }
  function pair(re,im){
    check(im>0,'Không tách được nghiệm phức');num(re);num(im);
    roots.push({re,im},{re,im:-im});
  }
  if(q.length===3)pair(-q[1]/2,Math.sqrt(Math.max(0,q[2]-q[1]**2/4)));
  else if(q.length===5){
    // Shift x = t - a/4, then factor the depressed quartic into conjugate pairs.
    const [,a,b,c0,d]=q,p=b-3*a*a/8,h=c0-a*b/2+a**3/8,k=d-a*c0/4+a*a*b/16-3*a**4/256;
    const z=Math.max(0,...realRoots([1,2*p,p*p-4*k,-h*h]));
    if(z===0){
      const w=Math.sqrt(Math.max(0,p*p-4*k));
      for(const sign of [-1,1])pair(-a/4,Math.sqrt((p+sign*w)/2));
    }else{
      const s=Math.sqrt(z);
      for(const sign of [-1,1])pair(-a/4+sign*s/2,Math.sqrt((p+z+sign*h/s)/2-z/4));
    }
  } else check(q.length===1,'Nghiệm quá gần nhau');
  check(roots.length===c.length-1,'Không đủ nghiệm');
  roots.sort((a,b)=>a.re-b.re||a.im-b.im);
  const extrema=c.length===3||c.length===4?realRoots(derivative(c)).filter(x=>!closeToZero(derivative(derivative(c)),x)).map(x=>[x,at(coeff,x)]):[];
  const lines=(realOnly?roots.filter(r=>r.im===0):roots).map(({re,im},i)=>'x'+(i+1)+' = '+fmt(re)+(im?(im>0?' + ':' − ')+fmt(Math.abs(im))+'i':''));
  if(!lines.length)lines.push('Không có nghiệm thực');
  extrema.forEach(([x,y])=>lines.push('Cực trị ('+fmt(x)+', '+fmt(y)+')'));
  return out(real,lines.join('\n'),{roots,extrema});
}
function inequality({coeff,sign,x}){
  check(['>','<','>=','<='].includes(sign),'Syntax ERROR');
  const roots=poly({coeff}).value,eq=sign.length===2;
  const ok=v=>sign[0]==='>'?v>0:v<0;
  const cuts=[-Infinity,...roots,Infinity],parts=[];
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i];
    const positive=a===-Infinity?ok(coeff[0]*(-1)**(coeff.length-1)):b===Infinity?ok(coeff[0]):ok(at(coeff,(a+b)/2));
    if(positive)parts.push([a,b]);
    if(eq&&isFinite(b))parts.push([b,b]);
  }
  const unions=[];
  for(const p of parts){
    const last=unions.at(-1);
    if(last&&eq&&last[1]===p[0])last[1]=p[1];else unions.push(p);
  }
  const text=unions.map(([a,b])=>a===b?'{'+fmt(a)+'}':a===-Infinity&&b===Infinity?'ℝ':
    (a===-Infinity?'(−∞':(eq?'[':'(')+fmt(a))+' ; '+(b===Infinity?'+∞)':fmt(b)+(eq?']':')'))).join(' ∪ ')||'∅';
  const intervals=unions.map(([a,b])=>[a===-Infinity?null:a,b===Infinity?null:b]);
  if(x===undefined)return out(intervals,text,{roots,closed:eq});
  num(x);return out(closeToZero(coeff,x)?eq:ok(at(coeff,x)),text,{intervals,roots,closed:eq});
}

function stats({x,y,freq,reg='linear',predictX,predictY}){
  size(x,1,y?(freq?53:80):(freq?80:160));x=x.map(num);
  if(y){size(y,x.length,x.length);y=y.map(num)}
  if(freq)size(freq,x.length,x.length);
  const w=freq?freq.map(f=>integer(f,0,1e9)):x.map(()=>1),n=sum(w);
  check(n>0);
  const total=fn=>sum(w.map((f,i)=>f*fn(i)));
  const moment=(v,d)=>total(i=>v[i]**d);
  function summary(values){
    const s=moment(values,1),mean=s/n,ss=total(i=>(values[i]-mean)**2),sd=Math.sqrt(ss/n);
    const data=values.map((v,i)=>[v,w[i]]).filter(p=>p[1]).sort((a,b)=>a[0]-b[0]);
    const nth=k=>{for(const [v,f] of data){if(k<f)return v;k-=f}};
    const med=(l,r)=>(nth(Math.floor((l+r)/2))+nth(Math.ceil((l+r)/2)))/2;
    return {n,sum:s,sum2:moment(values,2),mean,sd,variance:ss/n,sampleSd:n>1?Math.sqrt(ss/(n-1)):null,sampleVar:n>1?ss/(n-1):null,
      min:nth(0),Q1:n>1?med(0,Math.floor(n/2)-1):null,median:med(0,n-1),Q3:n>1?med(Math.ceil(n/2),n-1):null,max:nth(n-1)};
  }
  const res=summary(x),lines=[];
  function describe(q,name){
    for(const [label,val] of [['Σ'+name,q.sum],['Σ'+name+'²',q.sum2],[name+'̄',q.mean],['σ'+name,q.sd],['σ²'+name,q.variance],['s'+name,q.sampleSd],['s²'+name,q.sampleVar],['min '+name,q.min],['Q1',q.Q1],['Med',q.median],['Q3',q.Q3],['max '+name,q.max]])lines.push(label+' = '+fmt(val));
  }
  if(y){
    check(['linear','quadratic','log','exp','ab','power','inverse'].includes(reg),'Chọn mô hình hồi quy');
    res.y=summary(y);res.xy=total(i=>x[i]*y[i]);res.x3=moment(x,3);res.x4=moment(x,4);res.x2y=total(i=>x[i]**2*y[i]);
    const X=x.map(v=>num(reg==='inverse'?1/v:reg==='log'||reg==='power'?Math.log(v):v));
    const lny=['exp','ab','power'].includes(reg),Y=lny?y.map(v=>num(Math.log(v))):y;
    const mx=moment(X,1)/n,my=moment(Y,1)/n;
    const xx=total(i=>(X[i]-mx)**2),yy=total(i=>(Y[i]-my)**2),xy=total(i=>(X[i]-mx)*(Y[i]-my));
    if(reg==='quadratic'){
      const s=Math.sqrt(xx/n);check(s>0,'Dữ liệu suy biến');
      const z=x.map(v=>(v-mx)/s);
      const a=linear({A:series(3,r=>series(3,c=>moment(z,c+r))),B:series(3,r=>total(i=>z[i]**r*y[i]))});
      check(a.value,'Dữ liệu suy biến');
      const [c0,c1,c2]=a.value;
      res.c=c2/(s*s);res.b=c1/s-2*mx*res.c;res.a=c0-mx*c1/s+mx*mx*res.c;
    } else {
      check(xx>0,'Dữ liệu suy biến');
      const b=xy/xx,a=my-b*mx;
      res.b=reg==='ab'?Math.exp(b):b;res.a=lny?Math.exp(a):a;
      res.r=yy>0?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null;
    }
    const {a,b,c}=res;
    if(predictX!=null){
      const v=num(predictX);
      res.yHat=num(({linear:()=>a+b*v,quadratic:()=>a+b*v+c*v*v,log:()=>a+b*Math.log(v),exp:()=>a*Math.exp(b*v),ab:()=>a*b**v,power:()=>a*v**b,inverse:()=>a+b/v})[reg]());
    }
    if(predictY!=null){
      const v=num(predictY);
      res.xHat=reg==='quadratic'&&c?realRoots([c,b,a-v]):[num(({linear:()=>(v-a)/b,quadratic:()=>(v-a)/b,log:()=>Math.exp((v-a)/b),exp:()=>Math.log(v/a)/b,ab:()=>Math.log(v/a)/Math.log(b),power:()=>(v/a)**(1/b),inverse:()=>b/(v-a)})[reg]())];
    }
    for(const k of ['a','b','c','r','yHat','xHat','xy','x3','x4','x2y'])if(k in res) lines.push(k+' = '+show(res[k]));
  }
  lines.push('n = '+fmt(n));describe(res,'x');if(y)describe(res.y,'y');
  return out(res,lines.join('\n'));
}

// Normal tail via the series / continued fraction for the incomplete gamma Q(1/2,z²/2).
function tail(z){
  if(z>39)return 0;
  if(z===0)return .5;
  const x=z*z/2,scale=Math.exp(-x)*z/Math.sqrt(2*Math.PI);
  if(x<1.5){
    let term=1,total=1;
    for(let i=1;i<=80;i++){term*=x/(i+.5);total+=term;if(term<1e-17*total)break}
    return .5-scale*total;
  }
  let b=x+.5,c=1e290,d=1/b,h=d;
  for(let i=1;i<=160;i++){
    const an=-i*(i-.5);b+=2;d=1/(an*d+b);c=b+an/c;
    const ratio=d*c;h*=ratio;if(Math.abs(ratio-1)<2e-16)break;
  }
  return .5*scale*h;
}
const cdf=z=>z<0?tail(-z):1-tail(z);
function dist({op,x,mu=0,sigma=1,p,n,lo,hi,lambda}){
  if(Array.isArray(x)){
    size(x,1,45);
    const values=x.map(v=>dist({op,x:v,mu,sigma,p,n,lo,hi,lambda}).value);
    return out(values,values.map((a,i)=>fmt(x[i])+' → '+fmt(a)).join('\n'));
  }
  if(['normalPDF','normalCD','invNormal'].includes(op)){
    num(mu);check(num(sigma)>0);
    const z=x=>(num(x)-mu)/sigma;
    if(op==='normalPDF')return out(num(Math.exp(-.5*z(x)**2)/(Math.sqrt(2*Math.PI)*sigma)));
    if(op==='normalCD'){
      const a=z(lo),b=z(hi);check(a<=b);
      return out(Math.max(0,a>=0?tail(a)-tail(b):cdf(b)-cdf(a)));
    }
    check(num(p)>0&&p<1);
    let a=0,b=39;
    for(let i=0;i<80;i++){const m=(a+b)/2;if(tail(m)>Math.min(p,1-p))a=m;else b=m}
    return out(num(mu+sigma*(p===.5?0:p<.5?-a:a)));
  }
  const bin=op==='binomialPD'||op==='binomialCD';
  check(bin||op==='poissonPD'||op==='poissonCD','Syntax ERROR');
  const cumulative=op.endsWith('CD');
  if(bin){integer(n,0,100000);check(num(p)>=0&&p<=1)}
  else check(num(lambda)>=0);
  integer(x,0,bin?n:100000);
  if(!bin&&lambda===0)return out(+(cumulative||x===0));
  if(bin&&(p===0||p===1||n===0))return out(+(cumulative?x>=p*n:x===p*n));
  // Accumulate in log space to avoid losing all mass when P(0) underflows.
  let logMass=bin?n*Math.log1p(-p):-lambda,v=0;
  const logOdds=bin?Math.log(p)-Math.log1p(-p):Math.log(lambda);
  for(let i=0;i<=x;i++){
    if(i)logMass+=logOdds+(bin?Math.log(n-i+1):0)-Math.log(i);
    if(cumulative||i===x)v+=Math.exp(logMass);
  }
  return out(Math.min(1,v));
}
function ratio({terms}){
  size(terms,4,4);check(terms.filter(x=>x===null).length===1,'Cần đúng một ẩn');
  const j=terms.indexOf(null),[a,b,c,d]=terms.map(x=>x===null?1:num(x));
  check(b!==0&&d!==0);
  const x=num([b*c/d,a*d/c,a*d/b,b*c/a][j]);
  check((j!==1&&j!==3)||x!==0);
  return out(x,'x = '+fmt(x));
}
function table({f,g:second,start,end,step,options={},two=false}){
  check(typeof f==='string'&&f.trim()&&(!second||typeof second==='string'),'Syntax ERROR');
  num(start);num(end);num(step);
  check(step>0&&end>=start&&start+step!==start,'Range ERROR');
  const rows=Math.floor((end-start)/step+1e-11)+1;
  check(rows<=(second||two?30:45),'Range ERROR');
  const col=second?[f,second]:[f];
  const result=series(rows,i=>{
    const x=Number((start+i*step).toPrecision(15));
    return [x,...col.map(e=>{
      try{return num(g.TSAMath.evaluate(e,{...options,vars:{...options.vars,x}}).value)}
      catch(err){if(/Math ERROR|domain|zero|range/i.test(err.message))return null;throw err}
    })];
  });
  return out(result,show(result),{columns:second?['x','f(x)','g(x)']:['x','f(x)']});
}
function verify({expr,options={}}){
  const parts=String(expr).replaceAll('≤','<=').replaceAll('≥','>=').replaceAll('≠','!=').split(/(<=|>=|!=|=|<|>)/);
  check(parts.length>=3&&parts.length<=61&&parts.every(x=>x.trim()),'Syntax ERROR');
  const ops=parts.filter((_,i)=>i%2);
  check(!ops.some(x=>x[0]==='<')||!ops.some(x=>x[0]==='>'),'Syntax ERROR');
  const v=parts.filter((_,i)=>!(i%2)).map(x=>num(g.TSAMath.evaluate(x,options).value));
  const value=ops.every((op,i)=>{
    const a=v[i],b=v[i+1],same=Math.abs(a-b)<=1e-14*Math.max(Math.abs(a),Math.abs(b));
    return {'=':same,'!=':!same,'<':!same&&a<b,'>':!same&&a>b,'<=':same||a<b,'>=':same||a>b}[op];
  });
  return out(value,value?'True':'False',{values:v});
}

function base({input,from=10,to=10}){
  const bases=[2,8,10,16],lo=-2147483648,hi=2147483647;
  check(bases.includes(from)&&bases.includes(to),'Cơ số không hợp lệ');
  const s=String(input).replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');
  check(s.length>0&&s.length<500,'Syntax ERROR');
  const tokens=s.match(/xnor|and|xor|or|not|neg|[dhbo][0-9A-F]+|[A-F0-9]+|\S/gi)||[];
  let cursor=0;
  const rank={or:1,xor:1,xnor:1,and:2,'+':3,'-':3,'*':4,'/':4};
  function atom(){
    const t=tokens[cursor++];check(t,'Syntax ERROR');
    if(t==='('){const v=expression(1);check(tokens[cursor++]===')','Syntax ERROR');return v}
    if(/^(?:not|neg|-|\+)$/i.test(t)){
      if(t==='-'&&from===10&&tokens[cursor]==='2147483648'){cursor++;return lo}
      const a=atom();return integer(/^not$/i.test(t)?~a:t==='+'?a:-a,lo,hi);
    }
    const override=({d:10,h:16,o:8,b:2})[t[0]],radix=override||from;
    const raw=override?t.slice(1):t;
    check(raw.length&&[...raw.toUpperCase()].every(c=>'0123456789ABCDEF'.slice(0,radix).includes(c)),'Syntax ERROR');
    const unsigned=integer(parseInt(raw,radix),0,radix===10?hi:4294967295);
    return unsigned|0;
  }
  function expression(min){
    let v=atom();
    for(;;){
      const op=tokens[cursor]?.toLowerCase(),p=rank[op];
      if(!p||p<min)break;
      cursor++;const b=expression(p+1);
      if(op==='/')check(b!==0);
      v=integer(({or:()=>v|b,xor:()=>v^b,xnor:()=>~(v^b),and:()=>v&b,'+':()=>v+b,'-':()=>v-b,'*':()=>v*b,'/':()=>Math.trunc(v/b)})[op](),lo,hi);
    }
    return v;
  }
  const value=expression(1);check(cursor===tokens.length,'Syntax ERROR');
  return out(value,(to===10?value:value>>>0).toString(to).toUpperCase());
}

// Supplement separate from the twelve positions on the fx-580VN X menu.
function sheet({cells,options={}}){
  const valid=/^[A-E](?:[1-9]|[123]\d|4[0-5])$/;
  const value={},busy=new Set();
  check(cells&&typeof cells==='object'&&Object.keys(cells).length<=225,'Range ERROR');
  function read(cell){
    check(valid.test(cell),'Ô ngoài A1:E45');
    if(Object.hasOwn(value,cell))return value[cell];
    check(!busy.has(cell),'Tham chiếu vòng tại '+cell);busy.add(cell);
    const raw=String(cells[cell]??'').trim();check(raw.length<=300,'Range ERROR');
    const substitute=k=>'('+String(read(k)).replace('e','E')+')';
    const expr=raw.replace(/^=/,'').replace(/\$/g,'').replace(/\b(sum|mean|min|max|average)\(([A-E])(\d+):([A-E])(\d+)\)/gi,
      (_,op,c,r,d,s)=>{
        r=+r;s=+s;c=c.toUpperCase();d=d.toUpperCase();check(r<=s&&c<=d&&r>=1&&s<=45,'Range ERROR');
        const a=[];
        for(let j=c.charCodeAt();j<=d.charCodeAt();j++)for(let k=r;k<=s;k++)a.push(read(String.fromCharCode(j)+k));
        const v=({min:()=>Math.min(...a),max:()=>Math.max(...a),sum:()=>sum(a),mean:()=>sum(a)/a.length,average:()=>sum(a)/a.length})[op.toLowerCase()]();
        return '('+String(num(v)).replace('e','E')+')';
      }).replace(/\b[A-E]\d+\b/gi,k=>substitute(k.toUpperCase()));
    const v=raw?num(g.TSAMath.evaluate(expr,options).value):0;
    busy.delete(cell);return value[cell]=v;
  }
  for(const cell of Object.keys(cells))read(cell);
  return out(value,Object.entries(value).map(([k,v])=>k+' = '+fmt(v)).join('\n'));
}
const modes={matrix,vector,linear,poly,inequality,stats,dist,ratio,table,base,sheet,verify};
function run(mode,params){
  check(Object.hasOwn(modes,mode),'Chưa có chế độ này');
  return modes[mode](params);
}
g.TSAModes=Object.freeze({run,fmt,show});
})(globalThis);
