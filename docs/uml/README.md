# Sơ đồ UML

- `Vehicle_Tracking_UML.drawio`: nguồn của toàn bộ 58 sơ đồ, mỗi sơ đồ một trang, đặt tên theo số hình trong báo cáo phân tích thiết kế.
- `png/`: ảnh xuất từ file drawio, dùng để chèn vào báo cáo.

Các hình 1.5, 2.8, 2.9, 3.10, 3.11, 4.9, 4.10, 4.11 và 5.3 là phần camera live, gán nhãn và xem lại video. Các hình 2.10, 3.12, 3.13, 4.12, 4.13 và 6.4 là giai đoạn 16–20: truy vết hành trình, phát video upload như livestream, duyệt nhanh, xem camera bằng video và các bảng/cột mới.

Cập nhật ngày 03/12/2026 theo main (BE #59–#103):

- Hình mới:
  - 2.11: use case cảnh báo ra ngoài ứng dụng, biển có thể đọc thành, cảnh báo hệ thống, lưu trữ cloud.
  - 3.14, 4.15 và 5.4: gửi cảnh báo qua Telegram/webhook, gửi lại khi lỗi, trạng thái lượt gửi và kênh.
  - 4.14: liên kết Telegram bằng mã dùng một lần.
  - 4.16: tìm biển có thể đọc thành và ứng viên biển mờ.
  - 4.17: banner cảnh báo hệ thống.
  - 6.5: các bảng/cột của migration 0020–0023.
- Hình sửa:
  - 1.1, 1.2, 1.3, 2.1, 2.8 và 2.9: thêm các chức năng trên, chọn model theo camera, đánh dấu xe bị sót.
  - 3.6 và 3.10: OCR đọc ảnh cắt sát và chỉnh nghiêng; ngưỡng mặc định 0,85; khớp watchlist gần đúng.
  - 4.9: lưu thêm lượt gửi cảnh báo.
  - 6.1 và 6.2: vẽ lại để thêm các lớp mới.
  - 7.1 và 7.2: thêm thành phần cảnh báo, cloud; triển khai thật gồm Vercel, Tailscale Funnel, Docker (PostgreSQL 18, sao lưu).

Xuất lại một trang bằng draw.io desktop (trang đánh số từ 1):

```
draw.io -x -f png -p <trang> -s 1.5 -b 12 -o docs/uml/png/<tên>.png docs/uml/Vehicle_Tracking_UML.drawio
```
