/* Pure functions. Shared by the classic offline page and the ES module lab.
 * mol, mL, mol/L, J, °C, s. A balanced equation alone does not enable a reaction. */
(()=>{
'use strict';
const valid=(value,strict=false)=>{
 if(!Number.isFinite(value)||value<0||(strict&&value===0))throw new RangeError('Kiểm tra đơn vị và miền giá trị');
 return value;
};
const mol=(molarity,ml)=>valid(molarity)*valid(ml)/1000;
const concentration=(n,ml)=>valid(n)*1000/valid(ml,true);
const mass=(n,gPerMol)=>valid(n)*valid(gPerMol,true);
function extent(stock,reactants,products,cap=Infinity){
 const parts=Object.entries(reactants).map(([key,nu])=>[key,valid(stock[key]??0)/valid(nu,true)]);
 if(!parts.length||!Object.keys(products).length)throw new RangeError('Thiếu một vế phương trình');
 const max=Math.min(...parts.map(p=>p[1])),xi=Math.min(cap===Infinity?Infinity:valid(cap),max);
 const limiting=parts.filter(([,ratio])=>Math.abs(ratio-max)<=max*1e-12).map(([id])=>id);
 const remaining={...stock},made={};
 for(const [id,nu] of Object.entries(reactants)){
   const left=(stock[id]??0)-nu*xi;
   if(left<=(stock[id]??0)*1e-13)delete remaining[id];else remaining[id]=left;
 }
 for(const [id,nu] of Object.entries(products))made[id]=valid(nu,true)*xi;
 return {xi,max,limiting,remaining,made};
}
// Solve [H+] - Kw/[H+] = (nH - nOH)/V. Use the conjugate root on the alkaline side.
function strongPH(nH,nOH,ml,Kw=1e-14){
 const excess=(valid(nH)-valid(nOH))*1000/valid(ml,true);
 const sum=Math.hypot(excess,2*Math.sqrt(valid(Kw,true)));
 const h=excess>=0?(excess+sum)/2:2*Kw/(sum-excess);
 return -Math.log10(h);
}
// MX(s) ⇌ M+ + X−, includes any solid in the two analytical totals. Ideal activities only.
function equilibrium11(nM,nX,ml,Ksp){
 const a=concentration(nM,ml),b=concentration(nX,ml),k=valid(Ksp,true);
 const q=a*b, delta=Math.abs(a-b);
 const freeMinor=2*k/(Math.hypot(delta,2*Math.sqrt(k))+delta);
 const solid=q>k?Math.max(0,Math.min(nM,nX)-mol(freeMinor,ml)):0;
 return {solid,freeM:nM-solid,freeX:nX-solid,q,saturated:q>=k};
}
function calorimetry(n,deltaHkJ,massG,heatCapacity=4.184){
 if(!Number.isFinite(deltaHkJ))throw new RangeError('ΔH');
 const heat=-1000*valid(n)*deltaHkJ;
 return {heat,deltaT:heat/valid(massG,true)/valid(heatCapacity,true)};
}
const R=8.31446261815324,F=96485.33212;
function daniell(znM,cuM,tempC=25){
 return 1.10-R*valid(tempC+273.15,true)/(2*F)*(Math.log(valid(znM,true))-Math.log(valid(cuM,true)));
}
function rateConstant(k25,eaJ,tempC){
 return valid(k25)*Math.exp(valid(eaJ)/R*(1/298.15-1/valid(tempC+273.15,true)));
}
const firstOrder=(n,k,dt)=>valid(n)*(-Math.expm1(-valid(k)*valid(dt)));
globalThis.TSAChem=Object.freeze({mol,concentration,mass,extent,strongPH,equilibrium11,calorimetry,daniell,firstOrder,rateConstant});
})();
