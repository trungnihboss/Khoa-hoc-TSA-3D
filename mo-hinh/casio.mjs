import {mountHeader,bookmark,icon} from "./lab.mjs";
import {ask,record} from "./practice.mjs";
import {lessons} from "./casio-data.mjs";

const modes=["learn","try","demoMode"];

// One move = one physical key. A screen check consumes no key and cannot
// advance to the next group until the learner acknowledges the comparison.
export class Coach {
  constructor(lesson) {
    this.lesson=lesson;
    this.mode="learn";
    this.reset();
  }
  reset(){
    this.cursor=0;
    this.paused=false;
    this.waiting=false;
  }
  get next(){return this.lesson.steps[this.cursor]}
  get last(){return this.lesson.steps[this.cursor-1]}
  get done(){return !this.next && !this.waiting}
  get ready(){return !this.paused && !this.waiting && !!this.next}
  get stage(){return this.lesson.stops.find(s=>s.at>this.cursor || (this.waiting && s.at===this.cursor))}
  changeMode(id){
    if(!modes.includes(id) || this.mode===id)return;
    if(id==="try" || this.done || this.waiting)this.reset();
    this.mode=id;
    this.paused=false;
    this.waiting=id==="learn" && this.lesson.stops.some(s=>s.at===this.cursor);
  }
  press(key){
    if(!this.ready || key!==this.next[0])return false;
    this.cursor++;
    this.waiting=this.mode==="learn" && this.lesson.stops.some(s=>s.at===this.cursor);
    return true;
  }
  confirm(){
    if(this.paused || !this.waiting)return false;
    this.waiting=false;
    return true;
  }
  back(){
    if(!this.cursor || this.paused)return false;
    this.cursor--;
    this.waiting=false;
    return true;
  }
  pause(){
    if(this.mode!=="demoMode" && !this.done)this.paused=!this.paused;
  }
}

const sub=n=>String(n).replace(/\d/g,d=>"₀₁₂₃₄₅₆₇₈₉"[d]);
const sup=n=>String(n).replace(/\d/g,d=>"⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);

// Compute each side independently. The walkthrough is a fixed script,
// never a source for the values displayed by the two-method comparison.
export function sequencePoint(slug,n){
  const tile=slug==="lat-gach";
  if((!tile && slug!=="truy-hoi") || !Number.isInteger(n) || n<1 || n>(tile?10:5))throw RangeError("Chỉ số ngoài bài");
  if(tile){
    let previous=1, direct=1, expression="1";
    for(let i=2;i<=n;i++){
      expression=direct+" + 2 × "+previous;
      [previous,direct]=[direct,direct+2*previous];
    }
    const rule=(2**(n+1)+(-1)**n)/3;
    return {direct,rule,left:"S"+sub(n)+" = "+expression+(n>1?" = "+direct:""),
      right:"(2"+sup(n+1)+(n%2?" − 1":" + 1")+") ÷ 3 = "+rule};
  }
  let direct=3, expression="3";
  for(let i=2;i<=n;i++){
    expression="3 × "+direct+" + 2 × 3"+sup(i);
    direct=3*direct+2*3**i;
  }
  const v=1+2*(n-1),rule=v*3**n;
  return {direct,rule,left:"u"+sub(n)+" = "+expression+(n>1?" = "+direct:""),
    right:"v"+sub(n)+" = "+v+" → "+v+" × 3"+sup(n)+" = "+rule};
}

function mount(){
  const $=id=>document.getElementById(id);
  const fold=s=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d");
  let coach,timer=null;
  mountHeader("casio");
  $("glass").innerHTML=icon("search");

  function select(lesson){
    stop();
    coach=new Coach(lesson);
    const q="?bai="+lesson.slug;
    if(location.protocol!=="file:")history.replaceState(null,"",location.pathname+q);
    $("field").textContent=lesson.field;
    $("heading").textContent=lesson.title;
    $("problem").textContent=lesson.problem;
    $("limit").textContent=lesson.limit;
    $("connect").href=lesson.link;
    $("connect").textContent=lesson.linkLabel;
    document.title=lesson.title+" · Casio Lab";
    bookmark($("keep"),lesson.id,lesson.title);
    for(const button of $("tracks").children)button.setAttribute("aria-pressed",button.dataset.slug===lesson.slug);
    buildBoard(lesson.slug);
    render();
  }
  function buildBoard(slug){
    const tile=slug==="lat-gach",recur=slug==="truy-hoi";
    const row=tile?"ALPHA x x² Ans":recur?"CALC x x^□ Ans":"CALC x x² Ans";
    $("board").replaceChildren();
    for(const key of (row+" 7 8 9 "+(tile||recur?"×":"÷")+" 4 5 6 + 1 2 3 0 =").split(" ")){
      const button=document.createElement("button");
      button.textContent=key;
      if(tile && key==="Ans"){
        button.className="pre";
        button.setAttribute("aria-label","Ans");
        button.title="ALPHA rồi Ans để nhập PreAns";
      }
      if(key==="x^□")button.title="Phím lũy thừa";
      button.onclick=()=>press(key);
      $("board").append(button);
    }
  }
  function filter(){
    stop();
    const terms=fold($("find").value).trim().split(/\s+/);
    const matches=lessons.filter(l=>terms.every(t=>fold([l.key,l.short,l.title,l.field,l.method].join(" ")).includes(t)));
    $("nothing").hidden=!!matches.length;
    $("exercise").hidden=!matches.length;
    $("tracks").replaceChildren();
    for(const item of matches){
      const button=document.createElement("button");
      button.dataset.slug=item.slug;
      const key=document.createElement("b");
      key.textContent=item.key;
      const title=document.createElement("span");
      title.textContent=item.short;
      button.append(key,title);
      button.title=item.title;
      button.setAttribute("aria-pressed",item===coach.lesson);
      button.onclick=()=>{if(item!==coach.lesson)select(item)};
      $("tracks").append(button);
    }
    if(matches.length&&!matches.includes(coach.lesson))select(matches[0]);
  }
  function stop(){
    clearInterval(timer);
    timer=null;
    $("playLab").textContent="Phát";
  }
  function play(){
    if(coach.mode!=="demoMode" || !coach.ready || timer!==null)return;
    timer=setInterval(()=>{
      if(!coach.ready || coach.mode!=="demoMode")return stop();
      coach.press(coach.next[0]);
      if(coach.done)stop();
      render();
    },Number($("tempo").value));
    $("playLab").textContent="Dừng";
  }
  function press(key) {
    stop();
    if(!coach.ready)return;
    if(!coach.press(key)){
      $("tip").textContent=coach.mode==="try"
        ?"Phím này chưa khớp. Bước hiện tại vẫn được giữ."
        :key==="="?"Chưa đến lúc tính. Kiểm tra xem biểu thức còn thiếu gì."
        :key==="x" && coach.next[0]==="×"?"x là biến, còn × là phép nhân."
        :"Phím chưa khớp. Nhìn lại phím được tô sáng.";
      return;
    }
    if(coach.mode!=="demoMode")record(coach.lesson.id,80*coach.cursor/coach.lesson.steps.length);
    render();
    if(coach.waiting)focusPrompt("confirm");
    else if(coach.done)focusPrompt("practiceJump");
  }
  function focusPrompt(id){
    const block=$("instruction");
    if(block.getBoundingClientRect().top<0)block.scrollIntoView({block:"start"});
    $(id).focus({preventScroll:true});
  }
  function render(){
    const {lesson,mode,cursor,paused,waiting,ready,last,next,stage,done}=coach;
    const demo=mode==="demoMode",solo=mode==="try";
    $("count").textContent="Đã bấm "+cursor+" / "+lesson.steps.length+" phím";
    $("meter").max=lesson.steps.length;
    $("meter").value=cursor;
    $("expression").textContent=last?.[1]||"";
    $("result").textContent=last?.[2]||"";
    $("alpha").hidden=last?.[0]!=="ALPHA";
    $("result").classList.toggle("confirmed",!!last?.[4]);
    $("tip").textContent="";
    $("reason").open=false;
    $("reason").hidden=paused||solo||done||demo;
    $("concept").textContent=solo?"":stage?.concept||"";
    $("reasonText").textContent=solo?"":stage?.reason||"";
    $("tilePicture").hidden=lesson.slug!=="lat-gach" || stage?.at!==4;
    $("compareScreen").hidden=!waiting||paused;
    $("action").textContent=paused?"Đã tạm dừng":done?"Đối chiếu kết quả":waiting?"Kiểm tra màn hình":
      solo?"Chọn phím tiếp theo":"Bấm "+next[0];
    $("why").textContent=paused?"Màn hình được giữ nguyên. Tiếp tục khi bạn sẵn sàng.":done?lesson.finish:
      waiting?stage.check:solo?"Tự bấm theo đề. Chuyển sang Từng phím nếu cần một gợi ý.":next[3];
    $("pauseLab").textContent=paused?"Tiếp tục":"Tạm dừng";
    $("pauseLab").hidden=demo||done;
    $("back").disabled=!cursor||paused;
    $("next").hidden=demo||solo||!ready;
    $("playLab").hidden=$("speedLab").hidden=!demo||done;
    $("practiceJump").hidden=!done;
    for(const id of modes)$(id).setAttribute("aria-pressed",mode===id);
    for(const key of $("board").children){
      key.disabled=!ready;
      key.classList.toggle("wanted",ready&&!solo&&key.textContent===next[0]);
    }
    // Remove questions and responses as soon as the learner backs out.
    $("practice").hidden=!done;
    $("check").replaceChildren();
    $("sequence").hidden=true;
    $("nValue").oninput=null;
    for(const id of ["sequenceRule","nRead","byStep","byRule"])$(id).textContent="";
    if(done){
      ask($("check"),lesson.question,()=>record(lesson.id,100));
      if(lesson.link==="#sequence")showSequence(lesson.slug);
    }
  }
  function showSequence(slug){
    const tile=slug==="lat-gach",range=$("nValue");
    $("sequence").hidden=false;
    $("altTitle").textContent=tile?"Công thức tường minh":"Chuẩn hóa";
    $("sequenceRule").textContent=tile
      ?"Quy ước S₀ = 1 ứng với dải trống. Từ truy hồi, tổng Sₙ + Sₙ₋₁ nhân đôi mỗi bước, còn hiệu Sₙ − 2Sₙ₋₁ đổi dấu. Với S₁ = 1, hai đại lượng lần lượt bằng 2ⁿ và (−1)ⁿ. Lấy hai lần tổng cộng với hiệu được 3Sₙ."
      :"Lặp trực tiếp từ u₁ = 3 rồi so với vₙ = 1 + 2(n − 1) và uₙ = 3ⁿvₙ. Đổi chỉ số để kiểm tra từng cặp giá trị.";
    range.max=tile?10:5;
    range.value=range.max;
    range.oninput=()=>{
      const n=Number(range.value);
      const p=sequencePoint(slug,n);
      $("nRead").textContent="n = "+n;
      $("byStep").textContent=p.left;
      $("byRule").textContent=p.right;
    };
    range.oninput();
  }
  for(const id of modes)$(id).onclick=()=>{
    stop();
    if(coach.mode!==id){coach.changeMode(id);render()}
  };
  $("next").onclick=()=>{if(coach.mode==="learn" && coach.ready)press(coach.next[0])};
  $("back").onclick=()=>{stop();if(coach.back())render()};
  $("resetAll").onclick=()=>{stop();coach.reset();render()};
  $("pauseLab").onclick=()=>{coach.pause();render()};
  $("confirm").onclick=()=>{
    if(!coach.confirm())return;
    render();
    focusPrompt(coach.done?"practiceJump":"next");
  };
  $("different").onclick=()=>{
    if(coach.waiting && !coach.paused)$("tip").textContent=coach.stage.repair+" Nút Lùi chỉ tua lại minh họa.";
  };
  $("playLab").onclick=()=>timer!==null?stop():play();
  $("tempo").onchange=()=>{if(timer!==null){stop();play()}};
  $("find").oninput=filter;
  // Holding Enter on an "=" button must not also accept a newly focused checkpoint.
  $("exercise").addEventListener("keydown",event=>{
    if(event.repeat && event.key==="Enter" && event.target.tagName==="BUTTON")event.preventDefault();
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()});
  window.addEventListener("pagehide",stop);
  const init=new URLSearchParams(location.search).get("bai");
  select(lessons.find(l=>l.slug===init)||lessons[0]);
  filter();
}
if(typeof document!=="undefined")mount();
