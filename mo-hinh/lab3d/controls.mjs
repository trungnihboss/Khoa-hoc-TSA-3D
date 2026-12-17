import {fmt} from './protocols.mjs';
import {icon} from './graphics.mjs';
const $=id=>document.getElementById(id);
const txt=(node,value)=>{if(node.textContent!==value)node.textContent=value};
function dropdown(id,label,values,selected,display){
 return `<label>${label}<select id="${id}">${values.map(v=>'<option value="'+v+'" '+(v===selected?'selected':'')+'>'+display(v)+'</option>').join('')}</select></label>`;
}
export function initializeControls(b,apply,changed){
 const cell=b.id==='cell',valve=b.id==='titrate';
 $('tiltbar').hidden=$('speed').hidden=cell;
 $('tilt').max=valve?100:105;$('tilt').setAttribute('aria-label',valve?'Độ mở khóa buret':'Góc nghiêng cốc A');
 txt($('tiltlabel'),valve?'Độ mở khóa':'Góc nghiêng A');
 $('stir').innerHTML=icon(cell?'bolt':'stir')+'<span>'+(cell?'Điện cực':'Khuấy')+'</span>';
 $('stir').setAttribute('aria-label',cell?'Nhấc hoặc hạ điện cực':'Khuấy dung dịch');
 $('stir').setAttribute('aria-pressed',String(cell));
 $('reading-title').textContent=cell?'Vôn kế':b.id==='salt'?'Số đo bình B':'Số đo bình B';
 $('volume-label').textContent=cell?'Tỉ số Q':b.id==='salt'?'Nước':'Thể tích';
 $('volunit').textContent=cell?'':b.id==='salt'?'g':'mL';
 const el=$('extras');
 el.innerHTML='';
 const options=b.settings;
 const M=c=>String(c).replace('.',',')+' M';
 const select=(id,label,values,v,display,handler)=>{
   el.insertAdjacentHTML('beforeend',dropdown(id,label,values,v,display));
   $(id).onchange=()=>handler(Number($(id).value));
 };
 if(valve){
   for(const n of [.05,1,5]){
     const btn=document.createElement('button');
     btn.textContent='+ '+fmt(n,n<1?2:0)+' mL';btn.dataset.dose=n;
     btn.onclick=()=>{b.openValve(n===.05?.035:.55,n);changed()};
     el.append(btn);
   }
   select('acid-m','HCl',[.005,.01,.015],options.mb??.01,M,c=>apply({mb:c}));
 }else if(cell){
   const values=[.001,.01,.1,1];
   const update=()=>{b.configureCell(+$('zn-m').value,+$('cu-m').value);changed()};
   select('zn-m','Zn²⁺',values,1,M,update);select('cu-m','Cu²⁺',values,1,M,update);
 }else if(b.id==='gas'){
   select('bath','Nhiệt độ',[15,25,35,45],b.temp,v=>v+' °C',temp=>apply({temp}));
 }else if(b.id==='precip'){
   select('stock','Nồng độ ban đầu của mỗi dung dịch',[.000005,.00005,.001,.01],options.ma??.01,M,c=>apply({ma:c,mb:c}));
 }
 if(el.childElementCount&&!cell){
   const hint=document.createElement('small');hint.textContent='Đổi điều kiện sẽ bắt đầu lượt mới.';el.append(hint);
 }
}
export function paintControls(b){
 const cell=b.id==='cell',valve=b.id==='titrate',on=b.mode!=='rest';
 const symbol=$('pour').firstElementChild;
 const shape=cell?'bolt':on?'stop':'pour';
 if(symbol.dataset.icon!==shape){symbol.dataset.icon=shape;symbol.innerHTML=icon(shape)}
 const main=cell?(b.bridge?'Nhấc cầu muối':'Nối cầu muối'):b.empty?'Đã rót hết':valve?(on?'Đóng khóa':'Mở khóa'):on?'Dừng rót':'Rót dung dịch';
 txt($('pourtext'),main);
 $('pour').disabled=b.paused||(!cell&&(b.empty||b.full));
 $('pour').classList.toggle('running',on);
 $('stir').disabled=b.paused;
 if(cell){
   $('stir').setAttribute('aria-pressed',String(b.electrodes));
   txt($('stir').lastElementChild,b.electrodes?'Nhấc cực':'Hạ cực');
 }
 for(const u of $('extras').querySelectorAll('button,select'))u.disabled=b.paused||u.tagName==='BUTTON'&&(b.empty||on);
 $('tilt').disabled=b.paused||b.empty||b.full;
 const tilt=valve?Math.round(100*b.valve):Math.round((b.mode==='tilt'?b.targetAngle:b.angle)*180/Math.PI);
 if($('tilt').value!==String(tilt))$('tilt').value=tilt;
 const angle=Math.round(b.angle*180/Math.PI);
 txt($('angle'),valve?tilt+'%':angle+'°');
 const tiltLabel=valve?'Độ mở khóa':tilt===angle?'Góc nghiêng A':'Đặt '+tilt+'° · thực tế';
 txt($('tiltlabel'),tiltLabel);
 if(!valve)$('tilt').setAttribute('aria-valuetext',tilt+' độ yêu cầu, thực tế '+Math.round(b.angle*180/Math.PI)+' độ');
 else $('tilt').setAttribute('aria-valuetext',tilt+' phần trăm');
 if(cell)txt($('volume'),String(Number((10**b.x).toPrecision(5))).replace('.',','));
 else txt($('volume'),fmt(b.b.ml,valve?2:1));
 let caption=b.spec.legend+' · '+b.spec.stock,explanation='Đã rót '+fmt(b.poured,2)+' mL. Mức tiến triển ξ = '+fmt(b.b.extent*1000,4)+' mmol.';
 const m=b.id;
 if(valve){
   caption+=' · Đã thêm '+fmt(b.poured,2)+' mL.';
   if(b.poured>=b.equivalence-1e-7)caption+=' Vₜđ = '+fmt(b.equivalence,2)+' mL.';
   if(b.crossing!==null)caption+=' Ngưỡng pH 8,2 ở '+fmt(b.indicatorThreshold,3)+' mL. Lần đọc đầu vượt ngưỡng ở '+fmt(b.crossing,2)+' mL.';
 }else if(m==='precip'){
   const q=(b.b.q||0).toExponential(2).replace('.',',');
   caption+=' · Q trước kết tủa = '+q+'.';
   explanation+=' AgCl rắn khoảng '+fmt(b.value,4)+' mg. Lượng Ag⁺ tự do còn '+fmt((b.b.aq.AgNO3||0)*1e6,3)+' µmol.';
 }else if(m==='cell'){
   explanation='E° ≈ 1,10 V. Q = [Zn²⁺]/[Cu²⁺] = '+$('volume').textContent+'.';
   caption+=b.value===null?' · Không có số đo.':' · Cầu muối đã nối.';
 }else if(m==='dye'){
   explanation='Bình B có '+fmt((b.b.aq.dye||0)*1000,4)+' mmol chất màu. Chỉ số độ đều ban đầu quy ước bằng 0.';
 }else if(m==='salt'){
   explanation='NaCl hòa tan '+fmt((b.b.aq.NaCl||0)*58.44,3)+' g. Tổng khối lượng muối 45,00 g.';
 }else if(m==='gas'){
   caption+=' · '+fmt(b.gasRate*1000,3)+' mmol/s';
 }else if(m==='heat'){
   explanation+=' Q = '+fmt(b.b.heat,1)+' J.';
 }
 txt($('caption'),caption);txt($('amounts'),explanation);
 const label=m==='mix'||m==='titrate'||m==='heat'?Math.abs(b.value-7)<1e-6&&m!=='heat'||b.empty&&m==='heat'?'NaCl':b.poured?'Hỗn hợp':b.spec.b:b.poured&&m!=='salt'?'Hỗn hợp':b.spec.labelB||b.spec.b;
 txt($('label-b').querySelector('strong'),label);
}
