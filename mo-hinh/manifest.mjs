export const models = [
  {
    "id": "SIM-CHEM-001",
    "title": "Phòng Hóa học 3D Tự Do",
    "subject": "Hóa học",
    "topic": "Bàn thí nghiệm Sandbox 3D tự do mở rộng 1,88 m với 264 hóa chất thực, 224 phản ứng (gồm polymer & tơ sợi), cơ chế rót 8 trạng thái, xoay ngang/dọc điện thoại và Vi mô chuỗi polymer.",
    "method": "Khám phá tự do, bố trí nhiều bình ở góc Trên 90°, kéo giãn vùng thực hành, đối chiếu vĩ mô – vi mô chuỗi polymer – đồ thị",
    "kind": "standalone",
    "page": "lab3d/index.html",
    "source": "Mô hình TSA tự dựng bằng Blender 5.3 và Three.js (21 gói GLB gồm 20 dụng cụ + 9 hình thái rắn/polymer). Kho 224 phản ứng kiểm chứng bằng SymPy; tham chiếu OpenStax Chemistry 2e và Chemistry LibreTexts.",
    "status": "verified",
    "added": "2026-12-19",
    "focus": "Cơ chế rót 8 trạng thái có khóa mục tiêu & giọt cuối, tự thích ứng xoay dọc/ngang điện thoại, bàn 3D mở rộng 1,88 m có kéo giãn, 9 hình thái rắn/polymer 3D (Nilon-6,6, Nilon-6, PET, Nitron, Rayon), 264 hóa chất, 224 phản ứng và Vi mô đồng bộ.",
    "guide": "Chọn hóa chất rắn/lỏng/khí/polymer, kéo bình tới gần bình nhận để rót mượt (khóa mục tiêu không giật), xoay điện thoại dọc/ngang tự thích ứng, kéo giãn vách chia để mở rộng bàn 3D, khám phá tơ Nilon-6,6/Nilon-6/PET/Nitron/Rayon và chuyển sang Vi mô để so sánh trùng hợp vs trùng ngưng & cấu trúc sợi.",
    "limits": "Tính theo mô hình tỉ lượng & cân bằng lý tưởng có ghi rõ trạng thái kiểm chứng (SymPy / minh họa) và giới hạn. Tổ hợp ngoài kho 198 phản ứng chỉ trộn vật lý, không tự bịa hiện tượng. Cần WebGL 2, giữ nguyên phòng 2D dự phòng.",
    "parameters": [
      {
        "key": "tilt",
        "label": "Góc nghiêng yêu cầu (°)",
        "min": 0,
        "max": 105,
        "initial": 0,
        "step": 1
      },
      {
        "key": "speed",
        "label": "Tốc độ phát",
        "values": [
          0.25,
          0.5,
          1
        ],
        "initial": 1
      }
    ],
    "subjects": [
      "Hóa học"
    ],
    "url": "./lab3d/index.html"
  },
  {
    "id": "SIM-MATH-004",
    "title": "Chiếc đôn ngũ giác 3D",
    "subject": "Toán",
    "topic": "Xoay khối và so hai loại cạnh của thiết diện",
    "method": "Hình chiếu vuông góc, đường trung bình và chia hình",
    "kind": "standalone",
    "page": "trai-nghiem/don-ngu-giac.html",
    "source": "Mô hình dựng từ ngũ giác đều cạnh 4 dm và các trung điểm cạnh.",
    "status": "verified",
    "added": "2026-12-19",
    "focus": "Đỉnh đáy trên chiếu xuống trung điểm cạnh đáy dưới.",
    "guide": "Chọn thiết diện giữa rồi nhìn từ trên xuống.",
    "limits": "Hai mặt đáy song song, chiều cao 2√3 dm. Mô hình gợi ý hình học.",
    "parameters": [],
    "subjects": [
      "Toán"
    ],
    "url": "./trai-nghiem/don-ngu-giac.html"
  },
  {
    "id": "SIM-MATH-005",
    "title": "Mặt cắt của chiếc đôn",
    "subject": "Toán",
    "topic": "Kéo mặt cắt để quan sát năm góc của đáy",
    "method": "Hình chiếu vuông góc, đường trung bình và chia hình",
    "kind": "standalone",
    "page": "trai-nghiem/don-lat-cat.html",
    "source": "Mô hình dựng từ ngũ giác đều cạnh 4 dm và các trung điểm cạnh.",
    "status": "verified",
    "added": "2026-12-19",
    "focus": "Đỉnh đáy trên chiếu xuống trung điểm cạnh đáy dưới.",
    "guide": "Kéo thanh trượt từ đáy dưới đến nửa chiều cao.",
    "limits": "Hai mặt đáy song song, chiều cao 2√3 dm. Mô hình gợi ý hình học.",
    "parameters": [],
    "subjects": [
      "Toán"
    ],
    "url": "./trai-nghiem/don-lat-cat.html"
  },
  {
    "id": "SIM-MATH-003",
    "title": "Chia để trị trên lưới chữ L",
    "subject": "Toán",
    "topic": "Đếm hình chữ nhật và hình vuông",
    "method": "Chia trường hợp, đếm bù và nguyên lý bao hàm – loại trừ",
    "kind": "standalone",
    "page": "trai-nghiem/luoi-l.html",
    "source": "Minh họa tự dựng từ lưới ô vuông đơn vị, kiểm bằng cách duyệt các cặp góc.",
    "status": "verified",
    "added": "2026-12-16",
    "focus": "Khi chia lưới, hình nào bị bỏ sót hoặc đếm hai lần?",
    "guide": "Chọn hai góc, đổi cách chia rồi tự kiểm tra dự đoán.",
    "limits": "Chỉ đếm hình có cạnh theo đường lưới. Hình chữ nhật gồm cả hình vuông. Có lời giải mở theo yêu cầu.",
    "parameters": [],
    "subjects": [
      "Toán"
    ],
    "url": "./trai-nghiem/luoi-l.html"
  },
  {
    "id": "SIM-MATH-002",
    "title": "Quay và gập bảng 5 × 5",
    "subject": "Toán",
    "topic": "Đếm cách tô màu",
    "method": "Quỹ đạo qua phép quay, đối xứng trục",
    "kind": "standalone",
    "page": "trai-nghiem/bang-xoay.html",
    "source": "Minh họa tự dựng từ phép quay và phản xạ trên lưới vuông.",
    "status": "verified",
    "added": "2026-12-14",
    "focus": "So sánh hai nhóm ô tạo thành hai hình vuông nghiêng.",
    "guide": "Tô từng nhóm, quay bảng rồi gập thử theo một trục.",
    "limits": "Bảng vuông 5 × 5, hai màu, các ô cùng nhóm quay luôn cùng màu. Có lời giải.",
    "parameters": [],
    "subjects": [
      "Toán"
    ],
    "url": "./trai-nghiem/bang-xoay.html"
  },
  {
    "id": "SIM-MATH-001",
    "title": "Đỉnh và trục đối xứng của parabol",
    "subject": "Toán",
    "topic": "Hàm bậc hai, dạng đỉnh",
    "method": "Đổi biến, đối xứng, hoàn thành bình phương, cực trị trên đoạn, kiểm tra miền",
    "kind": "parabola",
    "source": "Hàm bậc hai dạng đỉnh, suy ra trực tiếp từ bình phương.",
    "status": "verified",
    "added": "2026-12-11",
    "focus": "Với y = a(x − h)² + k, điểm (h, k) là đỉnh. Hai điểm cách đều h theo phương ngang có cùng tung độ.",
    "guide": "Dự đoán hướng dịch của đỉnh rồi thay h. Đưa hai điểm ra xa trục, thử đổi dấu a và tìm cực trị khi x bị giới hạn.",
    "limits": "Yêu cầu a khác 0. Khi x chỉ chạy trên một đoạn, kiểm tra cả hai đầu và đỉnh nếu nằm trong đoạn. Khung nhìn chỉ hiện một phần đồ thị, tỉ lệ hai trục có thể khác nhau.",
    "parameters": [
      {
        "key": "a",
        "label": "Hệ số a",
        "values": [
          -2,
          -1,
          -0.5,
          0.5,
          1,
          2
        ],
        "initial": 1
      },
      {
        "key": "h",
        "label": "Hoành độ đỉnh h",
        "min": -3,
        "max": 3,
        "step": 0.5,
        "initial": 0
      },
      {
        "key": "k",
        "label": "Tung độ đỉnh k",
        "min": -3,
        "max": 3,
        "step": 0.5,
        "initial": 0
      }
    ],
    "subjects": [
      "Toán"
    ],
    "url": "./xem.html?id=SIM-MATH-001"
  },
  {
    "id": "SIM-PHYS-001",
    "title": "Đường đặc trưng của điện trở Ohm",
    "subject": "Vật lý",
    "topic": "Điện học, định luật Ohm",
    "method": "Tỉ lệ thuận, đọc hệ số góc, đổi trục, đơn vị, kiểm soát biến, phản ví dụ",
    "kind": "ohm",
    "source": "Định luật Ohm cho điện trở lý tưởng, U = RI.",
    "status": "verified",
    "added": "2026-12-11",
    "focus": "Đồ thị I theo U là đường thẳng qua gốc với hệ số góc 1/R khi R cố định.",
    "guide": "Giữ R ở 4 Ω, tăng U từ 4 V lên 8 V. Giữ U rồi thay R, cuối cùng đổi trục để kiểm đơn vị độ dốc.",
    "limits": "R dương, nhiệt độ và R cố định trên từng đường. Khi thay R ta chuyển sang đường khác. Không mô tả linh kiện phi tuyến, điện trở trong hoặc sự nóng lên. Chấm chuyển động minh họa chiều dòng quy ước và mức dòng tương đối, không biểu diễn vận tốc electron.",
    "parameters": [
      {
        "key": "r",
        "label": "Điện trở R (Ω)",
        "min": 2,
        "max": 12,
        "step": 1,
        "initial": 4
      },
      {
        "key": "u",
        "label": "Hiệu điện thế U (V)",
        "min": 0,
        "max": 12,
        "step": 1,
        "initial": 8
      }
    ],
    "subjects": [
      "Vật lý"
    ],
    "url": "./xem.html?id=SIM-PHYS-001"
  },
  {
    "id": "SIM-PHYS-002",
    "title": "Bể nước và bóng phao",
    "subject": "Vật lý",
    "topic": "Quang hình học, tam giác đồng dạng, tốc độ biến thiên",
    "method": "Mặt cắt qua trục, tham số hóa, đạo hàm theo thời gian",
    "kind": "standalone",
    "page": "trai-nghiem/be-nuoc-bong-phao.html",
    "status": "verified",
    "added": "2026-12-11",
    "source": "Hình học tia qua mép phao, bảo toàn thể tích và định luật Snell.",
    "focus": "Mực nước tăng đều làm giảm góc chắn của phao. Bóng co theo tỉ lệ nghịch với độ sâu.",
    "guide": "Chạy bơm, chuyển sang mặt cắt rồi so với mốc h = 2 m. Giữ h và đổi lưu lượng để tách kích thước bóng khỏi tốc độ co.",
    "limits": "Nguồn sáng điểm, bể trụ, mặt nước phẳng, phao đồng trục và trần đủ rộng. Khúc xạ là chế độ riêng.",
    "parameters": [
      {
        "key": "h",
        "label": "Mực nước h (m)",
        "min": 1,
        "max": 9.9,
        "step": 0.001,
        "initial": 2
      },
      {
        "key": "R",
        "label": "Bán kính bể R (m)",
        "min": 3,
        "max": 9,
        "step": 0.25,
        "initial": 6
      },
      {
        "key": "r",
        "label": "Bán kính phao r (m)",
        "min": 0.5,
        "max": 5.95,
        "step": 0.05,
        "initial": 2
      },
      {
        "key": "q",
        "label": "Lưu lượng Q/π (m³/phút)",
        "min": 0,
        "max": 36,
        "step": 0.5,
        "initial": 18
      },
      {
        "key": "Z",
        "label": "Độ cao trần Z (m)",
        "min": 6,
        "max": 14,
        "step": 0.25,
        "initial": 10
      }
    ],
    "subjects": [
      "Vật lý"
    ],
    "url": "./trai-nghiem/be-nuoc-bong-phao.html"
  },
  {
    "id": "SIM-LEGACY-001",
    "title": "Phòng Thí Nghiệm Hóa Học Ảo — ChemLab Studio",
    "subjects": [
      "Hóa học"
    ],
    "topic": "Thí nghiệm ảo",
    "method": "Quan sát, theo dõi đường đi của khí",
    "source": "Trang ChemLab Studio trong kho gốc.",
    "status": "legacy_unreviewed",
    "focus": "Bố trí dụng cụ và theo dõi đường dẫn khí giữa các bình.",
    "parameters": [
      "Bình nguồn",
      "Bình đích"
    ],
    "guide": "Trong chế độ nối ống, lần lượt chọn bình nguồn và bình đích.",
    "limits": "Dùng để quan sát bố trí ảo. Kết quả phản ứng của trang gốc chưa được kiểm chứng lại trong V1.1.",
    "url": "../phong-thi-nghiem-hoa-hoc-ao.html"
  },
  {
    "id": "SIM-LEGACY-002",
    "title": "Định luật bức xạ Stefan-Boltzmann",
    "subjects": [
      "Vật lý"
    ],
    "topic": "Bức xạ nhiệt",
    "method": "Kiểm soát biến, so sánh theo lũy thừa",
    "source": "Trang Stefan-Boltzmann trong kho gốc.",
    "status": "legacy_unreviewed",
    "focus": "Quan hệ giữa nhiệt độ và bức xạ nhiệt.",
    "parameters": [
      "Nhiệt độ khối đồng T"
    ],
    "guide": "Đổi thanh nhiệt độ T và quan sát kết quả khi giữ nguyên các thanh khác.",
    "limits": "Các giả thiết và số liệu của trang gốc chưa được kiểm chứng lại trong V1.1.",
    "url": "../dinh-luat-buc-xa-stefan-boltzmann.html"
  },
  {
    "id": "SIM-LEGACY-003",
    "title": "Dạ dày – Trào ngược GERD & Thoát vị hoành",
    "subjects": [
      "Sinh học",
      "Hóa học"
    ],
    "topic": "Hệ tiêu hóa",
    "method": "Mô hình hóa cơ chế, kiểm soát biến",
    "source": "Trang dạ dày và trào ngược trong kho gốc.",
    "status": "legacy_unreviewed",
    "focus": "Minh họa vị trí dạ dày và cơ chế trào ngược.",
    "parameters": [
      "pH dịch vị",
      "Áp lực cơ thắt LES"
    ],
    "guide": "Thay đổi từng thanh pH hoặc áp lực cơ thắt và quan sát minh họa.",
    "limits": "Mô hình minh họa. Các tham số và kết quả lâm sàng chưa được kiểm chứng lại trong V1.1.",
    "url": "../da-day-trao-nguoc-gerd-thoat-vi-hoanh.html"
  },
  {
    "id": "SIM-LEGACY-004",
    "title": "Thí nghiệm giao thoa sóng Young",
    "subjects": [
      "Vật lý"
    ],
    "topic": "Giao thoa sóng",
    "method": "Kiểm soát biến, so sánh khoảng vân",
    "source": "Trang thí nghiệm Young trong kho gốc.",
    "status": "legacy_unreviewed",
    "focus": "Mối liên hệ giữa bước sóng ánh sáng và hình vân giao thoa.",
    "parameters": [
      "Bước sóng λ"
    ],
    "guide": "Điều chỉnh bước sóng và quan sát hình vân trên màn.",
    "limits": "Giả thiết quang học và kết quả định lượng của trang gốc chưa được kiểm chứng lại trong V1.1.",
    "url": "../giao%20thoa%20s%C3%B3ng%20young.html"
  }
];
