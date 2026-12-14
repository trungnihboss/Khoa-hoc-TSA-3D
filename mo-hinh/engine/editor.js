(function(g){
'use strict';
// Positions always refer to the source, even when rendered as nested MathML.
const functions='frac mixed root sqrt cbrt log ln abs sum prod integral diff sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh gcd lcm pol rec randint int intg rnd arg conj re im exp random deg rad gra dms nCr nPr factor divr'.split(' ');
const opening=new RegExp('(?:'+functions.join('|')+'|\\^)\\(|\\[');
const atom=/(PreAns|Ans|nCr|nPr|÷R|\^\(-1\)|\^[23]|random\(\)|^\S)/;
function boundaries(text) {
  const list=[0];let i=0;
  while(i<text.length){
    const rest=text.slice(i),token=rest.match(opening),single=rest.match(atom);
    i+=token?.index===0?token[0].length:single?.index===0?single[0].length:1;
    list.push(i);
  }
  return list;
}
function blocks(text){
  const list=[],stack=[];
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='('||c==='['){
      const fn=c==='['?'repeat':text.slice(0,i).match(/([a-zA-Z]+|\^)$/)?.[1]||'';
      const name=functions.includes(fn)||fn==='^'||fn==='repeat'?fn:'';
      const b={name,from:i-(c==='['?0:name.length),open:i,close:text.length,points:[i]};
      list.push(b);stack.push(b);
    }else if(c===','&&stack.length)stack.at(-1).points.push(i);
    else if((c===')'||c===']')&&stack.length)stack.pop().close=i;
  }
  for(const b of list)b.points.push(b.close);
  return list;
}
function lastAtom(s){
  let i=s.length;
  if(i===0||/[+−\-÷×*/(:,=^]$/.test(s))return '';
  if(s.endsWith(')')){
    const b=blocks(s).find(v=>v.close===i-1);
    if(b)return (b.name==='^'?lastAtom(s.slice(0,b.from)):'')+s.slice(b.from);
  }
  const f=s.match(/(?:\^[23]|[!%])$/)?.[0];
  if(f)return lastAtom(s.slice(0,-f.length))+f;
  return s.match(/(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?$|PreAns$|Ans$|[ABCDEFxyziMeπ]$/)?.[0]||'';
}
class Editor {
  constructor(text='',pos=text.length){this.text=text;this.pos=pos;this.undo=null;this.overwrite=false;this.wrapNext=false}
  snapshot(){return {text:this.text,pos:this.pos,overwrite:this.overwrite,wrapNext:this.wrapNext}}
  remember(){this.undo=this.snapshot()}
  restore(){if(this.undo){const u=this.undo;this.remember();Object.assign(this,u)}}
  set(text,pos=text.length){
    if(typeof text!=='string'||text.length>500)throw Error('Stack ERROR');
    if(text.includes('\n'))text=text.replace(/\r?\n/g,' ');
    this.remember();this.text=text;this.pos=Math.min(text.length,Math.max(0,pos));this.wrapNext=false;
  }
  move(key){
    const p=this.pos,points=boundaries(this.text),list=blocks(this.text);
    if(key==='LEFT'){this.pos=points.filter(v=>v<p).at(-1)??this.text.length;return true}
    if(key==='RIGHT'){this.pos=points.find(v=>v>p)??0;return true}
    for(const b of list.reverse()){
      if(b.open>=p||b.close<p)continue;
      const ix=b.points.findIndex(q=>q>=p);
      const dir=key==='UP'?-1:1;
      if(ix+dir>=1&&ix+dir<b.points.length){this.pos=b.points[ix+dir];return true}
      if(b.name==='^'&&dir===1){this.pos=b.from;return true}
    }
    return false;
  }
  erase(){
    const p=this.pos,s=this.text;
    if(!p)return;
    const b=blocks(s).reverse().find(b=>b.open+1===p||b.close+1===p||b.points.slice(1,-1).includes(p-1));
    if(b&&(b.open+1===p||!s.slice(b.open+1,b.close).replaceAll(',',''))){
      const inner=s.slice(b.open+1,b.close).replaceAll(',','');
      this.set(s.slice(0,b.from)+inner+s.slice(b.close+1),b.from);return;
    }
    if(b&&b.close+1===p&&b.name){this.pos--;return}
    if(s[p-1]===','&&b?.name){this.pos--;return}
    const last=boundaries(s).filter(i=>i<p).at(-1)??p-1;
    this.set(s.slice(0,last)+s.slice(p),last);
  }
  put(text,offset=text.length,back=0){
    const p=this.pos,tail=this.text.slice(p+(this.overwrite&&text.length===1?1:0));
    if(text===tail[0]&&[',',')',']'].includes(text)){this.pos++;return}
    this.set(this.text.slice(0,p-back)+text+tail,p-back+offset);
  }
  insert(key,line=false){
    const s=this.text,p=this.pos,prev=lastAtom(s.slice(0,p)),r=s.slice(p);
    const map={'x²':'^2','x³':'^3','inv':'^(-1)','(-)':'-','EXP':'E','Ran#':'random()','Π':'prod','Σ':'sum','∫':'integral','d/dx':'diff',
      '³√':'cbrt','√':'sqrt','ⁿ√':'root','sin⁻¹':'asin','cos⁻¹':'acos','tan⁻¹':'atan','Abs':'abs','Pol':'pol','Rec':'rec','Rnd':'rnd','RanInt':'randint','Int':'int','Intg':'intg','GCD':'gcd','LCM':'lcm','a b/c':'mixed','(▢)':'repeat','x!':'!','DMS':'°','10ˣ':'10^','eˣ':'e^','x^□':'^','log₁₀':'log10'};
    let tok=Object.hasOwn(map,key)?map[key]:key;
    if(tok==='repeat'){const pre=/\d*\.\d*$/.test(s.slice(0,p))?'':/\d$/.test(s.slice(0,p))?'.':'0.';this.put(pre+'[]',pre.length+1);return}
    if(tok==='log10'){this.put(line?'log(':'log()',4);return}
    if(tok==='EXP'||tok==='E'&&key==='EXP'){this.put(/\d$/.test(s.slice(0,p))?'E':'1E');return}
    if(!line&&['^','^2','^3','^(-1)'].includes(tok)&&prev.includes('^')){
      const postfix=tok==='^'?'^()':tok,wrapped='('+prev+')'+postfix;
      this.put(wrapped,wrapped.length-(tok==='^'?1:0),prev.length);return;
    }
    if(tok==='^'||tok==='10^'||tok==='e^'){
      if(tok==='^'&&!prev&&p===0)throw Error('Thiếu cơ số');
      this.put(line?tok:tok+'()',line?tok.length:tok.length+1);return;
    }
    if(tok==='('&&!line){this.put('()',1);return}
    if(functions.includes(tok)&&!['nCr','nPr'].includes(tok)){
      if(line){this.put(tok+'(');return}
      const n=({frac:2,mixed:3,root:2,log:2,sum:3,prod:3,integral:3,diff:2,pol:2,rec:2,randint:2,lcm:2,gcd:2,dms:3,divr:2})[tok]||1;
      const left=['frac','mixed','root'].includes(tok)?prev:'';
      const wrap=this.wrapNext&&r?lastAtom(r.match(/^[\d.]+|^[A-Fxyz]/)?.[0]||''):'';
      const chunk=tok+'('+left+wrap+','.repeat(n-1)+')';
      if(wrap){this.set(s.slice(0,p-left.length)+chunk+s.slice(p+wrap.length),p-left.length+chunk.length);return}
      this.put(chunk,tok.length+1+left.length+(left?1:0),left.length);return;
    }
    if(tok===')'&&r[0]!==')'&&!line){
      const b=blocks(s).reverse().find(v=>v.open<p&&v.close>=p&&v.close<s.length);
      if(b){this.pos=b.close+1;return}
    }
    this.put(tok);
  }
  expression(){
    let depth=0;
    for(const c of this.text){if(c==='(')depth++;if(c===')')depth--;if(depth<0)break}
    return this.text+')'.repeat(Math.max(0,depth));
  }
}
g.TSAEditor={Editor,blocks,functions,boundaries};
})(globalThis);
