import * as T from 'three';
import {makeRenderer,loadGlass,treatGlass,catalogue} from './assets.mjs';
const tips={
 'beaker-250':'Miệng có mỏ giúp định hướng dòng rót. Vạch cốc chỉ dùng ước lượng thể tích.',
 'erlenmeyer-250':'Đáy rộng, cổ hẹp. Cùng một thể tích thêm vào, mực chất lỏng dâng nhanh hơn ở gần cổ.',
 'burette-50':'Vạch 0 ở trên, số đọc tăng dần về phía khóa. Thể tích đã cấp bằng số đọc cuối trừ số đọc đầu.',
 'tube-20':'Đáy cong làm quan hệ giữa chiều cao và thể tích thay đổi khi lượng chất lỏng rất ít.',
 'pipette-10':'Phần bầu chứa phần lớn chất lỏng. Cổ hẹp giúp nhận ra thay đổi nhỏ của mực chất lỏng.',
 'flask-100':'Thân cầu có đáy cong. Đừng suy ra thể tích từ chiều cao bằng công thức hình trụ.',
 'volumetric-100':'Vạch màu trên cổ đánh dấu thể tích danh định. Mắt đọc ngang mặt khum để tránh thị sai.',
 stand:'Đế đỡ thanh trụ và hai kẹp. Trục buret cần giữ thẳng đứng khi đọc thể tích.',
 lamp:'Bấc nối với bình nhiên liệu. Dụng cụ này chỉ dùng để nhận diện cấu tạo trong mô hình.',
 delivery:'Hai đầu ống là đường dẫn khí. Hình dáng chữ U không cho biết bên trong có chất gì.',
 thermometer:'Sự giãn nở của cột chất lỏng biểu diễn thay đổi nhiệt độ. Thang vạch ở đây chỉ để minh họa.',
 balance:'Mặt đĩa đỡ mẫu, màn hình hiển thị khối lượng. Đây là mô hình cấu tạo.',
 'ph-meter':'Đầu dò tiếp xúc dung dịch và màn hình hiển thị pH. Giá trị pH không có đơn vị.',
 daniell:'Vôn kế nối hai điện cực kim loại bằng dây dẫn. Cầu muối tạo đường dẫn ion giữa hai nửa pin.',
 'gasjar-250':'Bình thu khí miệng loe dày, dùng thu và thử khí dẫn từ ống thủy tinh.',
 'bottle-100':'Chai thuốc thử cổ hẹp có nhãn, giúp bảo quản và rót hóa chất lên bàn thí nghiệm.',
 stopper:'Nút cao su đậy kín miệng bình, có lỗ gắn ống dẫn khí khi điều chế khí.',
 'dish-50':'Chén/đĩa phản ứng miệng rộng dùng cho chất rắn, phản ứng nhiệt nhôm hoặc cô cạn kết tinh.',
 'cylinder-100':'Ống đong chia vạch 100 mL có chân đế rộng và vạch men nung giúp đong thể tích chất lỏng chính xác.',
 'funnel-75':'Phễu thủy tinh 60° kèm giấy lọc đặt trên bình hứng để lọc tách kết tủa rắn ra khỏi dịch lọc.',
 'solid-forms':'Bộ 9 hình thái chất rắn & polymer dựng bằng Blender: đinh sắt, dây đồng xoắn, lá nhôm nhăn, cục than, tinh thể muối, bột mịn, hạt kim loại, bó sợi polymer (Nilon/PET/Nitron/Rayon) và màng nhựa polymer (PE/PP/PVC/PS/PMMA).'
};
export async function showGallery(world,dialog){
 const library=await catalogue();
 dialog('Dụng cụ 3D',`<div id="shelf">
  <select aria-label="Chọn dụng cụ">${library.map(m=>'<option value="'+m.id+'">'+m.name_vi+'</option>').join('')}</select>
  <div class="turntable"><canvas aria-label="Kéo để xoay dụng cụ" tabindex="0"></canvas>
   <button id="focus-part" class="line-btn" hidden>Xem khóa</button></div>
  <div><button id="previous" class="line-btn">Trước</button><span id="ordinal"></span><button id="next" class="line-btn">Sau</button></div>
  <label>Phóng to<input aria-label="Độ phóng đại" type="range" min="1" max="2.6" step="0.1" value="1"></label>
  <p id="tip"></p><small>Kéo để xoay, dùng phím mũi tên hoặc thanh phóng to. Kích thước hiển thị được căn riêng cho mỗi mẫu.</small>
 </div>`);
 const doc=document.querySelector('#shelf'),canvas=doc.querySelector('canvas'),select=doc.querySelector('select'),zoom=doc.querySelector('input');
 const camera=new T.PerspectiveCamera(26,1,.0005,5),renderer=makeRenderer(canvas),scene=new T.Scene();
 const pivot=new T.Group();
 const focus=doc.querySelector('#focus-part');
 scene.environment=world.scene.environment;
 scene.environmentIntensity=.66;
 const light=new T.DirectionalLight(0xeaffff,2.2);
 light.position.set(-1,3,2);
 scene.add(pivot,light,new T.HemisphereLight(0xf6f9ff,0x668c9d,1.1));
 renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
 let token=0,closed=false;
 const draw=()=>{
   if(closed||!canvas.clientWidth)return;
   const width=canvas.clientWidth,height=canvas.clientHeight;
   if(Math.abs(canvas.width-width*renderer.getPixelRatio())>=1||Math.abs(canvas.height-height*renderer.getPixelRatio())>=1)renderer.setSize(width,height,false);
   camera.aspect=width/height;
   camera.position.set(0,.025,.55/Math.min(1,camera.aspect));camera.lookAt(0,0,0);
   camera.zoom=Number(zoom.value);camera.updateProjectionMatrix();
   renderer.render(scene,camera);
 };
 const resize=new ResizeObserver(draw);resize.observe(canvas);
 const choose=async index=>{
   const request=++token;
   select.selectedIndex=(index+library.length)%library.length;
   const spec=library[select.selectedIndex],model=treatGlass(await loadGlass(spec.id),world.film);
   if(request!==token||closed)return;
   const box=new T.Box3().setFromObject(model);
   const size=box.getSize(new T.Vector3());
   const center=box.getCenter(new T.Vector3());
   const handle=model.getObjectByName('Stopcock');
   const origin=model.position.clone();
   const valve=handle?.getWorldPosition(new T.Vector3());
   model.position.sub(center);
   focus.hidden=!valve;
   zoom.max=valve?'7':'2.6';
   let close=false;
   focus.textContent='Xem khóa';
   focus.onclick=()=>{
    close=!close;
    focus.textContent=close?'Toàn bộ':'Xem khóa';
    model.position.copy(origin).sub(close?valve:center);
    zoom.value=close?5.3:1;
    pivot.rotation.set(.17,-.3,0);
    draw();
   };
   pivot.clear();pivot.add(model);
   pivot.scale.setScalar(.19/Math.max(size.x,size.y,size.z));
   pivot.rotation.set(.17,-.3,0);zoom.value=1;
   doc.querySelector('#ordinal').textContent=(select.selectedIndex+1)+' / '+library.length;
   doc.querySelector('#tip').textContent=tips[spec.id];
   canvas.dataset.asset=spec.id;draw();
 };
 select.onchange=()=>choose(select.selectedIndex);
 doc.querySelector('#previous').onclick=()=>choose(select.selectedIndex-1);
 doc.querySelector('#next').onclick=()=>choose(select.selectedIndex+1);
 zoom.oninput=draw;
 let prev;
 const turn=(x,y)=>{pivot.rotation.y+=x*.012;pivot.rotation.x=T.MathUtils.clamp(pivot.rotation.x+y*.01,-1.4,1.4);draw()};
 canvas.onpointerdown=e=>{prev=e;canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)&&prev){turn(e.clientX-prev.clientX,e.clientY-prev.clientY);prev=e}};
 canvas.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();turn(e.key==='ArrowRight'?20:e.key==='ArrowLeft'?-20:0,e.key==='ArrowUp'?-16:e.key==='ArrowDown'?16:0)}};
 doc.closest('dialog').addEventListener('close',()=>{closed=true;resize.disconnect();renderer.dispose();renderer.forceContextLoss();doc.remove()},{once:true});
 await choose(0);
}
