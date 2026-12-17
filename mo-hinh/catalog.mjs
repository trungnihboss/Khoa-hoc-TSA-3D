import {casioCards} from "./casio-data.mjs";
import {models} from "./manifest.mjs";
import {mountHeader,bookmark,read} from "./lab.mjs";
import {drawTank} from "./optics.mjs";
import {icon} from "./lab.mjs";

const art = {
  "SIM-LEGACY-004": ["0% 0%","Giao thoa ánh sáng","Hai khe Young và khoảng vân"],
  "SIM-LEGACY-001": ["100% 0%","Phòng thí nghiệm hóa học","Lắp dụng cụ, quan sát phản ứng"],
  "SIM-MATH-001": ["0% 100%","Đỉnh và trục của parabol","Đối xứng và phép tịnh tiến"],
  "SIM-LEGACY-003": ["0% 50%","Dạ dày và trào ngược","Cơ thắt thực quản và dịch vị"],
  "SIM-PHYS-001": ["100% 50%","Định luật Ohm","Đọc hệ số góc của đồ thị I–U"],
  "SIM-LEGACY-002": ["100% 100%","Bức xạ nhiệt","Định luật Stefan–Boltzmann"],
  "SIM-PHYS-002": [null,"Bể nước và bóng phao","Tam giác đồng dạng và tốc độ biến thiên"]
};
export const fold = value => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d");
export function filterModels(entries, query, subject) {
  const terms = fold(query).split(/[^a-z0-9]+/).filter(Boolean);
  return entries.filter(model => {
    const text=fold([model.title, model.topic, model.method,model.focus,model.key,...model.subjects,...(art[model.id]?.slice(1)??[])].join(" "));
    return (!subject || model.subjects.includes(subject)) && terms.every(term=>text.includes(term));
  });
}
function start() {
  const home=document.body.hasAttribute("data-home");
  const params=new URLSearchParams(location.search);
  const saved=params.has("saved");
  mountHeader(saved?"saved":home?"explore":"library");
  const $=id=>document.getElementById(id);
  const search=document.querySelector('input[type=search]');
  const subjects=["Tất cả","Toán","Vật lý","Hóa học","Sinh học","Casio"];
  const cards=$("results");
  $("glass").innerHTML=icon("search");
  if(saved)$("libtitle").textContent="Bài đã lưu";
  const order=Object.keys(art);
  const entries=[...models].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)).concat(casioCards);
  search.value=params.get("q")??"";
  let current=subjects.includes(params.get("mon"))?params.get("mon"):subjects[0];
  for(const label of subjects){
    const button=document.createElement("button");
    button.textContent=label;
    button.onclick=()=>{current=label;render()};
    $("subjects").append(button);
  }
  const resize=new ResizeObserver(items=>{
    for(const {target} of items)drawTank(target,3,true);
  });
  function card(model){
    const item=document.createElement("li");
    item.className="lesson";
    item.dataset.subject=model.subjects[0];
    const [position,title,desc]=art[model.id]??[null,model.title,model.topic];
    item.innerHTML=`<a><div class="art"></div><div class="category"></div><h3></h3><p></p></a><button class="pin"></button>`;
    item.querySelector("a").href=new URL(model.url,import.meta.url);
    item.querySelector(".category").textContent=model.subjects.join(" · ");
    item.querySelector("h3").textContent=title;
    item.querySelector("p").textContent=desc;
    const pic=item.querySelector(".art");
    if(model.id==="SIM-MATH-003"){
      pic.innerHTML=`<svg viewBox="0 0 300 170" width="100%" height="100%" aria-hidden="true">
        <defs><pattern id="gridL" width="17" height="17" patternUnits="userSpaceOnUse"><path d="M17 0H0V17" fill="none" stroke="#233c54" stroke-width="2"/></pattern></defs>
        <g transform="translate(82 17)"><path fill="#71e3c1" d="M0 0H68V68H0Z"/><path fill="#b7dafa" d="M0 68H136V136H0Z"/>
        <path fill="url(#gridL)" d="M0 0H68V68H136V136H0Z"/><rect x="17" y="34" width="34" height="68" stroke="#f75b39" stroke-width="5" fill="none"/></g></svg>`;
    }else if(model.id==="SIM-MATH-002"){
      pic.innerHTML=`<svg viewBox="0 0 300 170" width="100%" height="100%" aria-hidden="true">
        <g transform="translate(90 25)">
          <rect width="120" height="120" rx="6" fill="#162b40" stroke="#4c6b88" stroke-width="2"/>
          <g fill="#faf9ef"><rect x="6" y="6" width="20" height="20"/><rect x="94" y="6" width="20" height="20"/><rect x="6" y="94" width="20" height="20"/><rect x="94" y="94" width="20" height="20"/><rect x="50" y="50" width="20" height="20" fill="#70e5d5"/></g>
          <g fill="#e94675"><rect x="72" y="6" width="20" height="20"/><rect x="94" y="72" width="20" height="20"/><rect x="28" y="94" width="20" height="20"/><rect x="6" y="28" width="20" height="20"/></g>
          <g fill="#38bdf8" opacity=".85"><rect x="28" y="6" width="20" height="20"/><rect x="94" y="28" width="20" height="20"/><rect x="72" y="94" width="20" height="20"/><rect x="6" y="72" width="20" height="20"/></g>
          <line x1="60" y1="-8" x2="60" y2="128" stroke="#f472b6" stroke-width="2.5" stroke-dasharray="5 3"/>
        </g></svg>`;
    }else if(model.id==="SIM-CHEM-001"){
      pic.innerHTML=`<svg viewBox="0 0 300 170" width="100%" height="100%" aria-hidden="true">
        <defs><linearGradient id="gChem3d" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f2842"/><stop offset="100%" stop-color="#091525"/></linearGradient></defs>
        <rect width="300" height="170" fill="url(#gChem3d)"/>
        <g stroke="#7dd3fc" stroke-width="2" fill="none">
          <path d="M106 38v26l-24 68q-2 8 7 8h62q9 0 7-8l-24-68V38"/><ellipse cx="120" cy="38" rx="14" ry="3.5"/>
          <path d="M192 58v74q0 8 8 8h34q8 0 8-8V58"/><ellipse cx="217" cy="58" rx="25" ry="4.5"/>
        </g>
        <path d="M95 110q25 5 50 0l7 21q2 6-5 6H93q-7 0-5-6Z" fill="#ec4899" fill-opacity=".68"/>
        <path d="M194 94q23 4 46 0v37q0 6-6 6h-34q-6 0-6-6Z" fill="#38bdf8" fill-opacity=".62"/>
        <circle cx="120" cy="24" r="3.5" fill="#fbcfe8"/><text x="24" y="30" fill="#70e5d5" font-family="Segoe UI,sans-serif" font-size="12" font-weight="700">3D PBR · GLB</text></svg>`;
    }else if(model.id==="SIM-PHYS-001"){
      pic.innerHTML=`<svg viewBox="0 0 300 170" width="100%" height="100%" aria-hidden="true">
        <g fill="none" stroke="#31516a" opacity=".65"><path d="M20 35H280M20 70H280M20 105H280M20 140H280M50 10V160M100 10V160M150 10V160M200 10V160M250 10V160"/></g>
        <g stroke-linejoin="round" stroke-linecap="round" fill="none">
          <path d="M139 130H55V55H105M195 55H245V130H161" stroke="#7ecff0" stroke-width="3"/>
          <path d="M105 55l9 -15 18 30 18 -30 18 30 18 -30 9 15" stroke="#ffc473" stroke-width="4"/>
          <path d="M139 106V154M161 117V143" stroke="#eee" stroke-width="4"/>
          <path d="M55 92V77m-7 8 7 -8 7 8" stroke="#8cf4db" stroke-width="3"/>
        </g>
        <g fill="#eef4ff" font-family="Segoe UI,sans-serif" text-anchor="middle" font-size="15" font-weight="600">
          <text x="150" y="26">4 Ω</text><text x="150" y="98">8 V</text><text x="125" y="120">+</text>
          <text x="175" y="120">−</text><text x="87" y="91" fill="#8cf4db">2 A</text>
        </g></svg>`;
    }else if(position){
      const atlas=document.createElement("div");
      atlas.style.backgroundPosition=position;
      pic.append(atlas);
    }else if(model.id==="SIM-PHYS-002"){
      const demo=document.createElement("canvas");
      pic.append(demo);
      resize.observe(demo);
    }else if(model.key){
      const glyph=document.createElement("strong");
      glyph.className="keyart";
      const label=document.createElement("kbd");label.textContent=model.key;
      const outcome={"LAB-ANS":"x²","LAB-CALC":"x = ?","LAB-RECUR":"uₙ","LAB-TILE":"Sₙ"};
      glyph.append(label,outcome[model.id]?" → "+outcome[model.id]:"");
      pic.append(glyph);
    }else{
      const glyph=document.createElement("strong");
      glyph.className="keyart";
      const label=document.createElement("kbd");label.textContent=model.subjects[0];
      glyph.append(label," · "+(model.topic||title));
      pic.append(glyph);
    }
    bookmark(item.querySelector(".pin"),model.id,title);
    const progress=read("progress",{})[model.id];
    if(progress){
      const meter=document.createElement("span");
      meter.className="progress";
      meter.style.width=progress+"%";
      pic.append(meter);
      item.querySelector(".category").append(progress===100?" · Đã xong":" · Đang học");
    }
    if(model.status==="legacy_unreviewed"){
      const info=document.createElement("details");
      info.innerHTML="<summary>Hướng dẫn và giới hạn</summary>";
      for(const key of ["focus","guide","source","limits"]){
        const p=document.createElement("p");
        p.textContent=model[key];info.append(p);
      }
      item.append(info);
    }
    return item;
  }
  function render(){
    const all=current===subjects[0];
    for(const button of $("subjects").children)button.setAttribute("aria-pressed",button.textContent===current);
    const list=filterModels(entries,search.value,all?"":current).filter(m=>!saved||read("saved",[]).includes(m.id));
    resize.disconnect();
    cards.replaceChildren(...list.map(card));
    $("status").textContent=list.length+" bài";
    $("empty").hidden=!!list.length;
    $("empty").querySelector("p").textContent=saved&&!read("saved",[]).length?"Nhấn biểu tượng đánh dấu trên một bài để lưu vào đây.":"Chưa tìm thấy bài phù hợp. Thử bớt một từ hoặc đổi môn.";
    for(const [key,value] of [["q",search.value],["mon",all?"":current]]){
      if(value)params.set(key,value);
      else params.delete(key);
    }
    history.replaceState(null,"",location.pathname+(params.size?"?"+params:"")+location.hash);
  }
  $("empty").querySelector("button").onclick=()=>{
    if(saved){location.href=new URL("./",import.meta.url);return}
    current=subjects[0];search.value="";render();
  };
  if(home){
    const update=()=>{
      const depth=Number($("depth").value);
      $("readDepth").textContent=depth.toLocaleString("vi-VN",{minimumFractionDigits:1})+" m";
      drawTank($("demo"),depth);
      document.querySelector(".intro a").search="?h="+depth;
    };
    new ResizeObserver(update).observe($("demo"));
    $("depth").oninput=update;
    update();
  }
  search.oninput=render;
  if(saved)document.addEventListener("saved-change",render);
  window.addEventListener("pageshow",render);
  render();
}
if(typeof document!=="undefined")start();
