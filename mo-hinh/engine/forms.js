(function(g){
'use strict';
const matrix={det:'Định thức',inv:'Nghịch đảo',multiply:'A × B',add:'A + B',subtract:'A − B',transpose:'Chuyển vị',power:'Lũy thừa Aⁿ',scale:'n × A',ref:'Bậc thang',rref:'Bậc thang rút gọn'};
const vector={dot:'Tích vô hướng',cross:'Tích có hướng',angle:'Góc giữa A và B',norm:'Độ dài',unit:'Vectơ đơn vị',add:'A + B',subtract:'A − B',scale:'n × A'};
const statistics={single:'Một biến',linear:'y = a + bx',quadratic:'y = a + bx + cx²',log:'y = a + b ln(x)',exp:'y = a e^(bx)',ab:'y = a b^x',power:'y = a x^b',inverse:'y = a + b/x'};
const distribution={normalPDF:'Mật độ chuẩn · PD',normalCD:'Xác suất chuẩn · CD',invNormal:'Phân vị chuẩn',binomialPD:'Nhị thức · PD',binomialCD:'Nhị thức · CD',poissonPD:'Poisson · PD',poissonCD:'Poisson · CD'};
const choices={matrix,vector,stats:statistics,dist:distribution,equation:{linear:'Hệ tuyến tính',poly:'Đa thức'},inequality:{'>':'P(x) > 0','<':'P(x) < 0','>=':'P(x) ≥ 0','<=':'P(x) ≤ 0'},ratio:{right:'A : B = x : D',last:'A : B = C : x'}};
const field=(id,name,example='',init='',kind='scalar',optional=false)=>({id,name,example,init,kind,optional});
const list=(id,name,example,optional=false)=>field(id,name,example,'','list',optional);
const grid=(id,name)=>field(id,name,'2, 1 ; 1, −1','','grid');
function schema(mode,op,t,degree=2){
  const f=field;
  if(mode==='vector'||mode==='matrix'){
    const operand=k=>mode==='matrix'?grid(k,'Mat'+k):list(k,'Vct'+k,k==='A'?'1, 2, 3':'4, 5, 6');
    const fields=[operand('A')];
    if(['add','subtract','multiply','dot','cross','angle'].includes(op))fields.push(operand('B'));
    if(['power','scale'].includes(op))fields.push(f('n','n','2'));
    return fields;
  }
  if(mode==='stats'){
    const a=[list('x','Dữ liệu x','1, 2, 3, 4')];
    if(op!=='single')a.push(list('y','Dữ liệu y','2, 4, 6, 8'));
    if(t.freq)a.push(list('freq','Tần số','1, 2, 1, 3'));
    if(op!=='single')a.push(f('predictX','Dự đoán ŷ tại x','Tùy chọn','','scalar',true),f('predictY','Tìm x̂ tại y','Tùy chọn','','scalar',true));
    return a;
  }
  if(mode==='dist'){
    const dict={x:f('x','Giá trị x','0'),mu:f('mu','Trung bình μ','0','0'),sigma:f('sigma','Độ lệch σ','1','1'),p:f('p',op==='invNormal'?'Diện tích bên trái':'Xác suất p','0.5'),lo:f('lo','Cận dưới','−1'),hi:f('hi','Cận trên','1'),n:f('n','Số lần n','10'),lambda:f('lambda','Trung bình λ','2')};
    if(op.startsWith('binomial')||op.startsWith('poisson'))dict.x=list('x','x · một hoặc nhiều','1, 2, 3');
    const names=({normalPDF:'x sigma mu',normalCD:'lo hi sigma mu',invNormal:'p sigma mu'})[op]||(op.startsWith('binomial')?'x n p':'x lambda');
    return names.split(' ').map(k=>dict[k]);
  }
  if(mode==='table')return [f('f','f(x)','x² − 2','','expr'),...(t.two?[f('g','g(x)','Tùy chọn','','expr',true)]:[]),f('start','Bắt đầu','1','1'),f('end','Kết thúc','5','5'),f('step','Bước','1','1')];
  if(mode==='equation'&&op==='linear'){
    const a=[];
    for(let i=0;i<degree;i++)for(let j=0;j<=degree;j++)a.push(f('k'+i+j,'Dòng '+(i+1)+' · '+(j===degree?'vế phải':'hệ số '+'xyzt'[j]),'0'));
    return a;
  }
  if(mode==='equation'||mode==='inequality')return Array.from({length:degree+1},(_,i)=>f('c'+i,'abcde'[i]+'  ·  '+(i===degree?'tự do':'x'+'  ²³⁴'[degree-i]),i===0?'1':'0'));
  if(mode==='ratio')return ['A','B',op==='right'?'D':'C'].map(k=>f(k,k,''));
  if(mode==='sheet')return [field('sheet','Ô và công thức','A1=2\nB1=3\nC1=Sum(A1:B1)','','sheet')];
  return [];
}
function create(mode,t,op=Object.keys(choices[mode]||{})[0],degree=2){
  const fields=schema(mode,op,t,degree);
  return {mode,op,degree,fields,values:Object.fromEntries(fields.map(f=>[f.id,f.init])),index:0,display:0,dirty:false,slots:{}};
}
function separate(s){
  // Preserve argument commas inside function calls.
  const a=[];let cur='',depth=0;
  const commit=()=>{if(!cur.trim())throw Error('Ô trống');a.push(cur.trim());cur=''};
  const comma=s.includes(',')||/[()]/.test(s);
  for(const ch of s){
    if(ch==='(')depth++;if(ch===')')depth--;
    if(depth===0&&(ch===','||(!comma&&/\s/.test(ch)))){if(ch===','||cur)commit()}
    else cur+=ch;
  }
  commit();return a;
}
function run(form,options,t){
  const {mode,op,fields,values,degree}=form;
  const p={op,options,angle:t.angle,two:t.two,realOnly:!t.complexRoots};
  const parse=v=>g.TSAMath.evaluate(v.trim(),{...options,complex:false}).value;
  for(const f of fields){
    const v=String(values[f.id]??'').trim().replaceAll('−','-');
    if(!v){if(f.optional)continue;form.index=fields.indexOf(f);throw Error('Cần nhập '+f.name)}
    try{
      if(f.kind==='expr')p[f.id]=v;
      else if(f.kind==='grid')p[f.id]=v.split(/[;\n]/).map(row=>separate(row.trim()).map(parse));
      else if(f.kind==='list')p[f.id]=separate(v).map(parse);
      else if(f.kind==='sheet'){
        p.cells={};
        for(const line of v.split(/[;\n]/).filter(k=>k.trim())){
          const pair=line.trim().match(/^([A-E]\d+)\s*=(.+)$/i);
          if(!pair)throw Error('Dùng A1=2, mỗi ô một dòng');
          p.cells[pair[1].toUpperCase()]=pair[2];
        }
      }else p[f.id]=parse(v);
    }catch(err){form.index=fields.indexOf(f);throw err}
  }
  if(mode==='dist'&&Array.isArray(p.x)&&p.x.length===1)p.x=p.x[0];
  if(mode==='stats')p.reg=op;
  if(mode==='ratio')p.terms=[p.A,p.B,p.C??null,p.D??null];
  if(mode==='equation'&&op==='linear'){
    const rows=Array.from({length:degree},(_,i)=>Array.from({length:degree+1},(_,j)=>p['k'+i+j]));
    p.A=rows.map(r=>r.slice(0,-1));p.B=rows.map(r=>r.at(-1));
  }
  if(op==='poly'||mode==='inequality'){
    p.coeff=Array.from({length:degree+1},(_,i)=>p['c'+i]);p.sign=op;
  }
  const result=g.TSAModes.run(mode==='equation'?op:mode,p);
  if((mode==='matrix'||mode==='vector')&&Array.isArray(result.value))form.slots.Ans=result.value;
  return result;
}
g.TSAForms={create,run,choices,schema,separate};
})(globalThis);
