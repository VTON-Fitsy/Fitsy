# Quy tắc phối đồ theo nhu cầu mặc

Bộ chấm điểm và nút **Gợi ý bộ khác** của tủ mẫu dùng cùng một cây tại `server/starter/occasions.ts` (bộ chấm điểm ở `server/starter/engine.ts`, xếp gợi ý ở `server/starter/nextStarterOutfit.ts`). Các tệp trong `src/plugins/outfit-rule-engine/` chỉ re-export từ `server/starter/`, nên web và server dùng chung một nguồn. Giao diện dựng danh sách từ chính cây này. Mỗi lá có mã ổn định dạng `nhóm/ngữ-cảnh`. Nhãn tiếng Việt có thể thay đổi độc lập.

## Thứ tự xét

1. **Kiểm tra bộ đồ**. Bộ chấm điểm hiện tại xử lý thiếu món, hai màu bão hòa xung đột, nhiều họa tiết lớn và chênh lệch độ trang trọng giữa các món chính. Khi bộ bị loại, trả về lý do ngay.
2. **Chọn nhánh**. Mỗi nhóm khai báo khoảng độ trang trọng mặc định. Lá có thể thay thế toàn bộ khoảng. Phối tự do và mã chưa nhận diện giữ nguyên kết quả của bộ chấm điểm cơ sở.
3. **Chấm theo dịp**. Chỉ áo, quần/váy, đầm và áo khoác tham gia phép tính theo dịp. Với mỗi món chính, lấy khoảng cách từ độ trang trọng của món tới khoảng mục tiêu, bằng 0 nếu nằm trong khoảng. Trừ 4 lần khoảng cách trung bình vào trục độ trang trọng và chặn tại 0. Các trục màu, phom, thời tiết và tương phản giữ cách tính hiện tại.
4. **Xếp gợi ý**. Giữ nguyên các món khóa và các ô trống. Xét những tổ hợp còn lại, bỏ bộ bị loại, xếp theo tổng điểm dưới cùng ngữ cảnh và duyệt lần lượt. Thuật toán hiện dành cho danh mục mẫu 15 món (`server/starter/catalog.ts`). Khi client gửi thêm chế độ trộn (`safe`, `balanced`, `creative`), điểm xếp hạng là điểm hài hòa trộn với độ mới (trọng số độ mới 0,2 / 0,35 / 0,5) và trừ điểm khi bộ vừa gợi ý gần đây (0 / 3 / 6 điểm mỗi lần lặp, tối đa 2 lần), xem `server/starter/creative-score.ts`.

## Cây hiện tại

| Nhóm | Khoảng mặc định | Lá kế thừa | Lá ghi đè |
|---|---|---|---|
| Sinh hoạt | 1–3 | Đi dạo | Đi học 2–3 |
| Công việc | 3–4 | Đi làm | Phỏng vấn 4–5 |
| Gặp gỡ và sự kiện | 3–5 | — | Ăn tối cùng bạn 2–4, dự tiệc trang trọng 4–5 |

Thang 1–5 trong dữ liệu lần lượt biểu thị đồ ở nhà, thường ngày, lịch sự nhẹ, công sở và trang trọng. Các khoảng và hệ số 4 là lựa chọn sản phẩm ban đầu. Ví dụ, bộ có cả áo và quần mức 2 nhận mức trừ 0 khi đi học, 4 khi đi làm và 8 khi dự tiệc trang trọng. Một lựa chọn ngoài khoảng vẫn được gợi ý nếu qua các quy tắc chung.

## Phạm vi áp dụng

Cây dịp này chỉ dành cho tủ mẫu (`/api/starter-closet`, lối vào hiện tạm ẩn, xem [FITSY-INTEGRATION.md](FITSY-INTEGRATION.md)). Gợi ý phối cho tủ đồ thật (`/api/outfit-recommendations`, `server/recommendations/`) dùng bộ luật riêng: luật cứng `HC-01` đến `HC-12` (`hard-rules.ts`), 7 tính chất (vibe: Bình thường, Năng động, Cá tính, Thư sinh, Lịch sự, Sang trọng, Truyền thống) với khoảng trang trọng riêng (`VIBE_RULES` trong `types.ts`), thuộc tính món do AI phân tích và hồ sơ phong cách của người dùng (màu/kiểu bị cấm).

## Thêm nhánh

- Khi chỉ thay đổi mục tiêu trang trọng, thêm một lá vào nhóm gần nhất. Giữ mã lá ổn định, chọn nhãn dễ hiểu và chỉ khai báo khoảng mới khi cần.
- Khi nhiều dịp dùng chung một nhóm nhu cầu mới, thêm nhóm với khoảng mặc định rồi khai báo các lá. Nhóm và lá có cùng tên ở hai nhóm vẫn được phân biệt bằng đường dẫn đầy đủ.
- Khi có nhu cầu dựa vào thuộc tính mới, chẳng hạn hoạt động thể thao cần độ co giãn, bổ sung dữ liệu thuộc tính và hành vi khi thiếu dữ liệu trước khi viết quy tắc. Tránh suy ra độ co giãn từ màu hay độ trang trọng.
- Bổ sung ca kiểm thử gồm một bộ phù hợp, một bộ ngoài khoảng và một ví dụ xếp hạng nếu thay đổi ưu tiên. Bộ kiểm thử hiện có duyệt mọi lá ở cả năm mức và kiểm tra tính tương thích với Phối tự do.
