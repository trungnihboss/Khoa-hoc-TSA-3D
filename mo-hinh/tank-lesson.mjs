import {mountHeader} from "./lab.mjs";
import {ask,record} from "./practice.mjs";
mountHeader();
const steps=[
  {title:"Theo dấu tia sáng",h:2,view:"section",
   lead:"Nhìn từ nguồn S lên mép phao. Bán kính phao là 2 m, trần cao 10 m. Tạm bỏ qua khúc xạ.",
   text:"Khi phao lên từ 2 m đến 4 m, bán kính bóng thay đổi thế nào?",correct:1,
   answers:[["Tăng gấp đôi","Thử nối S với mép phao cao hơn. Tia sẽ gần hay xa trục hơn?"],
   ["Giảm một nửa","Đúng. Hai tam giác đồng dạng cho b/10 = 2/h. Bóng thu từ 10 m còn 5 m. Đường đứt nét giúp so hai bán kính."],
   ["Không đổi","Phao giữ nguyên kích thước. Góc mà mép phao tạo với trục thì sao?"]],after:{h:4,compare:true}},
  {title:"Từ độ dài đến diện tích",h:4,compare:true,
   lead:"Ở mốc 2 m, bóng có diện tích 100π m². Ở mốc 4 m, bán kính chỉ còn một nửa.",
   text:"Bóng mới còn bao nhiêu phần diện tích ban đầu?",correct:2,
   answers:[["Một nửa","Một nửa là tỉ lệ hai bán kính. Diện tích phụ thuộc vào lũy thừa nào của bán kính?"],
   ["Một phần tám","Đừng dùng tỉ số thể tích. Hãy hình dung một hình tròn trên mặt trần."],
   ["Một phần tư","Đúng. A = πb² nên A/π giảm từ 100 xuống 25. Đồ thị cong dù nước dâng đều."]]},
  {title:"Đọc độ dốc",h:2,view:"section",
   lead:"Bể bán kính 6 m, bơm 18π m³/phút. Nước dâng 0,5 m/phút. So sánh hai bơm ở cùng h = 2 m.",
   text:"Nếu tăng lưu lượng lên 36π m³/phút, đại lượng nào tăng gấp đôi ngay tại mốc đó?",correct:0,
   answers:[["Độ co diện tích mỗi phút","Đúng. A′ = −2Ah′/h. Lúc này h′ tăng gấp đôi nên độ co tăng từ 50π lên 100π m²/phút. Kéo thời gian để so hai bơm trên cùng hệ trục."],
   ["Bán kính bóng","Hãy giữ h cố định trong biểu thức b = rZ/h và tìm xem Q có xuất hiện không."],
   ["Diện tích bóng","Cùng một hình chiếu tại cùng h. Hãy so khoảng thời gian để phao lên thêm 1 cm."]],after:{q:36}},
  {title:"Thử với thí nghiệm khác",h:2,view:"section",
   lead:"Trở lại bơm 18π m³/phút. Hãy thử đổi riêng bán kính bể từ 6 m thành 3 m, giữ nguyên phao và trần.",
   text:"Cũng tại h = 2 m, độ co diện tích sẽ gấp mấy lần lúc đầu?",correct:1,
   answers:[["2 lần","Tiết diện của bể là πR². Tính lại tỉ số hai tiết diện."],
   ["4 lần","Đúng. Cùng lưu lượng, tiết diện còn 1/4 nên h′ gấp 4. Tại cùng h, độ co tăng từ 50π lên 200π m²/phút."],
   ["Không đổi","Bóng ở thời điểm này giống nhau. Hãy xét lượng nước cần để nâng phao 1 cm ở mỗi bể."]],after:{R:3}}
];
const coach=$("coach"),params=new URLSearchParams(location.search);
const start=Number(params.get("h"));
if(start>=2&&start<=6){
  state.h=start;render();
  document.querySelector(".goal").textContent="Mở ở h = "+fmt(start)+" m. Đặt lại để về mốc 2 m. Khi nước dâng đều, bóng có thu nhỏ đều?";
}
let saved,idx=0;
function apply(changes) {
  Object.assign(state,defaults,{view:"perspective",compare:false},changes,{playing:false});
  $("mode").value=state.mode;
  $("compare").checked=state.compare;
  constrain();render();
}
// The comparison is revealed only after a correct prediction. Both runs start
// at h=2 m, and share one time axis even when dh/dt changes.
const originalChartLabel="Diện tích bóng theo thời gian và tiếp tuyến tại thời điểm hiện tại";
function closePair(){
  $("pair").hidden=true;
  $("pair-clock").oninput=null;
  $("chart").setAttribute("aria-label",originalChartLabel);
}
function compareRuns(changes,paint){
  const ref={...defaults},changed={...defaults,...changes};
  const depth=(s,t)=>H0+measure(s).rise*t;
  const sample=(s,t)=>measure({...s,h:depth(s,t)});
  const px=t=>64+330*t, py=a=>194-1.56*a;
  const violet="#c7aaff";
  let base="";
  for(let i=0;i<=4;i++){
    const t=i/2, a=25*i;
    base+=line([64,py(a)],[724,py(a)],"#344960");
    base+=label([55,py(a)+5],String(a),'text-anchor="end"');
    base+=label([px(t),218],fmt(t,1),'text-anchor="middle"');
  }
  base+=label([64,20],"A/π (m²)")+label([724,238],"Thời gian (phút)",'text-anchor="end"');
  for(const [run,color,dash] of [[ref,violet,"8 5"],[changed,PUMP,"none"]]){
    const curve=Array.from({length:121},(_,i)=>[px(i/60),py(sample(run,i/60).area)]);
    base+=`<polyline points="${points(curve)}" fill="none" stroke="${color}" stroke-dasharray="${dash}" stroke-width="3"/>`;
  }
  const labelNew=changes.q?"Q = 36π":"R = 3 m";
  $("pair-name").textContent=labelNew;
  $("pair").hidden=false;
  const timer=$("pair-clock");
  timer.value="0";
  function inspect(){
    const t=Number(timer.value);
    paint({...changes,h:depth(changed,t)});
    const old=sample(ref,t),now=sample(changed,t);
    $("chart-title").textContent="Hai thí nghiệm trên cùng thang thời gian";
    $("chart-help").textContent="Đường đứt là bể bán kính 6 m, bơm 18π m³/phút. Đường liền và hình phía trên là thí nghiệm mới. Hai mực nước bằng nhau lúc bắt đầu.";
    $("pair-t").textContent=fmt(t,2)+" phút";
    for(const [prefix,run,data] of [["old",ref,old],["new",changed,now]]){
      $(prefix+"-h").textContent=fmt(depth(run,t),3);
      $(prefix+"-area").textContent=fmt(data.area);
      $(prefix+"-loss").textContent=fmt(data.loss);
    }
    const marker=line([px(t),27],[px(t),194],"#f9d18f",'stroke-dasharray="3 4"');
    $("chart").innerHTML=base+marker+circle([px(t),py(old.area)],7,violet)+circle([px(t),py(now.area)],4,PUMP);
    $("chart").setAttribute("aria-label",`Sau ${fmt(t)} phút, diện tích chia π ở bể ban đầu là ${fmt(old.area)} m², ở bể mới là ${fmt(now.area)} m².`);
  }
  timer.oninput=inspect;inspect();
}
function show(index){
  closePair();
  idx=index;
  const step=steps[idx];
  const preset={h:step.h,view:step.view||"perspective",compare:!!step.compare};
  const paint=changes=>{
    apply({...preset,...changes});
    $("scene-title").textContent="h = "+fmt(state.h)+" m  ·  R = "+state.R+" m  ·  Q = "+state.q+"π m³/phút";
  };
  paint({});
  coach.innerHTML=`<div class="kicker">Bước ${idx+1} / ${steps.length}</div>
  <div class="rail">${steps.map((_,i)=>'<span class="'+(i<=idx?'active':'')+'"></span>').join('')}</div>
  <h2>${step.title}</h2><p>${step.lead}</p>
  <a class="to-scene" href="#scene-title">Xem hình và đồ thị ↓</a>`;
  const actions=document.createElement("div");
  actions.className="actions";
  const back=document.createElement("button"), next=document.createElement("button");
  const final=idx===steps.length-1;
  back.textContent=idx?"← Quay lại":"Thoát";
  back.onclick=()=>idx?show(idx-1):end();
  next.textContent=final?"Khám phá tự do":"Tiếp theo →";
  next.className="cta";next.disabled=true;
  next.onclick=()=>final?end():show(idx+1);
  ask(coach,step,()=>{
    if(step.after?.q||step.after?.R)compareRuns(step.after,paint);
    else paint(step.after||{});
    record("SIM-PHYS-002",100*(idx+1)/steps.length);
    next.disabled=false;
    if(final){
      const link=document.createElement("a");
      link.href="../casio.html?bai=ans";link.textContent="Thử tính bóng ở giữa hai thời điểm với Ans →";
      coach.append(link);
    }
  });
  actions.append(back,next);coach.append(actions);
  if(coach.getBoundingClientRect().top<0)coach.scrollIntoView();
}
function toggle(on){
  coach.hidden=!on;
  document.body.classList.toggle("guided",on);
  $("explore").setAttribute("aria-pressed",!on);
  $("guide").setAttribute("aria-pressed",on);
  document.querySelector(".goal").textContent=on?"Chọn một dự đoán rồi đối chiếu với hình. Các phép thử dùng tia thẳng, phao đồng trục và trần đủ rộng.":"Khi nước dâng đều, bóng có thu nhỏ đều? Thử dự đoán rồi bật bơm để kiểm tra.";
}
function end(){
  if(coach.hidden)return;
  closePair();toggle(false);apply(saved);
  $("scene-title").textContent="Quan sát bể";
}
$("guide").onclick=()=>{if(coach.hidden){saved={...state};toggle(true);show(0)}};
$("explore").onclick=end;
const up=document.createElement("a");up.href="#coach";up.className="to-scene";up.textContent="↑ Trở lại dự đoán";
document.querySelector("#chart").after(up);
if(params.has("guide"))$("guide").click();
