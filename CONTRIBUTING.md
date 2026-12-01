# Đóng góp vào Fitsy

Mã giao diện web nằm trong `src/`, API trong `server/`, ứng dụng Expo trong `mobile/` và migration trong `supabase/migrations/`.

## Tên sản phẩm và quy trình tích hợp

Dùng tên Fitsy trong mã nguồn, nội dung hiển thị, tài liệu, cấu hình và mô tả thay đổi. Khi mô tả nơi thử nghiệm, dùng cách gọi “kho kiểm thử”.

Đóng gói thay đổi theo chức năng và thử từng gói trong kho kiểm thử. Ghi lại mốc nền, thứ tự áp dụng, kết quả kiểm tra xung đột và các lệnh đã chạy. Sau khi kiểm thử đạt, đưa các thay đổi đã xác minh lên nhánh tính năng trong kho Fitsy để xét duyệt.

## Kiểm tra thay đổi

1. Tạo nhánh tính năng từ đúng mốc sản phẩm. Kiểm tra diff và lockfile trước khi chạy thử.
2. Với web/API, dùng phiên bản Node của CI, chạy `npm ci`, `npm test` và `npm run build`. Với mobile, cài dependency từ lockfile trong `mobile/` rồi chạy `npm run mobile:check`.
3. Khi thêm migration, chọn số kế tiếp tại mốc tích hợp, đối chiếu các tệp trong `supabase/migrations/` và chạy thử với dữ liệu từ phiên bản trước.
4. Mô tả thay đổi hành vi, kết quả kiểm thử và giới hạn còn lại trong PR. Ghi nguồn và điều khoản sử dụng khi kế thừa mã hoặc dữ liệu. Các job CI nằm trong `.github/workflows/ci.yml`.

Ghi lại nguồn, phiên bản và phạm vi sử dụng của dữ liệu thử trong [sổ dữ liệu](docs/research/DATASET_VERSION.md). Giữ ảnh người dùng, khóa riêng và checkpoint ngoài commit.
