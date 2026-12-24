# Bảng việc "Bắt đầu với Fitsy" và hướng dẫn từng ô

Ngày: 2026-12-24 · Trạng thái: đã duyệt · Phạm vi: web

## Vì sao làm

Người mới vào app chưa biết bắt đầu từ đâu. Bốn tính năng chính là thêm đồ vào tủ, thử đồ, đăng bộ đồ và
bình chọn. Bình chọn cần 2 bộ đã lưu, nên chỉ vào cả 4 nút ngay từ đầu sẽ làm người dùng bấm rồi kẹt.

## Mục tiêu

- Tài khoản mới thấy ngay danh sách việc nên thử, việc nào làm được và việc nào còn thiếu điều kiện.
- Bấm một việc thì được chỉ từng nút cho tới khi làm xong thật.
- Tắt được bất cứ lúc nào, xem lại được trong Cài đặt.

## Không làm

- KOC và cửa hàng: để lại đợt sau. Tài khoản KOC không thấy bảng việc.
- App mobile (làm sau, dùng lại nội dung đã chốt trên web).
- Lưu tiến độ lên máy chủ. Trạng thái nằm trên trình duyệt, không cần migration.
- Đo số liệu hoàn thành từng việc.

## Sẽ là thất bại dù code chạy

- Người dùng cũ tự nhiên thấy bảng việc.
- Ô hướng dẫn chỉ vào nút đang bị khoá, đang bị che, hoặc không còn trên màn hình.
- Lớp mờ chặn thao tác, làm người dùng không bấm được app.

## Bảng việc

| Việc | Mở khoá khi | Coi là xong khi | Ẩn khi |
|---|---|---|---|
| Thêm món đầu tiên | luôn mở | tủ có từ 1 món | không ẩn |
| Thử đồ lên ảnh của bạn | tủ có từ 1 món | có ảnh thử đồ tạo xong | tắt `try_on` |
| Đăng bộ đồ | có từ 1 bộ đã lưu | có bài đăng của mình | tắt `social` |
| Tạo bình chọn | có từ 2 bộ đã lưu | có bình chọn của mình (gửi bạn bè hoặc bằng link) | tắt `social` |

- Việc bị khoá vẫn hiện, ghi "Cần 1 món", "Cần 1 bộ đã lưu" hoặc "Cần 2 bộ đã lưu".
- Tự làm không qua hướng dẫn vẫn được tích. Đã tích thì giữ, kể cả khi xoá món hoặc link hết hạn.
- "Để sau" thu bảng thành nút nhỏ "Bắt đầu 1/4". "Tắt hướng dẫn" thì ẩn hẳn. Xong hết các việc thì hiện
  lời chúc một lần rồi ẩn hẳn.
- Việc đã tích có nút "Xem lại". Xem lại thì hướng dẫn dừng sau khi bấm nút ở ô cuối.
- Bảng nổi ở góc, không che cả trang và không khoá trang.
- Tự hiện khi tài khoản mới (chưa có món và chưa có bộ nào) xong hoặc bỏ qua 3 bước thiết lập. Cài đặt có nút mở lại.

## Các ô hướng dẫn

| Việc | Ô lần lượt |
|---|---|
| Thêm món | nút Thêm 1 món → chọn ảnh → kiểm tra loại đồ → Tách nền → kiểm tra tên → Lưu món đồ |
| Thử đồ | chọn món trong tủ → Phòng thử → tải ảnh toàn thân → tích xác nhận → Tạo ảnh |
| Đăng bộ đồ | nút Đăng bộ đồ → chọn ảnh → ai được xem → Đăng outfit |
| Bình chọn, có bạn bè | Xin ý kiến bạn bè → chọn 2 bộ → Xem lại → Gửi bình chọn |
| Bình chọn, chưa có bạn | Chia sẻ bình chọn A/B → chọn 2 bộ → tích cho xem ảnh → Tạo liên kết |

- Ô được chọn theo màn hình thật: hiện ô xa nhất mà nút của nó đang bấm được. Người dùng tự làm nhanh
  hơn, đóng hộp thoại hay lùi lại thì hướng dẫn tự khớp theo.
- Mỗi ô có một nút chính (bấm hộ nút đang chỉ, hoặc "Tiếp") và "Bỏ qua" để dừng việc này, quay về bảng.
- Nút nào tốn lượt tạo ảnh thì ô phải ghi rõ "Trừ 1 lượt".
- Không có ô nào hợp màn hình hiện tại thì hiện thanh nhỏ "Đang hướng dẫn: … · Tiếp tục · Dừng".

## Bổ sung sau khi đọc code

1. **Khung Đăng bộ đồ chỉ nhận ảnh từ máy**, không chọn được bộ đã lưu, mà trang Bộ đồ của tôi lại không có
   nút tải ảnh. Hướng dẫn theo đó sẽ kẹt ở bước chọn ảnh. Vì vậy thêm nút "Chọn từ bộ đã lưu" vào khung này.
2. **Bước cuối phần thiết lập đang mở thẳng khung thêm món.** Với tài khoản mới, nút cuối đổi thành
   "Hoàn tất" rồi hiện bảng việc. Mở lại từ Cài đặt thì giữ như cũ.
3. **Thẻ "bộ đồ đã chọn" từ trang giới thiệu** cũng hiện sau thiết lập. Bảng việc chờ thẻ này đóng rồi mới hiện.

## Các hướng đã cân nhắc

| Hướng | Đổi lại | Kết quả |
|---|---|---|
| Hiện 4 ô liền một lượt | dễ làm, nhưng bình chọn kẹt vì chưa có bộ nào | bỏ |
| Hiện từng ô theo việc vừa làm xong | đúng lúc, nhưng người dùng không thấy tổng thể | bỏ |
| Bảng việc trước, hướng dẫn theo từng việc | nhiều phần phải làm hơn | **chủ dự án chọn** |

Tự viết phần chỉ ô thay vì dùng thư viện: các thư viện tour chạy theo danh sách bước cố định, còn ở đây ô
phải đổi theo trạng thái thật của màn hình.

## Giới hạn đã biết

- Trong hộp thoại đang giữ phím Tab, bàn phím không tới được nút của ô hướng dẫn. Các ô ở đó tự chuyển khi
  người dùng thao tác lên chính hộp thoại; riêng ô "Loại đồ" biến mất khi họ bấm Tách nền.
- Bình chọn bằng link đã tạo trước khi mở bảng thì chưa được tính, vì dữ liệu bạn bè không kèm loại này.
- Đổi trình duyệt hoặc xoá dữ liệu trình duyệt thì bảng không tự hiện lại.
