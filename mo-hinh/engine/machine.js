(function(g){
'use strict';
const {Editor}=g.TSAEditor,{kById,aliases,variables,modes}=g.TSAKeys;
const mem=g.TSAMemory,F=g.TSAForms,M=g.TSAMenu;
const clone=x=>JSON.parse(JSON.stringify(x));
const syntax=()=>{throw Error('Syntax ERROR')};
const eq=x=>String(x).replaceAll('−','-').replaceAll('×','*').replaceAll('÷','/').replaceAll(' ','');
const escNum=x=>String(x).replace('e','E');
function variableNames(expr){
  const src=expr.replace(/(?:\d|\.)E[+-]?\d+/g,'').replace(/PreAns|Ans|nCr|nPr|[A-Za-z]+(?=\()/g,m=>/^[ABCDEFxyzM]$/.test(m)?m:'');
  return variables.filter(k=>src.includes(k));
}
const fresh=()=>({
  version:1,mode:'calc',editor:new Editor(),memory:mem.empty(),settings:mem.defaults(),power:true,
  history:[],hist:-1,form:null,menu:null,parents:[],modifier:'',result:null,finished:false,prompt:null,
  error:'',notice:'',approx:false,special:'',mixed:null,statements:[],lastInput:'',base:10,engExp:null
});
class Machine{
  constructor(data){this.s=fresh();if(data)this.load(data)}
  save(){return clone(this.s)}
  load(data){
    const v=clone(data);
    if(v.version!==1||!v.editor||typeof v.editor.text!=='string'||!v.memory||!v.settings||!Array.isArray(v.history)||!['sheet',...modes.map(m=>m.id)].includes(v.mode))throw Error('Bản lưu không hợp lệ');
    v.editor=Object.assign(new Editor(),v.editor);
    this.s=v;return this;
  }
  reset(){this.s=fresh();return this}
  options(){const s=this.s;return {...s.settings,vars:s.memory,complex:s.mode==='complex'}}
  calculateScalar(e){
    if(this.s.mode!=='calc'&&/PreAns/i.test(e))throw Error('PreAns chỉ dùng trong Tính thường');
    return g.TSAMath.evaluate(e,this.options());
  }
  open(name,sub=false){
    const s=this.s;
    if(sub&&s.menu)s.parents.push(s.menu);else s.parents=[];
    s.menu=M.make(name,s);s.modifier='';
  }
  clearResult(){
    Object.assign(this.s,{finished:false,result:null,hist:-1,approx:false,special:'',mixed:null,engExp:null,statements:[]});
  }
  clear(){
    const s=this.s;this.clearResult();
    Object.assign(s,{error:'',modifier:'',notice:'',editor:new Editor(),prompt:null,menu:null,parents:[]});
  }
  mode(id,interactive=false){
    if(!modes.some(m=>m.id===id)&&id!=='sheet')throw Error('Chế độ không hợp lệ');
    const s=this.s;
    mem.change(s,id);this.clear();s.form=null;s.base=10;s.history=[];s.hist=-1;
    if(!['calc','complex','base','verify'].includes(id)){
      this.configure();
      if(interactive&&F.choices[id])this.open(id);
    }
  }
  configure(op,degree=2,keep=false){
    const s=this.s,old=s.form;
    this.clear();
    s.form=F.create(s.mode,s.settings,op,degree);
    if(old&&old.mode===s.mode){
      s.form.slots=old.slots;
      if(keep)for(const k of Object.keys(s.form.values))if(Object.hasOwn(old.values,k))s.form.values[k]=old.values[k];
    }
    this.field(0);
  }
  field(i,edit=false){
    const s=this.s,f=s.form;
    if(!f?.fields[i])return;
    this.clearResult();s.error='';f.index=i;f.dirty=edit;
    s.editor=new Editor(f.values[f.fields[i].id]);f.display=0;
  }
  sync(){
    const s=this.s;
    if(s.form&&!s.prompt){const f=s.form;f.values[f.fields[f.index].id]=s.editor.text;f.dirty=true}
  }
  input(text,pos=text.length){
    const s=this.s;
    if(!s.power)return;
    this.clearResult();s.menu=null;s.modifier='';s.error='';s.notice='';
    if(s.prompt)s.prompt.confirmed=false;
    s.editor.set(text,pos);this.sync();
  }
  formRun(){
    const s=this.s;
    try{
      const r=F.run(s.form,this.options(),s.settings);
      s.form.display=0;s.finished=true;s.error='';s.result=r;s.special='';s.menu=null;s.modifier='';
      if(typeof r.value==='number')mem.answer(s,this.calculateScalar(escNum(r.value)));
      return r;
    }catch(err){this.field(s.form.index,true);s.error=err.message;return null}
  }
  select({action,value}){
    const s=this.s;
    if(action==='back'){s.menu=s.parents.pop()||null;return}
    if(action==='submenu'){this.open(value,true);return}
    s.menu=null;s.parents=[];s.modifier='';
    switch(action){
      case 'mode':return this.mode(value,true);
      case 'set':{
        const [k,v]=value;s.settings[k]=v;
        if(k==='io'){s.history=[];this.clear();if(s.form)this.field(0)}
        if(k==='format')s.settings.digits=10;
        if(k==='freq'&&s.mode==='stats'||k==='two'&&s.mode==='table')this.configure(s.form.op,s.form.degree,k==='two');
        s.notice=String(v===true?'Bật':v===false?'Tắt':v);return;
      }
      case 'digits':s.settings.format=value[0];s.settings.digits=value[1];s.notice=value.join(' ');return;
      case 'reset':
        if(value==='all')this.reset();
        if(value==='settings'){s.settings=mem.defaults();this.mode('calc')}
        if(value==='memory'){s.memory=mem.empty();this.clear();if(s.form)this.field(0)}
        if(value!=='cancel')this.s.notice='Đã đặt lại';return;
      case 'insert':
        if(value==='polarOut'||value==='rectOut'){s.settings.polar=value==='polarOut';return}
        return this.insert(value);
      case 'convert':{
        const [f,off,reverse]=value,expr=s.finished?'Ans':s.editor.expression()||'Ans';
        this.input(reverse?'('+expr+')÷('+escNum(f)+')−('+off+')':'(('+expr+')+('+off+'))×('+escNum(f)+')');
        return;
      }
      case 'recall':this.input(value);return this.compute();
      case 'solveVar':return this.startPrompt('solve',value);
      case 'choice':
        this.configure(value,s.form?.degree||2,true);
        if(['equation','inequality'].includes(s.mode))this.open('degree');
        return;
      case 'degree':this.configure(s.form.op,value);return;
    }
  }
  startPrompt(type,target='x'){
    const s=this.s,expr=s.editor.expression(),solve=type==='solve';
    if((solve&&s.mode!=='calc')||!['calc','complex'].includes(s.mode))throw Error('Không dùng trong chế độ này');
    const symbols=variableNames(expr);
    if(!symbols.length)throw Error('Variable ERROR');
    if(solve&&!symbols.includes(target))target=symbols[0];
    const free=solve?symbols.filter(k=>k!==target).concat(target):symbols;
    if(!solve){
      const defined=new Set(),needed=new Set();
      for(const st of expr.split(':')){
        const m=st.match(/^\s*([ABCDEFxyzM])\s*=(.*)$/);
        for(const k of variableNames(m?m[2]:st))if(!defined.has(k))needed.add(k);
        if(m)defined.add(m[1]);
      }
      free.splice(0,free.length,...symbols.filter(k=>needed.has(k)));
      if(!free.length)return this.compute();
    }
    this.clearResult();s.prompt={type,expr,free,index:0,target,confirmed:false};
    s.editor=new Editor();
  }
  confirm(){
    const s=this.s,p=s.prompt,key=p.free[p.index],solving=p.type==='solve'&&key===p.target;
    const input=s.editor.expression(),v=input?this.calculateScalar(input):s.memory[key];
    if(!solving&&!p.confirmed&&input){
      s.memory[key]=v;p.confirmed=true;s.editor=new Editor();return;
    }
    if(++p.index<p.free.length){p.confirmed=false;s.editor=new Editor();return}
    const expr=p.expr;
    s.editor=new Editor(expr);s.prompt=null;
    if(p.type==='calc')return this.compute();
    const opts=this.options(),t=p.target;
    // Swap the selected variable with x only in variable tokens.
    let equation=expr;
    if(t!=='x'){
      equation=equation.replace(/PreAns|Ans|[a-zA-Z]+(?=\()|[A-FxyzM]/g,m=>m===t?'x':m==='x'?t:m);
      opts.vars={...s.memory,[t]:s.memory.x};
    }
    const root=g.TSAMath.solve(equation,mem.raw(v),opts),r=this.calculateScalar(escNum(root.value));
    delete r.realTerms;delete r.imaginaryTerms;r.precision='approximate';r.exact=r.decimal;
    s.memory[t]=r;
    this.finish(expr,r,false);s.special=t+' ≈ '+r.decimal+'\nL−R = '+g.TSAModes.fmt(root.residual);s.root=root;
  }
  finish(expr,r,approx){
    const s=this.s;
    mem.answer(s,r);
    Object.assign(s,{result:r,finished:true,special:'',approx:!!approx||s.settings.io.endsWith('DecimalO')||(/\d\.\d/.test(expr)&&!expr.includes('['))||(/^-?\d+\/?\d*$/.test(r.exact)&&r.exact.replace('-','').length>10)||s.settings.io.startsWith('Line')&&/[π√]/.test(r.exact),hist:-1,mixed:null,engExp:null,lastInput:expr});
    if(['calc','complex','base'].includes(s.mode)){
      s.history.push({expr,result:r,answer:mem.display(s)});
      if(s.history.length>64)s.history.shift();
    }
    if(r.factors)s.special=r.factors;
  }
  compute(approx=false){
    const s=this.s;
    if(s.prompt)return this.confirm();
    if(s.form){
      const f=s.form;
      if(s.finished){this.field(0);return}
      if(f.index<f.fields.length-1){this.field(f.index+1);return}
      return this.formRun();
    }
    const exp=s.editor.expression();
    if(!exp.trim())return;
    if(s.mode==='base'){
      const r=g.TSAModes.run('base',{input:exp,from:s.base,to:s.base});
      this.finish(exp,this.calculateScalar(String(r.value)),false);s.special=r.text;return;
    }
    if(s.mode==='verify'){
      if(s.finished&&s.result?.value===1){this.input(exp.split(/(?:<=|>=|!=|[<>=≠≤≥])/).at(-1));return}
      const r=g.TSAModes.run('verify',{expr:exp,options:this.options()});
      this.finish(exp,this.calculateScalar(r.value?'1':'0'),false);s.special=r.text;return;
    }
    if(!s.statements.length){
      const parts=exp.split(':');if(parts.some(x=>!x.trim()))syntax();s.statements=parts;
    }
    const expr=s.statements[0],assign=expr.match(/^\s*([A-FxyzM])\s*=(.+)$/);
    const r=this.calculateScalar(assign?assign[2]:expr);
    if(assign)s.memory[assign[1]]=r;
    s.statements.shift();this.finish(expr,r,approx);
    if(assign)s.special=assign[1]+' = '+mem.exact(r);
  }
  recall(i){
    const s=this.s,record=s.history[i];if(!record)return;
    this.clear();s.editor=new Editor(record.expr);s.hist=i;s.result=record.result;s.finished=true;
  }
  insert(key){
    const s=this.s,ops=['+','−','×','÷','x²','x³','inv','x^□','x!','!','%','nPr','nCr','÷R','∠'];
    if(s.form&&(!s.form.dirty||s.finished)){this.field(s.form.index,true);s.editor=new Editor()}
    if(s.finished){
      const auto=ops.includes(key)||key.startsWith('×10^');
      const base=s.mode==='base'?s.special:'Ans';this.clearResult();s.editor=new Editor(auto?base:'');
    }
    if(s.prompt?.confirmed)s.prompt.confirmed=false;
    if(key==='=')s.editor.put('=');
    else if(key==='E')s.editor.put('E');
    else s.editor.insert(key,s.settings.io.startsWith('Line'));
    this.sync();
  }
  applyMemory(key,v){
    const s=this.s,r=s.finished?s.result:this.calculateScalar(s.editor.expression()||'Ans');
    if(!r||typeof r.value!=='number')throw Error('Math ERROR');
    if(key==='STO'){
      if(!variables.includes(v))throw Error('Chọn biến A–F, x, y, z hoặc M');
      if(!s.finished)this.finish(s.editor.text,r,false);
      s.memory[v]=r;s.notice='→ '+v;
    }else{
      const next=g.TSAMath.evaluate('M'+(key==='M+'?'+':'-')+'Ans',{...this.options(),vars:{...s.memory,Ans:r}});
      if(!s.finished)this.finish(s.editor.text,r,false);
      s.memory.M=next;s.notice='M = '+mem.exact(next);
    }
  }

  press(input){
    const s=this.s;
    try{this.step(input)}catch(e){s.error=e.message;s.modifier='';s.statements=[]}
    return this.save();
  }
  step(input){
    const s=this.s,k=Object.hasOwn(aliases,input)?aliases[input]:input;
    if(k==='ON'){s.power=true;s.history=[];this.clear();if(s.form)this.field(0);return}
    if(!s.power)return;
    const meta=kById[k],mod=s.modifier;s.notice='';
    if(s.error){
      if(k==='AC'){this.clear();if(s.form)this.field(0);return}
      s.error='';s.finished=false;s.result=null;
      if(k==='LEFT'||k==='RIGHT'){s.editor.pos=Math.max(0,s.editor.text.length-(k==='LEFT'?1:0));return}
    }
    if(s.menu){
      if(k==='AC'){s.menu=null;s.parents=[];return}
      if(k==='MENU'){this.open('MENU');return}
      const item=M.navigate(s,k);if(item)this.select(item);return;
    }
    if(k==='SHIFT'||k==='ALPHA'){s.modifier=mod===k?'':k;return}
    s.modifier='';
    if(mod==='STO'&&k!=='AC')return this.applyMemory('STO',variables.includes(meta?.alpha)?meta.alpha:k);
    const shifted=mod==='SHIFT'&&meta?.shift,alpha=mod==='ALPHA'&&meta?.alpha;
    let key=shifted||alpha||k;
    if(!mod&&s.mode==='base'&&meta?.base){
      s.base=({DEC:10,HEX:16,BIN:2,OCT:8})[meta.base];
      if(s.finished)s.special=g.TSAModes.run('base',{input:String(s.result.value),from:10,to:s.base}).text;
      return;
    }
    if(!mod&&s.mode==='base'&&/^[A-F]$/.test(meta?.alpha))key=meta.alpha;
    if(!mod&&s.mode==='complex'&&k==='ENG')key='i';
    if(key==='log'&&shifted)key='log₁₀';
    if(alpha==='=')return this.insert('=');
    if(['MENU','SETUP','CONST','CONV','RESET','OPTN'].includes(key))return this.open(key);
    if(key==='RECALL')return this.open('memory');
    if(key==='AC'){
      if(s.prompt){const prev=s.prompt.expr;this.clear();s.editor=new Editor(prev);return}
      if(s.form){this.field(s.form.index,true);s.editor=new Editor();this.sync();return}
      return this.clear();
    }
    if(key==='OFF'){this.clear();s.power=false;return}
    if(key==='STO'){s.modifier='STO';return}
    if(key==='M+'||key==='M−')return this.applyMemory(key);
    if(key==='CALC'||key==='SOLVE'){
      if(s.prompt)return this.confirm();
      if(key==='SOLVE'){
        const names=variableNames(s.editor.expression());
        if(names.length>1){s.solveVars=names;return this.open('solveVar')}
      }
      return this.startPrompt(key==='CALC'?'calc':'solve');
    }
    if(key==='='||key==='≈')return this.compute(key==='≈');
    if(key==='DEL'||key==='UNDO'){
      if(s.finished)this.clearResult();
      if(key==='UNDO')s.editor.restore();else s.editor.erase();
      this.sync();return;
    }
    if(key==='INS'){
      if(s.settings.io.startsWith('Line')){s.editor.overwrite=!s.editor.overwrite;s.notice=s.editor.overwrite?'Ghi đè':'Chèn'}
      else{s.editor.wrapNext=!s.editor.wrapNext;s.notice=s.editor.wrapNext?'Chọn hàm bọc giá trị':''}
      return;
    }
    if(['UP','DOWN','LEFT','RIGHT'].includes(key)){
      const vertical=key==='UP'||key==='DOWN';
      if(s.form&&s.finished&&vertical){
        const f=s.form,count=s.result.text.split('\n').length;
        f.display=Math.min(count-1,Math.max(0,f.display+(key==='UP'?-1:1)));return;
      }
      if(vertical&&(s.finished||!s.editor.move(key))){
        if(s.form){
          const f=s.form;this.field((f.index+f.fields.length+(key==='UP'?-1:1))%f.fields.length);return;
        }
        if(s.history.length){
          const i=s.hist<0?s.history.length-1:s.hist+(key==='UP'?-1:1);
          this.recall((i+s.history.length)%s.history.length);
        }
      }else if(!vertical){
        if(s.finished){this.clearResult();s.editor.pos=key==='LEFT'?s.editor.text.length:0}
        else s.editor.move(key);
      }
      return;
    }
    if(['S⇔D','a⇔d','FACT','ENG','∠ ←'].includes(key)||key==='DMS'&&s.finished){
      if(key==='∠ ←'&&s.mode==='complex'&&!s.finished)return this.insert('∠');
      if(!s.finished||typeof s.result?.value!=='number'){s.notice='Cần kết quả trước';return}
      const r=s.result,raw=r.value;
      if(key==='a⇔d'){s.special='';s.approx=false;s.mixed=!(s.mixed??s.settings.mixed);return}
      if(key==='S⇔D'){
        const rep=s.settings.repeat?mem.recurring(r.exact):null;
        if(s.special){s.approx=s.special===rep;s.special=''}
        else if(!s.approx&&rep)s.special=rep;
        else s.approx=!s.approx;
        return;
      }
      if(key==='FACT'){s.special=this.calculateScalar('factor(Ans)').factors;return}
      if(key==='DMS'){s.special=s.special?'':mem.dms(raw);return}
      if(r.im)throw Error('Math ERROR');
      const e=s.engExp==null?(raw?Math.floor(Math.log10(Math.abs(raw))/3)*3:0):s.engExp+(key==='ENG'?-3:3);
      if(Math.abs(e)>99)throw Error('Range ERROR');
      s.engExp=e;s.special=g.TSAModes.fmt(raw/10**e)+'×10^('+e+')';return;
    }
    if(key==='PreAns'&&s.mode!=='calc')throw Error('PreAns chỉ dùng trong Tính thường');
    if(typeof key!=='string'||key.length>22)syntax();
    return this.insert(key);
  }
  run(sequence){for(const k of sequence){this.press(k);if(this.s.error)break}return this.save()}
  display(){return this.s.error||mem.display(this.s)}
}
g.TSAState={Machine,variableNames,clone,eq};
})(globalThis);
