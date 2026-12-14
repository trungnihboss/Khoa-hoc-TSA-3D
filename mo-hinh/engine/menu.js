(function(g){
'use strict';
const {modes,variables,kById,constants,conversions,eng}=g.TSAKeys;
const L=(title,labels,action,values=labels,cols=1,per=4)=>({title,items:labels.map((label,i)=>({label,action,value:values[i]})),cols,per,index:0});
const sub=(title,labels,values)=>L(title,labels,'submenu',values);
const set=(title,labels,key,values=labels)=>L(title,labels,'set',values.map(v=>[key,v]));
const choose=(title,labels,values=labels)=>L(title,labels,'insert',values,2,6);
const toggle=(title,key)=>set(title,['Bật','Tắt'],key,[true,false]);
const list=(title,dict,action='choice')=>L(title,Object.values(dict),action,Object.keys(dict));
const group=(title,dict,prefix)=>sub(title,Object.keys(dict),Object.keys(dict).map(k=>prefix+k));
function make(name,s){
  const config=s.settings;
  if(name==='MENU'){
    const m=L('MENU',modes.map(x=>x.name),'mode',modes.map(x=>x.id),4,8);m.index=Math.max(0,modes.findIndex(x=>x.id===s.mode));m.main=true;return m;
  }
  if(name.startsWith('const/')){
    const k=name.slice(6),d=constants[k];
    return L(k,Object.keys(d),'insert',Object.values(d).map(v=>'('+String(v).replace('e','E')+')'),3,9);
  }
  if(name.startsWith('conv/')){
    const k=name.slice(5),pairs=conversions[k],items=pairs.flatMap(([a,b,f,offset=0])=>[
      {label:a+'→'+b,action:'convert',value:[f,offset,false]},{label:b+'→'+a,action:'convert',value:[f,offset,true]}]);
    return {title:k,items,index:0,cols:2,per:6};
  }
  if(name.startsWith('reset/'))return L('Xác nhận đặt lại?', ['Đồng ý','Hủy'],'reset',[name.slice(6),'cancel']);
  const menus={
    SETUP:()=>sub('SETUP',['Nhập / Xuất','Đơn vị góc','Định dạng số','Ký hiệu kỹ thuật','Phân số','Số phức','Tần số thống kê','Nghiệm phức','Bảng giá trị','Số tuần hoàn','Dấu thập phân','Tách chữ số','Ngôn ngữ','Độ tương phản'],
      ['io','angle','format','eng','fraction','polar','freq','roots','table','repeat','mark','group','language','contrast']),
    io:()=>set('Nhập / Xuất',['MathI/MathO','MathI/DecimalO','LineI/LineO','LineI/DecimalO'],'io'),
    angle:()=>set('Đơn vị góc',['Độ (D)','Radian (R)','Gradian (G)'],'angle',['DEG','RAD','GRA']),
    format:()=>sub('Định dạng số',['Fix','Sci','Norm'],['FIX','SCI','norm']),
    norm:()=>set('Norm',['Norm 1','Norm 2'],'format',['NORM1','NORM2']),
    eng:()=>toggle('Ký hiệu kỹ thuật','eng'),fraction:()=>set('Phân số',['a b/c','d/c'],'mixed',[true,false]),
    polar:()=>set('Số phức',['a + bi','r ∠ θ'],'polar',[false,true]),freq:()=>toggle('Tần số thống kê','freq'),
    roots:()=>toggle('Nghiệm phức','complexRoots'),table:()=>set('Bảng giá trị',['f(x)','f(x), g(x)'],'two',[false,true]),
    repeat:()=>toggle('Số tuần hoàn','repeat'),mark:()=>set('Dấu thập phân',['Chấm','Phẩy'],'mark',['.',',']),
    group:()=>toggle('Tách chữ số','group'),language:()=>set('LCD',['English','Tiếng Việt'],'language',['EN','VI']),
    contrast:()=>({...set('Tương phản',['1','2','3','4','5','6','7','8','9'],'contrast',[1,2,3,4,5,6,7,8,9]),cols:3,per:9,index:config.contrast-1}),
    RESET:()=>sub('RESET',['Cài đặt','Bộ nhớ','Tất cả'],['reset/settings','reset/memory','reset/all']),
    CONST:()=>group('CONST',constants,'const/'),CONV:()=>group('CONV',conversions,'conv/'),
    OPTN:()=>{
      if(s.form&&g.TSAForms.choices[s.mode])return list('Chọn phép tính',g.TSAForms.choices[s.mode]);
      if(s.mode==='complex')return choose('Số phức',['Arg','Conjg','ReP','ImP','∠','i','→ r∠θ','→ a+bi'],['arg','conj','re','im','∠','i','polarOut','rectOut']);
      if(s.mode==='base')return choose('Base-N',['and','or','xor','xnor','Not','Neg','d','h','b','o']);
      if(s.mode==='verify')return choose('So sánh',['=','≠','>','<','≥','≤']);
      if(s.mode==='table')return menus.table();
      return sub('OPTN',['Hàm hyperbolic','Đơn vị góc','Ký hiệu kỹ thuật'],['hyp','unit','symbols']);
    },
    hyp:()=>choose('Hyperbolic',['sinh','cosh','tanh','asinh','acosh','atanh']),
    unit:()=>choose('Đơn vị góc',['°','ʳ','ᵍ']),
    symbols:()=>choose('Ký hiệu',Object.keys(eng),Object.values(eng).map(n=>'×10^('+n+')')),
    equation:()=>list('Phương trình',g.TSAForms.choices.equation),
    degree:()=>({...L('Chọn bậc / số ẩn',['2','3','4'],'degree',[2,3,4]),numbered:true}),
    solveVar:()=>L('Giải theo biến',s.solveVars,'solveVar',s.solveVars,2,6),
    memory:()=>L('RECALL',variables.map(v=>v+' = '+g.TSAMemory.exact(s.memory[v])),'recall',variables,2,6)
  };
  if(name==='FIX'||name==='SCI')return {...L(name+' · 0–9',Array.from({length:10},(_,i)=>String(i)),'digits',Array.from({length:10},(_,i)=>[name,i]),5,10),numbered:true};
  if(menus[name])return menus[name]();
  if(g.TSAForms.choices[name])return list('Chọn phép tính',g.TSAForms.choices[name]);
  throw Error('Menu không khả dụng');
}
function offset(m){return m.main?(m.index>=8?4:0):Math.floor(m.index/m.per)*m.per}
function code(m,i){return m.main?modes[i].code:m.numbered?m.items[i].label:String(i-offset(m)+1)}
function navigate(s,key){
  const m=s.menu,n=m.items.length;
  if(['UP','DOWN','LEFT','RIGHT'].includes(key)){
    if(m.cols===1&&key==='LEFT')return {action:'back'};
    const d=m.main?{UP:-4,DOWN:4,LEFT:-1,RIGHT:1}[key]:
      m.cols===1?{UP:-m.per,DOWN:m.per,RIGHT:1}[key]:{UP:-m.cols,DOWN:m.cols,LEFT:-1,RIGHT:1}[key];
    const j=m.index+d;m.index=m.main?(j+n)%n:j<0?Math.floor((n-1)/m.per)*m.per:j>=n?0:j;return;
  }
  if(key==='=')return m.items[m.index];
  const v=kById[key]?.alpha;
  if(m.title==='RECALL'&&variables.includes(v))return {action:'recall',value:v};
  let k=m.main&&['A','B','C'].includes(v)?v:key;
  const base=offset(m);
  const i=m.items.findIndex((it,i)=>code(m,i)===k&&(m.main||i>=base&&i<base+m.per));
  if(i>=0)return m.items[i];
}
g.TSAMenu={make,navigate,offset,code};
})(globalThis);
