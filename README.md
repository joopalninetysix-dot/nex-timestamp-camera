# Timestamp Camera PWA – Bản tiếng Việt 2.1.0

Ứng dụng web chụp ảnh, đóng dấu ngày giờ, địa chỉ tra cứu và tọa độ GPS.

## Cài đặt / cập nhật
1. Upload toàn bộ nội dung thư mục này vào thư mục gốc của repository GitHub Pages (cùng cấp với README.md).
2. Giữ GitHub Pages trỏ tới nhánh `main`, thư mục `/ (root)`.
3. Mở lại website bằng Safari. Nếu đã cài lên màn hình chính, đóng hẳn ứng dụng rồi mở lại để tải phiên bản mới.

## Lưu ý về địa chỉ
- GPS là tọa độ do iPhone đo; tên đường/địa chỉ được tra cứu trực tuyến từ Photon và OpenStreetMap Nominatim; BigDataCloud là phương án dự phòng cấp khu vực/thành phố.
- Địa chỉ chỉ là kết quả ước lượng theo dữ liệu bản đồ, không phải vị trí đo chính xác đến số nhà.
- Một số khu vực chưa có dữ liệu đường/số nhà nên ứng dụng có thể chỉ hiện phường, quận hoặc khu vực gần đó.
- Cần bật quyền Vị trí chính xác, kết nối Internet và tùy chọn “Tra cứu địa chỉ qua mạng”.

## Quyền riêng tư
Khi bật tra cứu địa chỉ, tọa độ GPS được gửi đến dịch vụ tra cứu bên ngoài theo thứ tự Photon, OpenStreetMap Nominatim và BigDataCloud (chỉ dùng dịch vụ sau nếu dịch vụ trước không trả kết quả). Ảnh và thư viện vẫn được lưu cục bộ trong trình duyệt/ứng dụng.
