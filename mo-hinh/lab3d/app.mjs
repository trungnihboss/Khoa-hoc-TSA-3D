import {mountHeader,bookmark} from '../lab.mjs';
import {initializeControls,paintControls} from './controls.mjs';
import {World} from './world.mjs';
import {Bench,activities,fmt} from './protocols.mjs';
import {icon,plot,micro} from './graphics.mjs';
import {reactions} from '../chem/engine.mjs';
import {showGallery} from './gallery.mjs';
const $=id=>document.getElementById(id);
const text=(id,t)=>{if($(id).textContent!==t)$(id).textContent=t};
const pressed=(id,value)=>$(id).setAttribute('aria-pressed',String(value));
const setIcon=(id,name,label)=>{
 const button=$(id);
 if(button.dataset.icon===name)return;
 button.innerHTML=icon(name);button.dataset.icon=name;button.title=label;button.setAttribute('aria-label',label);
};
mountHeader('library');bookmark($('pin'),'SIM-CHEM-001','Phòng Hóa học 3D');
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
let b,world,microscopic=false,active=false,loading=true,selected=-1,observed=false,plotKey='',lastPaint=0,lastTime=0,frame=0,avg=0,low=0,lastActive=0;
const pickId=()=>{const q=new URLSearchParams(location.search).get('bai');return Object.hasOwn(activities,q)?q:'mix'};
const changed=()=>{lastActive=performance.now();active=true};
function setLoading(state){
 loading=state;
 $('choose').disabled=state;
 for(const el of document.querySelectorAll('#lab .console,#lab .panel,#lab .float'))el.inert=state;
}
setLoading(true);
function fail(e){
 setLoading(true);
 if(e.message==='Không có WebGL 2')console.warn(e.message);else console.error(e);
 $('boot').hidden=false;
 $('boot').querySelector('.spin').hidden=true;
 $('boot').querySelector('b').textContent='Không thể tải bàn 3D. Thử tải lại trang hoặc dùng phòng 2D.';
}
function dialog(title,html){
 text('dtitle',title);$('dialog-body').innerHTML=html;
 $('dialog').showModal();$('dialog').scrollTop=0;
}
$('close').onclick=()=>$('dialog').close();
$('dialog').addEventListener('click',event=>{if(event.target===$('dialog')&&event.target!==event.currentTarget.firstElementChild){
 const r=$('dialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('dialog').close();
}});
$('choose').onclick=()=>{
 dialog('Chọn thí nghiệm','<div id="menu">'+Object.entries(activities).map(([id,p])=>`<button data-id="${id}" ${id===b?.id?'aria-current="true"':''}>${icon(p.icon)}${p.short}</button>`).join('')+'</div><p><a href="../../phong-thi-nghiem-hoa-hoc-ao.html">Mở phòng Hóa 2D và tra cứu 198 mục →</a></p>');
 $('menu').insertAdjacentHTML('afterend','<button id="gallery" class="line-btn">'+icon('cube')+' Xem 14 dụng cụ 3D</button>');
 $('gallery').onclick=()=>showGallery(world,dialog).catch(error=>{console.error(error);text('dialog-body','Không tải được dụng cụ. Hãy thử lại khi có mạng.')});
 $('menu').onclick=e=>{
  const id=e.target.closest('button')?.dataset.id;
  if(!id)return;
  $('dialog').close();
  if(b?.id===id)return;
  const u=new URL(location.href);u.search='';u.searchParams.set('bai',id);history.pushState(null,'',u);
  openLab(id).catch(fail);
 };
};
$('table').onclick=()=>{
 const p=b.spec;
 const column=b.id==='cell'?'Q':b.id==='salt'?'Nước (g)':'V (mL)';
 b.log(true);
 const heat=b.id==='heat';
 const lastHeader=heat?'T (°C)':b.id==='cell'?'Lượt':'t từ đầu (s)';
 const values=b.history.map((r,i)=>[fmt(r.x,2),fmt(r.measured,p.digits),
   b.id==='cell'?String(Number((10**r.x).toPrecision(5))).replace('.',','):fmt(r.ml,2),
   heat?fmt(r.temp,2):b.id==='cell'?i+1:fmt(r.time,2)]);
 const key=p.key+(p.unit?' ('+p.unit+')':'');
 dialog('Bảng số liệu',`<p>Số đo gần nhất ở trên. Đang tạm dừng khi đọc bảng.</p><table><thead><tr><th>${p.xlabel}</th><th>${key}</th><th>${column}</th><th>${lastHeader}</th></tr></thead><tbody>${values.reverse().map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table>`);
};
$('help').onclick=()=>dialog('Thao tác trong phòng 3D',
 '<h3>1. Dự đoán trước khi rót</h3><p>Chọn một phương án hoặc khám phá tự do. Mỗi số đo thuộc bình B, trừ khi có ký hiệu riêng.</p><h3>2. Đổi một yếu tố</h3><p>Kéo A tới miệng B rồi giữ, thả để ngừng. Kéo B để đổi chỗ. Có thể dùng nút rót, thanh góc nghiêng hoặc các phím mũi tên khi chọn thanh trượt. Bấm tốc độ để chuyển 1×, ½× hoặc ¼×.</p><h3>3. Đối chiếu bằng chứng</h3><p>So đồ thị với bảng số liệu. Chuyển sang vi mô để quan sát hạt minh họa. Dùng nút đặt lại để chạy lượt mới. ESC đóng cửa sổ hoặc thoát bàn mở rộng.</p><a href="../../phong-thi-nghiem-hoa-hoc-ao.html">Đến phòng 2D →</a>');
function view(m){
 microscopic=m;$('microview').hidden=!m;
 pressed('macro',!m);pressed('micro',m);$('zoom').disabled=m;
 for(const id of ['a','b'])$('label-'+id).style.visibility=m?'hidden':'';
 text('micronote',b.id==='mix'||b.id==='titrate'||b.id==='heat'?'Hạt đại diện trong B · H₂O tạo thành, ẩn nước dung môi':'Hạt đại diện trong B · Không theo tỉ lệ thực');
 changed();
}
$('micro').onclick=()=>view(true);$('macro').onclick=()=>view(false);
$('wide').onclick=()=>{const active=document.body.classList.toggle('wide');pressed('wide',active);$('wide').title=active?'Thu gọn bàn':'Mở rộng bàn';$('wide').setAttribute('aria-label',$('wide').title);changed()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('dialog').open&&document.body.classList.contains('wide'))$('wide').click()});
$('zoom').onclick=()=>{
 world.view=world.view===1?1.65:1;
 const close=world.view!==1;
 pressed('zoom',close);setIcon('zoom',close?'less':'zoom',close?'Toàn cảnh':'Xem cận cảnh');changed();
};
$('pause').onclick=()=>{
 b.paused=!b.paused;changed();refresh(true);
};
$('speed').onclick=()=>{
 b.speed=b.speed===1?.5:b.speed===.5?.25:1;changed();refresh(true);
};
$('stir').onclick=()=>{if(b.id==='cell')b.electrodes=!b.electrodes;else b.mix();changed()};
$('pour').onclick=()=>{
 if(b.id==='cell'){b.bridge=!b.bridge;b.log(true)}else if(b.mode==='rest')b.start();else b.stop();
 changed();refresh(true);
};
$('tilt').oninput=()=>{b.setAngle(Number($('tilt').value));changed();refresh(true)};
$('reset').onclick=()=>openLab(b.id,true,b.settings).catch(fail);
const canvas=$('canvas');
canvas.onpointerdown=e=>{
 if(!loading&&!microscopic&&e.isPrimary&&e.button===0&&world.pick(e.clientX,e.clientY)){
   canvas.setPointerCapture(e.pointerId);changed();
 }
};
canvas.onpointermove=e=>{if(world?.drag&&canvas.hasPointerCapture(e.pointerId)){world.move(e.clientX,e.clientY);changed()}};
canvas.onpointerup=canvas.onlostpointercapture=canvas.onpointercancel=()=>{world?.release();changed()};
canvas.onkeydown=e=>{
 if(!loading&&(e.code==='Space'||e.key==='Enter')){e.preventDefault();$('pour').click()}
};
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();loading=true;fail(Error('WebGL context lost'))});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
function feedback(){
 const p=b.spec;
 observed=observed||b.hasEvidence;
 const ready=observed;
 text('mechanism',ready?p.explain:'Hãy thử thao tác và thu thập số liệu trước. '+p.hint);
 $('feedback').hidden=selected<0;
 if(selected>=0)text('feedback',!ready?'Đã ghi dự đoán trong lượt này. Hãy quan sát kết quả.':(p.solution===selected?'Dự đoán khớp. ':'Đối chiếu lại. ')+p.explain);
}
async function openLab(id,reset=false,settings={}){
 if(!reset)setLoading(true);
 const next=new Bench(id,settings);
 const p=next.spec;
 if(reset)world.reset(next);
 else{
   $('boot').hidden=false;
   await world.mount(next);
   if(world.b!==next)return;
 }
 b=next;
 initializeControls(b,params=>openLab(id,true,params).catch(fail),changed);
 text('title',p.name);text('family',p.group);document.title=p.name+' · Phòng Hóa học 3D';
 selected=-1;observed=false;$('detail').open=false;
 $('label-a').querySelector('strong').textContent=p.labelA||p.a;
 $('label-b').querySelector('strong').textContent=p.labelB||p.b;
 text('question',p.question);text('formula',b.equation);
 text('limits',(p.thermal?'Nhiệt lượng lý tưởng. ':reactions[p.rule].limits+' ')+p.caveat);
 const links=[reactions[p.rule].source,p.reference].filter(Boolean);
 $('sources').innerHTML=links.map((url,i)=>`<a target="_blank" rel="noreferrer" href="${url}">${i?'Thông số':'Cơ sở hóa học'} ↗</a>`).join('');
 const swatch=['#ffbe44','#46cd95','#499df4'];
 $('choices').innerHTML=p.options.map((s,i)=>`<button aria-pressed="false">${id==='mix'?'<i style="background:'+swatch[i]+'"></i>':''}${s}</button>`).join('');
 Array.from($('choices').children).forEach((el,i)=>el.onclick=()=>{
   selected=i;for(const o of $('choices').children)o.setAttribute('aria-pressed',String(o===el));
   feedback();
 });
 $('detail').ontoggle=()=>feedback();
 text('primary-label',p.key);text('unit',p.unit);text('chart-title',p.chart||'Đường cong pH');
 text('xlegend',p.xlabel);text('caption',p.legend+' · '+p.stock);
 $('plot').setAttribute('aria-label',(p.chart||p.key)+' theo '+p.xlabel);
 $('tilt').value='0';$('boot').hidden=true;
 setIcon('zoom','zoom','Xem cận cảnh');pressed('zoom',false);
 view(false);plotKey='';if(!reset)setLoading(false);refresh(true);changed();
}
function refresh(force){
 if(loading)return;
 const p=b.spec;
 paintControls(b);
 text('speed',b.speed===1?'1×':b.speed===.5?'½×':'¼×');
 text('note',b.note);text('status',b.paused?'Tạm dừng':'Trực tiếp');
 $('status').classList.toggle('hold',b.paused);
 setIcon('pause',b.paused?'play':'pause',b.paused?'Tiếp tục':'Tạm dừng');
 $('paused').hidden=!b.paused;
 text('primary',fmt(b.value,p.digits));text('temperature',fmt(b.b.temp));
 const key=b.history.length+'-'+b.history.at(-1)?.x+'-'+b.history.at(-1)?.y+'-'+b.bridge+'-'+b.electrodes;
 if(force||key!==plotKey||(!observed&&b.hasEvidence)){
   plot($('plot'),b);plotKey=key;

   feedback();
 }
}
function render(now){
 if(!loading&&!$('dialog').open){
  const elapsed=lastTime?(now-lastTime)/1000:0;
   const moving=!b.paused&&(b.moving||b.evolving||b.wave>.002||b.unmixed>.002||b.stir>0||world.lift>.0001||world.drag);
  if(moving||active||world.dirty||now-lastActive<1100||microscopic&&!b.paused){
    const dt=Math.min(.08,elapsed);
    world.step(dt);
    if(microscopic)micro($('particles'),b);
    if(frame>5&&moving&&elapsed>.002&&elapsed<.2){
      avg=avg?avg*.94+elapsed*.06:elapsed;
      low=avg>1/45?low+1:Math.max(0,low-1);
      if(low>36&&world.quality>.81){world.resizeQuality(world.quality*.8);low=0}
    }
    if(now-lastPaint>48||active||b.flow||b.moving||b.evolving){lastPaint=now;refresh(active)}
    frame++;active=false;
  }
 }
 lastTime=now;
 requestAnimationFrame(render);
}
window.addEventListener('popstate',()=>{if(world?.film)openLab(pickId()).catch(fail)});
async function start(){
 world=new World(canvas);await world.setup();await openLab(pickId());
 if(['127.0.0.1','localhost'].includes(location.hostname))Object.defineProperty(window,'labCheck',{get:()=>({b,world,frame,avg})});
 requestAnimationFrame(render);
 prepareOffline();
}
start().catch(fail);

async function prepareOffline(){
 if(!('serviceWorker' in navigator)||!isSecureContext)return;
 let ready=false;
 const update=()=>{text('connection',ready?(navigator.onLine?'Có thể mở lại ngoại tuyến':'Đang dùng bản ngoại tuyến'):'')};
 try{
   const reg=await navigator.serviceWorker.register('./offline.js',{scope:'./',updateViaCache:'none'});
   if(!reg.active)await navigator.serviceWorker.ready;
   ready=true;update();
   window.addEventListener('online',update);window.addEventListener('offline',update);
 }catch{ text('connection','Chưa lưu được bản ngoại tuyến') }
}
