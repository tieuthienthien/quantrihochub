# Bật đăng nhập và bảng xếp hạng chung

Khi `config.js` còn để trống, tài khoản và bảng xếp hạng chỉ nằm trên từng máy (dùng để xem thử). Làm 4 bước dưới đây để cả lớp đua chung.

## 1. Tạo máy chủ (Google Sheet + Apps Script)
1. Vào https://sheets.new, đặt tên ví dụ "QTH máy chủ". Dùng sheet mới, đừng dùng chung với web XSTK.
2. Chọn **Tiện ích mở rộng → Apps Script**, xóa mã có sẵn, dán toàn bộ `Code.gs` vào rồi bấm Lưu.
3. Bấm biểu tượng bánh răng (**Cài đặt dự án**) → **Thuộc tính tập lệnh** → thêm `ADMIN_KEY`, giá trị là mã quản trị dài, khó đoán do bạn tự đặt.

## 2. Triển khai
1. **Triển khai → Tùy chọn triển khai mới → loại: Ứng dụng web**.
2. Thực thi dưới tên: **Tôi**. Người có quyền truy cập: **Bất kỳ ai**.
3. Cấp quyền khi Google hỏi (cần quyền dùng Sheet và gửi email mã xác nhận).
4. Copy link có đuôi `/exec`.

## 3. Dán link vào config.js
```js
window.QTH_API = 'https://script.google.com/macros/s/....../exec';
```

## 4. Đưa lên GitHub Pages
1. Tạo repo mới (public) tại https://github.com/new.
2. **Add file → Upload files**: tải lên `index.html`, `config.js`, `README.md`.
3. **Settings → Pages → Deploy from a branch → main → Save**. Đợi một hai phút là có link web.

## Lưu ý
- Có 50 hình đại diện, mỗi hình chỉ một người. Người thứ 51 trở đi tải ảnh của mình lên hoặc để hình mặc định.
- Đăng ký cần email `@st.buh.edu.vn` và mã 6 số gửi về email. Gmail thường chỉ gửi được khoảng 100 email mỗi ngày.
- Tài khoản tạo lúc chưa kết nối máy chủ sẽ không chuyển lên, cần đăng ký lại.
- Sửa `Code.gs` thì phải **Triển khai → Quản lý bản triển khai → Sửa → Phiên bản mới** để giữ nguyên link.
- Quản trị: mở Bảng xếp hạng, cuối trang chọn **Quản trị viên**, nhập `ADMIN_KEY` để xem email và xóa/khôi phục tài khoản.
- Điểm do trình duyệt gửi lên và đáp án nằm sẵn trong trang, nên bảng xếp hạng chỉ để thi đua cho vui, đừng dùng để chấm điểm.
