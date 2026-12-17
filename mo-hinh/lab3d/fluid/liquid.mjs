import * as T from 'three';
import {levelFor,limits,sectionBands,radiusAt,clamp} from './hydro.mjs';
const tau=2*Math.PI;
const vertex=`
 uniform vec3 gravity;
 uniform float plane,wave,stir,time;
 varying vec3 obj,world,norm;
 varying float wall,altitude;
 attribute float rim;
 float motion(vec3 p,float d){
   float phi=atan(p.z,p.x+.00001),r=length(p.xz);
   float slosh=sin(p.x*136.+time*7.)*.65+cos(p.z*196.-time*6.)*.35;
   float swirl=sin(240.*r+3.*phi-time*14.);
   return wave*.00135*slosh + stir*(swirl*.00087-.004*exp(-5000.*r*r))+.00085*smoothstep(.83,1.,d);
 }
 void main(){
   obj=position;
   wall=rim;
   float dy=motion(obj,rim);
   altitude=dot(obj,gravity)-plane;
   #ifdef SURFACE
     obj+=dy*gravity;
   #else
     altitude-=dy;
   #endif
   world=(modelMatrix*vec4(obj,1.)).xyz;
   norm=normalize(mat3(modelMatrix)*normal);
   gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`;
const fragment=`
 uniform vec3 dye,inputDye,cloudColor;
 uniform float time,unmixed,low,plane,turbidity,stir,ambient;
 varying vec3 obj,world,norm;
 varying float wall,altitude;
 void main(){
   #ifndef SURFACE
     if(altitude>0.)discard;
   #endif
   vec3 V=normalize(cameraPosition-world);
   vec3 N=normalize(norm);
   float f=abs(dot(N,V));
   float depth=1.-clamp((-altitude)/max(.002,plane-low),0.,1.);
   float az=atan(obj.z,obj.x+.00001),r=length(obj.xz);
   float spiral=az*3.+sin(9.*depth-time)*1.5+time*(1.45+stir*3.)+68.*r-depth*7.;
   float filament=.5+.31*sin(spiral)+.19*sin(2.2*spiral+4.*sin(depth*6.+time));
   vec3 base=mix(dye,inputDye,unmixed*smoothstep(.15,.9,filament)*(.26+.74*depth));
   base=mix(base,cloudColor,turbidity*(.86+.14*filament));
   float density=clamp(.27+ambient+.2*turbidity,.24,.99);
   vec3 color=base;
   float opacity=density;
   #ifdef SURFACE
     vec3 topN=normalize(cross(dFdx(world),dFdy(world)));
     float sun=pow(abs(dot(topN,normalize(vec3(.11,1.,.15)))),35.);
     color=mix(base,vec3(.84,1.,1.),.065+.105*sun+.48*smoothstep(.915,1.,wall));
     color*=1.-.38*smoothstep(.7,.89,wall)*(1.-smoothstep(.89,.94,wall));
     // The rear meniscus has a darker inner edge even in a clear solution.
     float clearEdge=(1.-smoothstep(.04,.35,ambient))*(1.-turbidity);
     color=mix(color,vec3(.035,.135,.205),clearEdge*.6*smoothstep(.78,.87,wall)*(1.-smoothstep(.9,.98,wall)));
     color+=vec3(.20,.25,.31)*smoothstep(.97,1.,wall);
     opacity=clamp(.46+density*.48+.18*wall,.48,.98);
   #else
     float shine=pow(1.-f,3.);
     color=base*(.61+.56*depth+.17*max(0.,dot(N,normalize(vec3(-.8,.4,.4)))));
     color+=vec3(.23,.34,.4)*(shine*.58+pow(max(0.,1.-abs(N.x+.52)),42.)*.22);
     color=mix(color,base*.46,smoothstep(-.0028,-.001,altitude)*.75);
     color+=vec3(.36,.54,.65)*smoothstep(-.00075,0.,altitude);
     color*=1.-(1.-smoothstep(.04,.33,ambient))*(1.-turbidity)*(.17+.32*smoothstep(-.003,0.,altitude));
     opacity=clamp(density*.93+shine*.19,.22,.98);
   #endif
   gl_FragColor=vec4(color,opacity);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;
const attr=(max,count=3)=>new T.BufferAttribute(new Float32Array(max*count),count).setUsage(T.DynamicDrawUsage);
const W=16, H=96;
// Moving cap cut in the vessel frame. Disconnected intervals get independent strips.
function capGeometry(){
 const g=new T.BufferGeometry(),n=(W+1)*(H+32);
 g.setAttribute('position',attr(n));
 g.setAttribute('normal',attr(n));
 g.setAttribute('rim',attr(n,1));
 g.setIndex(new T.BufferAttribute(new Uint16Array(n*6),1).setUsage(T.DynamicDrawUsage));
 g.setDrawRange(0,0);return g;
}
function fillCap(g,p,angle,plane){
 const pos=g.attributes.position,norm=g.attributes.normal,rim=g.attributes.rim;
 const s=Math.abs(Math.sin(angle)),c=Math.cos(angle),dir=angle<0?-1:1;
 let n=0,k=0;
 function row(x,y,r,link){
   const chord=Math.sqrt(Math.max(0,r*r-x*x));
   for(let j=0;j<=W;j++){
     const z=(2*j/W-1)*chord;
     pos.setXYZ(n,x,y,z);norm.setXYZ(n,-dir*s,c,0);rim.setX(n,Math.hypot(x,z)/r);
     if(link&&j){
       const a=n-W-2,b=n-W-1;
       const array=g.index.array;
       array[k++]=a;array[k++]=b;array[k++]=n;
       array[k++]=a;array[k++]=n;array[k++]=n-1;
     }
     n++;
   }
 }
 if(s<1e-8){
   const y=plane/c,r=radiusAt(p,y);
   for(let i=0;i<=52;i++)row(-r*Math.cos(i*Math.PI/52),y,r,i!==0);
 }else{
   const bands=sectionBands(p,angle,plane);
   const span=bands.reduce((sum,[a,b])=>sum+b-a,0)||1;
   for(const [a,b]of bands){
     const steps=Math.max(3,Math.round(58*(b-a)/span));
     for(let i=0;i<=steps;i++){
       const y=a+(b-a)*(.5-.5*Math.cos(Math.PI*i/steps));
       const r=radiusAt(p,y),x=clamp((c*y-plane)/s,-r,r)*dir;
       row(x,y,r,i!==0);
     }
   }
 }
 if(n>pos.count)throw Error('Vượt lưới mặt thoáng');
 for(const a of [pos,norm,rim,g.index])a.needsUpdate=true;
 g.setDrawRange(0,k);
}
export class Liquid {
 constructor(group,p){
   this.profile=p;this.group=group;
   const uniform=v=>({value:v});
   const u=this.u={gravity:uniform(new T.Vector3(0,1,0)),plane:uniform(0),low:uniform(0),time:uniform(0),
    dye:uniform(new T.Color()),inputDye:uniform(new T.Color()),wave:uniform(0),stir:uniform(0),
    unmixed:uniform(0),turbidity:uniform(0),ambient:uniform(.5),cloudColor:uniform(new T.Color(0xf0f6ff))};
   const create=(g,top)=>{
     const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:u,defines:top?{SURFACE:1}:{},
       transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
     const mesh=new T.Mesh(g,mat);
     mesh.frustumCulled=false;mesh.renderOrder=top?2:1;
     mesh.name=top?'Surface':'Liquid';group.add(mesh);
     return mesh;
   };
   const path=[new T.Vector2(0,p[0][0]),...p.map(([h,r])=>new T.Vector2(r,h)),new T.Vector2(0,p.at(-1)[0])];
   const g=new T.LatheGeometry(path,64);
   g.setAttribute('rim',new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1),1));
   this.wall=create(g,false);this.cap=create(capGeometry(),true);
   this.lastML=NaN;this.lastAngle=NaN;
 }
 set(ml,angle,color,time,{wave=0,stir=0,unmixed=0,from=color,cloud=0,sediment=0xf2f8ff,density=.58}={}){
   const u=this.u;
   this.wall.visible=this.cap.visible=ml>1e-5;
   if(!this.wall.visible){this.lastML=0;this.height=this.profile[0][0];return}
   if(ml!==this.lastML||angle!==this.lastAngle){
     const h=levelFor(this.profile,angle,ml);
     u.gravity.value.set(-Math.sin(angle),Math.cos(angle),0);
     u.low.value=limits(this.profile,angle)[0];
     u.plane.value=this.height=h;
     fillCap(this.cap.geometry,this.profile,angle,h);
     this.lastML=ml;this.lastAngle=angle;
   }
   u.time.value=time;
   u.dye.value.set(color);u.inputDye.value.set(from);
   u.ambient.value=density;u.wave.value=wave;u.stir.value=stir;
   u.unmixed.value=unmixed;u.turbidity.value=cloud;u.cloudColor.value.set(sediment);
 }
 dispose(){
   for(const obj of [this.wall,this.cap]){obj.removeFromParent();obj.geometry.dispose();obj.material.dispose()}
 }
}
export class Stream {
 constructor(scene){
  const n=24,m=8,g=new T.BufferGeometry(),index=[];
  g.setAttribute('position',attr((n+1)*m));
  g.setAttribute('normal',attr((n+1)*m));
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const p=i*m+j,q=i*m+(j+1)%m;
    index.push(p,q,q+m,p,q+m,p+m);
  }
  g.setIndex(index);
  const mat=new T.MeshStandardMaterial({roughness:.14,metalness:.07,transparent:true,opacity:.8,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
  this.body=new T.Mesh(g,mat);this.body.frustumCulled=false;this.body.visible=false;this.body.renderOrder=3;
  scene.add(this.body);
 }
 show(start,end,color,rate,time){
   const o=this.body; o.visible=rate>0;
   if(!o.visible)return;
   const {position,normal}=o.geometry.attributes;
   o.material.color.set(color);
   for(let i=0;i<=24;i++){
     const t=i/24;
     const width=clamp(Math.sqrt(rate*1e-6/(Math.PI*(.28+1.5*t))),.00055,.0049)*(1+.055*Math.sin(time*27.-t*18.));
     for(let j=0;j<8;j++){
       const c=Math.cos(j*tau/8),s=Math.sin(j*tau/8);
       position.setXYZ(8*i+j,start.x+(end.x-start.x)*t+width*c,start.y+(end.y-start.y)*t*t,start.z+(end.z-start.z)*t+width*s);
       normal.setXYZ(8*i+j,c,0,s);
     }
   }
   position.needsUpdate=normal.needsUpdate=true;
 }
}
