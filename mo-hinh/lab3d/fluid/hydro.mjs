// Lengths in metres, volume in mL. Rotation is clockwise about +Z, toward +X.
// In a vessel cross section y, submerged points satisfy c*y - s*x <= plane.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const circle=(r,x)=>x>=r?0:x<=-r?Math.PI*r*r:r*r*Math.acos(x/r)-x*Math.sqrt(Math.max(0,r*r-x*x));
const frustum=(h,a,b)=>Math.PI*h*(a*a+a*b+b*b)/3;
// Positive nodes of the ten point Gauss–Legendre rule.
const nodes=[.1488743389816312,.4333953941292472,.6794095682990244,.8650633666889845,.9739065285171717];
const weights=[.2955242247147529,.2692667193099963,.219086362515982,.1494513491505806,.0666713443086881];
export function radiusAt(p,h){
 for(let i=1;i<p.length;i++){
   const [y,b]=p[i];
   if(h<=y){const [z,a]=p[i-1];return a+(b-a)*clamp((h-z)/(y-z),0,1)}
 }
 return p.at(-1)[1];
}
function splits(a,b,y,z,c,s,plane){
 const t=[0,1];
 for(let k=-1;k<=1;k+=2){
   const A=c*y+k*s*a-plane,B=c*z+k*s*b-plane;
   if(A*B<0)t.push(A/(A-B));
 }
 return t.sort((x,y)=>x-y);
}
export function below(p,angle,plane){
 const c=Math.cos(angle),s=Math.abs(Math.sin(angle));
 let result=0;
 for(let i=1;i<p.length;i++){
   const [y,a]=p[i-1],[z,b]=p[i],dy=z-y,dr=b-a;
   if(s<1e-8){
     const t=clamp((plane/c-y)/dy,0,1);
     result+=c>0?frustum(t*dy,a,a+t*dr):frustum((1-t)*dy,a+t*dr,b);
     continue;
   }
   // Split where the horizontal plane touches either side; no hidden partial slices.
   const cuts=splits(a,b,y,z,c,s,plane);
   for(let j=1;j<cuts.length;j++){
     const left=cuts[j-1],right=cuts[j],mid=(left+right)/2,span=(right-left)/2;
     const x=(c*(y+dy*mid)-plane)/s,r=a+dr*mid;
     if(x>=r)continue;
     if(x<=-r){result+=frustum(dy*2*span,a+dr*left,a+dr*right);continue}
     let sum=0;
     for(let k=0;k<5;k++){
       const f=span*nodes[k],q=c*dy*f/s;
       sum+=weights[k]*(circle(r+dr*f,x+q)+circle(r-dr*f,x-q));
     }
     result+=sum*span*dy;
   }
 }
 return result*1e6;
}
export function limits(p,angle){
 const c=Math.cos(angle),s=Math.abs(Math.sin(angle));
 let low=Infinity,high=-Infinity;
 for(const [y,r]of p){low=Math.min(low,y*c-r*s);high=Math.max(high,y*c+r*s)}
 return [low,high];
}
export function levelFor(p,angle,ml){
 if(!Number.isFinite(angle)||!Number.isFinite(ml))throw new RangeError('Góc hoặc thể tích');
 let [a,b]=limits(p,angle);
 if(ml<=0)return a;
 if(ml>=below(p,angle,b)-.00001)return b;
 for(let i=0;i<26;i++){
   const mid=(a+b)*.5;
   if(below(p,angle,mid)<ml)a=mid;else b=mid;
 }
 return (a+b)/2;
}
export function retained(p,angle){
 const [y,r]=p.at(-1);
 return below(p,angle,y*Math.cos(angle)-r*Math.abs(Math.sin(angle)));
}
export function pourAngle(p,ml){
 let lo=0,hi=Math.PI*.72;
 for(let i=0;i<18;i++){
   const mid=(lo+hi)/2;
   if(retained(p,mid)>ml)lo=mid;else hi=mid;
 }
 return hi;
}
export function discharge(profile,angle,ml,seconds,rate=42){
 if(![angle,ml,seconds,rate].every(Number.isFinite)||seconds<0||rate<0||ml<0)throw new RangeError('Tham số dòng chảy');
 if(!seconds||!ml)return 0;
 const surplus=Math.max(0,ml-retained(profile,angle));
 if(surplus<1e-5)return surplus===ml?ml:0;
 // A finite weir response: the excess is integrated in mL, never counted per particle.
 return Math.min(ml,surplus,seconds*rate*Math.min(1,Math.sqrt(surplus/16)));
}
export function sectionBands(p,angle,plane){
 const c=Math.cos(angle),s=Math.abs(Math.sin(angle));
 if(s<1e-8)return [];
 const bands=[];
 for(let i=1;i<p.length;i++){
   const [y,a]=p[i-1],[z,b]=p[i],cuts=splits(a,b,y,z,c,s,plane);
   for(let j=1;j<cuts.length;j++){
     const lo=y+(z-y)*cuts[j-1],hi=y+(z-y)*cuts[j];
     const mid=(lo+hi)/2;
     if(Math.abs(c*mid-plane)<=s*radiusAt(p,mid)+1e-11&&hi-lo>1e-11)bands.push([lo,hi]);
   }
 }
 return bands;
}
export function intercept(start,yEnd,vx=0,vy=0){
 const dy=Math.max(0,start.y-yEnd),t=(vy+Math.sqrt(vy*vy+2*9.80665*dy))/9.80665;
 return {x:start.x+vx*t,y:yEnd,z:start.z,time:t};
}
