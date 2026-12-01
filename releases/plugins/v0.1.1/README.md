# Plugin của Fitsy

Ba gói ESM có thể cài độc lập trực tiếp từ tệp. Mỗi gói bao gồm mã JavaScript đã biên dịch và khai báo TypeScript.

| Gói | Đầu vào và kết quả | Mã nguồn |
| --- | --- | --- |
| `@hdwc-151/camera-exposure` | Nhận mẫu RGBA và phân loại sáng, tối hoặc cân bằng trên thiết bị | [Camera exposure](../../../src/plugins/camera-exposure) |
| `@hdwc-151/reference-image-encoder` | Mã hóa ảnh tham chiếu WebP phía Node/Sharp và tái sử dụng kết quả chuẩn bị ảnh | [Reference encoder](../../../server/plugins/reference-image-encoder) |
| `@hdwc-151/wardrobe-insights` | Thống kê danh mục, đồ hay dùng, đồ ít mặc và màu của một tài khoản trên mobile | [Wardrobe insights](../../../mobile/src/plugins/wardrobe-insights) |

Chép tệp gói cần dùng vào thư mục `goi/` của dự án muốn cài. Từ thư mục gốc của dự án đó, chạy lệnh tương ứng.

~~~powershell
npm install ./goi/hdwc-151-wardrobe-insights-0.1.1.tgz
~~~

Gói encoder cần Node.js 24+ và Sharp. Chạy `npm run test:plugins` ở thư mục gốc Fitsy để kiểm tra hợp đồng của cả ba gói. Đối chiếu các tệp với [SHA256SUMS.txt](SHA256SUMS.txt) bằng `Get-FileHash *.tgz -Algorithm SHA256` trong PowerShell.
