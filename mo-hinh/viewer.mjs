import {models} from "./manifest.mjs";
import {mountHeader,bookmark} from "./lab.mjs";
import {record} from "./practice.mjs";
import {Journey,approx,clamp,current,displayNumber,equation,pairs,signed,slope} from "./journey.mjs";
import {circuit,plot} from "./plot.mjs";

const $=id=>document.getElementById(id);
const f=displayNumber;
const num=x=>approx(x)+f(x);
const write=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
const show=(id,visible)=>$(id).toggleAttribute("hidden",!visible);
const mobile=()=>matchMedia("(max-width:790px)").matches;
const units={r:" Ω",u:" V"};
const names={r:"Điện trở R",u:"Hiệu điện thế U"};
const xy=(x,y)=>"("+f(x)+"; "+f(y)+")";
function node(tag,text,cls){
  const el=document.createElement(tag);
  el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function note(type,title,...lines){
  const pane=$("feedback");
  const sig=JSON.stringify([type,title,...lines]);
  if(pane.dataset.note===sig)return;
  pane.dataset.note=sig;
  pane.dataset.state=type;
  pane.replaceChildren();
  if(title)pane.append(node("strong",title));
  for(const line of lines.filter(Boolean))pane.append(node("p",line));
}
function setup(model,calc){
  const lab=new Journey(model,calc);
  const {course,math}=lab;
  const field=$("plot"),wire=$("circuit");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const inputs=new Map();
  let frame,flow=null,animation=0,last=0,offset=0,sweeping=false,delta=1,flowing=!reduced.matches;
  let pointer=null,highest=0;
  function progress(percent){
    if(percent<=highest)return;
    highest=percent;
    record(model.id,percent);
  }
  document.title=course.title+" · TSA Interactive Lab";
  write("title",course.title);
  write("subject",course.field);
  write("limits",model.limits);
  write("source",course.source);
  write("focus",model.focus);
  write("application",math?
    "Nếu a dương, điểm gần h hơn cho giá trị nhỏ hơn. Đổi dấu a sẽ đảo chiều so sánh. Khi h thay đổi, hãy đọc tọa độ thay vì đo bằng mắt nếu thang trục đã đổi.":
    "Chọn hai điểm khác nhau trên cùng đường thẳng. Tính độ tăng theo trục đứng chia cho độ tăng theo trục ngang. Với U theo I, độ dốc bằng R và có đơn vị V/A.");
  bookmark($("keep"),model.id,model.title);
  show("lesson",true);
  show("circuit",!math);
  $("variables").onsubmit=ev=>ev.preventDefault();

  function focusStep(){
    $("task").focus({preventScroll:true});
    const rect=$("workspace").getBoundingClientRect();
    if(mobile()||rect.top<0)$("workspace").scrollIntoView({block:"start"});
  }
  function focusExperiment(){
    const control=$("variables").querySelector("input,select")||$("axis");
    if(!control.hidden)control.focus({preventScroll:true});
    if(mobile()){
      const rect=control.getBoundingClientRect();
      if(rect.bottom>innerHeight-16||rect.top<0)$("scene").scrollIntoView({block:"start"});
    }
  }

  function buildControls(){
    inputs.clear();
    $("variables").replaceChildren();
    for(const param of lab.parameters){
      const k=param.key;
      if(!lab.allowed.includes(k))continue;
      const name=names[k]||param.label;
      const row=document.createElement("label");
      const output=document.createElement("output");
      const c=document.createElement(param.values?"select":"input");
      c.id="var-"+k;
      c.name=k;
      c.setAttribute("aria-label",name);
      output.setAttribute("for",c.id);
      output.id="val-"+k;
      if(param.values){
        for(const val of param.values)c.append(new Option(f(val),val));
      }else Object.assign(c,{type:"range",min:param.min,max:param.max,step:param.step});
      c.oninput=()=>{
        haltSweep();
        if(lab.set(k,Number(c.value)))draw();
      };
      inputs.set(k,{c,output});
      row.append(node("span",name),output,c);
      $("variables").append(row);
    }
    show("axis",lab.allowed.includes("reverse"));
    show("remember",lab.free);
    show("samples",lab.fromCalc&&lab.free);
    write("samples",lab.calc?"Cặp đối xứng":"Ba điểm CALC");
    write("remember",lab.marker?"Đổi mốc":"Ghi mốc so sánh");
  }

  function makeChoices(){
    const box=$("predictions");
    box.replaceChildren();
    if(lab.free)return;
    if(lab.selected!==null&&!lab.testing)return;
    lab.step.options.forEach((choice,i)=>{
      const b=document.createElement("button");
      b.append(node("b",String.fromCharCode(65+i)),node("span",choice));
      b.dataset.choice=i;
      b.setAttribute("aria-pressed",lab.selected===i);
      if(lab.selected===i)b.dataset.grade=lab.success?"correct":"retry";
      b.disabled=lab.testing&&lab.success;
      b.onclick=()=>{
        if(!lab.predict(i))return;
        if(lab.testing){
          for(const el of box.children){
            el.setAttribute("aria-pressed",el===b);
            el.disabled=lab.success;
          }
          b.dataset.grade=lab.success?"correct":"retry";
          draw();
          if(lab.success)$("next").focus({preventScroll:true});
          if(mobile())$("feedback").scrollIntoView({block:"nearest"});
        }else{
          layout();
          focusExperiment();
        }
      };
      box.append(b);
    });
  }
  function layout(){
    const {free,step,selected,testing,course:c}=lab;
    const locked=!free&&!testing&&selected===null;
    $("lesson").dataset.mode=lab.mode;
    $("guided").setAttribute("aria-pressed",!free);
    $("free").setAttribute("aria-pressed",free);
    write("guide",free?(lab.calc?c.calcGoal:c.freeGoal):c.goal);
    write("counter",free?(lab.calc?"Đối chiếu CALC":"Thử thách tự chọn"):(lab.index+1)+" / 4 · "+step.name);
    write("task",free?(lab.calc?"Vì sao f(−3) bằng f(3)?":c.explore):step.question);
    for(const [i,d] of [...$("rail").children].entries())d.className=i===lab.index?"active":i<lab.index?"done":"";
    show("rail",!free);
    write("reset",free?"↺ Đặt lại":"↺ Từ đầu");
    write("choose",free||testing?"":locked?"Chọn một dự đoán để mở thí nghiệm.":"Bạn dự đoán “"+step.options[selected]+"”.");
    write("instruction",free?(lab.calc?
      "Ba hoành độ −3, 2 và 3 được giữ cố định. Nhấn Cặp đối xứng để đổi về hai điểm cách đều trục.":c.freeHint)
      :locked||testing?"":step.prompt);
    write("hint",step.cue);
    $("cue").open=false;
    $("theory").open=false;
    if(testing)$("mission").append($("feedback"));
    else $("experiment").insertBefore($("feedback"),$("experiment").querySelector(".actions"));
    show("back",!free&&lab.index>0);
    show("redo",!free&&!testing&&selected!==null);
    makeChoices();
    buildControls();
    draw();
  }
  function result(){
    const {selected,step,testing,free,reached}=lab;
    const v=lab.data;
    show("next",reached);
    show("cue",!free&&!reached);
    show("theory",free||reached);
    if(free){
      const m=lab.marker;
      if(!m){
        if(lab.calc)note("info","Tự kiểm",v.h===0?"Hai điểm −3 và 3 cách đều trục x = 0.":"Trục đã rời x = 0. Thử so lại hai tung độ ở −3 và 3.");
        else note("off");
      }else if(math){
        const change=v.a!==m.a;
        const move=v.h!==m.h||v.k!==m.k;
        const axis=v.a*m.a<0?" Đồ thị đảo chiều mở.":"";
        const spread=change?"Hệ số a đổi từ "+f(m.a)+" sang "+f(v.a)+"."+axis:"";
        note("info",move?"Đỉnh dịch ("+signed(v.h-m.h)+"; "+signed(v.k-m.k)+").":"Vẫn cùng đỉnh.",
          spread,!lab.calc&&v.d!==m.d?"Hai điểm đổi khoảng cách tới trục từ "+f(m.d)+" sang "+f(v.d)+".":
          !move&&!change?"Thay một tham số rồi đối chiếu với mốc vừa ghi.":"");
      }else{
        const di=current(v)-current(m);
        const why=v.r!==m.r&&v.u!==m.u?"Cả U và R đều đổi. Muốn tách một tác động, hãy giữ đại lượng kia cố định.":
          v.r!==m.r?v.u===0?"Khi U = 0, không thể phân biệt các điện trở bằng số chỉ dòng điện.":"Cùng U, hai điểm nằm trên hai đường ứng với hai điện trở.":
          v.u!==m.u?"Cùng R, hai điểm trên một đường. ΔI/ΔU "+(approx(1/v.r)?"≈ ":"= ")+f(1/v.r)+" A/V.":
          "Đổi U hoặc R để so hai cấu hình. Đổi trục chỉ thay cách biểu diễn.";
        note("info","ΔI "+(approx(di)?"≈ ":"= ")+signed(di)+" A",why);
      }
      return;
    }
    if(selected===null){note("off");return}
    if(testing){
      note(lab.success?"ok":"retry",lab.success?(math?"Đúng. Đỉnh nằm ngoài đoạn.":"Đúng. Chỉ thay điện áp."):"Thử xem lại điều kiện.",
        step.hints[selected],lab.success?step.summary:"");
      if(lab.success){
        progress(100);
        write("next","Khám phá tự do →");
        $("rail").lastElementChild.className="done";
      }
      return;
    }
    if(reached){
      progress((lab.index+1)*25);
      note("ok",step.lesson,(lab.success?"Dự đoán khớp. ":"Số liệu khác dự đoán. ")+step.why,step.rule);
      write("next",lab.index===2?"Vận dụng →":"Bước tiếp →");
    }else{
      const key=step.key;
      const sub=key==="reverse"?"":key==="a"?"Hãy so dấu của a với yêu cầu.":(v[key]<step.target?"Tăng ":"Giảm ")+
       (math?key:key.toUpperCase())+" thêm "+f(Math.abs(step.target-v[key]))+(units[key]||"")+".";
      if(key!=="reverse"&&v[key]!==step.initial[key])note("progress","",sub);
      else note("off");
    }
  }

function readings(){
    const v=lab.data,m=lab.baseline;
    const rows=[];
    let caption,base="";
    if(math){
      const points=pairs(v,lab.calc,lab.testing?lab.step.band:null);
      points.forEach(([x,y],i)=>{
        if(lab.calc)rows.push(["x = "+f(x),"y = "+f(y),"sample"]);
        else rows.push([(lab.testing?["Biên A","Đỉnh V","Biên B"]:["Điểm A","Đỉnh V","Điểm B"])[i],xy(x,y),["left","center","right"][i]]);
      });
      write("expression",equation(v));
      caption=lab.calc?"Đánh dấu đúng ba hoành độ từ bài CALC. Đỉnh V "+xy(v.h,v.k)+".":
        lab.testing?"Phần tô màu là miền x từ −2 đến 1. Đường cong ngoài miền chỉ để tham chiếu.":
        "Trục x = "+f(v.h)+" · Khoảng cách d = "+f(v.d)+". "+
        (lab.free?"Kéo V theo chiều ngang để dịch trục, hoặc kéo A, B để chọn d.":"A và B nằm hai phía của trục.");
      if(m)base="Mốc " + equation(m)+(lab.calc?"":" · d = "+f(m.d));
    }else{
      const i=current(v);
      rows.push(["Điện áp",v.u+" V",""],["Điện trở",v.r+" Ω","center"],["Dòng điện",num(i)+" A","amps"]);
      write("expression",lab.testing&&lab.success?"Đối chứng · I theo U":v.reverse?"Đồ thị U theo I":"Đồ thị I theo U");
      write("axis",v.reverse?"Đổi về I theo U":"Đổi trục I và U");
      $("axis").setAttribute("aria-pressed",v.reverse);
      const slopeText=(v.reverse?"ΔU/ΔI":"ΔI/ΔU")+(approx(slope(v))?" ≈ ":" = ")+f(slope(v))+(v.reverse?" V/A":" A/V");
      const formula="I = "+v.u+" V ÷ "+v.r+" Ω"+(approx(i)?" ≈ ":" = ")+f(i)+" A";
      caption=lab.free||lab.reached?
        (v.u===0?"Tại gốc I = 0 A. Tính độ dốc bằng hai điểm khác nhau.":formula+".")+
        " "+slopeText+".":"Mạch lý tưởng · Chấm sáng chỉ chiều dòng điện quy ước.";
      if(m)base=(lab.testing?(lab.success?"Lần đo đầu":"Cấu hình thứ hai"):"Mốc")+" "+m.u+" V · "+m.r+" Ω · "+num(current(m))+" A";
    }
    $("points").replaceChildren(...rows.map(([label,value,cls])=>{
      const cell=node("div","",cls);
      cell.append(node("span",label),node("b",value));
      return cell;
    }));
    write("caption",caption);
    show("compare",!!m);
    show("clear",!!m&&lab.free);
    write("baseline",base);
  }

  function draw(){
    const v=lab.data;
    const width=field.clientWidth;
    for(const [key,{c,output}] of inputs){
      c.value=v[key];
      output.textContent=f(v[key])+(units[key]||"");
      if(c.type==="range")c.setAttribute("aria-valuetext",output.textContent);
    }
    show("motion",!math||(lab.free&&!lab.calc));
    if(math){
      write("motion",sweeping?"Ⅱ Dừng quét":"▷ Quét cặp điểm");
      $("motion").setAttribute("aria-pressed",sweeping);
    }else{
      flow=circuit(wire,v,width);
      flow.style.strokeDashoffset=-offset;
      flow.style.visibility=v.u===0?"hidden":"visible";
      $("motion").disabled=v.u===0;
      write("motion",v.u===0?"Không có dòng":flowing?"Ⅱ Tạm dừng":"▷ Chạy minh họa");
      $("motion").setAttribute("aria-pressed",flowing&&v.u>0);
    }
    field.dataset.drag=lab.allowed.some(k=>["h","d","u"].includes(k));
    frame=plot(field,lab,width,sweeping);
    readings();
    result();
    schedule();
  }
  function schedule(){
    const moving=math?sweeping:flowing&&lab.data.u>0;
    if(moving&&!document.hidden){
      if(!animation)animation=requestAnimationFrame(tick);
    }else{
      cancelAnimationFrame(animation);
      animation=last=0;
    }
  }
  function tick(now){
    animation=0;
    if(!last)last=now;
    if(math&&sweeping&&now-last>=95){
      last=now;
      if(lab.data.d>=3)delta=-1;
      if(lab.data.d<=.5)delta=1;
      lab.set("d",Math.round(lab.data.d*10+delta)/10);
      draw();
    }else if(!math&&flowing&&flow){
      offset=(offset+Math.min(now-last,80)*current(lab.data)*.032)%26;
      flow.style.strokeDashoffset=-offset;
      last=now;
    }
    schedule();
  }
  function haltSweep(){if(sweeping){sweeping=false;schedule()}}
  function mode(next){
    if(next===lab.mode)return;
    haltSweep();lab.setMode(next);layout();
  }
  $("guided").onclick=()=>mode("guided");
  $("free").onclick=()=>mode("free");
  $("motion").onclick=()=>{
    if(math)sweeping=!sweeping;
    else flowing=!flowing;
    draw();
  };
  $("remember").onclick=()=>{lab.saveMarker();write("remember","Đổi mốc");draw()};
  $("clear").onclick=()=>{lab.marker=null;write("remember","Ghi mốc so sánh");draw()};
  $("samples").onclick=()=>{
    haltSweep();lab.lockSamples=!lab.lockSamples;layout();
  };
  $("axis").onclick=()=>{if(lab.set("reverse",!lab.data.reverse))draw()};
  $("back").onclick=()=>{
    if(!lab.free&&lab.index>0){lab.begin(lab.index-1);layout();focusStep()}
  };
  $("reset").onclick=()=>{
    haltSweep();
    if(lab.free)lab.resetFree();
    else lab.begin(0);
    layout();
    if(!lab.free)focusStep();
  };
  $("redo").onclick=()=>{lab.begin(lab.index);layout();focusStep()};
  $("next").onclick=()=>{
    if(!lab.reached)return;
    if(lab.testing){
      mode("free");
      if(mobile())$("scene").scrollIntoView({block:"start"});
      return;
    }
    if(lab.next()){layout();focusStep()}
  };

  function locationOnChart(event){
    const box=field.getBoundingClientRect();
    return {x:frame.dataX((event.clientX-box.left)*frame.w/box.width),
            y:frame.dataY((event.clientY-box.top)*frame.h/box.height)};
  }
  function move(event){
    if(event.pointerId!==pointer?.id)return;
    const {x,y}=locationOnChart(event);
    const k=pointer.key;
    const v=lab.data;
    const param=lab.parameters.find(p=>p.key===k);
    const value=math?(k==="h"?x:Math.abs(x-v.h)):(v.reverse?y:x);
    const step=param.step;
    const snapped=Number(clamp(Math.round(value/step)*step,param.min,param.max).toFixed(1));
    if(v[k]!==snapped&&lab.set(k,snapped))draw();
  }
  field.onpointerdown=event=>{
    if(event.button!==0||!event.isPrimary||field.dataset.drag!=="true")return;
    haltSweep();
    const {x}=locationOnChart(event);
    const dragAxis=lab.allowed.includes("h")&&(!lab.allowed.includes("d")||Math.abs(x-lab.data.h)<Math.min(.45,lab.data.d/2));
    const key=math?(dragAxis?"h":"d"):"u";
    pointer={id:event.pointerId,key};
    field.setPointerCapture(event.pointerId);
    move(event);
  };
  field.onpointermove=move;
  field.onpointerup=field.onpointercancel=field.onlostpointercapture=()=>{pointer=null};
  document.addEventListener("visibilitychange",()=>{last=0;schedule()});
  reduced.addEventListener("change",()=>{if(reduced.matches){flowing=false;haltSweep();draw()}});
  let observed=0;
  new ResizeObserver(()=>{
    if(observed!==field.clientWidth){
      observed=field.clientWidth;
      draw();
    }
  }).observe(field);
  layout();
}

mountHeader("library");
const query=new URLSearchParams(location.search);
const model=models.find(m=>m.id===query.get("id")&&["parabola","ohm"].includes(m.kind));
if(!model)show("missing",true);
else setup(model,query.get("lesson")==="calc");
