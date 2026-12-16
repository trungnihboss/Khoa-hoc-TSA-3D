(function(g){
'use strict';
const $=id=>document.getElementById(id);
const {Machine,clone}=g.TSAState,{escape:h,natural,answer,screen}=g.TSADisplay;
const {modes,kById,keys,variables,aliases}=g.TSAKeys,{library,Tutor,close}=g.TSATutorial;
const mem=g.TSAMemory,F=g.TSAForms,storeKey='tsa.casio.engine.v1.';
const paths={
  calc:'M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM8 6h8M8 11h.1M12 11h.1M16 11h.1M8 15h.1M12 15h.1M8 19h.1M12 19h.1M16 15v4',
  learn:'M12 6C8 3 4 4 2 4v15c4-1 8 0 10 2 2-2 6-3 10-2V4c-2 0-6-1-10 2v15',
  fast:'M13 2 4 14h7l-1 8 10-12h-8z',
  demo:'M8 5 19 12 8 19Z M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
  practice:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9m-4 4V3m0 4h4',
  research:'M9 3h6M10 3v6L3 19a1.5 1.5 0 0 0 1.5 2h15A1.5 1.5 0 0 0 21 19L14 9V3M7 14h10',
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon:'M20.6 14A9 9 0 0 1 10 3.4 9 9 0 1 0 20.6 14Z',
  lib:'M3 4h4v16H3ZM8 4h4v16H8ZM14 5l4-1 4 15-4 1z', help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.83c-1 .4-1 1-1 2M12 17h.01',
  hist:'M3 5v5h5M4 10a9 9 0 1 1 2 8M12 7v5l3 2',memory:'M6 6h12v12H6zM9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4M18 9h4m-4 6h4M10 10h4v4h-4z',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  arrow:'M4 12h16m-6-6 6 6-6 6',chevron:'M9 6l6 6-6 6',back:'M15 6l-6 6 6 6',
  key:'M3 5h18v14H3ZM6 9h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1M6 12h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1M9 15h6',
  replay:'M4 4v6h6M4 10a8 8 0 1 1 1 7',pause:'M9 5v14M15 5v14',check:'m4 12 5 5L20 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',save:'M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-7h9v7',
  settings:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4v4m8 2v4M7 16v4'
};
const icon=k=>'<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
const flows=[['free','Tự do','calc'],['learn','Học từng phím','learn'],['fast','Bấm nhanh','fast'],['demo','Trình diễn','demo'],['practice','Tự luyện','practice'],['research','Nghiên cứu','research']];
const m=new Machine();
let flow='',lesson=library[0],tutor=null,timer=null,rate=1,tab='hist',highlight='',freeSave=m.save(),researchSave=null;
let log=[],researchInitial=null,customMsg='',lastView='',lastPanel='',quiz=null;
const data=[];
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
function save(k,value){try{localStorage.setItem(k,JSON.stringify(value));return true}catch{return false}}
function theme(light){
  document.documentElement.dataset.theme=light?'light':'dark';
  $('theme').innerHTML=icon(light?'moon':'sun');$('theme').title=light?'Chuyển sang nền tối':'Chuyển sang nền sáng';
}
theme(read('tsa.v2.light',false)===true);
$('theme').onclick=()=>{const light=document.documentElement.dataset.theme!=='light';theme(light);save('tsa.v2.light',light)};
$('lib').innerHTML=icon('lib')+'<span>Thư viện</span>';
$('help').innerHTML=icon('help');
$('help').onclick=()=>showDialog('Sử dụng máy tính',
  '<p>Nhấn trực tiếp các phím hoặc nhập công thức vào ô văn bản. Enter để tính, Backspace để xóa, Esc để thoát, F2 mở MENU. Phím mũi tên sửa biểu thức và xem lại phép tính.</p>'+
  '<h3>Nhập theo mẫu</h3><p>Dùng <b>→</b> để sang ô kế hoặc ra khỏi căn và số mũ. Phím <b>↓</b> chuyển từ tử xuống mẫu. Có thể nhấn vào biểu thức để đặt con trỏ.</p>'+
  '<p><b>SHIFT</b> chọn nhãn vàng. <b>ALPHA</b> chọn nhãn đỏ. Nhấn lại để hủy. Bấm SHIFT rồi MENU để mở SETUP. Dùng dấu chấm cho số thập phân và dấu phẩy giữa các đối số.</p>'+
  '<h3>Thử một phép tính</h3><p>2 → phím phân số → √ → 3 → =. Dùng S⇔D để đổi dạng. CALC cho phép nhập giá trị rồi xác nhận từng biến. SHIFT CALC tìm một nghiệm gần điểm đầu, hãy kiểm tra L−R và miền xác định.</p>'+
  '<p>Chọn một trong 12 chế độ qua MENU hoặc bảng chế độ. Với dạng dữ liệu nhiều cột, nhập trong bảng hỗ trợ. Bảng tính là tiện ích bổ sung. Tích phân, đạo hàm, hồi quy và nghiệm gần đúng cần kiểm tra độc lập.</p>'+
  '<p>Chế độ học chạy hướng dẫn đã biên soạn tại máy. Đổi hoạt động sẽ tách riêng bộ nhớ bài học. Bản thử này không ghi điểm vào hồ sơ học tập.</p>');
function showDialog(title,content){
  $('dialogBody').innerHTML='<h2>'+h(title)+'</h2>'+content;$('dialog').showModal();
}
$('dialog').querySelector('.close').onclick=e=>{e.preventDefault();$('dialog').close()};
const btn=(action,text,cls='',arg='',extra='')=>'<button type="button" class="'+cls+'" data-act="'+action+'" data-arg="'+h(arg)+'" '+extra+'>'+text+'</button>';
const opt=(dict,value)=>Object.entries(dict).map(([k,v])=>'<option value="'+h(k)+'" '+(String(value)===k?'selected':'')+'>'+h(v)+'</option>').join('');
const quick=(k,label=k)=>btn('press',h(label),'chip',k);
const fold=t=>t.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d');
function stop(){if(timer!=null)clearTimeout(timer);timer=null;if(tutor)tutor.playing=false}
function next(){
  if(!tutor?.playing)return;
  if(tutor.target&&!tutor.repair)tutor.press(tutor.target);
  if(!tutor.target||tutor.repair)stop();
  render();
  if(tutor.playing)timer=setTimeout(next,Math.round(1050/rate));
}
function flowTo(nextFlow,t=lesson){
  stop();
  if(flow==='free')freeSave=m.save();
  if(flow==='research')researchSave=m.save();
  flow=nextFlow;lesson=t;quiz=null;highlight='';tutor=null;tab='hist';lastView='';lastPanel='';previousDrawer='';customMsg='';
  if(flow==='free')m.load(freeSave);
  else if(flow==='research'){
    if(researchSave)m.load(researchSave);else{m.load(freeSave);researchInitial=m.save();log=[]}
  }else{
    tutor=new Tutor(m,t,flow);
    $('legacy').href='casio-v3.html?bai='+t.slug;
  }
  const url=new URL(location.href);
  if(tutor&&library.indexOf(t)<5)url.searchParams.set('bai',t.slug);else url.searchParams.delete('bai');
  if(url.hash.startsWith('#tsa1=')&&t!==linked)url.hash='';
  if(url.href!==location.href)try{history.replaceState(null,'',url.href)}catch{/* Some file: contexts cannot rewrite the query. */}
  for(const b of $('flows').children)b.setAttribute('aria-pressed',b.dataset.arg===flow);
  $('flows').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  render();
}
function press(k){
  if(flow==='demo'&&tutor.playing)stop();
  const key=Object.hasOwn(aliases,k)?aliases[k]:k;
  if(tutor)tutor.press(key);else m.press(key);
  if(flow==='research'){
    if(log.length<180)log.push(key);else customMsg='Đã đạt giới hạn 180 phím. Hãy bắt đầu chuỗi mới.';
  }
  const el=keyElements.get(key);
  if(el){el.dataset.hit='';clearTimeout(el.hitTimer);el.hitTimer=setTimeout(()=>delete el.dataset.hit,110)}
  render();return m.save();
}
function input(text,pos=text.length){
  if(locked()||!m.s.power)return;
  m.input(text,pos);
  if(flow==='research'){researchInitial=m.save();log=[];customMsg='Đã dùng biểu thức này làm trạng thái đầu.'}
  if(flow==='practice'){tutor.note='';tutor.practiceDone=false}
}
function locked(){return flow==='learn'||flow==='demo'}
function renderScreen(){
  const s=m.s,model=screen(m),lcd=$('lcd');
  $('status').innerHTML=model.status;
  $('expression').innerHTML=model.expr;
  $('answer').innerHTML=model.result;
  lcd.className='lcd '+(model.type||'');
  lcd.style.filter='contrast('+(0.7+s.settings.contrast*.06)+')';
  const live=$('live');if(live.textContent!==model.label)live.textContent=model.label;
  const cp=lcd.querySelector('.caret');
  if(cp){
    const parent=cp.closest('#expression,#answer'),r=cp.getBoundingClientRect(),box=parent.getBoundingClientRect();
    if(r.right>box.right-5)parent.scrollLeft+=r.right-box.right+12;
    else if(r.left<box.left)parent.scrollLeft-=box.left-r.left+8;
  }
  $('keypad').dataset.mod=s.modifier;
  const focus=highlight||(locked()&&!tutor.repair?tutor.target:null);
  for(const [k,b] of keyElements){b.toggleAttribute('data-on',k===s.modifier);b.toggleAttribute('data-next',k===focus)}
  $('keyState').textContent=!s.power?'Bấm ON để bật':s.notice||(locked()?tutor.repair?'Khôi phục trạng thái trước khi tiếp tục':tutor.coach.done?'Đã hoàn tất':tutor.stop?'Đối chiếu kết quả':('Phím tiếp theo · '+(focus||'')):s.modifier?'Đã chọn '+s.modifier:s.menu?'Chọn bằng số hoặc phím điều hướng':'');
  $('mobileGuide').innerHTML=locked()?(tutor.repair?h(tutor.mistake)+btn('undo','Khôi phục'):tutor.stop?h(tutor.stop.check)+btn('jump','Xem lý do'):tutor.target?h(tutor.coach.next[3])+(flow==='demo'?btn('play',tutor.playing?'Tạm dừng':'Phát'):''):''):'';
  $('jump').textContent=s.form?'Nhập dữ liệu ↓':tutor?'Xem bài học ↓':'Công cụ ↓';
}
const keyElements=new Map();
$('keypad').innerHTML=g.TSADisplay.buildKeys();
for(const b of $('keypad').querySelectorAll('button'))keyElements.set(b.dataset.key,b);
$('keypad').onclick=e=>{const b=e.target.closest('button');if(b)press(b.dataset.key)};
$('lcd').onclick=e=>{
  const item=e.target.closest('[data-menu]');
  if(item&&m.s.menu){press(g.TSAMenu.code(m.s.menu,+item.dataset.menu));return}
  const el=e.target.closest('[data-at]');
  if(!locked()&&el&&el.closest('#expression')&&!m.s.prompt&&!m.s.form){
    const at=+el.getAttribute('data-at');input(m.s.editor.text,at);render();
  }
};
$('jump').onclick=()=>$('desk').scrollIntoView({block:'start'});
$('flows').innerHTML=flows.map(([id,title,ico])=>btn('flow',icon(ico)+'<span>'+title+'</span>','',id)).join('');
function intro(){
  const s=m.s;
  const free=flow==='free',title=free?'Máy tính khoa học':flows.find(f=>f[0]===flow)[1];
  const mode=modes.find(x=>x.id===s.mode),id=mode?.code??'+';
  return '<div class="titleline"><h1>'+title+'</h1>'+(free||flow==='research'?btn('press',icon('settings')+' SETUP','setup','SETUP'):'')+'</div>'+
    (!tutor?'<div class="subline">'+btn('modes',icon('grid')+h(mode?.name||'Bảng tính')+icon('chevron'),'mode-button')+
    '<div class="segment" aria-label="Đơn vị góc">'+['DEG','RAD','GRA'].map(k=>btn('angle',k,'',k,'aria-pressed="'+(k===s.settings.angle)+'"')).join('')+'</div></div>':
    '<label class="lessonSelect">Bài học<select id="lesson">'+opt(Object.fromEntries(library.map(t=>[t.slug,t.title])),lesson.slug)+'</select></label>');
}
function displayStudy(){
  if(!tutor)return '';
  const t=tutor,l=lesson,c=t.coach,stage=t.stop,progress=t.current+'/'+l.steps.length;
  const complete=c.done&&locked()||flow==='practice'&&t.practiceDone;
  let html='<p class="problem">'+h(l.problem)+'</p>';
  if(locked()){
    html+='<div class="progress"><i style="width:'+(100*t.current/l.steps.length)+'%"></i></div><div class="pair"><small>Bước '+progress+'</small><div class="inline">'+
      btn('undo',icon('back')+' Lùi','subtle','','aria-label="Lùi" '+(!t.current&&!t.repair?'disabled':''))+btn('restart',icon('replay')+' Từ đầu','subtle')+'</div></div>';
    if(t.repair)html+='<div class="callout warn">'+h(t.mistake)+'<div>'+btn('undo','Khôi phục bước','action')+'</div></div>';
    else if(stage)html+='<div class="callout"><h3>'+h(stage.concept)+'</h3><p>'+h(stage.reason)+'</p><p>'+h(stage.check)+'</p><details><summary>Nếu màn hình khác</summary>'+h(stage.repair)+'</details>'+btn('confirm','Đã đối chiếu '+icon('check'),'primary')+'</div>';
    else if(!c.done)html+='<div class="callout"><div class="next"><kbd>'+h(t.target)+'</kbd><p>'+h(c.next[3])+'</p></div></div>';
    if(flow==='demo'){
      html+='<div class="inline demoTools">'+btn('play',icon(t.playing?'pause':'demo')+(t.playing?' Tạm dừng':t.current?' Tiếp tục':' Bắt đầu'),'primary','',c.done||t.repair?'disabled':'')+
        btn('step','Từng bước','action','',c.done||t.repair?'disabled':'')+'<select id="speed" aria-label="Tốc độ">'+opt({0.5:'0,5×',1:'1×',1.5:'1,5×',2:'2×',4:'4×'},rate)+'</select></div>';
    }
  }else if(flow==='fast'){
    html+='<p class="mini">Chuỗi phím của bài · '+l.steps.length+' lần bấm</p><div class="keys">'+l.steps.map(([k])=>quick(k)).join('')+'</div><p>'+h(l.limit)+'</p><details><summary>Kiểm tra ngược</summary>'+h(l.finish)+'</details>';
  }else if(flow==='practice'){
    html+='<div class="callout"><p>'+h(t.note||'Hãy tự chọn cách tính và bấm phím bất kỳ. Máy kiểm kết quả sau mỗi phép tính.')+'</p>'+btn('restart',icon('replay')+' Làm lại','subtle')+'</div>';
  }
  if(complete){
    html+='<div class="callout"><h3>'+icon('check')+' Đã đối chiếu</h3><p>'+h(l.finish)+'</p></div>';
    if(l.question){
      html+='<div class="transfer"><h3>Thử vận dụng</h3><p>'+h(l.question.text)+'</p><div class="inline">'+l.question.answers.map(([a],j)=>btn('quiz',h(a),'chip',j,'aria-pressed="'+(quiz===j)+'"')).join('')+'</div>'+(quiz!=null?'<p class="'+(l.question.correct===quiz?'success':'warning')+'">'+h(l.question.answers[quiz][1])+'</p>':'')+'</div>';
      if(l.link==='#sequence')html+='<details><summary>Kiểm tra bằng công thức</summary><input id="seq" type="range" min="1" max="'+(l.slug==='lat-gach'?10:5)+'" value="1"><p id="seqResult"></p></details>';
      else html+='<a class="link" href="'+h(l.link)+'">'+h(l.linkLabel)+'</a>';
    }
  }
  return html;
}
function expressionBox(){
  const s=m.s;
  let title=s.mode==='verify'?'Đẳng thức hoặc bất đẳng thức':s.mode==='base'?'Biểu thức cơ số '+s.base:s.prompt?'Nhập giá trị '+s.prompt.free[s.prompt.index]:'Biểu thức';
  const placeholder=s.mode==='verify'?'3 < π < 4':s.mode==='complex'?'(1+i)/(1-i)':s.mode==='base'?'10 + 11':s.prompt?'Giữ giá trị cũ hoặc nhập số mới':'Nhập công thức hoặc bấm phím trên máy';
  const alternate=s.mode==='verify'?['=','≠','<','>','≤','≥']:s.mode==='complex'?['i','∠','conj','abs','arg']:s.mode==='base'?['and','or','xor','Not','Neg']:null;
  return '<div class="box exprBox"><div class="pair"><label for="source">'+title+'</label>'+btn('keys',icon('key')+' Phím tắt','subtle')+'</div>'+
    '<div class="entry"><input type="text" id="source" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="500" placeholder="'+placeholder+'" aria-label="'+title+'">'+btn('press','<b>=</b>','run','=', 'aria-label="Tính kết quả" title="Tính kết quả · Enter"')+'</div>'+
    (s.mode==='base'?'<div class="inline">'+['DEC','HEX','BIN','OCT'].map((k,j)=>quick(['x²','x^□','log','ln'][j],k)).join('')+'</div><p class="mini">Dùng A–F cho chữ số hệ 16. d, h, b, o là tiền tố cơ số.</p>':'')+
    '<div class="inline shortcuts">'+(alternate?alternate.map(k=>btn('token',h(k),'chip',k)).join(''):
    [quick('CALC'),quick('SOLVE'),quick('∫','∫ dx'),quick('d/dx'),quick('Σ'),quick('S⇔D'),btn('modes','•••','chip','','aria-label="Các chế độ"')].join(''))+'</div></div>';
}

function formBox(){
  const s=m.s,f=s.form,dict=F.choices[s.mode],grid=s.mode==='equation'&&f.op==='linear';
  const hints={matrix:'Dùng dấu phẩy giữa các cột, dấu chấm phẩy giữa các hàng. Tối đa 4 × 4.',vector:'Dùng dấu phẩy giữa 2 hoặc 3 tọa độ.',stats:'Dùng dấu phẩy để ngăn cách các số. Chọn SETUP để bật cột tần số.',dist:'PD cho mật độ hoặc khối xác suất. CD cho xác suất tích lũy.',table:'Đặt bước dương. Tối đa '+(s.settings.two?'30':'45')+' dòng. Ô trống miền xác định được đánh dấu —.',verify:'Dùng OPTN để nhập dấu so sánh.',sheet:'Tiện ích bổ sung · A1 đến E45. Mỗi dòng khai báo một ô. Có thể dùng Sum, Mean, Min, Max với một vùng.'};
  const degree=['equation','inequality'].includes(s.mode);
  const inputs=f.fields.map((v,i)=>{
    const attrs='data-field="'+i+'" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="'+h(v.name)+'" placeholder="'+h(v.example)+'" maxlength="'+(v.kind==='sheet'?8000:500)+'"';
    return '<label>'+(grid?'':h(v.name))+(v.kind==='sheet'?'<textarea '+attrs+' rows="6"></textarea>':'<input type="text" '+attrs+'>')+'</label>';
  }).join('');
  return '<div class="box formBox"><div class="pair"><h2>'+h(modes.find(d=>d.id===s.mode)?.name||'Bảng tính')+'</h2>'+btn('mode','Thoát','subtle','calc')+'</div>'+
    (dict?'<div class="inline"><select id="operation" aria-label="Chọn phép tính">'+opt(dict,f.op)+'</select>'+(degree?'<select id="degree" aria-label="Chọn bậc hoặc số ẩn">'+opt(Object.fromEntries([2,3,4].map(n=>[n,(grid?n+' ẩn':'Bậc '+n)])),f.degree)+'</select>':'')+'</div>':'')+
    (hints[s.mode]?'<p class="mini">'+h(hints[s.mode])+'</p>':'')+
    (grid?'<div class="coefficient" style="--n:'+(f.degree+1)+'">'+[...'xyzt'.slice(0,f.degree),'='].map(k=>'<b>'+k+'</b>').join('')+inputs+'</div>':'<div class="fields '+s.mode+'">'+inputs+'</div>')+
    (['matrix','vector'].includes(s.mode)?'<div id="slots"></div>':'')+
    '<div class="inline">'+btn('calculate','Tính kết quả '+icon('arrow'),'primary')+btn('example','Điền ví dụ','action')+btn('clearForm','Xóa dữ liệu','subtle')+'</div><div id="formResult"></div></div>';
}
const examples={
  matrix:{A:'2, 1; 1, 3',B:'1, 0; 0, 2',n:'2'},vector:{A:'1, 2, 3',B:'2, 1, 0',n:'3'},
  stats:{x:'1, 2, 3, 4',y:'3, 5, 7, 9',freq:'1, 2, 1, 1'},dist:{x:'2',lo:'-1',hi:'1',mu:'0',sigma:'1',lambda:'2',n:'5',p:'0.5'},
  table:{f:'x^2-2',g:'2x+1',start:'-2',end:'2',step:'0.5'},ratio:{A:'3',B:'4',C:'6',D:'8'},sheet:{sheet:'A1=2\nA2=3\nB1=Sum(A1:A2)\nB2=B1^2'}
};
function fillExample(){
  const f=m.s.form;
  for(const v of f.fields){
    if(/^k\d\d$/.test(v.id)){
      const [,i,j]=v.id;f.values[v.id]=String(+j===f.degree?+i+1:i===j?2:1);
    }else if(/^c\d$/.test(v.id))f.values[v.id]=String(v.id==='c0'?1:+v.id[1]===f.degree?-1:0);
    else f.values[v.id]=examples[f.mode]?.[v.id]??'';
  }
  m.field(0);
}
function renderFormResult(){
  const s=m.s,f=s.form,r=s.result;
  if($('slots')){
    $('slots').innerHTML='<div class="inline"><small>Lưu A</small>'+['A','B','C','D'].map(k=>btn('stash',k,'chip',k)).join('')+'</div>'+
      (Object.keys(f.slots).length?'<div class="inline"><small>Gọi vào ô đang chọn</small>'+Object.keys(f.slots).map(k=>btn('fetch',h((s.mode==='matrix'?'Mat':'Vct')+k),'chip',k)).join('')+'</div>':'');
  }
  if(!r||!s.finished){$('formResult').innerHTML='';return}
  const html=s.mode==='table'?'<div class="scroll"><table><thead><tr>'+r.columns.map(k=>'<th>'+h(k)+'</th>').join('')+'</tr></thead><tbody>'+r.value.map((row,i)=>'<tr><td><input data-row="'+i+'" aria-label="x dòng '+(i+1)+'" value="'+h(row[0])+'"></td>'+row.slice(1).map(x=>'<td>'+h(g.TSAModes.fmt(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':
    '<pre class="output">'+h(r.text)+'</pre>';
  $('formResult').innerHTML=html;
}
const modeGrid=()=>'<div class="modegrid">'+modes.map(({id,name,icon:symbol,code})=>btn('mode','<em>'+h(symbol)+'</em><span>'+h(name)+'</span><small>'+code+'</small>','',id,'aria-pressed="'+(id===m.s.mode)+'"')).join('')+'</div>'+btn('mode','Bảng tính · bổ sung '+icon('arrow'),'subtle','sheet');
function setTab(k){
  tab=k;renderDrawer();
}
const sampleList=[
  ['Phân số và căn','frac(2,sqrt(3))','2 ÷ √3'],['Tổng hữu hạn','sum(x^2,1,10)','Σ x²'],['Đạo hàm tại x = 2','diff(x^3-2x,2)','d/dx']
];
function sampleRows(){
  return '<small class="minititle">Thử nhập nhanh</small><div class="samples">'+sampleList.map(([title,expr,formula],i)=>btn('sample','<span class="math-tile">'+h(formula)+'</span><span>'+h(title)+'</span>'+icon('chevron'),'rowbtn',i)).join('')+'</div>';
}
let previousDrawer='';
function renderDrawer(){
  const s=m.s;
  const sig=JSON.stringify([flow,tab,s.mode,!!s.form,s.history.length,s.history.at(-1),tab==='mem'?s.memory:null]);
  if(sig===previousDrawer)return;
  previousDrawer=sig;
  if(locked()||s.form){$('drawer').innerHTML='';return}
  const tabs=[['hist','Lịch sử','hist'],['mem','Bộ nhớ','memory'],['modes','Chế độ','grid']];
  let body='';
  if(tab==='hist'){
    if(s.history.length){
      body='<div class="history">'+s.history.map((item,i)=>btn('history','<span>'+natural(item.expr)+'</span><strong>'+answer(item.answer)+'</strong>','rowbtn',i)).reverse().join('')+'</div>'+btn('clearHistory','Xóa lịch sử máy','subtle');
    }else body=(flow==='free'&&s.mode==='calc'?sampleRows():'<p class="mini">Chưa có phép tính nào trong chế độ hiện tại.</p>');
  }else if(tab==='mem'){
    body='<div class="memory">'+['Ans','PreAns',...variables].map(k=>btn('variable','<small>'+k+'</small><span>'+h(mem.exact(s.memory[k]))+'</span>','',k,k==='PreAns'&&s.mode!=='calc'?'disabled':'')).join('')+'</div><p class="mini">Chạm vào biến để nhập. STO rồi chọn biến để lưu kết quả.</p>';
  }else body=modeGrid();
  $('drawer').innerHTML='<div class="box tabs"><div class="tablist">'+tabs.map(([id,label,ic])=>btn('tab',icon(ic)+label,'',id,'aria-pressed="'+(tab===id)+'"')).join('')+'</div><div class="tabcontent">'+body+'</div></div>'+
    (flow==='free'?'<div class="tip">'+icon('learn')+'<span>Muốn luyện bấm máy? '+btn('flow','Học từng phím '+icon('arrow'),'link','learn')+'</span></div>':'');
}
function renderResearch(){
  const previous=$('ref')?.value??'';
  return '<div class="box research"><div class="pair"><h2>Đối chiếu chuỗi phím</h2>'+btn('recordStart',icon('replay')+' Chuỗi mới','subtle')+'</div>'+
    '<div class="trace">'+(log.length?log.map(k=>'<kbd>'+h(k)+'</kbd>').join(''):'Bấm các phím muốn kiểm tra. Mọi dữ liệu ở trên máy này.')+'</div>'+
    '<div class="inline"><input id="ref" aria-label="Giá trị đối chứng" placeholder="Giá trị đối chứng" value="'+h(previous)+'">'+btn('check','Kiểm tra','action')+btn('keep',icon('save')+' Lưu','action')+'</div>'+
    '<div class="mini" id="researchMsg">'+h(customMsg)+'</div><div class="inline">'+btn('restore','Mở chuỗi đã lưu','subtle')+(data.length?btn('library',icon('search')+' Tra '+data.length+' hồ sơ','subtle'):'')+'</div></div>';
}
function render(){
  const s=m.s;
  renderScreen();
  const v=[flow,lesson.slug,s.mode,s.settings.angle,s.form?.op,s.form?.degree,s.settings.two,s.settings.freq,s.base,s.prompt?.index??''].join('|');
  if(lastView!==v){
    $('intro').innerHTML=intro();lastView=v;
  }
  $('coach').innerHTML=flow==='research'?renderResearch():displayStudy();
  if($('seq'))updateSequence();
  if(lastPanel!==v){
    $('workspace').innerHTML=locked()?'':s.form?formBox():expressionBox();lastPanel=v;
  }
  if($('source')){
    const el=$('source');
    if(el.value!==s.editor.text)el.value=s.editor.text;
    if(document.activeElement===el&&el.selectionStart===el.selectionEnd&&el.selectionStart!==s.editor.pos)el.setSelectionRange(s.editor.pos,s.editor.pos);
  }
  if(s.form&&!locked()){
    const f=s.form;
    for(const field of document.querySelectorAll('[data-field]')){
      const index=+field.dataset.field,k=f.fields[index].id;
      if(field.value!==f.values[k])field.value=f.values[k];
      field.classList.toggle('selectedField',index===f.index&&!s.finished);
    }
    renderFormResult();
  }
  renderDrawer();
  $('notice').textContent=s.error||(!s.power?'Máy đang tắt. Nhấn ON để bật lại.':'');
  $('notice').hidden=!$('notice').textContent;
  document.body.dataset.flow=flow;
}
function updateSequence(){
  const p=g.TSAV3.sequencePoint(lesson.slug,+$('seq').value);$('seqResult').textContent=p.left+' · '+p.right;
}

function research(action){
  if(action==='recordStart'){researchInitial=m.save();log=[];customMsg='Bắt đầu ghi chuỗi từ trạng thái đang có.';return}
  if(action==='restore'){
    const snap=read(storeKey+'research',null);
    if(!snap){customMsg='Chưa có chuỗi đã lưu.';return}
    const test=new Machine(snap.initial);test.run(snap.keys);
    if(g.TSATutorial.fingerprint(test.s)!==snap.proof){customMsg='Chuỗi không còn cho trạng thái cũ.';return}
    researchInitial=snap.initial;log=snap.keys.slice();m.load(test.save());
    customMsg='Đã phát lại chuỗi khớp giá trị đối chứng '+snap.reference+'.';return;
  }
  const ref=$('ref').value.trim();
  if(!ref||!m.s.finished||m.s.error||typeof m.s.result.value!=='number'||m.s.result.im){customMsg='Cần kết quả thực và giá trị đối chứng độc lập.';return}
  const n=g.TSAMath.evaluate(ref,m.options()).value,ok=close(m.s.result.value,n);
  customMsg=ok?'Khớp trong dung sai 10⁻¹⁰.':'Khác đối chứng. Δ = '+g.TSAModes.fmt(m.s.result.value-n);
  if(action==='keep'){
    if(!log.length){customMsg='Cần bấm chuỗi trước khi lưu.';return}
    const test=new Machine(researchInitial);test.run(log);
    const proof=g.TSATutorial.fingerprint(m.s);
    if(g.TSATutorial.fingerprint(test.s)!==proof){customMsg='Phát lại không khớp. Hãy bắt đầu chuỗi mới và chỉ dùng bàn phím máy.';return}
    const item={keys:log,initial:researchInitial,proof,reference:ref,match:ok,value:m.s.result.value};
    customMsg+=save(storeKey+'research',item)?' Đã lưu chuỗi gần nhất trên máy.':' Trình duyệt chặn lưu.';
  }
}
function act(a,arg){
  const s=m.s;
  switch(a){
    case 'press':press(arg);return;
    case 'jump':$('jump').click();return;
    case 'flow':flowTo(arg);return;
    case 'mode':m.mode(arg);tab='hist';if(tutor?.flow==='practice')tutor.note='';break;
    case 'angle':s.settings.angle=arg;s.menu=null;break;
    case 'undo':stop();tutor.undo();quiz=null;break;
    case 'restart':stop();tutor.restart();quiz=null;break;
    case 'confirm':tutor.coach.confirm();if(innerWidth<=800&&!tutor.coach.done)$('machine').scrollIntoView({block:'start'});break;
    case 'quiz':quiz=+arg;break;
    case 'play':if(tutor.playing)stop();else{tutor.playing=true;next();return}break;
    case 'step':stop();if(tutor.target)tutor.press(tutor.target);break;
    case 'tab':return setTab(arg);
    case 'modes':if(s.form)showDialog('Chọn chế độ',modeGrid());else setTab('modes');return;
    case 'history':m.recall(+arg);break;
    case 'clearHistory':s.history=[];s.hist=-1;break;
    case 'variable':if(s.modifier==='STO')m.press(arg);else m.insert(arg);break;
    case 'token':m.insert(arg);break;
    case 'sample':input(sampleList[+arg][1]);break;
    case 'example':fillExample();break;
    case 'calculate':m.formRun();break;
    case 'clearForm':m.configure(s.form.op,s.form.degree);break;
    case 'stash':{
      const f=s.form,raw=f.values.A;
      if(!raw.trim())throw Error('Nhập A trước khi lưu');
      const parse=v=>m.calculateScalar(v).value;
      const val=s.mode==='matrix'?raw.split(/[;\n]/).map(row=>F.separate(row.trim()).map(parse)):F.separate(raw).map(parse);
      g.TSAModes.run(s.mode,{op:'scale',n:1,A:val});f.slots[arg]=val;s.notice='Đã lưu '+arg;break;
    }
    case 'fetch':{
      const f=s.form,k=f.fields[f.index].id;
      if(!['A','B'].includes(k))throw Error('Chọn ô A hoặc B');
      f.values[k]=f.slots[arg].map(r=>Array.isArray(r)?r.join(', '):r).join(s.mode==='matrix'?'; ':', ');
      m.field(f.index,true);break;
    }
    case 'keys':
      showDialog('Phím tắt','<p><kbd>Enter</kbd> tính kết quả · <kbd>Esc</kbd> thoát hoặc AC · <kbd>F2</kbd> MENU · <kbd>F3</kbd> SHIFT · <kbd>F4</kbd> ALPHA.</p><p>Dùng mũi tên để di chuyển. Gõ phím số trực tiếp, dấu * và / tương ứng với × và ÷. Trong ô văn bản, dùng <code>^</code> cho số mũ.</p><p>Có thể gõ <code>sqrt(3)</code>, <code>frac(1,2)</code>, <code>log(2,8)</code>, <code>root(3,27)</code>, <code>nCr(7,3)</code>, <code>sum(x^2,1,5)</code>, <code>diff(x^3,2)</code> hoặc <code>integral(x,0,3)</code>.</p>');return;
    case 'library':showDialog('Hồ sơ Casio tại máy','<input id="lookup" type="search" aria-label="Lọc hồ sơ" placeholder="Tìm mã, kỹ thuật hoặc chủ đề…" autocomplete="off"><div id="records">'+facts(data)+'</div>');return;
    case 'recordStart':case 'check':case 'keep':case 'restore':research(a);break;
  }
  render();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');if(!b||b.disabled)return;
  if($('dialog').open&&b.closest('dialog'))$('dialog').close();
  try{act(b.dataset.act,b.dataset.arg)}catch(err){m.s.error=err.message;render()}
});
document.addEventListener('focusin',e=>{
  const el=e.target;if(!el.matches('[data-field]'))return;
  m.field(+el.dataset.field,true);
  for(const q of document.querySelectorAll('[data-field]'))q.classList.toggle('selectedField',q===el);
  renderScreen();
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='lookup'){
    const q=fold(el.value);$('records').innerHTML=facts(data.filter(it=>fold(it.id+' '+it.title).includes(q)));return;
  }
  if(el.id==='seq'){updateSequence();return}
  if(el.id==='source'||el.matches('[data-field]')){
    if(el.matches('textarea')){m.s.form.values.sheet=el.value;m.s.editor=new g.TSAEditor.Editor(el.value.split('\n').at(-1));m.clearResult()}
    else input(el.value,el.selectionStart);
    renderScreen();
    if($('formResult'))$('formResult').innerHTML='';
    $('notice').hidden=true;
  }
});
document.addEventListener('selectionchange',()=>{
  const field=document.activeElement;
  if(field?.matches('#source,input[data-field]')&&field.value===m.s.editor.text&&field.selectionStart!==m.s.editor.pos){
    m.s.editor.pos=field.selectionStart;renderScreen();
  }
});
document.addEventListener('change',e=>{
  const el=e.target,v=el.value,s=m.s;
  try{
    if(el.id==='lesson'){flowTo(flow,library.find(t=>t.slug===v));return}
    if(el.id==='speed'){rate=+v;return}
    if(el.id==='operation')m.configure(v,s.form.degree,true);
    else if(el.id==='degree')m.configure(s.form.op,+v,false);
    else if(el.matches('[data-row]')){
      const i=+el.dataset.row,x=m.calculateScalar(v).value,{f,g:second}=s.form.values;
      const row=g.TSAModes.run('table',{f,g:second,start:x,end:x,step:1,options:m.options()}).value[0];
      s.result.value[i]=row;s.result.text=g.TSAModes.show(s.result.value);s.form.display=i;
    }else return;
    render();
  }catch(err){s.error=err.message;render()}
});
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey||$('dialog').open)return;
  const el=e.target,key=e.key;
  if(el.matches('select,textarea,[data-row],#ref,input[type=range]'))return;
  if(el.matches('input')){
    if(key==='Enter'){
      e.preventDefault();
      if(el.matches('[data-field]')){
        const f=m.s.form;if(f.index<f.fields.length-1){document.querySelector('[data-field="'+(f.index+1)+'"]').focus();return}
        m.formRun();render();return;
      }
      el.blur();press('=');return;
    }
    if(key==='Escape'){e.preventDefault();el.blur();press('AC')}
    return;
  }
  if(el.matches('button')&&(key===' '||key==='Enter'&&el.matches(':focus-visible')&&!el.matches('[data-key]')))return;
  let action=key==='F3'?'SHIFT':key==='F4'?'ALPHA':Object.hasOwn(aliases,key)?aliases[key]:key;
  if(!m.s.menu&&!locked()&&/^[A-Za-z]$/.test(key)&&!['x','y','z','i','e','A','B','C','D','E','F','M'].includes(key)&&$('source')){
    e.preventDefault();const s=m.s,src=s.finished?'':s.editor.text;input(src+key);render();$('source').focus();return;
  }
  if(Object.hasOwn(kById,action)||/^[A-FMxyzπei!,%:<>]$/.test(action)){
    e.preventDefault();press(action);
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer!=null){stop();render()}});
let linked;
function openSkill(){
  const hash=location.hash;
  if(!hash.startsWith('#tsa1='))return;
  try{
    if(hash.length>12000)throw Error();
    const bytes=Uint8Array.from(atob(hash.slice(6).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    const spec=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    linked=g.TSATutorial.importSkill(spec);
    flowTo('learn',linked);
  }catch{
    flowTo('free',library[0]);
    showDialog('Không mở được bài','<p>Liên kết bị lỗi, mã bài đã có hoặc kết quả kiểm tra không khớp. Hãy xin lại liên kết từ Codex.</p>');
  }
}
const query=new URLSearchParams(location.search),lessonFromURL=library.find(t=>t.slug===query.get('bai'));
if(location.hash.startsWith('#tsa1='))openSkill();
else flowTo(lessonFromURL?'learn':'free',lessonFromURL||library[0]);
addEventListener('hashchange',openSkill);
const api={
  version:'1.0-preview',getState:()=>m.save(),saveState:()=>m.save(),display:()=>m.display(),press,
  sendKeys:keys=>{if(!Array.isArray(keys)||keys.length>500)throw Error('Chuỗi tối đa 500 phím');for(const k of keys){press(k);if(m.s.error||tutor?.repair||tutor?.stop)break}return m.save()},
  highlight:key=>{if(key&&!keyElements.has(key))throw Error('Phím không có trên máy');highlight=key;renderScreen()},
  reset:()=>{stop();if(tutor)tutor.restart();else m.reset();highlight='';render();return m.save()},
  restoreState:data=>{stop();if(locked())throw Error('Thoát hướng dẫn trước khi nạp trạng thái khác');m.load(data);lastPanel='';render();return m.save()},
  checkExpression:expr=>g.TSAState.eq(m.s.editor.expression())===g.TSAState.eq(expr),
  checkResult:(value,im=0)=>!!(m.s.finished&&!m.s.error&&close(m.s.result?.value,value)&&close(m.s.result?.im||0,im)),
  evaluate:(expr,options={})=>g.TSAMath.evaluate(expr,{...m.options(),...options}),
  setExpression:expr=>{if(locked())throw Error('Đang học từng bước');input(expr);render();return m.save()},
  runMode:(mode,params)=>g.TSAModes.run(mode,params),
  createLesson:spec=>{const lesson=g.TSATutorial.createLesson(spec);lastView='';render();return lesson.slug},
  start:(id,slug=lesson.slug)=>{const t=library.find(z=>z.slug===slug);if(!t||!flows.some(f=>f[0]===id))throw Error('Kiểm tra chế độ hoặc bài');flowTo(id,t)},
  lessonState:()=>tutor?{id:lesson.id,step:tutor.current,total:lesson.steps.length,waiting:!!tutor.stop,repair:tutor.repair,done:tutor.coach.done||tutor.practiceDone}:null,
  lookup:q=>clone(data.filter(it=>fold(it.id+' '+it.title).includes(fold(String(q))))),
  snapshot:()=>({state:m.save(),flow,slug:lesson.slug,tutor:tutor?{cursor:tutor.current,waiting:tutor.coach.waiting,repair:tutor.repair,mistake:tutor.mistake}:null}),
  restore:snap=>{api.start(snap.flow,snap.slug);m.load(snap.state);if(tutor&&snap.tutor){
    tutor.coach.cursor=snap.tutor.cursor;tutor.coach.waiting=snap.tutor.waiting;tutor.repair=snap.tutor.repair;tutor.mistake=snap.tutor.mistake;
    if(locked()&&!tutor.repair&&g.TSATutorial.fingerprint(m.s)!==g.TSATutorial.fingerprint(tutor.frames[tutor.current])){tutor.restart();render();throw Error('Sai mốc bài học')}
  }render()}
};
g.TSACasio=Object.freeze(api);
})(globalThis);
