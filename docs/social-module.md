# Bạn bè & bình chọn (P0)

## Cách dùng

1. Mỗi người đăng ký/đăng nhập tài khoản riêng.
2. Vào **Bạn bè → Riêng tư & mã mời**, đặt username và sao chép link/QR cá nhân.
3. Người nhận mở link sau khi đăng nhập, gửi lời mời. Người kia chấp nhận trong **Lời mời**.
4. Tạo nhóm trong **Nhóm**, hoặc dùng bạn bè trực tiếp.
5. Tạo outfit ở **Phòng thử**, kết quả được lưu theo luồng có sẵn. **Bộ sưu tập → Xin ý kiến bạn bè** chọn 2–3 outfit đã lưu.
6. Chọn người nhận: tất cả bạn bè, bạn bè trừ một số người, hoặc một số bạn cụ thể (nhóm chỉ là cách chọn nhanh); thời hạn 1, 2, 3, 6, 12 hoặc 24 giờ (mặc định 24 giờ); xác nhận danh sách ai được xem rồi gửi. Khi gửi hoặc chấp nhận lời mời kết bạn, mỗi bên chọn có cho người kia xem bài "chỉ bạn bè" đăng trong 15 ngày trước đó hay không (mặc định không; cột `share_past_15d`, migration 023).
7. **Bảng tin** ưu tiên yêu cầu chưa trả lời. Vuốt ngang xem outfit và hai mặt, bấm ảnh phóng to. Đổi lựa chọn trước khi kết thúc.
8. Chủ bài xem kết quả, đóng sớm, xoá, chọn outfit nhiều phiếu nhất làm **outfit chính thức**. Nếu hoà, được chọn một trong các outfit đồng hạng. Nhãn xuất hiện trong bộ sưu tập.
9. Ngoài outfit đã lưu, có thể tạo bình chọn trực tiếp từ 2–3 ảnh tải lên, và đăng **bài** (1–3 ảnh) với quyền xem Riêng tư / Bạn bè / Nhóm (bài công khai chỉ có ở tài khoản KOC, đăng qua KOC Studio và có duyệt). Từ bảng tin có thể ẩn một bài khỏi feed của riêng mình.
10. Tài khoản KOC (và admin) là **nhà sáng tạo**: người dùng theo dõi để thấy bài của họ trong feed creator. KOC không kết bạn, không tạo/nhận bình chọn và không đăng bài qua luồng này (`server/social/koc-policy.ts`).
11. **Bình chọn qua link** (`/p/:slug`): từ hai outfit đã lưu, tạo link cho người chưa có tài khoản bình chọn A/B (tối đa 24 giờ, có thể bình chọn mù, thu hồi được; phiếu khách gắn cookie và có giới hạn theo IP). API chủ link: `/api/shared-polls`; API khách: `/api/public-polls/:slug` (bảng `public_poll_links`, migration 024). Khách có thể kèm một trong 5 phản ứng nhanh (`server/social/poll-reactions.ts`).

## Quyền riêng tư

- Mặc định outfit riêng tư. Mỗi lần tạo bình chọn cấp quyền cho danh sách người nhận đã xác nhận; chọn nhóm là chọn nhanh danh sách bạn bè hiện tại trong nhóm, không tự thêm người vào bài đã gửi.
- Chia sẻ hồ sơ theo Bạn bè/Nhóm cập nhật theo quan hệ và thành viên hiện tại. Trở về Riêng tư sẽ xoá các bình chọn và thu hồi liên kết bình chọn công khai chứa outfit đó. Bài chia sẻ cho nhóm chỉ hiện khi đăng sau lúc cả người đăng lẫn người xem vào nhóm; rời rồi vào lại thì tính từ lần vào mới.
- Đổi quyền xem outfit mặc định chỉ áp dụng cho outfit lưu sau đó; outfit cũ giữ nguyên quyền xem.
- Tài khoản bị khoá: bài, bình chọn, outfit, ảnh đại diện và liên kết công khai ẩn với người khác, mở khoá thì hiện lại.
- Huỷ kết bạn/chặn thu hồi quyền bài, phiếu và link ảnh; kết bạn lại không tự phục hồi người nhận của bình chọn cũ. Không gửi thông báo huỷ/chặn.
- Các ảnh tủ đồ, ảnh người và kết quả chưa chia sẻ chỉ chủ sở hữu được đọc. Mọi ảnh đi qua `/uploads/:key`: backend kiểm tra phiên và quyền rồi chuyển hướng tới URL R2 ký ngắn hạn (`R2_SIGNED_READ_TTL_SECONDS`, mặc định 5 phút) với cache `private`. Sau khi thu hồi quyền, trình duyệt đã tải có thể còn giữ ảnh tới hết thời hạn đó. Không thể thu hồi bản ảnh người nhận đã tự tải/chụp lại.
- Tuổi tự khai (chưa có xác minh giấy tờ). Chưa khai hoặc dưới 18 chỉ nhận lời mời khi có bạn chung hoặc mã mời. Ngày sinh không công khai, chỉ nhập một lần. Mã mời có thể đổi, mã cũ hết hiệu lực.
- Báo cáo lưu vào bảng `user_reports` (trạng thái open/resolved/dismissed), không báo người bị báo cáo. Báo cáo một bài hoặc bình chọn cụ thể còn ẩn nội dung đó khỏi feed của chính người báo cáo (`social_hidden_posts`, `social_hidden_polls`; migration 033, 040). Moderator/admin xử lý trong tab **Báo cáo** của /admin (xem [vận hành admin](admin-operations.md)); bài bị ẩn biến mất khỏi mọi feed và đường dẫn ảnh.
- Avatar là ảnh tải lên (`POST /api/social/avatar`), được kiểm tra định dạng và kích thước như mọi ảnh upload.

## Kỹ thuật / giới hạn MVP

- Các giới hạn số lượng (nhóm, thành viên, bình chọn đang mở, liên kết công khai, số phiếu, tốc độ thao tác) nằm trong `server/social/limits.ts`.
- Routes: /ban-be, /bang-tin, /bang-tin?poll=ID, /ho-so (hồ sơ người khác), /p/:slug (bình chọn qua link). Khi cờ tính năng `social` tắt, /ban-be và /bang-tin không mở được. Notification lời mời mở /ban-be?tab=requests.
- API có auth: `GET /api/social`, `/search`, `/invite`, `/profile/:id`; `POST /avatar`, `/publish` (bài hoặc bình chọn từ ảnh), `/post-delete` và `POST /:action` cho các thao tác còn lại. Validation và quyền nằm ở backend, không tin dữ liệu client.
- Tìm bạn tự động sau khi nhập 2 ký tự, hỗ trợ tên hiển thị không dấu và `@username`. Kết quả ưu tiên username khớp chính xác/khớp đầu, loại tài khoản hiện tại và người đã chặn.
- Hai adapter cùng interface `SocialService`: `SocialStore` (local, một document JSON trong SQLite; `server/social/social-store.ts`) và `PostgresSocialStore` (production, bảng quan hệ có index từ migration 009). Bản PostgreSQL chỉ đọc vùng dữ liệu của người dùng liên quan, ghi phần thay đổi và khoá theo user bằng `pg_advisory_xact_lock`, nên người dùng khác nhau không chờ nhau.
- Feed bài đăng và feed creator trả 100 bài mới nhất; thông báo giữ 200 cái mới nhất mỗi người, xoá sau 180 ngày.
- Trang social tự làm mới mỗi 120 giây khi đang hiển thị (và khi quay lại tab sau hơn 15 giây); hồ sơ người dùng mở dạng cửa sổ làm mới mỗi 30 giây; badge thông báo mỗi 60 giây. Không phải push notification hệ điều hành hay websocket.
- Thời hạn do server kiểm tra mỗi vote. Thông báo kết quả được tạo bởi tác vụ nền mỗi phút (`PostgresSocialStore.startMaintenance`), và ngay khi người liên quan mở trang; mỗi bình chọn chỉ báo một lần.
- QR tạo trên trình duyệt bằng qrcode, không gửi mã mời tới dịch vụ ngoài. Link localhost không dùng được từ máy bạn bè; cần domain HTTPS và triển khai server để dùng thực tế.
- Không gọi dịch vụ AI trong module social. Không sửa .env và không tự khởi chạy server.
- Test: npm test. `social-store.test.ts` chạy trên SQLite tạm; `postgres-social-store.test.ts` chạy cùng kịch bản trên PostgreSQL nhúng (PGlite) với migration thật, gồm cả kiểm tra backfill từ JSON cũ.

## Chưa làm (P1, theo tài liệu)

- Xin quyền đọc danh bạ để tìm bạn.
- Reaction nhanh / tin nhắn ngắn trong bình chọn giữa bạn bè (phản ứng nhanh hiện chỉ có ở bình chọn qua link cho khách).
