import * as T from 'three';
import {loadGlass,makeRenderer,studio,glassFilm,treatGlass,contact} from './assets.mjs';
import {Liquid,Stream} from './fluid/liquid.mjs';
import {clamp,intercept,levelFor} from './fluid/hydro.mjs';
import {fmt,eased} from './protocols.mjs';
import {Effects} from './effects.mjs';

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mix=(a,b,x)=>a+(b-a)*x;
const $=id=>document.getElementById(id);
class Droplets {
 constructor(scene){
   this.mesh=new T.InstancedMesh(new T.SphereGeometry(1,8,5),new T.MeshStandardMaterial({
     color:0xffffff,roughness:.15,metalness:.09,transparent:true,opacity:.73,depthWrite:false}),96);
   this.mesh.frustumCulled=false;
   this.mesh.renderOrder=3;scene.add(this.mesh);
   this.dummy=new T.Object3D();
   this.color=new T.Color();
   this.reset();
 }
 reset(){this.items=[];this.credit=0;this.mesh.count=0}
 step(dt,b,point){
   this.credit+=dt*Math.min(50,b.flow*1.1);
   while(this.credit>=1){
     this.credit--;const f=Math.random()*Math.PI*2,s=.024+Math.random()*.085;
     this.items.push({origin:point.clone(),vx:Math.cos(f)*s,vz:Math.sin(f)*s,vy:.15+Math.random()*.36,
       r:.00045+Math.random()*.001,t:0,c:b.display.color});
   }
   this.items=this.items.filter(d=>d.t<d.vy/4.9033);
   let i=0;
   for(const d of this.items.slice(0,96)){
     const {t}=d;
     this.dummy.position.copy(d.origin).add(vec(d.vx*t,d.vy*t-4.9033*t*t,d.vz*t));
     this.dummy.scale.set(d.r,d.r*1.28,d.r);
     this.dummy.updateMatrix();
     this.mesh.setMatrixAt(i,this.dummy.matrix);
     this.mesh.setColorAt(i,this.color.set(d.c).lerp(new T.Color(0xd8faff),.37));i++;d.t+=dt;
   }
   this.mesh.count=i;this.mesh.instanceMatrix.needsUpdate=true;
   if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;
 }
}
export class World {
 constructor(canvas){
   this.canvas=canvas;
   this.renderer=makeRenderer(canvas);
   this.scene=new T.Scene();
   this.cam=new T.PerspectiveCamera(23,1,.002,18);
   this.ray=new T.Raycaster();this.pointer=new T.Vector2();
   this.stream=new Stream(this.scene);
   this.spray=new Droplets(this.scene);
   this.fx=new Effects(this.scene);
   this.objects=new T.Group();
   this.scene.add(this.objects);
   this.rod=new T.Mesh(new T.CylinderGeometry(.00145,.00145,.163,14),new T.MeshStandardMaterial({color:0xe3faff,metalness:.36,roughness:.2,transparent:true,opacity:.9}));
   this.scene.add(this.rod);this.rod.visible=false;this.rod.renderOrder=3;
   this.view=1;this.quality=Math.min(1.65,window.devicePixelRatio||1);
   this.resize=new ResizeObserver(()=>this.size());this.resize.observe(canvas.parentElement);
   this.size();
 }
 async setup(){
   const room=await studio(this.renderer,this.scene);
   this.film=glassFilm(room.env);
   this.background=room.back;
   this.size();
 }
 size(){
   const {width,height}=this.canvas.getBoundingClientRect();
   if(!width||!height)return;
   this.w=width;this.h=height;
   this.quality=clamp(Math.min(1.65,window.devicePixelRatio||1),.8,1.65);
   this.cam.aspect=width/height;this.cam.updateProjectionMatrix();
   this.renderer.setPixelRatio(this.quality);
   this.renderer.setSize(width,height,false);
   if(this.background){
     const f=this.cam.aspect/(16/9);
     this.background.repeat.set(Math.min(1,f),Math.min(1,1/f));
     this.background.offset.set((1-this.background.repeat.x)/2,(1-this.background.repeat.y)/2);
   }
   this.dirty=true;
 }
 async mount(b){
   const seq=this.seq=(this.seq||0)+1;
   const [a,target,aux]=await Promise.all([loadGlass(b.spec.A),loadGlass(b.spec.B),this.fx.prepare(b.id,this.film)]);
   if(this.seq!==seq)return;
   this.clear();this.b=b;
   this.a=treatGlass(a,this.film);this.target=treatGlass(target,this.film);
   this.objects.add(a,target);
   this.lip=a.getObjectByName('Spout').position.clone();
   this.inlet=target.getObjectByName('Mouth').position.clone();
   this.ap=a.userData.spec.inner_profile;
   this.bp=target.userData.spec.inner_profile;
   this.liquidA=new Liquid(a,this.ap);this.liquidB=new Liquid(target,this.bp);
   this.shadeA=contact(this.ap[0][1]);this.shadeB=contact(this.bp[0][1]);
   this.objects.add(this.shadeA,this.shadeB);
   this.homeA=vec(-.062,0,0);this.homeB=vec(.062,0,0);
   if(b.id==='titrate'){
     this.homeA.set(.016,.127,0);this.homeB.set(.016,.0081,0);
     aux.position.x=this.homeA.x;
   }
   this.fx.mount(this,aux);
   this.reset(b);
 }
 clear(){
   this.liquidA?.dispose();this.liquidB?.dispose();
   for(const obj of [this.shadeA,this.shadeB]){obj?.geometry.dispose();obj?.material.dispose()}
   this.objects.clear();this.spray.reset();
 }
 reset(b){
   this.b=b;this.lift=0;this.moving=false;this.drag=null;this.dragTarget=null;
   this.homeA.set(-.062,0,0);this.homeB.set(.062,0,0);
   if(b.id==='titrate'){this.homeA.set(.016,.127,0);this.homeB.set(.016,.0081,0)}
   this.a.position.copy(this.homeA);
   this.target.position.copy(this.homeB);
   this.cameraLift=0;this.view=1;this.camZoom=1;this.camX=0;
   this.spray.reset();this.step(0,true);
 }
 resizeQuality(factor){
   this.quality=clamp(factor,.8,1.65);
   this.renderer.transmissionResolutionScale=.36;
   this.size();
 }
 project(point){
   const p=point.clone().project(this.cam);
   return {x:this.w*(p.x+1)*.5,y:this.h*(1-p.y)*.5};
 }
 rayAt(x,y){
   const rect=this.canvas.getBoundingClientRect();
   this.pointer.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height);
   this.ray.setFromCamera(this.pointer,this.cam);
   return this.ray;
 }
 hit(x,y){
   for(const hit of this.rayAt(x,y).intersectObjects([this.a,this.target],true)){
     let n=hit.object;
     if(n.name==='LiquidCavity'||!n.visible)continue;
     while(n&&n!==this.a&&n!==this.target)n=n.parent;
     if(n)return n===this.a?'a':'b';
   }
   for(const [id,o,h]of [['a',this.a,this.lip.y],['b',this.target,this.inlet.y]]){
     const pt=this.project(o.position.clone().add(vec(0,h*.4)));
     const rc=this.canvas.getBoundingClientRect();
     if(Math.hypot(pt.x-x+rc.x,pt.y-y+rc.y)<36)return id;
   }
   return '';
 }
 pick(x,y,id=this.hit(x,y)){
   if(this.b.paused)return false;
   if(this.b.id==='cell'||this.b.id==='titrate'){
     const targets=this.b.id==='cell'?[this.fx.bridge,this.fx.plate]:[this.fx.valve];
     const hit=this.rayAt(x,y).intersectObjects(targets,true)[0]?.object;
     const rect=this.canvas.getBoundingClientRect();
     const close=targets.find(o=>{
       const v=this.project(o===this.fx.bridge?vec(0,.10+o.position.y,.003):o.getWorldPosition(vec()));
       return Math.hypot(v.x-x+rect.left,v.y-y+rect.top)<27;
     });
     const control=hit||close;
     if(!control)return false;
     if(control===this.fx.bridge){this.b.bridge=!this.b.bridge;this.b.log(true)}
     if(control===this.fx.plate){this.b.electrodes=!this.b.electrodes;this.b.log(true)}
     if(control===this.fx.valve){if(this.b.valve)this.b.stop();else this.b.start()}
     return true;
   }
   if(!id)return false;
   const o=id==='a'?this.a:this.target;
   this.b.stop();
   const plane=new T.Plane(vec(0,0,1),-o.position.z);
   const p=this.rayAt(x,y).ray.intersectPlane(plane,vec());
   if(!p)return false;
   this.drag={id,plane,delta:o.position.clone().sub(p),x,y,started:false,locked:false};
   return true;
 }
 move(x,y){
   const d=this.drag;if(!d||this.b.paused)return;
   if(!d.started&&Math.hypot(x-d.x,y-d.y)<4)return;
   d.started=true;
   const point=this.rayAt(x,y).ray.intersectPlane(d.plane,vec()).add(d.delta);
   if(d.id==='b'){
     const px=clamp(point.x,this.homeA.x+.084,.098),pz=clamp((this.homeB.z||0)-(y-d.y)*.00022,-.038,.038);
     this.target.position.set(px,0,pz);
     this.b.wave=.68;
   }else{
     const end=this.target.position;
     const near=point.x>end.x-.073;
     if(near&&!this.b.empty&&!this.b.full){
       if(!d.locked){this.b.start();this.dragTarget=null}
       d.locked=true;
     }else{
       if(d.locked)this.b.stop();
       d.locked=false;
       this.dragTarget=vec(clamp(point.x,-.105,end.x-.082),clamp(point.y,0,.125),0);
       this.b.angleWave=.86;
     }
   }
 }
 release(){
   const d=this.drag;if(!d)return;
   if(d.id==='a'){
     if(this.dragTarget&&!d.locked)this.homeA.x=this.dragTarget.x;
     if(d.locked)this.b.stop();
   }else this.homeB.copy(this.target.position);
   this.drag=this.dragTarget=null;
 }
 camera(dt,still){
   const b=this.b;
   this.cameraLift=eased(this.cameraLift,Math.max(this.lift,(this.dragTarget?.y||0)/.135),dt,13);
   const lift=this.cameraLift;
   this.camZoom=eased(this.camZoom,this.view,dt,8);
   const z=1+(this.camZoom-1)*(1-lift);
   const aspect=this.cam.aspect;
   let fh=Math.max(.194+lift*.144,.277/aspect)/z;
   const focus=this.target.position;
   let tx=mix(lift*.024,focus.x,clamp((z-1)/.74,0,.97));
   let ty=.056+lift*.061;
   if(b.id==='cell'){fh=Math.max(.236,.256/aspect)/mix(1,1.2,(z-1)/.65);ty=.07;tx=0}
   if(b.id==='heat'){fh=Math.max(.216+lift*.103,.275/aspect)/z;ty=.069+lift*.042}
   if(b.id==='titrate'){fh=.30/z;ty=.112/z;tx=0}
   const distance=fh/(2*Math.tan(this.cam.fov*Math.PI/360));
   this.cam.position.set(tx+.024,distance*.244+ty,distance*.97);
   this.cam.lookAt(tx,ty,0);this.cam.updateMatrixWorld();
 }
 step(dt,still=false){
   const b=this.b;if(!b)return;
   const t=b.paused?0:Math.min(dt,.08)*b.speed;
   const rising=b.mode!=='rest'&&b.mode!=='valve';
   const raised=rising||b.angle>.006;
   this.lift=eased(this.lift,raised?1:0,t,raised?6:8);
   b.step(dt,this.ap,this.lift>.93);
   const a=this.a,B=this.target,angle=b.angle;
   const end=B.position.clone().add(this.inlet);
   // Keep the spout over the vessel. The free jet crosses the mouth on its way down.
   const turn=this.lip.clone().applyAxisAngle(vec(0,0,1),-angle);
   const aim=end.clone().add(vec(-.004,.034,0)).sub(turn);
   const pos=this.homeA.clone().lerp(aim,this.lift);
   pos.y+=Math.sin(Math.PI*this.lift)*.075;
   if(this.dragTarget&&this.lift<.2)a.position.lerp(this.dragTarget,1-Math.exp(-24*t));
   else if(still||this.lift>.45)a.position.copy(pos);
   else a.position.lerp(pos,1-Math.exp(-30*t));
   a.rotation.z=-angle;
   this.shadeA.position.set(a.position.x,.00005,a.position.z);
   this.shadeA.material.opacity=.78*Math.exp(-32*Math.max(0,a.position.y));
   this.shadeB.position.set(B.position.x,B.position.y+.00005,B.position.z);
   this.liquidA.set(b.a.ml,angle,b.sourceColor.color,b.time,{density:b.sourceColor.density,wave:b.angleWave||0});
   this.liquidB.set(b.b.ml,0,b.display.color,b.time,{density:b.display.density,wave:b.wave,
    stir:b.stir,unmixed:b.unmixed,from:b.sourceColor.color,cloud:b.cloud*clamp(b.value/12,0,1)});
   const start=a.position.clone().add(turn);
   const at=intercept(start,B.position.y+this.liquidB.height,b.id==='titrate'?0:.049);
   const impact=vec(at.x,at.y,at.z);
   this.stream.show(start,impact,b.sourceColor.color,b.id==='titrate'&&b.valve<=.18?0:b.flow,b.time);
   this.spray.step(t,b,impact);
   this.fx.update(this,t);
   const rod=this.rod;rod.visible=b.stir>.01;
   if(rod.visible){
     const phi=12*b.time,hw=this.bp.at(-1)[1]*.56;
     rod.position.copy(B.position).add(vec(Math.cos(phi)*hw,.095,Math.sin(phi)*hw));
     rod.rotation.z=-.083*Math.cos(phi);rod.rotation.x=.083*Math.sin(phi);
     if(b.id==='titrate')rod.position.x-=.007;
   }
   this.camera(dt,still);
   this.renderer.render(this.scene,this.cam);
   this.positionLabels();
   this.dirty=false;
 }
 positionLabels(){
   const b=this.b;
   for(const [id,o,sample] of [['a',this.a,b.a],['b',this.target,b.b]]){
     const node=$('label-'+id);
     const p=this.project(o.position);
     let lx=clamp(p.x,60,this.w-60),ly=clamp(p.y+(this.w<600?18:31),40,this.h-52);
     if(id==='a'&&(this.lift>.28||this.dragTarget)){
       lx=clamp(this.w*.156,60,this.w-65);ly=this.h-58;
     }
     if(b.id==='titrate'){
       lx=this.w*(id==='a'?.205:.765);ly=id==='a'?Math.max(56,this.h*.22):this.h-63;
     }
     const show=this.camZoom<1.25||id==='b'||this.lift>.3||b.id==='cell';
     node.hidden=!show;
     node.style.transform='translate3d('+Math.round(lx)+'px,'+Math.round(ly)+'px,0) translateX(-50%)';
     const text=b.id==='cell'?String(Number(((id==='a'?b.a.aq.ZnSO4:b.b.aq.CuSO4)*10).toPrecision(4))).replace('.',',')+' M':
       fmt(sample.ml,b.id==='titrate'?2:Math.abs(sample.ml-Math.round(sample.ml))<.001?0:1)+' mL';
     if(node.lastElementChild.textContent!==text)node.lastElementChild.textContent=text;
   }
 }
}
