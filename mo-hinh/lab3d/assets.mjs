import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';

const root=new URL('../../assets/3d/',import.meta.url);
const file=path=>new URL(path,root).href;
const gltf=new GLTFLoader();
const cache=new Map();
let manifest;
export async function catalogue(){
 if(!manifest)manifest=fetch(file('manifest.json')).then(r=>{
   if(!r.ok)throw Error('Không đọc được danh sách dụng cụ');
   return r.json();
 }).catch(e=>{manifest=null;throw e});
 return manifest;
}
export async function loadGlass(id){
 const meta=(await catalogue()).find(x=>x.id===id);
 if(!meta)throw Error('Thiếu dụng cụ '+id);
 if(!cache.has(id)){
   cache.set(id,gltf.loadAsync(file(meta.file)).then(g=>{
    const o=g.scene;
    o.userData.spec=meta;
    const hidden=o.getObjectByName('LiquidCavity');
    if(hidden)hidden.visible=false;
    o.traverse(n=>{
     if(n.name==='Graduations'){
      n.material=new THREE.MeshBasicMaterial({color:'#10354d',side:THREE.DoubleSide});
      n.renderOrder=5;
     }
    });
    return o;
   }).catch(err=>{cache.delete(id);throw err}));
 }
 const copy=(await cache.get(id)).clone(true);
 copy.name=id;
 return copy;
}
export function makeRenderer(canvas){
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
 if(!gl)throw Error('Không có WebGL 2');
 const r=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
 r.transmissionResolutionScale=.54;
 r.toneMapping=THREE.ACESFilmicToneMapping;
 r.toneMappingExposure=.91;
 r.setClearColor(0x000000,0);
 return r;
}
export async function studio(renderer,scene){
 const [env,back]=await Promise.all([new HDRLoader().loadAsync(file('env/studio.hdr')),new THREE.TextureLoader().loadAsync(file('env/bench.jpg'))]);
 back.colorSpace=THREE.SRGBColorSpace;
 scene.background=back;
 env.mapping=THREE.EquirectangularReflectionMapping;
 scene.environment=env;
 scene.environmentIntensity=.53;
 const sky=new THREE.HemisphereLight(0xeafaff,0x98b3c7,.82);
 const left=new THREE.DirectionalLight(0xfff5de,1.42);
 const right=new THREE.DirectionalLight(0xb2e8ff,1.05);
 left.position.set(-2,4,3);
 right.position.set(2,3,-3);
 scene.add(sky,left,right);
 // Fine-grained ceramic, generated locally. Directional window light stays in table space.
 const noise=new Uint8Array(128*128*4);
 for(let i=0;i<128*128;i++){
   const n=Math.sin(i*2.41)*Math.cos(i*8.011);
   noise.set([128+n*11,128+Math.sin(i*3.77)*9,254,255],i*4);
 }
 const normalMap=new THREE.DataTexture(noise,128,128);
 normalMap.wrapS=normalMap.wrapT=THREE.RepeatWrapping;
 normalMap.repeat.set(15,13);
 normalMap.minFilter=THREE.LinearMipmapLinearFilter;normalMap.magFilter=THREE.LinearFilter;
 normalMap.generateMipmaps=true;normalMap.needsUpdate=true;
 const ceramic=new THREE.MeshStandardMaterial({color:0x708e9c,roughness:.33,metalness:.14,normalMap,normalScale:new THREE.Vector2(.22,.22)});
 ceramic.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec3 benchWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\n benchWorld=(modelMatrix*vec4(position,1.)).xyz;');
   shader.fragmentShader='varying vec3 benchWorld;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    float bx=benchWorld.x-.31*benchWorld.z;
    float pane=smoothstep(.08,.32,bx)*(.64+.36*cos(bx*63.0));
    float rim=1.-smoothstep(-.31,-.17,benchWorld.z);
    float glow=.3*exp(-pow(abs(bx+.205)*16.,2.));
    outgoingLight*=.91-.16*smoothstep(.01,.3,benchWorld.z)+.18*rim;
    outgoingLight+=vec3(.44,.59,.64)*pane+vec3(.74,.85,.96)*glow;
    #include <opaque_fragment>`);
 };
 const surface=new THREE.Mesh(new THREE.PlaneGeometry(2,1.7),ceramic);
 surface.rotation.x=-Math.PI/2;surface.position.set(0,-.0002,.54);
 scene.add(surface);
 return {env,surface,sky,back,normalMap};
}

let shadowMap;
export function contact(radius){
 if(!shadowMap){
  const data=new Uint8Array(128*128*4);
  for(let i=0;i<128**2;i++){
   const x=(i%128-64)/64,z=(Math.floor(i/128)-64)/64;
   const dist=Math.sqrt(x*x+z*z);
   const ao=.5*Math.exp(-dist*dist*5)+.52*Math.exp(-((dist-.391)**2)*265);
   const cast=.29*Math.exp(-((x-.22)**2*5+z*z*11));
   data.set([4,19,32,Math.min(248,Math.round(255*(ao+cast)*Math.min(1,Math.max(0,(1-dist)*6))))],4*i);
  }
  shadowMap=new THREE.DataTexture(data,128,128);
  shadowMap.magFilter=THREE.LinearFilter;shadowMap.minFilter=THREE.LinearFilter;shadowMap.needsUpdate=true;
 }
 const shade=new THREE.Mesh(new THREE.PlaneGeometry(radius*4.9,radius*4.9),new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,opacity:.89}));
 shade.rotation.x=-Math.PI/2;shade.renderOrder=-4;shade.position.y=.00005;
 return shade;
}
// Fresnel reflection from the same studio light probe, with a thin tinted edge.
// Transparent film avoids a second scene render and preserves the liquid inside.
export function glassFilm(env){
 return new THREE.ShaderMaterial({
  uniforms:{probe:{value:env}},transparent:true,depthWrite:false,side:THREE.FrontSide,
  vertexShader:`varying vec3 vN,vW;
    void main(){vW=(modelMatrix*vec4(position,1.)).xyz;
    vN=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
  fragmentShader:`varying vec3 vN,vW;
    uniform sampler2D probe;
    void main(){
     vec3 N=normalize(vN),V=normalize(cameraPosition-vW);
     float mu=clamp(abs(dot(V,N)),0.,1.);
     vec3 R=reflect(-V,N);
     vec2 uv=vec2(atan(R.z,R.x)*.159154943+.5,asin(clamp(R.y,-1.,1.))*.318309886+.5);
     vec3 env=texture2D(probe,uv).rgb;
     float fr=.0367+.9633*pow(1.-mu,5.);
     float edge=pow(1.-mu,2.1);
     float high=smoothstep(.65,8.,dot(env,vec3(.2,.65,.15)));
     float line=pow(1.-abs(mu-.18),26.);
     float bottom=smoothstep(.89,.999,abs(N.y));
     vec3 tint=mix(vec3(.48,.72,.80),vec3(.012,.067,.095),clamp(edge*3.+bottom*.38,0.,1.));
     float reflection=clamp(fr*.62+high*.63+line*.43,0.,1.);
     vec3 color=mix(tint,env*.88+vec3(.05,.105,.135),reflection);
     float opacity=clamp(.026+.8*edge+high*.32+line*.31+bottom*.16,0.,.91);
     opacity*=1.-.83*bottom;
     gl_FragColor=vec4(color,opacity);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
 });
}
export function treatGlass(group,film){
 group.traverse(o=>{
  if(o.material?.name==='Borosilicate'){o.material=film;o.renderOrder=4}
  if(o.name==='Graduations'){o.material.transparent=true;o.material.opacity=.89;o.material.depthWrite=false;o.renderOrder=5}
 });
 return group;
}
