Mỗi khi người dùng gửi code HTML mô hình 3D hoặc yêu cầu tạo mô hình mới:
1. Lưu code thành một file .html độc lập ngay tại thư mục gốc, đặt tên không dấu nối bằng dấu gạch ngang.
2. Mở file index.html và tự động chèn thêm thẻ <a class='card' href='ten-file.html'><span class='tag'>[Môn học]</span><div class='title'>[Tên mô hình]</div></a> vào ngay bên dưới dòng <!-- Dán các thẻ mô hình mới vào dưới dòng này -->.
3. Trên Windows PowerShell, chạy lần lượt từng lệnh riêng lẻ (không dùng &&):
   - git add .
   - git commit -m 'Them mo hinh moi'
   - git push
4. Báo lại đường link https://trungnihboss.github.io/Khoa-hoc-TSA-3D/ sau khi đẩy xong.
