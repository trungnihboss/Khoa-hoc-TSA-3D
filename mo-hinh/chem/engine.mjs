import './core.js';
import {references as src} from './sources.mjs';

export const {mol,concentration,mass,extent,strongPH,equilibrium11,calorimetry,daniell,rateConstant,firstOrder}=globalThis.TSAChem;
export const reactions=Object.freeze({
 neutral:{r:{HCl:1,NaOH:1},p:{NaCl:1,H2O:1},status:'verified',source:src.acid,equation:'H⁺ + OH⁻ → H₂O',limits:'Axit và bazơ mạnh một nấc, dung dịch loãng. pH quy về 25 °C.'},
 agcl:{r:{AgNO3:1,NaCl:1},p:{AgCl:1,NaNO3:1},status:'verified',source:src.ksp,equation:'Ag⁺ + Cl⁻ ⇌ AgCl↓',limits:'Ksp = 1,8 × 10⁻¹⁰ ở 25 °C. Bỏ qua phức và hệ số hoạt độ.'},
 gas:{r:{NaHCO3:1,HCl:1},p:{NaCl:1,H2O:1,CO2:1},status:'approximate',source:src.bicarb,equation:'HCO₃⁻ + H⁺ → CO₂↑ + H₂O',limits:'Tốc độ biểu kiến bậc nhất để so sánh, không dự báo thời gian thực.'},
 salt:{status:'approximate',source:src.nacl,equation:'NaCl(r) ⇌ Na⁺ + Cl⁻',limits:'Ngưỡng minh họa khoảng 36 g NaCl trên 100 g nước ở 25 °C. Bỏ qua thay đổi thể tích.'},
 dye:{status:'approximate',source:src.beer,equation:'A = εℓc',limits:'Chất màu giả định. Độ hấp thụ theo nồng độ, dòng khuếch tán chỉ định tính.'},
 cell:{status:'verified',source:src.nernst,equation:'Zn + Cu²⁺ → Zn²⁺ + Cu',limits:'Thế hở mạch lý tưởng tại 25 °C. Dùng nồng độ thay cho hoạt độ. Không mô phỏng dòng tải.'}
});
const valid=n=>{if(!Number.isFinite(n)||n<0)throw new RangeError('Lượng chất phải hữu hạn và không âm');return n};
const add=(store,k,n)=>{store[k]=(store[k]||0)+n};
export function sample(ml,stock={},options={}){
 const {capacity=250,temp=25,indicator='none',moles={}}=options;
 if(valid(ml)>valid(capacity)||!Number.isFinite(temp)||temp<=-273.15)throw new RangeError('Dung tích hoặc nhiệt độ');
 const aq={};
 for(const [id,c] of Object.entries(stock))if(valid(c)>0&&ml)add(aq,id,mol(c,ml));
 for(const [id,n] of Object.entries(moles))if(valid(n)>0)add(aq,id,n);
 return {ml,capacity,temp,aq,solid:{},gas:{},heat:0,indicator,formedWater:0,extent:0,limiting:[],lastXi:0};
}
export function transfer(a,b,requested){
 if(a===b)throw new RangeError('Cần hai bình khác nhau');
 const amount=Math.min(a.ml,Math.max(0,b.capacity-b.ml),valid(requested));
 if(!amount)return 0;
 const ratio=amount/a.ml;
 for(const [key,n]of Object.entries(a.aq)){
   const d=n*ratio;add(b.aq,key,d);
   if(ratio===1)delete a.aq[key];else a.aq[key]=n-d;
 }
 const water=a.formedWater*ratio;b.formedWater+=water;a.formedWater-=water;
 b.temp=(b.ml*b.temp+amount*a.temp)/(b.ml+amount);
 if(a.indicator!=='none')b.indicator=a.indicator;
 a.ml-=amount;b.ml+=amount;
 return amount;
}
export function react(v,rule,cap=Infinity){
 if(typeof rule==='string')rule=reactions[rule];
 if(!rule?.r||rule.status==='unverified'||!rule.source)throw new Error('Mô hình chưa có căn cứ');
 const {xi,limiting,remaining,made}=extent(v.aq,rule.r,rule.p,cap);
 v.lastXi=xi;
 if(!xi)return 0;
 v.aq=remaining;
 v.limiting=limiting;
 v.extent+=xi;
 for(const [k,n]of Object.entries(made)){
   if(k==='CO2')add(v.gas,k,n);
   else if(k==='H2O')v.formedWater+=n;
   else if(k==='AgCl')add(v.solid,k,n);
   else add(v.aq,k,n);
 }
 return xi;
}
export function neutralize(v,thermal=false){
 const n=react(v,'neutral');
 if(thermal&&n){
   const {heat,deltaT}=calorimetry(n,-57.9,v.ml);
   v.heat+=heat;v.temp+=deltaT;
 }
 return n;
}
export function agcl(v){
 if(!v.ml)return 0;
 const prev=v.solid.AgCl||0;
 const a=(v.aq.AgNO3||0)+prev,b=(v.aq.NaCl||0)+prev;
 const q=equilibrium11(a,b,v.ml,1.8e-10);
 v.aq.AgNO3=q.freeM;v.aq.NaCl=q.freeX;
 v.aq.NaNO3=Math.max(0,(v.aq.NaNO3||0)+q.solid-prev);
 v.solid.AgCl=q.solid;v.extent=q.solid;v.lastXi=q.solid-prev;
 v.limiting=a===b?['AgNO₃','NaCl']:[a<b?'AgNO₃':'NaCl'];
 v.q=q.q;return v.lastXi;
}
export function gasStep(v,dt){
 const available=Math.min(v.aq.NaHCO3||0,v.aq.HCl||0);
 return react(v,'gas',firstOrder(available,rateConstant(.17,35000,v.temp),dt));
}
export function dissolve(v,dt,stir=0){
 const maxMol=.36*v.ml/58.44,available=Math.min(v.solid.NaCl||0,Math.max(0,maxMol-(v.aq.NaCl||0)));
 const n=firstOrder(available,.4+1.85*stir,dt);
 if(n){v.solid.NaCl-=n;add(v.aq,'NaCl',n)}
 return n;
}
export function pH(v){
 if(!v.ml)return null;
 return strongPH(v.aq.HCl||0,v.aq.NaOH||0,v.ml);
}
export function transmission(c,L,epsilon){return 10**(-valid(c)*valid(L)*valid(epsilon))}
export function readout(v){
 const ph=pH(v);
 let color='#9cd8f0',density=.04;
 const rgb=(a,b,t)=>'#'+a.map((x,i)=>Math.round(x+(b[i]-x)*t).toString(16).padStart(2,'0')).join('');
 if(v.indicator==='btb'&&ph!==null){
   const fraction=1/(1+10**(7.1-ph));
   const middle=[39,188,113];
   color=fraction<.5?rgb([255,174,12],middle,fraction*2):rgb(middle,[5,117,237],fraction*2-1);
   density=.61;
 }else if(v.indicator==='phenol'&&ph!==null){
   const tint=Math.min(1,Math.max(0,(ph-8.2)/1.8));
   color=rgb([169,217,227],[233,18,127],tint);density=.04+.58*tint;
 }else if(v.ml&&(v.aq.dye||v.aq.CuSO4)){
   const probe=!!v.aq.dye;
   const c=concentration(v.aq.dye||v.aq.CuSO4,v.ml);
   const a=1-transmission(c,1,probe?210:1.7);
   color=rgb([158,219,236],probe?[103,46,219]:[2,139,221],a);density=.05+.65*a;
 }
 return {color,density,ph};
}
