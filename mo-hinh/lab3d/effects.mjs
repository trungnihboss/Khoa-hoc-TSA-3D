import * as T from 'three';
import {clamp,radiusAt} from './fluid/hydro.mjs';
import {loadGlass,treatGlass} from './assets.mjs';
import {fmt} from './protocols.mjs';
const vector=(...p)=>new T.Vector3(...p);
const TAU=Math.PI*2;
const frac=x=>x-Math.floor(x);
function seed(i,j=0){return frac(Math.sin((i+1)*127.1+j*317.3)*43758.5453)}
function panel(width,height){
 const paper=document.createElement('canvas');paper.width=384;paper.height=160;
 const bitmap=new T.CanvasTexture(paper);
 bitmap.colorSpace=T.SRGBColorSpace;bitmap.generateMipmaps=false;bitmap.minFilter=T.LinearFilter;
 const m=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:bitmap,toneMapped:false}));
 m.renderOrder=5;
 m.print=value=>{
  if(value===m.userData.last)return;
  m.userData.last=value;
  const ctx=paper.getContext('2d');
  ctx.fillStyle='#071b23';ctx.fillRect(0,0,384,160);
  ctx.fillStyle='#95f3d8';ctx.font='bold 78px Consolas,monospace';ctx.textAlign='center';
  ctx.fillText(value,192,105);bitmap.needsUpdate=true;
 };
 return m;
}
export class Effects {
 constructor(scene){
  this.group=new T.Group();scene.add(this.group);
  this.aux=new T.Group();this.group.add(this.aux);
  this.scale=panel(.063,.026);
  this.group.add(this.scale);
  this.drop=new T.Mesh(new T.SphereGeometry(.0024,14,8),new T.MeshPhysicalMaterial({color:0xb3e5fa,roughness:.07,metalness:.18,transparent:true,opacity:.83,depthWrite:false}));
  this.drop.renderOrder=4;this.group.add(this.drop);
  this.deposit=new T.Mesh(new T.CylinderGeometry(1,.96,1,48),new T.MeshStandardMaterial({color:0xf3f6ff,roughness:.6,transparent:true,depthWrite:false}));
  this.deposit.renderOrder=2;this.group.add(this.deposit);
  this.particles=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({
   color:0xf0f6ff,roughness:.3,metalness:.15,transparent:true,opacity:.78,depthWrite:false}),196);
  this.particles.frustumCulled=false;this.particles.renderOrder=3;this.group.add(this.particles);
  this.spot=new T.Object3D();
  this.clear();
 }
 clear(){
   this.aux.clear();
   this.plate=this.bridge=this.valve=this.kit=this.stand=this.thermometer=null;
   this.drop.visible=this.scale.visible=this.deposit.visible=false;
   this.particles.count=0;
 }
 async prepare(id,film){
   const aux=id==='cell'?'daniell':id==='heat'?'thermometer':id==='titrate'?'stand':null;
   return aux?treatGlass(await loadGlass(aux),film):null;
 }
 mount(w,aux){
   this.clear();
   const id=w.b.id;
   if(aux)this.aux.add(aux);
   if(id==='titrate'){
     this.stand=aux;
     this.valve=w.a.getObjectByName('Stopcock');
   }else if(id==='cell'){
     this.kit=aux;
     this.bridge=aux.getObjectByName('SaltBridge');
     this.plate=aux.getObjectByName('PlateZn');
     this.scale.position.set(0,.122,.0-.0252);
     this.scale.visible=true;
   }else if(id==='heat'){
     this.thermometer=aux;
   }
 }
 update(w,delta){
   const {b,a,target:B,liquidB:fluid,bp}=w;
   if(this.kit){
     this.bridge.position.y=b.bridge?0:.056;
     this.plate.position.y=b.electrodes?.059:.116;
     this.kit.getObjectByName('LeadZn').visible=b.electrodes;
     this.scale.print(b.value==null?'— V':fmt(b.value,3)+' V');
   }
   if(this.valve){
     this.valve.rotation.z=b.valve*Math.PI*.5;
     if(b.valve>0&&b.valve<=.18){
       this.drop.visible=true;
       const t=b.single?b.dropProgress:frac(b.time*(4+b.valve*10));
       const h=a.position.y-(B.position.y+fluid.height);
       this.drop.position.copy(a.position);this.drop.position.y-=Math.max(.002,h*t*t);
       this.drop.scale.y=1.15+.5*(1-t);
     }else this.drop.visible=false;
   }
   if(this.thermometer){
     this.thermometer.position.copy(B.position).add(vector(.018,.006,-.009));
     this.thermometer.rotation.z=-.072;
     const column=this.thermometer.getObjectByName('Column');
     const value=.083+(b.b.temp-25)*.008;
     column.scale.z=value/.102;column.position.y=.002+value*.5;
   }
   const solid=b.id==='precip'||b.id==='salt';
   this.deposit.visible=solid&&b.settled>.001;
   if(this.deposit.visible){
     const height=(b.id==='salt'?.012:.005)*b.settled;
     const r=radiusAt(bp,bp[0][0]+height*.5);
     this.deposit.position.copy(B.position).add(vector(0,bp[0][0]+height*.5,0));
     this.deposit.scale.set(r*.958,height,r*.958);
     this.deposit.material.opacity=Math.min(.95,b.settled*12);
   }
   const gas=b.id==='gas';
   let count=0;
   if(gas)count=Math.min(120,Math.ceil(200000*b.gasRate));
   if(solid)count=Math.round(172*(b.id==='salt'?b.settled*(.05+.7*b.stir):b.cloud*clamp(b.value/36,0,1)));
   const particles=this.particles;
   particles.count=count;
   if(!count)return;
   particles.material.opacity=gas?.62:.91;particles.material.metalness=gas?.39:.03;
   for(let i=0;i<count;i++){
     const j=seed(i),r=seed(i,1),k=seed(i,2),eta=seed(i,3);
     const s=gas?frac(j+b.time*(.46+k*.94)):b.id==='salt'?j*(.23+.6*b.stir):j*b.cloud;
     const y=bp[0][0]+.001+s*(fluid.height-bp[0][0]-.002);
     const radius=radiusAt(bp,y)*.90*Math.sqrt(r);
     const angle=TAU*eta+b.time*(.41+b.stir*6)+.23*Math.cos(6*b.time+j*13);
     this.spot.position.copy(B.position).add(vector(radius*Math.cos(angle),y,radius*Math.sin(angle)));
     const size=gas?.00048+.00165*k*s:.0003+.00085*k;
     this.spot.scale.set(size,size*(gas?1.22:.78),size);
     this.spot.rotation.y=k+b.time*1.2;
     this.spot.updateMatrix();particles.setMatrixAt(i,this.spot.matrix);
   }
   particles.instanceMatrix.needsUpdate=true;
 }
}
