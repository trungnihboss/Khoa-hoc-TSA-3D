import {graphs} from "./graph.mjs";

// The guided experiments vary one quantity at a time. Practice feedback is
// only displayed after a choice. No answer or prediction is persisted.
export const courses = {
  parabola:{
    title:"Đỉnh và trục đối xứng của parabol",
    field:"Toán · Hàm bậc hai",
    goal:"Dự đoán hướng dịch của đỉnh, kiểm tra hai điểm đối xứng và tìm cực trị trên một đoạn.",
    freeGoal:"Đổi a, h, k rồi kéo một điểm trên đồ thị. So sánh hai giá trị ở cùng khoảng cách d tới trục.",
    calcGoal:"Từ CALC, đối chiếu f(3) và f(2) với ba điểm đánh dấu. Dịch h rồi xem f(−3) còn bằng f(3) không.",
    steps:[
      {name:"Dịch trục", initial:{a:1,h:0,k:0,d:1},key:"h",target:2,
       question:"Trong y = (x − h)², tăng h từ 0 lên 2 sẽ đưa đỉnh về phía nào?",
       options:["Sang trái","Lên trên","Sang phải"],answer:2,
       prompt:"Kéo h đến 2. So đỉnh V với vị trí ban đầu trên đường nét đứt.",
       cue:"Giá trị nhỏ nhất của một bình phương là bao nhiêu? Hãy thử làm phần trong ngoặc bằng 0.",
       lesson:"Đỉnh dịch sang phải 2 đơn vị.",
       why:"Muốn (x − h)² bằng 0 thì x phải bằng h. Khi h tăng từ 0 lên 2, đỉnh đi từ (0; 0) tới (2; 0). Độ mở giữ nguyên.",
       rule:"Trục đi qua đỉnh và có phương trình x = h."},
      {name:"Đối xứng",initial:{a:1,h:2,k:0,d:1},key:"d",target:2,
       question:"Giữ trục x = 2. Nếu A và B cùng ra xa trục đến khoảng cách 2, điểm nào cao hơn?",
       options:["Điểm A","Điểm B","Cao bằng nhau"],answer:2,
       prompt:"Kéo A hoặc B để d = 2. Đọc hai tung độ khi x bằng 0 và 4.",
       cue:"Tính khoảng cách theo phương ngang từ mỗi điểm đến x = 2 trước khi bình phương.",
       lesson:"Hai điểm cùng có tung độ 4.",
       why:"Tại x = 2 − 2 và x = 2 + 2, biểu thức trong ngoặc nhận hai giá trị đối nhau. Bình phương của chúng bằng nhau.",
       rule:"Với mọi d, f(h − d) = f(h + d) = ad² + k."},
      {name:"Đổi chiều",initial:{a:1,h:2,k:0,d:2},key:"a",target:-1,
       question:"Đổi a từ 1 thành −1, giữ h và k. Điểm V sẽ là điểm nào trên đồ thị?",
       options:["Cao nhất","Thấp nhất","Mất đỉnh"],answer:0,
       prompt:"Chọn a = −1 rồi so V với A và B ở hai phía trục.",
       cue:"Bình phương luôn không âm. Khi nhân với một số âm, dấu của kết quả thay đổi ra sao?",
       lesson:"V trở thành điểm cao nhất.",
       why:"Khi a âm, a(x − h)² ≤ 0. Cộng k cho cả hai vế suy ra y ≤ k, đạt dấu bằng tại x = h. Trục và đỉnh không đổi.",
       rule:"a > 0 cho cực tiểu, a < 0 cho cực đại trên toàn trục số. a = 0 không cho parabol."}
    ],
    practice:{name:"Vận dụng",initial:{a:1,h:2,k:1,d:1},band:[-2,1],
      question:"Máy chỉ chỉnh được −2 ≤ x ≤ 1. Sai số E = (x − 2)² + 1 nhỏ nhất khi chỉnh x bằng bao nhiêu?",
      cue:"Tô miền cho phép rồi tìm điểm trong miền gần x = 2 nhất.",
      options:["x = 2","x = 1","x = −2"],answer:1,
      hints:["Đây là hoành độ đỉnh của cả parabol. Máy có cho phép giá trị này không?",
        "Trong khoảng cho phép, điểm gần 2 nhất là 1. E(1) = 2, còn E(−2) = 17. Đỉnh nằm ngoài miền.",
        "Đây là đầu trái. Khi x tăng từ −2 lên 1, khoảng cách đến 2 thay đổi thế nào?"],
      summary:"Khi tối ưu trên đoạn, kiểm tra đỉnh có thuộc miền rồi so cả hai đầu mút. Nếu a âm, hãy xét lại chiều bất đẳng thức."},
    explore:"Thử a = −2, h = 1, k = 3. Dự đoán tung độ tại hai điểm cách trục 1,5 đơn vị rồi dùng d để kiểm tra.",
    freeHint:"Chọn một mốc rồi đổi riêng h, k hoặc a để nhận ra đại lượng nào được giữ.",
    source:"Hoàn thành bình phương và tính chất của hai số đối nhau. Dữ liệu do công thức sinh trực tiếp."
  },
  ohm:{
    title:"Định luật Ohm",
    field:"Vật lý · Mạch điện",
    goal:"Thay từng đại lượng trong mạch, đọc độ dốc theo đúng trục và thiết kế một phép so sánh công bằng.",
    freeGoal:"Thay U, R rồi lưu một mốc để so sánh. Quan sát ampe kế và thử đảo trục của đồ thị.",
    steps:[
      {name:"Đổi điện áp",initial:{u:4,r:4,reverse:false},key:"u",target:8,
       question:"Giữ R = 4 Ω, tăng U từ 4 V lên 8 V. Số chỉ ampe kế thay đổi thế nào?",
       options:["Còn một nửa","Giữ nguyên","Gấp đôi"],answer:2,
       prompt:"Kéo U đến 8 V. Giữ nguyên điện trở và đọc số chỉ mới trên ampe kế.",
       cue:"Đếm số lần điện áp tăng rồi so hai điểm nằm trên cùng một đường qua gốc.",
       lesson:"Dòng điện tăng từ 1 A lên 2 A.",
       why:"Chỉ điện áp thay đổi. Với R cố định, mỗi lần tăng thêm 4 V thì I tăng thêm 1 A. Hai điểm đo cùng thuộc một đường thẳng qua gốc.",
       rule:"Ở điện trở lý tưởng không đổi, I = U/R nên I tỉ lệ thuận với U."},
      {name:"Đổi điện trở",initial:{u:8,r:4,reverse:false},key:"r",target:8,
       question:"Giữ U = 8 V, thay điện trở 4 Ω bằng 8 Ω. Đường I theo U sẽ thay đổi thế nào?",
       options:["Thoải hơn","Dốc hơn","Không đổi"],answer:0,
       prompt:"Kéo R tới 8 Ω. So đường mới với đường nét đứt tại cùng U = 8 V.",
       cue:"Trên cùng một đường thẳng đứng tại 8 V, so chiều cao của hai điểm.",
       lesson:"Độ dốc giảm một nửa.",
       why:"Tại 8 V, dòng điện từ 2 A giảm còn 1 A. Mỗi giá trị R cho một đường đặc trưng riêng. Không nối hai điểm này thành đường đặc trưng của một điện trở.",
       rule:"Độ dốc ΔI/ΔU = 1/R, đơn vị A/V. Khi R tăng, đường I theo U thoải hơn."},
      {name:"Đọc theo trục",initial:{u:8,r:8,reverse:false},key:"reverse",target:true,
       question:"Nếu vẽ U trên trục đứng và I trên trục ngang, đơn vị của độ dốc sẽ là gì?",
       options:["A/V","V/A","V·A"],answer:1,
       prompt:"Đổi trục và đọc hai cạnh của tam giác trên đồ thị.",
       cue:"Viết tên đại lượng trên trục đứng ở tử, rồi mới điền đơn vị.",
       lesson:"V/A chính là ôm (Ω).",
       why:"Dùng gốc và điểm đang đo. Độ tăng theo chiều đứng là 8 V, theo chiều ngang là 1 A. Độ dốc mới bằng 8 V/A, tức 8 Ω.",
       rule:"Đổi trục hoán đổi tử và mẫu. Tính bằng hai điểm phân biệt, tránh lấy 0/0 ở gốc."}
    ],
    practice:{name:"Vận dụng",initial:{u:4,r:4,reverse:false},compare:{u:8,r:8,reverse:false},
      control:{u:8,r:4,reverse:false},
      question:"Hai cấu hình 4 V, 4 Ω và 8 V, 8 Ω đều cho 1 A. Để tách tác động của U, nên so cấu hình đầu với lần đo nào?",
      cue:"Đánh dấu biến muốn khảo sát và biến phải giữ trong lần đo đối chứng.",
      options:["4 V · 8 Ω","12 V · 12 Ω","8 V · 4 Ω"],answer:2,
      hints:["Lần này U không thay đổi. Em đang kiểm tác động của đại lượng nào?",
             "Cả U và R đều đổi một lần nữa. Hai số chỉ giống nhau chưa tách được tác động của từng biến.",
             "Giữ R = 4 Ω. Khi U từ 4 V lên 8 V, I tăng từ 1 A lên 2 A. Hai lần cùng cho 1 A lúc đầu có cả R thay đổi."],
      summary:"Muốn kết luận về một yếu tố, thay yếu tố đó và giữ các điều kiện khác. Số liệu tính từ mô hình lý tưởng không chứng minh mọi linh kiện đều tuân theo mô hình."},
    explore:"Giữ một mốc ở 6 V và 3 Ω. Hãy tìm một cấu hình khác có cùng số chỉ ampe kế rồi giải thích vì sao.",
    freeHint:"Chạm đồ thị để chọn U. Khi đảo trục, độ dốc đổi đơn vị nhưng mạch vẫn giữ nguyên.",
    source:"Định luật Ohm cho điện trở thuần, nguồn áp và ampe kế lý tưởng. Các số đọc là số tính từ mô hình."
  }
};

export function clamp(x,low,high){return Math.min(high,Math.max(low,x))}
export function current(v){return graphs.ohm.evaluate(v,v.u)}
export function pairs(v,calc=false,band=null){
  const xs=band?[band[0],v.h,band[1]]:calc?[-3,2,3]:[v.h-v.d,v.h,v.h+v.d];
  return xs.map(x=>[x,graphs.parabola.evaluate(v,x)]);
}
export function slope(v){return v.reverse?v.r:1/v.r}
export function displayNumber(x,places=3){
  if(!Number.isFinite(x))throw RangeError("Số không hữu hạn");
  return Number(x.toFixed(places)).toString().replace(".",",").replace("-","−");
}
export function signed(x){return (x>0?"+":"")+displayNumber(x)}
export function approx(x,places=3){return Math.abs(x-Number(x.toFixed(places)))>1e-9?"≈ ":""}
export function equation(v){
  const a=(v.a===1?"":v.a===-1?"−":displayNumber(v.a));
  const inner=v.h?"(x "+(v.h>0?"−":"+")+" "+displayNumber(Math.abs(v.h))+")":"x";
  const k=v.k?" "+(v.k>0?"+":"−")+" "+displayNumber(Math.abs(v.k)):"";
  return "y = "+a+inner+"²"+k;
}

export class Journey {
  constructor(model,calc=false){
    this.model=model;
    this.math=model.kind==="parabola";
    this.course=courses[model.kind];
    if(!this.course)throw new RangeError("Chưa có bài thực nghiệm");
    this.fromCalc=calc&&this.math;
    this.parameters=[...model.parameters];
    if(this.math)this.parameters.push({key:"d",label:"Khoảng cách d",initial:1,min:0.5,max:3,step:0.1});
    this.mode=this.fromCalc?"free":"guided";
    this.resetFree();
    this.begin(0);
  }
  get free(){return this.mode==="free"}
  get testing(){return !this.free && this.index===this.course.steps.length}
  get calc(){return this.free&&this.lockSamples}
  get data(){
    if(this.free)return this.sandbox;
    if(this.testing&&this.success&&this.step.control)return this.step.control;
    return this.trial;
  }
  get baseline(){
    if(this.free)return this.marker;
    if(this.testing)return this.success&&this.step.control?this.step.initial:this.step.compare||null;
    return this.selected!==null?this.step.initial:null;
  }
  get success(){return this.selected===this.step.answer}
  get reached(){return !this.free && (this.testing?this.success:
    this.selected!==null && this.trial[this.step.key]===this.step.target)}
  get allowed(){
    if(this.free)return this.parameters.map(p=>p.key).filter(k=>k!=="d"||!this.calc)
      .concat(this.math?[]:["reverse"]);
    return this.testing||this.selected===null?[]:[this.step.key];
  }
  setMode(next){
    if(!["free","guided"].includes(next))return false;
    this.mode=next;
    return true;
  }
  resetFree(){
    this.marker=null;
    this.lockSamples=this.fromCalc;
    this.sandbox=Object.fromEntries(this.parameters.map(p=>[p.key,p.initial]));
    if(this.fromCalc)this.sandbox.k=2;
    if(!this.math)this.sandbox.reverse=false;
  }
  begin(i){
    if(!Number.isInteger(i)||i<0||i>this.course.steps.length)throw RangeError("Bước ngoài bài");
    this.index=i;
    this.step=this.course.steps[i]||this.course.practice;
    this.trial={...this.step.initial};
    this.selected=null;
  }
  predict(i){
    if(this.free||!Number.isInteger(i)||!this.step.options[i]||(this.testing?this.success:this.selected!==null))
      return false;
    this.selected=i;
    return true;
  }
  set(key,value){
    if(!this.allowed.includes(key))return false;
    if(key==="reverse"){
      if(typeof value!=="boolean")return false;
    }else{
      const p=this.parameters.find(s=>s.key===key);
      if(!p||!Number.isFinite(value))return false;
      const steps=(value-p.min)/p.step;
      if(p.values?!p.values.includes(value):(value<p.min||value>p.max||
         Math.abs(steps-Math.round(steps))>1e-8))return false;
    }
    this.data[key]=value;
    return true;
  }
  saveMarker(){
    if(!this.free)return false;
    this.marker={...this.sandbox};
    return true;
  }
  next(){
    if(!this.reached||this.testing)return false;
    this.begin(this.index+1);
    return true;
  }
}
