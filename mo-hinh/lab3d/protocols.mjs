import {sample,neutralize,readout,pH,transfer,concentration,reactions,gasStep,dissolve,agcl,mass,daniell} from '../chem/engine.mjs';
import {references} from '../chem/sources.mjs';
import {discharge,retained,clamp,pourAngle} from './fluid/hydro.mjs';

export const activities={
 mix:{name:'Axit, bazơ và màu chỉ thị',short:'Trộn dung dịch',group:'Axit – bazơ',icon:'drop',rule:'neutral',
    a:'NaOH',b:'HCl',stock:'0,010 M',A:'beaker-250',B:'erlenmeyer-250',amount:100,base:100,M:.01,indicator:'btb',
    key:'pH',min:0,max:14,unit:'',digits:2,xlabel:'NaOH đã rót (mL)',legend:'Chỉ thị bromothymol blue (BTB)',
    question:'Khi trộn hết hai phần bằng nhau, màu nào sẽ chiếm ưu thế?',
    options:['Vàng','Xanh lục','Xanh lam'],solution:1,
    explain:'Hai dung dịch có cùng nồng độ và cùng thể tích. H⁺ và OH⁻ trung hòa theo tỉ lệ 1 ∶ 1. Ở 25 °C, pH tiến về 7 và hai dạng của BTB cùng tồn tại, tạo màu xanh lục.',
    caveat:'Màu mô phỏng theo tỉ lệ hai dạng chỉ thị, pKa ≈ 7,1. pH là giá trị sau khi trộn đều. Vân màu chỉ minh họa vùng đang trộn.',reference:references.btb,
    hint:'Kéo cốc A tới miệng bình B và giữ để rót. Thả tay để dừng.'},
 titrate:{name:'Chuẩn độ axit mạnh',short:'Chuẩn độ',group:'Axit – bazơ',icon:'drop',rule:'neutral',
    a:'NaOH',b:'HCl',stock:'NaOH 0,010 M',A:'burette-50',B:'beaker-250',amount:50,base:25,M:.01,indicator:'phenol',
    key:'pH',min:0,max:14,unit:'',digits:2,xlabel:'NaOH đã thêm (mL)',legend:'Phenolphthalein',
    question:'So với điểm tương đương, màu hồng đầu tiên xuất hiện khi nào?',
    options:['Trước','Trùng khít','Sau'],solution:2,
    explain:'Điểm tương đương thỏa n(OH⁻) = n(H⁺) ban đầu. pH bằng 7 ở 25 °C. Phenolphthalein chuyển từ không màu sang hồng trong khoảng pH 8,2–10,0. Một lượng nhỏ bazơ dư đã đủ làm đổi màu.',
    caveat:'Giới hạn nhìn thấy màu còn phụ thuộc lượng chỉ thị, ánh sáng và cỡ giọt. Vạch màu đánh dấu ngưỡng quy ước pH 8,2.',reference:references.indicator,
    hint:'Chạm khóa xanh để mở hoặc đóng. Dòng tự dừng ở điểm tương đương. Thử thêm từng giọt.'},
 precip:{name:'Khi nào xuất hiện kết tủa?',short:'Kết tủa AgCl',group:'Cân bằng',icon:'flask',rule:'agcl',
    a:'NaCl',b:'AgNO3',labelB:'AgNO₃',stock:'25 °C',A:'beaker-250',B:'erlenmeyer-250',amount:100,base:100,M:.01,
    key:'AgCl rắn',min:0,max:150,ticks:[0,30,60,90,120,150],unit:'mg',digits:2,xlabel:'NaCl đã rót (mL)',chart:'Khối lượng kết tủa',legend:'Ksp = 1,8 × 10⁻¹⁰',
    question:'Trong mô hình cân bằng, điều kiện để bắt đầu tạo AgCl rắn là gì?',
    options:['Q < Ksp','Q = Ksp','Q > Ksp'],solution:2,
    explain:'So tích nồng độ ban đầu sau pha loãng Q = [Ag⁺][Cl⁻] với Ksp. Nếu Q lớn hơn Ksp, AgCl kết tủa cho đến khi tích ion còn lại bằng Ksp. Có thể vẫn còn cả hai ion trong dung dịch.',
    caveat:'Lượng AgCl đổi theo cân bằng. Độ đục và tốc độ lắng là minh họa, hạt nhỏ có thể khó quan sát.',reference:references.precip,
    hint:'So sánh hai mức nồng độ. Theo dõi lượng chất rắn và thử khuấy phần đã lắng.'},
 gas:{name:'Nhiệt độ và tốc độ sinh khí',short:'Tốc độ sinh khí',group:'Động học',icon:'atom',rule:'gas',
    a:'NaHCO3',labelA:'NaHCO₃',b:'HCl',stock:'0,050 M',A:'beaker-250',B:'erlenmeyer-250',amount:60,base:100,M:.05,
    key:'CO₂',min:0,max:3,ticks:[0,.75,1.5,2.25,3],unit:'mmol',digits:2,xmax:60,xlabel:'Thời gian từ khi trộn (s)',chart:'Lượng khí tích lũy',legend:'Mô hình tốc độ biểu kiến',
    question:'Cùng lượng chất, tăng nhiệt độ làm thay đổi đại lượng nào trong mô hình này?',
    options:['Tốc độ ban đầu','Lượng khí tối đa'],solution:0,
    explain:'Khi nhiệt độ tăng, hằng số tốc độ tăng theo Arrhenius. Tốc độ còn phụ thuộc lượng chất đang có trong bình. So sánh ở cùng cách rót và cùng thời điểm. Tổng lượng khí giới hạn bởi số mol HCO₃⁻.',
    caveat:'k₂₅ = 0,17 s⁻¹ và Ea = 35 kJ/mol là tham số minh họa. Coi CO₂ thoát hết. Không quy đổi số bọt thành số mol.',reference:references.arrhenius,
    hint:'Chọn nhiệt độ, rót hết và so lượng CO₂ ở cùng thời điểm giữa hai lượt.'},
 heat:{name:'Nhiệt lượng khi trung hòa',short:'Nhiệt hóa học',group:'Năng lượng',icon:'heat',rule:'neutral',thermal:true,
    a:'NaOH',b:'HCl',stock:'0,50 M',A:'beaker-250',B:'beaker-250',amount:100,base:100,M:.5,
    key:'Nhiệt tỏa',min:24,max:30,ticks:[24,26,28,30],unit:'kJ',digits:2,xlabel:'NaOH đã rót (mL)',chart:'Nhiệt độ dung dịch (°C)',legend:'ΔH ≈ −57,9 kJ/mol',
    question:'Với phản ứng tỏa nhiệt trong bình cách nhiệt, nhiệt độ dung dịch sẽ thế nào?',
    options:['Tăng','Giảm','Giữ nguyên'],solution:0,
    explain:'Nhiệt dung dịch nhận được bằng −ξΔH. Nhiệt độ tăng theo ΔT = Q/(mc). Khi rót tiếp, phần dung dịch mới ở 25 °C cũng góp vào nhiệt dung và làm thay đổi nhiệt độ trung bình.',
    caveat:'Coi khối lượng riêng là 1 g/mL, c = 4,184 J/(g·K). Bỏ qua nhiệt dung bình, nhiệt pha loãng và thất thoát nhiệt.',reference:references.heat,
    hint:'Quan sát nhiệt kế và nhiệt tỏa ra khi thay đổi lượng dung dịch đã rót.'},
 salt:{name:'Độ tan và lượng muối còn lại',short:'Hòa tan NaCl',group:'Độ tan',icon:'flask',rule:'salt',
    a:'H2O',labelA:'Nước',b:'NaCl',stock:'25 °C',A:'beaker-250',B:'beaker-250',amount:100,base:100,M:0,
    key:'NaCl rắn',min:0,max:10,ticks:[0,2.5,5,7.5,10],unit:'g',digits:2,xmax:40,xlabel:'Thời gian từ khi thêm nước (s)',chart:'Khối lượng chưa tan',legend:'45 g NaCl trong 100 g nước ban đầu',
    question:'Chỉ khuấy bình đang bão hòa, giữ nguyên nhiệt độ và lượng nước. Phần muối dư có tan hết?',
    options:['Có','Không'],solution:1,
    explain:'Ở 25 °C, lấy gần đúng 36 g NaCl trên 100 g nước. Ban đầu còn 9 g rắn. Khuấy làm hệ đạt cân bằng nhanh hơn. Muốn hòa tan hết lượng dư, mô hình cần thêm ít nhất 25 g nước.',
    caveat:'Lấy thể tích nước làm đại diện thể tích, tốc độ hòa tan được phóng nhanh. Lớp hạt đáy không theo kích thước thực.',reference:references.precip,
    hint:'Khuấy trước khi thêm nước. Sau đó rót từng phần và xem khối lượng muối rắn còn lại.'},
 dye:{name:'Khuếch tán và khuấy trộn',short:'Khuếch tán màu',group:'Vận chuyển chất',icon:'stir',rule:'dye',
    a:'dye',labelA:'Chất màu',b:'H2O',labelB:'Nước',stock:'25 °C',A:'beaker-250',B:'beaker-250',amount:30,base:150,M:.01,
    key:'Độ đều',min:0,max:100,ticks:[0,25,50,75,100],unit:'%',digits:1,xmax:45,xlabel:'Thời gian từ khi trộn (s)',chart:'Mức đồng đều ước tính',legend:'Chất màu giả định',
    question:'Ở cùng thể tích đã rót, khuấy làm thay đổi điều gì?',
    options:['Tốc độ trộn','Tổng số mol'],solution:0,
    explain:'Chất màu lan từ vùng đậm sang vùng nhạt. Khuấy tạo dòng đối lưu giúp trộn nhanh mà vẫn giữ tổng số mol. So màu ở cùng lượng chất và cùng chiều dài đường truyền sáng.',
    caveat:'Mức đồng đều là chỉ số mô hình, độ không đều giảm theo hàm mũ và tăng khi có thêm màu. Dùng ε = 210 L/(mol·cm), ℓ = 1 cm cho kênh màu đại diện.',reference:references.kinetics,
    hint:'Rót chất màu rồi quan sát. Đặt lại và thử khuấy để so sánh thời gian trộn.'},
 cell:{name:'Pin điện hóa Daniell',short:'Pin Daniell',group:'Điện hóa',icon:'bolt',rule:'cell',
    a:'ZnSO4',b:'CuSO4',labelA:'ZnSO₄',labelB:'CuSO₄',stock:'25 °C',A:'beaker-250',B:'beaker-250',amount:100,base:100,M:1,
    key:'Suất điện động',min:1,max:1.2,ticks:[1,1.05,1.1,1.15,1.2],unit:'V',digits:3,xmin:-3,xmax:3,xlabel:'log₁₀ ([Zn²⁺] / [Cu²⁺])',chart:'Thế pin lý tưởng (V)',legend:'Anot Zn (−) · Catot Cu (+)',
    question:'Giữ [Cu²⁺] cố định và tăng [Zn²⁺]. Suất điện động thay đổi ra sao?',
    options:['Tăng','Giảm','Không đổi'],solution:1,
    explain:'Zn bị oxi hóa, Cu²⁺ bị khử. Cầu muối cho ion di chuyển để duy trì cân bằng điện tích. Ở 25 °C, E ≈ 1,10 − 0,02958 log₁₀([Zn²⁺]/[Cu²⁺]). Khi nhấc cầu muối, không suy ra điện thế bằng 0.',
    caveat:'Số đo chỉ hiển thị khi hai điện cực nhúng trong hai dung dịch riêng và cầu muối nối cả hai nửa pin. Vôn kế coi như có điện trở rất lớn.',reference:references.cell,
    hint:'Nhấc cầu muối hoặc thay nồng độ từng nửa pin để quan sát số chỉ của vôn kế.'}
};
const lerp=(a,b,x)=>a+(b-a)*x;
// Suppress accumulated roundoff at half steps such as 2.895 kJ. Never feed this back into chemistry.
export const fmt=(n,d=1)=>Number.isFinite(n)?(n+Math.sign(n)*1e-11).toFixed(d).replace('.',','):'—';
export const eased=(a,b,dt,s=8)=>Math.abs(a-b)<.0001?b:lerp(a,b,1-Math.exp(-s*dt));
export class Bench {
 constructor(id='mix',settings={}){
   this.id=id;
   this.spec=activities[id];
   const p=this.spec;
   this.time=0;this.poured=0;this.angle=0;this.targetAngle=0;this.mode='rest';
   this.wave=0;this.stir=0;this.unmixed=0;this.cloud=0;this.settled=0;this.flow=0;this.gasRate=0;
   this.history=[];this.lastRecord=-Infinity;this.paused=false;this.speed=1;
   this.bridge=true;this.electrodes=true;this.valve=0;this.pending=0;this.stopAt=Infinity;this.elapsed=0;this.crossing=null;
   this.settings={...settings};
   this.temp=settings.temp??25; this.total=p.amount+p.base;
   this.a=sample(p.amount,{[p.a]:settings.ma??p.M},{capacity:p.A==='burette-50'?50:250,temp:this.temp,indicator:p.indicator==='btb'?'btb':'none'});
   this.b=sample(p.base,{[p.b]:settings.mb??p.M},{temp:this.temp,indicator:p.indicator});
   if(id==='dye')this.b.aq={};
   if(id==='salt'){this.b.aq.NaCl=36/58.44;this.b.solid.NaCl=9/58.44;this.settled=1}
   this.initialA={...this.a.aq};this.initialB={...this.b.aq};
   this.sourceColor=readout(this.a);
   this.display=readout(this.b);
   this.log(true);
 }
 get activity(){return this.spec}
 get equation(){return reactions[this.spec.rule].equation}
 get status(){return reactions[this.spec.rule].status}
 get full(){return this.b.ml>=this.b.capacity-1e-7}
 get empty(){return this.a.ml<=1e-12}
 get moving(){return this.mode!=='rest'||this.angle>.0001}
 get evolving(){
   return (this.poured>0&&this.elapsed<(this.spec.xmax||0)&&['gas','dye','salt'].includes(this.id))||
    this.cloud>.001||this.pending>0||this.gasRate>.000001||
    this.id==='gas'&&Math.min(this.b.aq.HCl||0,this.b.aq.NaHCO3||0)>1e-9||
    this.id==='salt'&&this.poured>0&&this.b.solid.NaCl>1e-8&&this.b.aq.NaCl<.36*this.b.ml/58.44-1e-8;
 }
 get equivalence(){return this.id==='titrate'?this.spec.amount*this.initialB.HCl/this.initialA.NaOH:0}
 get indicatorThreshold(){
   const h=10**(-8.2),excess=1e-14/h-h;
   return (this.initialB.HCl*1000+excess*this.spec.base)/(this.spec.M-excess);
 }
 get value(){
   const {b,a}=this;
   switch(this.id){
    case 'heat':return b.heat/1000;
    case 'precip':return mass(b.solid.AgCl||0,143.32)*1000;
    case 'gas':return (b.gas.CO2||0)*1000;
    case 'salt':return mass(b.solid.NaCl||0,58.44);
    case 'dye':return this.poured>0?Math.max(0,100*(1-this.unmixed)):0;
    case 'cell':return this.bridge&&this.electrodes?daniell(concentration(a.aq.ZnSO4,a.ml),concentration(b.aq.CuSO4,b.ml)):null;
    default:return pH(b);
   }
 }
 get x(){
   if(['gas','dye','salt'].includes(this.id))return this.elapsed;
   if(this.id==='cell')return Math.log10(this.a.aq.ZnSO4/this.b.aq.CuSO4);
   return this.poured;
 }
 get y(){return this.id==='heat'?this.b.temp:this.value}
 get hasEvidence(){
   switch(this.id){
    case 'cell':return this.history.length>1;
    case 'titrate':return this.crossing!==null;
    case 'gas':return this.elapsed>=3;
    case 'dye':return this.poured>0&&this.stir>0||this.elapsed>6;
    case 'salt':return this.stir>0||this.poured>0;
    case 'mix':return this.empty;
    default:return this.poured>0;
   }
 }
 get note(){
   if(this.paused)return 'Đang tạm dừng. Bấm tiếp tục để thao tác.';
   if(this.id==='cell')return this.value===null?'Mạch hở. Cần hai điện cực và cầu muối nhúng trong dung dịch.':this.spec.hint;
   if(this.id==='titrate'){
    if(this.mode==='valve')return 'Đang nhỏ NaOH. Đóng khóa để dừng, dùng giọt 0,05 mL để chỉnh tinh.';
    if(Math.abs(this.poured-this.equivalence)<1e-7)return 'Hai chất vừa đủ. Đọc pH và thử thêm một giọt để quan sát chỉ thị.';
    if(this.crossing!==null)return 'Đã vượt ngưỡng pH 8,2. Đối chiếu với thể tích tại điểm tương đương.';
    return this.spec.hint;
   }
   if(this.id!=='mix'){
     if(this.flow)return 'Đang rót. Bấm dừng để giữ lại phần dung dịch trong A.';
     if(this.empty)return {precip:'Quan sát lớp kết tủa. Khuấy và theo dõi quá trình lắng trở lại.',gas:'So độ dốc đường cong giữa đầu và cuối quá trình.',salt:'So khối lượng NaCl rắn còn lại với lượng nước đã thêm.',dye:'Quan sát vân màu và thử khuấy để tăng tốc độ trộn.',heat:'Đối chiếu nhiệt tỏa ra với nhiệt độ cuối của hỗn hợp.'}[this.id];
     return this.spec.hint;
   }
   if(this.full)return 'Bình B đã đầy. Phần còn lại được giữ trong A.';
   if(this.empty)return this.unmixed>.02?'Đã rót hết. Khuấy nhẹ để màu đồng nhất.':'Đã trộn xong. Đối chiếu màu với pH trên đồ thị.';
   if(this.mode==='tilt'&&this.angle>.02&&!this.flow)return 'Chưa chạm miệng cốc. Tăng góc nghiêng để rót tiếp.';
   if(this.flow)return 'Đang rót từ A sang B. Theo dõi mực chất lỏng và pH.';
   return this.spec.hint;
 }
 setAngle(deg){
   if(this.empty||this.full||this.paused)return;
   if(this.id==='titrate'){this.openValve(deg/100);return}
   this.targetAngle=clamp(deg,0,105)*Math.PI/180;
   this.mode=deg>0?'tilt':'rest';this.stopAt=Infinity;
 }
 start(){
   if(this.empty||this.full||this.paused)return;
   if(this.id==='titrate'){this.openValve(.85);return}
   if(this.id==='cell')return;
   this.mode='pour';this.targetAngle=1.83;this.stopAt=Infinity;
 }
 openValve(fraction,requested=Infinity){
   if(this.id!=='titrate'||this.empty||this.paused)return;
   this.valve=clamp(fraction,0,1);
   this.single=requested===.05;this.dropProgress=0;
   this.mode=this.valve>0?'valve':'rest';
   this.stopAt=Math.min(this.spec.amount,this.poured+requested);
   if(requested===Infinity&&this.poured<this.equivalence-1e-8)this.stopAt=this.equivalence;
 }
 stop(){this.mode='rest';this.valve=0;this.targetAngle=0;this.flow=0;this.stopAt=Infinity}
 configureCell(zn,cu){
   this.a.aq.ZnSO4=zn*this.a.ml/1000;this.b.aq.CuSO4=cu*this.b.ml/1000;
   this.display=readout(this.b);this.log(true);
 }
 mix(){if(!this.paused){this.stir=1;this.wave=.93}}
 log(force=false){
   const x=this.x,y=this.y;
   if(!Number.isFinite(x)||!Number.isFinite(y))return;
   const last=this.history.at(-1);
   if(last&&last.x===x&&last.y===y)return;
   if(!force&&last&&this.time-this.lastRecord<.09&&Math.abs(y-last.y)<.04)return;
   this.lastRecord=this.time;
   this.history.push({x,y,ml:this.b.ml,time:this.time,temp:this.b.temp,extent:this.b.extent,measured:this.value});
   if(this.history.length>500)this.history=this.history.filter((v,i)=>i%2===0||i>450);
 }
 dose(ml){
   const previous=this.b.ml;
   const moved=transfer(this.a,this.b,ml);
   if(!moved)return 0;
   this.poured+=moved;
   this.unmixed=this.id==='dye'?Math.min(1,this.unmixed+2*moved/this.poured):Math.min(1,this.unmixed+3*moved/Math.max(1,previous));
   this.wave=Math.min(.88,this.wave+moved*.22);
   if(this.spec.rule==='neutral')neutralize(this.b,this.spec.thermal);
   if(this.id==='precip'){
     const delta=agcl(this.b);
     this.cloud=clamp(this.cloud*(1-delta/Math.max(this.b.extent,1e-20))+delta/Math.max(this.b.extent,1e-20),0,1);
   }
   if(this.id==='titrate'&&this.crossing===null&&this.value>=8.2)this.crossing=this.poured;
   this.display=readout(this.b);
   this.log(this.full||this.empty);
   return moved;
 }
 step(dt,profile,ready=true){
   if(this.paused||dt<=0)return;
   dt=Math.min(.08,dt)*this.speed;
   this.time+=dt;
   this.flow=0;
   if(this.id==='cell')return;
   if(this.mode==='valve'){
     if(this.single)this.dropProgress=Math.min(1,this.dropProgress+dt/.32);
     const requested=this.single?(this.dropProgress<1?0:this.stopAt-this.poured):Math.min(this.stopAt-this.poured,this.valve*5*dt);
     if(requested>0)this.flow=this.dose(requested)/dt;
     if(this.empty||this.poured>=this.stopAt-1e-9){this.stop();this.log(true)}
   }
   const prev=this.angle;
   let wanted=ready?this.targetAngle:0;
   // Limit angular velocity by the level at the lip so water cannot hang in an inverted cup.
   if(wanted>0&&this.a.ml>0){
     const leadingVolume=Math.max(0,this.a.ml-Math.min(6,this.a.ml*.45));
     wanted=Math.min(wanted,pourAngle(profile,leadingVolume)+.04);
   }
   const travel=dt*(wanted>this.angle?1.35:3.8);
   this.angle+=clamp(wanted-this.angle,-travel,travel);
   this.angleWave=clamp(Math.abs(this.angle-prev)*18+(this.angleWave||0)*Math.exp(-6*dt),0,1);
   if(this.mode!=='rest'&&this.mode!=='valve'&&ready&&this.angle>0){
     const ml=discharge(profile,this.angle,this.a.ml,dt,39);
     if(ml>0)this.flow=this.dose(ml)/dt;
     if(this.empty||this.full||this.poured>=this.stopAt){this.stop();this.log(true)}
   }
   this.stir=Math.max(0,this.stir-dt*.365);
   this.unmixed*=Math.exp(-((this.id==='dye'?.095:.62)+4*this.stir)*dt);
   if(this.poured>0)this.elapsed+=dt;
   if(this.id==='precip'){
     if(this.stir>.01&&this.b.extent>1e-12)this.cloud=Math.min(1,this.cloud+dt*this.stir*4);
     this.cloud*=Math.exp(-.48*dt);this.settled=(1-this.cloud)*clamp(this.value/100,0,1);
   }else if(this.id==='gas'){
     const n=gasStep(this.b,dt);
     this.gasRate=n/dt;
   }else if(this.id==='salt'){
     dissolve(this.b,dt,this.stir);
     this.settled=clamp(this.value/9,0,1);
   }
   this.wave*=Math.exp(-3.1*dt);
   this.log();
 }
}
