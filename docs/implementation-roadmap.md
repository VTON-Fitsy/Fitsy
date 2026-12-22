# Lộ trình triển khai Fitsy

Tài liệu này chuyển đặc tả sản phẩm thành phạm vi kỹ thuật có thể kiểm chứng. Nguyên tắc là không giả lập các luồng tiền, catalog hay kiểm duyệt khi chưa có quy tắc nghiệp vụ.

## Đã có trong bản hiện tại

- Đăng ký, đăng nhập, quên và đặt lại mật khẩu.
- Tủ đồ theo tài khoản: tải ảnh, tách nền, sửa tên/danh mục, ảnh trước/sau, xoá và xem lớn.
- Tìm kiếm món đồ theo tên, lọc theo danh mục (`server/closet-search/`); hạn mức tủ đồ theo gói (Free 20, Plus 100, Pro 300, Max 1.000 món). Tủ mẫu 15 món (`/api/starter-closet`) đã có nhưng lối vào đang tạm ẩn sau `VITE_FEATURE_STARTER_CLOSET` / `EXPO_PUBLIC_FEATURE_STARTER_CLOSET`.
- Chọn nhiều lớp trang phục, ảnh người mẫu, tạo và lưu kết quả thử đồ.
- Bạn bè: tìm theo tên hoặc username, link/mã mời, lời mời, nhóm, chặn và báo cáo.
- Bình chọn outfit riêng tư, thông báo, phân quyền outfit và thu hồi quyền khi huỷ kết bạn.
- Hồ sơ, chế độ tối, onboarding lần đầu và điều hướng dưới dành cho điện thoại.
- Lưu trữ production qua PostgreSQL/Supabase Auth/R2 theo adapter đã cấu hình.
- Bài đăng, bình chọn từ ảnh, theo dõi nhà sáng tạo (KOC) và KOC Studio.
- Gói Free/Plus/Pro/Max, thanh toán payOS/MoMo, credit có sổ `credit_ledger`, trang quản trị và audit log.
- Xoá tài khoản (Auth + database + hàng đợi dọn ảnh R2), giữ đơn thanh toán ẩn danh.
- Moderation: báo cáo có trạng thái, ẩn bài, khoá tài khoản.
- Hạn mức AI: rate limit theo user, hàng đợi có giới hạn, trần AI toàn hệ thống (tuỳ chọn, xem [rate-limiting.md](rate-limiting.md)); social chuẩn hoá thành bảng quan hệ để chịu tải nhiều người dùng.
- Biên nhận tạo ảnh chống trừ credit lặp (`Idempotency-Key`) và quét hoàn credit cho lượt bị gián đoạn.
- Cờ tính năng bật/tắt từ trang quản trị (`/api/config`, `/api/admin/feature-flags`), gói đăng ký có giới hạn tủ đồ/outfit/thử trực tiếp theo gói.
- Gợi ý phối đồ cho tủ thật (`/api/outfit-recommendations`, `server/recommendations/`), hồ sơ phong cách, phản hồi outfit, đồng ý phân tích tủ đồ.
- Thử đồ trực tiếp bằng camera (Live Preview, Decart) khi đặt `DECART_API_KEY`.
- Cửa hàng affiliate Shopee (`/api/shop`, `shop_products`), link mua qua `/go/:id` đếm click, KOC đề xuất sản phẩm và admin duyệt.
- Duyệt bài KOC, KOC tin cậy, lấy mẫu kiểm tra, số liệu bài KOC (migration 029 đến 032; xem [koc-review.md](koc-review.md)).
- Onboarding lưu theo tài khoản (`/api/onboarding`, migration 037).
- Theo dõi lỗi bằng Sentry khi đặt `SENTRY_DSN` (`server/observability.ts`).

## Phạm vi năm 1 cần hoàn thiện tiếp

### P0 — trước khi mời người dùng thật

- Kiểm thử end-to-end trên điện thoại cho onboarding, upload, thử đồ, bình chọn và đặt lại mật khẩu.
- Đồng bộ cài đặt theme trên nhiều thiết bị nếu sản phẩm yêu cầu. Onboarding đã lưu theo tài khoản (migration 037); theme vẫn lưu trên thiết bị (`src/services/local-storage-keys.ts`), còn hồ sơ và quyền riêng tư lưu ở máy chủ.
- Chạy toàn bộ migration trong `supabase/migrations/` (hiện 001 đến 043) trên Supabase trước khi deploy bản hiện tại; `/api/health` trả 503 khi thiếu cột bắt buộc (`server/storage/schema-check.ts`).
- Google Play Billing / App Store in-app purchase trước khi đưa app mobile lên cửa hàng. Chưa làm: bản store (`EXPO_PUBLIC_BILLING_MODE=store`) chỉ hiển thị quyền lợi, `/api/billing/providers` trả danh sách rỗng cho bản store, chưa có luồng mua trong app.
- Theo dõi lỗi không chứa ảnh, token hoặc thông tin nhạy cảm. Đã có Sentry ở server, web và mobile; cần tiếp tục rà soát dữ liệu gửi đi.

### P1 — Shop và gợi ý sản phẩm (hướng ưu tiên)

Gợi ý sản phẩm trên Shopee, TikTok Shop và shop ngoài sàn mà KOL/KOC gắn link affiliate; gợi ý phối với tủ đồ là tính năng phụ. Kiến trúc và chi phí đã phân tích trong tài liệu [Fitsy — Gợi ý sản phẩm Shop & phối đồ](https://claude.ai/artifact/KZX9FqAMdgVHmFaZFeAXud). Tóm tắt:

1. Catalog chung `products` + `product_links` theo KOC; nguồn ban đầu là link KOC dán trong KOC Studio, sau đó API affiliate (Shopee, TikTok Shop, AccessTrade) và feed shop ngoài sàn. Không scrape dữ liệu sàn.
2. Embedding ảnh sản phẩm (OpenRouter trước, FashionCLIP sau) trong pgvector HNSW; tạo ứng viên từ vector gần nhất, KOC đang theo dõi, xu hướng và về sau collaborative filtering (`implicit`).
3. Mọi lượt mua đi qua `/go/:productId` để đếm click và ghi công KOC; bảng `product_events` lưu xem/thử/click/đơn để học lại.
4. Ghi nhãn “Liên kết tiếp thị”, làm mới giá và tồn kho hằng đêm, ẩn sản phẩm hết hàng.

**Hiện trạng:** đã có một phần nhỏ của hướng này. Catalog là bảng `shop_products` (chỉ Shopee, link affiliate do admin/KOC dán tay hoặc import Excel/CSV, KOC đề xuất cần admin duyệt), mua qua `/go/:id` có đếm click, có ghi chú "Liên kết tiếp thị" và client Shopee Affiliate Open API (`server/shop/shopee-affiliate.ts`, mới dùng trong script kiểm tra). Chưa làm: `product_links`/`product_events`, embedding ảnh và pgvector, API TikTok Shop/AccessTrade, làm mới giá/tồn kho hằng đêm, collaborative filtering. Tên bảng ở mục 1 và 3 bên trên là thiết kế ban đầu, không khớp schema đang chạy.

Cần chốt trước khi code: tài khoản affiliate làm trước, có bắt đầu chỉ với link KOC dán tay không, Fitsy có thu hoa hồng không, nơi chạy embedding.

## Phạm vi năm 2 — Inspiration/KOC

Đã có: role KOC, KOC Studio, bài đăng có duyệt trước hoặc lấy mẫu sau (KOC tin cậy), theo dõi nhà sáng tạo, lưu bài/"Muốn mua", phối lại từ bài KOC và thống kê bài. KOC là tính năng có cờ (`FEATURE_KOC`/`VITE_FEATURE_KOC`, đổi được từ trang quản trị). Chưa có thanh toán hoa hồng/payout cho KOC; chưa bật kiếm tiền cho KOC cho tới khi chốt:

- Điều kiện trở thành KOC, phí/gói dùng thử và giới hạn.
- Cách ghi nhận affiliate, ngưỡng và lịch thanh toán.
- Ngưỡng báo cáo, quy trình khiếu nại, khoá tài khoản và kiểm duyệt.
- Phạm vi tạo nội dung bằng mô hình sinh ảnh và nghĩa vụ gắn nhãn.
- Thuế, hoá đơn, điều khoản người bán/người sáng tạo.

Khi các quyết định trên có chủ sở hữu và tiêu chí chấp nhận, nên tách thành module catalog, attribution, ledger/payout và moderation; không lưu số dư bằng phép cộng trừ rải rác trong mã ứng dụng.

## Tiêu chí “hoàn chỉnh”

- Mỗi luồng có trạng thái tải, rỗng, lỗi, thành công và khả năng thử lại.
- Quyền xem được kiểm tra ở máy chủ và ở endpoint ảnh, không chỉ ẩn trên giao diện.
- Dữ liệu tồn tại sau redeploy và có quy trình sao lưu/khôi phục.
- Responsive từ 320 px, điều khiển bàn phím, focus rõ và thông báo trạng thái cho trình đọc màn hình.
- Build, kiểm thử đơn vị, kiểm thử tích hợp và smoke test production đều đạt.
