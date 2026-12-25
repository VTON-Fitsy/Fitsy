# Rate limiting production

## Các tầng

1. **Trần theo IP** (RAM): mọi `/api/*` trừ health check đi qua token bucket theo IP, mặc định gấp 4 giới hạn của một phiên. Tầng này luôn áp dụng, nên gửi token giả đổi liên tục không tạo được bucket mới để vượt giới hạn.
2. **Bucket theo phiên** (RAM): request có Bearer token hoặc cookie phiên được tính theo phiên đó; chưa đăng nhập thì theo IP. Nhờ vậy nhiều người dùng thật chung một IP nhà mạng (CGNAT) không chặn lẫn nhau. Hai tầng RAM rất nhanh, không ghi database, giới hạn theo từng instance.
3. **Fixed window trong PostgreSQL**: đăng ký, đăng nhập, quên mật khẩu, nhập mã/link trong email (`auth.email-code.account` 10 lượt/15 phút, `auth.email-code.ip` 60 lượt/15 phút), nhập lại mật khẩu khi đổi mật khẩu, đổi email hoặc xoá tài khoản (`auth.password-check.user`, chung 10 lượt/15 phút mỗi tài khoản), tạo đơn thanh toán (`billing.checkout.user`, 10 đơn/giờ mỗi tài khoản), tạo ảnh (`ai.generate.user`, theo user), tách đồ bằng AI (`ai.extract.user`, theo user), phân tích lại thuộc tính đồ cũ (`ai.tag.user`, 6 lượt/giờ), số ảnh món gửi cho model chấm thuộc tính (`ai.tag.items`, 300 món/ngày mỗi user, tính chung mọi nơi gọi; hết thì bỏ qua bước AI, gợi ý vẫn chạy), gửi phản hồi (`feedback`, 5 lượt/giờ; thư của khách chưa đăng nhập có thêm trần chung `feedback.guest.daily` 100 thư/ngày, chỉ đếm thư hợp lệ) và Live Preview (`live-preview.start.user` 20 lượt/giờ, `live-preview.token.user` 60 lượt/giờ). Câu lệnh upsert atomic nên nhiều Render instance dùng chung quota. Admin không bị giới hạn tạo ảnh và bắt đầu Live Preview. Endpoint lấy lại biên nhận (`GET /api/generations/receipt`) và việc gửi lại một `Idempotency-Key` đã biết không đi qua các giới hạn AI.
4. **Trần AI toàn hệ thống** (tuỳ chọn): `AI_DAILY_REQUEST_LIMIT` đếm lời gọi model của mọi người dùng trong 24 giờ, dùng chung bộ đếm PostgreSQL. Đếm sau khi đã trừ credit, ngay trước lời gọi: mỗi ảnh thử đồ tính 1; mỗi lượt tách đồ tính 1 cho bước nhận diện cộng 1 cho mỗi ảnh món. Request bị từ chối (400/402/409/429) và việc chấm thuộc tính không bị đếm. Chạm trần thì trả HTTP 429 và hoàn credit. Bỏ trống thì tắt (mặc định, kể cả trong `render.yaml`). Live Preview có trần riêng `LIVE_PREVIEW_DAILY_LIMIT` (Render đặt 200), chỉ đếm phiên đã tạo được.
5. **Hàng đợi AI**: mỗi tiến trình chạy tối đa `AI_MAX_CONCURRENCY` request tới provider, xếp hàng tối đa `AI_MAX_WAITING_REQUESTS`, chờ tối đa `AI_QUEUE_TIMEOUT_MS`. Đầy hoặc quá hạn thì trả HTTP 503 mã `ai_queue_busy` và hoàn credit.
6. **Gợi ý phối đồ** (RAM): `/api/outfit-recommendations` và `/swap` dùng chung 20 lượt/phút (burst 30) mỗi user; mỗi user chỉ chạy bộ máy một lượt một lúc, tối đa 3 lượt chờ.

IPv6 được gom theo dải /64 trước khi đếm (một thuê bao có cả dải); IPv4 đếm theo từng địa chỉ. IP, email và token phiên được SHA-256 trước khi trở thành bucket key. Bảng rate limit không cấp quyền cho `anon` hoặc `authenticated`.

## Triển khai

Bảng `api_rate_limits` tạo bởi `supabase/migrations/003_rate_limits.sql` (chạy theo thứ tự cùng các migration khác). Không cần thêm Redis cho quy mô hiện tại.

Các biến có thể tinh chỉnh:

| Biến | Mặc định | Ý nghĩa |
| --- | ---: | --- |
| `API_REQUESTS_PER_MINUTE` | 600 | Tốc độ nạp token cho một phiên (hoặc IP khi chưa đăng nhập) trên mỗi instance |
| `API_RATE_LIMIT_BURST` | 120 | Burst tối đa của một phiên trên mỗi instance |
| `API_IP_REQUESTS_PER_MINUTE` | 4 × `API_REQUESTS_PER_MINUTE` | Trần chung theo IP cho mọi phiên |
| `API_IP_RATE_LIMIT_BURST` | 4 × `API_RATE_LIMIT_BURST` | Burst chung theo IP |
| `AUTH_LOGIN_ACCOUNT_PER_15_MIN` | 10 | Thử đăng nhập cho một tài khoản |
| `AUTH_LOGIN_IP_PER_15_MIN` | 60 | Thử đăng nhập từ một IP; cao hơn quota tài khoản để tránh chặn NAT |
| `AUTH_REGISTER_IP_PER_HOUR` | 20 | Đăng ký từ một IP mỗi giờ |
| `AUTH_RESET_ACCOUNT_PER_15_MIN` | 5 | Email reset cho một tài khoản |
| `AUTH_RESET_IP_PER_15_MIN` | 30 | Email/reset từ một IP |
| `AI_REQUESTS_PER_15_MIN` | 10 | Lượt tạo ảnh, và riêng lượt tách đồ, cho một user trong cửa sổ 15 phút |
| `AI_DAILY_REQUEST_LIMIT` | trống (tắt) | Tổng lời gọi model tạo ảnh và tách đồ của cả hệ thống mỗi 24 giờ |
| `LIVE_PREVIEW_DAILY_LIMIT` | trống (tắt; Render đặt 200) | Tổng phiên Live Preview của cả hệ thống mỗi 24 giờ |
| `AI_MAX_CONCURRENCY` | 1 (Render đặt 8) | Request AI chạy song song mỗi tiến trình |
| `AI_MAX_WAITING_REQUESTS` | 8 (Render đặt 24) | Request AI được xếp hàng mỗi tiến trình |
| `AI_QUEUE_TIMEOUT_MS` | 30000 (Render đặt 25000) | Thời gian chờ tối đa trong hàng |

Phản hồi bị chặn bởi rate limit có HTTP 429, `Retry-After`, `RateLimit-*`, `X-RateLimit-*` và mã `rate_limit_exceeded`.

## Khi traffic lớn hơn

- Đặt Cloudflare trước Render và bật WAF/rate limiting ở edge cho bot, quốc gia hoặc path bị tấn công. Không tin trực tiếp `X-Forwarded-For`; giữ `TRUST_PROXY_HOPS` đúng topology.
- Khi auth/AI đạt lưu lượng rất lớn, thay `PostgresRateLimitStore` bằng Redis/Valkey dùng Lua atomic. Interface `RateLimitStore` đã tách sẵn nên router không cần sửa.
- Không dùng PostgreSQL cho limiter toàn bộ request: tầng token bucket cố ý chạy trong RAM để không biến mỗi lần tải dữ liệu thành một database write.

