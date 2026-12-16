(function(g){
'use strict';
const {Machine,eq,clone}=g.TSAState,{raw}=g.TSAMemory;
const {Coach,lessons,sequencePoint}=g.TSAV3;
const ids=['CASIO-NEW-003','CASIO-BASE-001','CASIO-NEW-004','CASIO-NEW-005'];
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
const canonical=s=>eq(s).replace(/\^[(](\d+)[)]/g,'^$1').replaceAll('²','^2').replaceAll('⁵','^5').replaceAll('^()','^□');
function matchExpected(s,row){
  const [,expr,answer,,confirmed]=row;
  if(s.error||s.menu||!s.power)return false;
  if(canonical(s.prompt?s.prompt.expr:s.editor.text)!==canonical(expr))return false;
  if(s.prompt){
    const p=s.prompt,k=p.free[p.index];
    if(!!confirmed!==p.confirmed)return false;
    const val=s.editor.text||String(raw(s.memory[k]));
    return eq(answer)===eq(k+'='+val);
  }
  if(!answer)return !s.finished;
  if(!s.finished)return false;
  const ref=g.TSAMath.evaluate(answer,{complex:s.mode==='complex'});
  return close(s.result.value,ref.value)&&close(s.result.im||0,ref.im||0);
}
const fingerprint=s=>JSON.stringify([s.mode,s.power,s.error,s.modifier,s.editor.text,s.editor.pos,s.prompt,s.finished,s.menu,s.form,s.special,s.approx,s.settings,s.memory,s.result]);
function preflight(lesson){
  const m=new Machine(lesson.initial);
  const frames=[m.save()];
  for(const [i,row] of lesson.steps.entries()){
    const state=m.press(row[0]);
    if(lesson.frames?fingerprint(state)!==lesson.frames[i]:!matchExpected(state,row))throw Error(lesson.id+' · Kiểm tra lại phím '+(i+1)+' '+state.error);
    frames.push(state);
  }
  return frames;
}
const library=lessons.map((t,i)=>{
  const m=new Machine();if(t.slug==='calc')m.s.memory.x=2;
  return {...t,record:ids[i],initial:m.save()};
});
function createLesson({id,title,problem,sequence,expected,initial,limit='',finish='',record='',why=[],stops=[]}){
  if(typeof id!=='string'||!/^[\w-]{1,48}$/.test(id)||!title||!problem||!Array.isArray(sequence)||!sequence.length||sequence.length>180)throw Error('Thiếu mã, tên, đề hoặc chuỗi phím');
  if(library.some(t=>t.id===id||t.slug===id))throw Error('Mã bài đã có');
  const m=new Machine(initial),start=m.save(),frames=[],steps=[];
  for(const [i,k] of sequence.entries()){
    if(!Object.hasOwn(g.TSAKeys.kById,k))throw Error('Phím không có trên máy · '+k);
    const s=m.press(k);
    if(s.error)throw Error('Phím '+(i+1)+' · '+s.error);
    frames.push(fingerprint(s));steps.push([k,s.editor.text,s.finished?m.display():'',why[i]||'Quan sát thay đổi sau khi nhấn '+k]);
  }
  if(!m.s.finished||!Number.isFinite(expected)||!close(m.s.result.value,expected)||m.s.result.im)throw Error('Kết quả cuối chưa khớp giá trị đối chứng thực');
  const lesson={id,slug:id,title,short:title,problem,steps,frames,initial:start,expected,stops,record,limit,finish:finish||'Chuỗi phím khớp giá trị đối chứng đã nhập.'};
  preflight(lesson);library.push(lesson);return lesson;
}
class Tutor {
  constructor(machine,lesson=library[0],flow='learn'){
    this.machine=machine;this.lesson=lesson;this.flow=flow;this.frames=preflight(lesson);
    this.coach=new Coach(lesson);this.coach.mode=flow==='demo'?'demoMode':'learn';
    this.restart();
  }
  restart(){
    this.coach.reset();this.machine.load(this.frames[0]);this.mistake='';this.repair=false;this.playing=false;this.note='';this.practiceDone=false;
  }
  get current(){return this.coach.cursor}
  get target(){return this.coach.ready?this.coach.next?.[0]:null}
  get stop(){return this.coach.waiting?this.lesson.stops.find(t=>t.at===this.current):null}
  undo(){
    this.playing=false;
    if(!this.repair)this.coach.back();
    this.machine.load(this.frames[this.current]);this.mistake='';this.repair=false;
  }
  practice(){
    const s=this.machine.s;
    this.practiceDone=false;
    if(!s.finished||s.error||!s.result)return;
    const name=this.lesson.slug;
    if(!Number.isFinite(s.result.value)||s.result.im||!s.history.length){this.note='Hãy trả về một kết quả thực trong Tính thường.';return}
    const target=name==='ans'?(2*10*5/(10+5))**2:name==='calc'?2**2+2:name==='truy-hoi'||name==='lat-gach'?sequencePoint(name,name==='truy-hoi'?5:10).direct:this.lesson.expected;
    const match=close(s.result.value,target);
    const worked=s.history.some(h=>/[A-Za-zπ+×*/÷^()−]/.test(h.expr));
    if(name==='calc'){
      const previous=s.history.slice(0,-1).find(h=>close(h.result.value,3**2+2));
      if(!previous){this.note=close(s.result.value,3**2+2)?'Đã có f(3). Tiếp tục tính f(2).':'Hãy kiểm tra f(3) trước.';return}
      const same=canonical(previous.expr)===canonical(s.lastInput)&&previous.expr.includes('x');
      if(match&&!same){this.note='Hai giá trị đều đúng. Thử giữ một biểu thức có x rồi thay số bằng CALC.';return}
    }
    if(match&&!worked){this.note='Giá trị khớp. Hãy thử nhập phép tính để kiểm tra cách tìm.';return}
    this.practiceDone=match;
    this.note=match?'Kết quả khớp phép kiểm độc lập. Hãy giải thích cách làm của bạn.':'Chưa khớp. '+this.lesson.limit;
  }
  press(k){
    const m=this.machine,c=this.coach;
    if(this.flow==='practice'){m.press(k);this.note='';this.practice();return}
    if(this.flow==='fast'){m.press(k);return}
    if(c.done||c.waiting)return;
    if(this.repair){
      m.press(k);
      if(fingerprint(m.s)===fingerprint(this.frames[this.current])){this.repair=false;this.mistake=''}
      else this.mistake='Chưa về đúng trạng thái. Chọn “Khôi phục bước” để lấy lại biểu thức và bộ nhớ.';
      return;
    }
    const expected=this.target,actual=m.press(k);
    if(k!==expected||fingerprint(actual)!==fingerprint(this.frames[this.current+1])){
      this.repair=true;this.playing=false;
      this.mistake='Bạn bấm '+k+'. Bước này cần '+expected+'. '+(actual.modifier?'Bấm lại '+actual.modifier+' để tắt nhãn phụ.':actual.finished||actual.error||actual.menu?'Khôi phục bước để lấy lại cả bộ nhớ.':'Thử DEL hoặc khôi phục bước.');
      return;
    }
    c.press(k);this.mistake='';
    if(c.done)this.playing=false;
  }
}
// Accept only lesson data. Replay from the standard reset state.
function importSkill(spec){
  const {id,title,problem,sequence,expected,why,limit='',finish=''}=spec;
  if(!/^tsa-[a-z0-9-]{1,38}$/.test(id)||typeof id!=='string'||!Array.isArray(sequence)||
    !Array.isArray(why)||why.length!==sequence.length||sequence.some(k=>typeof k!=='string')||
    [title,problem,limit,finish,...why].some(v=>typeof v!=='string'||v.length>500||/[<>\x00-\x08]/.test(v))||
    why.some(v=>!v.trim())||!Number.isFinite(expected))throw Error('Dữ liệu bài không hợp lệ');
  return createLesson({id,title,problem,sequence,expected,why,limit,finish});
}
g.TSATutorial={library,Tutor,createLesson,importSkill,preflight,matchExpected,close,fingerprint};
importSkill({id:'tsa-chon-nhom',title:'Tổ hợp · Chọn nhóm',problem:'Có bao nhiêu cách chọn 3 bạn từ 12 bạn để lập nhóm không phân vai?',sequence:['1','2','SHIFT','÷','3','='],expected:220,why:['Nhập hàng chục của tổng số bạn.','Hoàn tất số 12.','Bật chức năng màu vàng.','Chọn nCr vì đổi thứ tự không tạo nhóm mới.','Mỗi nhóm gồm 3 bạn.','Tính số nhóm khác nhau.'],limit:'Nếu phân biệt vai trò, cần xét thứ tự.',finish:'Mỗi nhóm bị đếm 3! lần khi xếp theo thứ tự. Lấy 12 × 11 × 10 chia cho 6 được 220.'});
Object.assign(library.find(t=>t.slug==='tsa-chon-nhom'),{
  question:{text:'Nếu ba bạn lần lượt giữ ba vai trò khác nhau, dùng phím nào?',answers:[['nCr','Đổi vai trò tạo ra một cách phân công mới.'],['nPr','Đúng. Ba vị trí phân biệt cho 12 × 11 × 10 cách.']],correct:1},
  link:'casio.html?bai=tsa-chon-nhom',linkLabel:'Luyện lại cách chọn nhóm'
});
})(globalThis);
