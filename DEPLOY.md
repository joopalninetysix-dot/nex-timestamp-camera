# Hướng dẫn triển khai trên GitHub Pages

1. Giải nén ZIP này.
2. Upload TẤT CẢ file bên trong thư mục vào thư mục gốc của repository, cùng cấp với `index.html`. Không upload nguyên file ZIP và không đặt các file trong thư mục con.
3. Trong GitHub, vào Settings → Pages. Chọn Deploy from a branch, nhánh `main`, thư mục `/ (root)`, rồi Save.
4. Chờ GitHub Pages cập nhật. Mở lại website bằng Safari.
5. Nếu đã cài ứng dụng vào màn hình chính, đóng hẳn ứng dụng rồi mở lại. Service worker đã được tăng phiên bản để tải các file mới.

## Quyền cần cấp trên iPhone
- Camera: Cho phép khi Safari hỏi.
- Vị trí: Khi dùng ứng dụng và bật Vị trí chính xác.
- Trong Cài đặt ứng dụng, bật “Tra cứu địa chỉ qua mạng” để lấy tên đường từ OpenStreetMap.

## Lưu ý
- GPS là tọa độ do thiết bị đo. Tên đường, phường và quận phụ thuộc dữ liệu OpenStreetMap tại khu vực đó. Không phải nơi nào cũng có số nhà hoặc tên đường đầy đủ.
- Khi cập nhật, giữ nguyên repository và URL hiện tại. Không xóa dữ liệu trang web trên iPhone để tránh mất thư viện ảnh lưu cục bộ.
