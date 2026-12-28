# Fitsy AI

Xem [hướng dẫn tích hợp, kiểm thử, bảo vệ main và phát hành iOS/Android](docs/PRODUCT-UPGRADE.md) và [ba plugin có thể cài riêng](releases/plugins/v0.1.1/README.md).

Ứng dụng thử trang phục bằng ảnh AI, không sử dụng mô hình 3D. Repository hiện dùng FLUX 3 Image Klein qua OpenRouter. Ảnh TRƯỚC và SAU được tạo bằng hai thao tác riêng để người dùng chủ động kiểm soát chi phí; ảnh TRƯỚC là tham chiếu cho ảnh SAU.

## Công nghệ

- Frontend: React, Vite, TypeScript strict, Tailwind, Zustand.
- Backend: Node.js, Express, TypeScript.
- Lưu trữ bản đầu: SQLite cho metadata và thư mục local cho file ảnh.
- Production: Supabase PostgreSQL/Auth và Cloudflare R2 private qua adapter backend.
- Tách nền: `@imgly/background-removal`, chạy trực tiếp trong trình duyệt.

## Cài đặt và chạy

Yêu cầu Node.js 22 trở lên.

```bash
npm install
copy .env.example .env
npm run dev
```

- Web và API: `http://127.0.0.1:8787`
- API health check: `http://127.0.0.1:8787/api/health`

Express nhúng Vite ở chế độ development nên frontend và API dùng chung một cổng. Khi chạy `npm start`, Express phục vụ frontend đã build từ `dist/` trên cùng cổng đó.

`npm run dev` chạy đồng thời Vite và Express. Dữ liệu local được tạo trong `data/` và đã được gitignore.

## Kiểm tra và build

```bash
npm run test
npm run build
npm start
```

`npm start` chạy backend đã build trong `dist-server/` và phục vụ frontend production từ `dist/`.

Test của các repository PostgreSQL (credit ledger, social, moderation, dọn ảnh R2) chạy trên PostgreSQL nhúng [PGlite](https://pglite.dev) với toàn bộ migration trong `supabase/migrations/`, không cần Supabase hay Docker. Helper nằm ở `server/__tests__/pglite-pool.ts`.

## Biến môi trường

### Chung

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `HOST` | local `127.0.0.1`, production `0.0.0.0` | Interface Express lắng nghe |
| `SHUTDOWN_DELAY_SECONDS` | `30` | Khi deploy, thời gian máy chủ cũ được chờ các lượt AI đang chạy (30 đến 300). Phải bằng `maxShutdownDelaySeconds` của service trên Render; đổi bên Render trước |
| `PORT` | `8787` | Cổng Express; Render tự cấp, không đặt tay |
| `DATA_DIR` | `./data` | Vị trí SQLite và thư mục ảnh khi chạy local |
| `PERSISTENCE_BACKEND` | `sqlite` | `sqlite` ở local; production `postgres` |
| `AUTH_BACKEND` | `local` | `local` ở development; production `supabase` |
| `IMAGE_STORAGE` | `local` | `local` ở development; production `r2` (hoặc `supabase` để dùng Supabase Storage) |
| `APP_BASE_URL` | `RENDER_EXTERNAL_URL` rồi `http://127.0.0.1:8787` | URL gốc dùng cho email khôi phục mật khẩu, đăng nhập Google và đọc ảnh local. Khác `RENDER_EXTERNAL_URL` (có tên miền riêng) thì mở trang web bằng địa chỉ `*.onrender.com` sẽ tự chuyển sang địa chỉ này; API và ảnh vẫn dùng được ở địa chỉ cũ cho app mobile |
| `AUTH_SESSION_DAYS` | `30` | Số ngày duy trì phiên đăng nhập |
| `COOKIE_SECURE` | theo `NODE_ENV` | Production mặc định bật; local HTTP đặt `false` |
| `TRUST_PROXY_HOPS` | trống | Số proxy tin cậy; Render đặt `3` |
| `ADMIN_EMAILS` | trống | Email được phép bootstrap admin; tài khoản còn phải có `app_metadata.role = admin` trên Supabase |
| `LEGACY_DATA_CLAIM_TOKEN` | trống | Token một lần để account đầu tiên claim dữ liệu bản cũ; xoá sau migration |
| `ALLOW_LOCAL_BACKENDS` | trống | Khi `NODE_ENV=production`, server từ chối khởi động với `sqlite`/`local` (dữ liệu mất sau mỗi lần deploy). Đặt `true` chỉ khi cố ý chạy thử như vậy |

### Supabase và R2 (production)

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `DATABASE_URL` | trống | URI pooler của Supabase, thêm `sslmode=require` |
| `DATABASE_POOL_MAX` | `10` (`5` nếu dùng pooler chế độ session cổng 5432; Render đặt `10`) | Số kết nối tối đa mỗi tiến trình (1 đến 20); dùng kèm transaction pooler |
| `DATABASE_QUERY_TIMEOUT_MS` | `20000` | Thời hạn mỗi query; query treo báo lỗi thay vì giữ kết nối |
| `DATABASE_CA_CERT_BASE64` | trống | Base64 của Supabase database CA để xác minh TLS |
| `SUPABASE_URL` | trống | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | trống | Publishable key cho Supabase Auth phía backend (`SUPABASE_ANON_KEY` cũng được nhận) |
| `SUPABASE_SERVICE_ROLE_KEY` | trống | Chỉ dùng để xoá tài khoản Auth; không bao giờ đặt vào `VITE_*`/`EXPO_PUBLIC_*` |
| `ACCOUNT_HASH_SECRET` | trống (suy ra từ khoá service role) | Khoá băm email của tài khoản đã xoá. Đặt riêng một chuỗi ngẫu nhiên để đổi khoá Supabase không làm mất tác dụng các mã băm cũ; không có cả hai khoá thì tắt phần này |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | trống | Bucket R2 private và token chỉ có quyền trên bucket đó |
| `R2_PREFIX` | `uploads` | Tiền tố object để tách môi trường |
| `R2_PUBLIC_URL` | trống | Tuỳ chọn: domain HTTPS riêng của bucket, được thêm vào CSP `img-src` |
| `R2_SIGNED_READ_TTL_SECONDS` | `300` | Thời hạn URL ký ngắn hạn khi trình duyệt đọc ảnh R2 (60 đến 3600) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | trống | OAuth client của Google; đặt cả hai thì nút "Tiếp tục với Google" mới hiện (web + mobile) |
| `MOBILE_AUTH_REDIRECT_URLS` | `fitsy://auth-callback` | Danh sách deep link app mobile được phép nhận lại sau khi đăng nhập Google. Mục kết thúc bằng `*` là tiền tố (ví dụ `exp://*` cho Expo Go) và bị bỏ qua khi `NODE_ENV=production` |

### AI

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `AI_PROVIDER` | trống (theo `IMAGE_PROVIDER` và từng biến `VILAO_*_MODEL`) | Công tắc cho gói Free và admin ở mọi tính năng AI; gói trả phí luôn dùng OpenRouter. `vilao` (cần `VILAO_API_KEY`, `VILAO_TRYON_MODEL`; tính năng nào thiếu model Vilao thì vẫn dùng OpenRouter) hoặc `openrouter` (bỏ qua mọi biến `VILAO_*`). Admin gạt nút Vilao ở trang admin → Tính năng thì lựa chọn đó thắng biến này và đổi ngay, không cần khởi động lại. `IMAGE_PROVIDER=mock` luôn thắng |
| `IMAGE_PROVIDER` | `mock` khi không đặt (`.env.example` và `render.yaml` đặt `openrouter`) | `openrouter`, `gemini`, `bfl` hoặc `mock` |
| `OPENROUTER_API_KEY` | trống | Chỉ đặt ở backend |
| `OPENROUTER_IMAGE_MODEL` | `black-forest-labs/flux-3-image-klein` | Model tạo/chỉnh ảnh |
| `OPENROUTER_VISION_MODEL` | trống | Model nhận diện món đồ cho AI Extract |
| `OPENROUTER_TAGGING_MODEL`, `OPENROUTER_TAGGING_REASONING` | trống (dùng model vision) | Model rẻ hơn chấm thuộc tính món đồ cũ cho gợi ý outfit, và mức suy luận của nó |
| `VILAO_API_KEY`, `VILAO_TAGGING_MODEL` | trống (dùng OpenRouter) | Đặt đủ cả hai thì việc chấm thuộc tính gọi Vilao (`api.vilao.ai`) với model bên đó, vd. `ktv/gpt-5.6-terra` |
| `VILAO_VISION_MODEL` | trống (dùng `OPENROUTER_VISION_MODEL`) | Cùng `VILAO_API_KEY`: bước nhận diện món trong ảnh outfit gọi Vilao, vd. `gem/gemini-3.6-flash` (nên dùng model Gemini vì prompt đòi `box_2d`) |
| `VILAO_SINGLE_ITEM_IMAGE_MODEL`, `VILAO_OUTFIT_ITEM_IMAGE_MODEL` | trống (dùng FLUX) | Cùng `VILAO_API_KEY`: vẽ ảnh sản phẩm qua Vilao ở luồng "Thêm 1 món" (vd. `dw/xai/grok-imagine-image`) và khi tách món từ ảnh outfit |
| `VILAO_TRYON_MODEL` | trống (mọi gói dùng `IMAGE_PROVIDER`) | Cùng `VILAO_API_KEY`: thử đồ của gói Free và admin gọi Vilao. Model phải sửa được ảnh và nhận 3 ảnh tham chiếu (ảnh toàn thân + 2 món); `dw/xai/grok-imagine-image~r2` chỉ nhận 2 ảnh nên không dùng được. Gói trả phí vẫn dùng `IMAGE_PROVIDER` |
| `AI_EXTRACT_CONCURRENCY` | `2` | Số lời gọi nhận diện/tách món chạy song song |
| `LOCAL_ATTRIBUTE_MODEL`, `LOCAL_ATTRIBUTE_MODEL_ID`, `LOCAL_ATTRIBUTE_MODEL_MAX_RSS_MB` | tắt, `Xenova/mobileclip_s0`, `250` | Model mở chạy trên máy chủ điền thuộc tính còn thiếu (`1`/`true` để bật; cần gói `@huggingface/transformers`; không nạp khi RSS đã vượt ngưỡng) |
| `PHOTO_CHECK_MAX_MEMORY_MB` | `340` | Tìm mặt người trong ảnh toàn thân bằng YuNet chạy trên máy chủ, chỉ cảnh báo chứ không chặn. Bỏ qua khi máy chủ đang dùng quá ngưỡng RAM này; `0` để tắt |
| `OPENROUTER_IMAGE_RESOLUTION` | `768` | Độ phân giải output |
| `OPENROUTER_IMAGE_ASPECT_RATIO` | `match` | Tỷ lệ ảnh thử đồ: `match` theo tỉ lệ ảnh người (dọc từ 1:2 tới 1:1), hoặc tỉ lệ cố định như `4:5` |
| `OPENROUTER_TIMEOUT_MS` | `120000` | Timeout mỗi request OpenRouter |
| `AI_TRYON_CONCURRENCY`, `AI_SINGLE_ITEM_CONCURRENCY`, `AI_OUTFIT_ITEMS_CONCURRENCY` | theo `AI_MAX_CONCURRENCY` (Render đặt `6`, `2`, `3`) | Số lần tạo ảnh chạy song song mỗi tiến trình, mỗi luồng một hàng đợi riêng: thử đồ, "Thêm 1 món", tách nhiều món từ outfit |
| `AI_MAX_CONCURRENCY` | `1` | Giá trị mặc định cho các hàng đợi trên khi chưa đặt biến riêng |
| `AI_MAX_WAITING_REQUESTS` | `8` (Render đặt `24`) | Số request được xếp hàng ở mỗi hàng đợi; vượt thì trả 503 `ai_queue_busy` |
| `AI_QUEUE_TIMEOUT_MS` | `30000` (Render đặt `25000`) | Thời gian chờ tối đa trong hàng |
| `AI_DAILY_REQUEST_LIMIT` | trống (tắt) | Trần tổng request AI (tách đồ + tạo ảnh) của cả hệ thống mỗi 24 giờ |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`, `GEMINI_TIMEOUT_MS` | trống, `gemini-3.1-flash-image`, `120000` | Khi dùng Gemini |
| `BFL_API_KEY`, `BFL_IMAGE_MODEL`, `BFL_IMAGE_RESOLUTION`, `BFL_IMAGE_ASPECT_RATIO`, `BFL_SAFETY_TOLERANCE`, `BFL_TIMEOUT_MS` | trống, `flux-3-image-klein`, `768sq`, `4:5`, `2`, `120000` | Khi dùng `IMAGE_PROVIDER=bfl` (gọi thẳng Black Forest Labs) |
| `MOCK_DELAY_MS` | `2000` | Độ trễ mỗi ảnh mock |
| `MUAPI_API_KEY` | trống | Chưa dùng |
| `DECART_API_KEY` | trống (tắt) | Khoá `dct_...` của Decart cho **thử trực tiếp bằng camera**; chỉ ở backend, client chỉ nhận token ngắn hạn |
| `DECART_MODEL` | `lucy-vton-latest` | Model realtime của Decart |
| `LIVE_PREVIEW_WINDOW_DAYS` | `30` | Cửa sổ trượt để đếm lượt thử trực tiếp của mỗi gói |
| `LIVE_PREVIEW_FAST_COST` | `1` | Số lượt một phiên chế độ Nhanh bị trừ (Decart tính Nhanh gấp đôi; đặt `2` để chi phí theo lượt không đổi) |
| `LIVE_PREVIEW_DAILY_LIMIT` | trống (tắt) | Trần tổng số phiên thử trực tiếp của cả hệ thống mỗi 24 giờ |
| `LIVE_PREVIEW_CONNECT_ORIGINS` | host Decart + LiveKit | Ghi đè danh sách host WebRTC trong CSP |

### Khác

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `SUPABASE_SECRET_KEY` | trống | Tên mới của `SUPABASE_SERVICE_ROLE_KEY` (được ưu tiên hơn); bắt buộc khi `IMAGE_STORAGE=supabase` |
| `SUPABASE_STORAGE_BUCKET`, `SUPABASE_STORAGE_PREFIX` | trống | Bucket và tiền tố khi `IMAGE_STORAGE=supabase` |
| `FEATURE_KOC` | trống (tắt) | Giá trị mặc định của cờ KOC phía server khi admin chưa đổi; web dùng `VITE_FEATURE_KOC` |
| `KOC_SAMPLE_RATE` | `0.25` | Tỉ lệ bài tự đăng của KOC tin cậy vào hàng "Duyệt mẫu" (0 đến 1) |
| `KOC_REPORT_HIDE_THRESHOLD` | `3` | Số người báo sai sản phẩm thì bài KOC tạm ẩn chờ duyệt lại |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | trống, `fitsy.support@gmail.com` | Gửi phản hồi qua API web của Brevo (Render gói Free chặn cổng SMTP); có key thì không dùng `SMTP_*`. Địa chỉ gửi phải được xác minh trong Brevo |
| `FEEDBACK_TO_EMAIL`, `SMTP_USER`, `SMTP_PASS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | trống, `smtp.gmail.com`, `465` | Gửi phản hồi từ app thành email; thiếu cả `BREVO_API_KEY` lẫn `SMTP_USER`/`SMTP_PASS` thì tính năng báo chưa bật |
| `SHOPEE_AFFILIATE_APP_ID`, `SHOPEE_AFFILIATE_SECRET`, `SHOPEE_AFFILIATE_ENDPOINT` | trống | Shopee Affiliate Open API cho cửa hàng |
| `OPEN_METEO_API_KEY` | trống | Tuỳ chọn, cho thời tiết trong gợi ý outfit |
| `THUMBNAIL_WAIT_MS` | `1500` | Thời gian chờ tạo ảnh thu nhỏ lần đầu trước khi trả ảnh gốc |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `VITE_SENTRY_DSN` | trống (tắt) | Báo lỗi Sentry cho server và trình duyệt; `VITE_SENTRY_DSN` được nhúng lúc build |

### Giới hạn tốc độ

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `API_REQUESTS_PER_MINUTE`, `API_RATE_LIMIT_BURST` | `600`, `120` | Token bucket theo phiên (hoặc IP khi chưa đăng nhập) mỗi instance |
| `API_IP_REQUESTS_PER_MINUTE`, `API_IP_RATE_LIMIT_BURST` | gấp 4 hai giá trị trên | Trần chung theo IP cho mọi phiên |
| `AI_REQUESTS_PER_15_MIN` | `10` | Lượt AI (tạo ảnh, tách đồ) mỗi user |
| `AUTH_LOGIN_ACCOUNT_PER_15_MIN`, `AUTH_LOGIN_IP_PER_15_MIN` | `10`, `60` | Thử đăng nhập: theo cặp email + IP, và theo IP. Mỗi email có thêm trần 100 lần trên mọi IP; đăng nhập đúng thì đếm lại từ đầu |
| `AUTH_REGISTER_IP_PER_HOUR` | `20` | Đăng ký từ một IP |
| `AUTH_RESET_ACCOUNT_PER_15_MIN`, `AUTH_RESET_IP_PER_15_MIN` | `5`, `30` | Email khôi phục mật khẩu: theo cặp email + IP, và theo IP |

### Thanh toán

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | trống | VietQR/payOS; bỏ trống thì ẩn nút |
| `MOMO_ENVIRONMENT`, `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` | `sandbox`, trống | MoMo |
| `MOMO_REQUEST_TYPE`, `MOMO_ENDPOINT` | `captureWallet`, theo môi trường | Ghi đè tuỳ chọn |

Không đặt API key trong biến có tiền tố `VITE_`, vì các biến đó sẽ bị đóng gói vào frontend.

## Deploy production: Render + Supabase + Cloudflare R2

1. Trong Supabase SQL Editor, chạy lần lượt toàn bộ file trong [`supabase/migrations/`](supabase/migrations) từ `001_initial_schema.sql` đến `047_drop_social_state.sql` (hoặc `npm run db:migrate` sau khi build, với `DATABASE_URL` trỏ tới database đó; `db:status` xem trạng thái, `db:verify` kiểm tra schema). **Chạy migration trước khi deploy code tương ứng**: khi thiếu cột bắt buộc, `/api/health` trả 503 và Render giữ bản cũ. Các file tự tạo bảng, index, RLS và trigger; không tạo bảng thủ công.
2. Trong Supabase **Connect**, lấy URI **Session pooler** (port `5432`) và dùng làm `DATABASE_URL`. Mật khẩu có ký tự đặc biệt phải được percent-encode. Trong **Database Settings → SSL Configuration**, tải certificate, chuyển file sang Base64 và đặt vào `DATABASE_CA_CERT_BASE64` để Render xác minh TLS đầy đủ.
3. Tạo một bucket R2 **private**. Tạo API token giới hạn Object Read/Write chỉ cho bucket đó; không bật public development URL.
4. Trên Render, `render.yaml` đã khai báo service: build `npm ci --include=dev && npm run build && npm prune --omit=dev`, start `npm start`, health check `/api/health`. Các biến cố định đã có trong file; điền các biến bí mật (`sync: false`) trong dashboard:

```env
DATABASE_URL=postgresql://...
DATABASE_CA_CERT_BASE64=...
SUPABASE_URL=https://PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=fitting-room
OPENROUTER_API_KEY=...
ADMIN_EMAILS=owner@example.com
```

Không đặt `PORT`; Render tự cấp. `APP_BASE_URL` có thể bỏ qua trên Render vì backend dùng `RENDER_EXTERNAL_URL`; có tên miền riêng thì đặt thành tên miền đó, sau khi đã thêm `<APP_BASE_URL>/api/auth/oauth/callback` vào Google OAuth client.

Ảnh R2 không có URL public. Frontend luôn gọi `/uploads/:key`: backend kiểm tra phiên và quyền xem (ảnh của mình, hoặc ảnh được chia sẻ qua bạn bè/nhóm/bình chọn/bài đăng), rồi chuyển hướng 302 sang URL R2 ký ngắn hạn, nên byte ảnh không đi qua Render. `?proxy=1` stream ảnh qua backend cho các chỗ cần xử lý pixel cùng origin. Quyết định cho phép được cache 30 giây mỗi user.

Rate limiting gồm token bucket trong RAM (trần theo IP + bucket theo phiên) và bộ đếm PostgreSQL atomic cho auth/AI dùng chung giữa nhiều instance. Chi tiết trong [`docs/rate-limiting.md`](docs/rate-limiting.md).

Module social dùng các bảng quan hệ có index (migration 009): mỗi request chỉ đọc vùng dữ liệu của người dùng liên quan, mỗi thao tác ghi chỉ khoá theo user (`pg_advisory_xact_lock`), nên người dùng không xếp hàng chờ nhau. Migration 009 tự backfill từ `social_state` cũ; migration 047 xoá bảng đó khi dữ liệu đã sang bảng mới (hoặc bảng cũ rỗng), nếu không thì giữ lại và báo NOTICE.

Tác vụ nền chạy trong tiến trình web, an toàn khi nhiều instance vì dùng khoá hàng: gửi kết quả bình chọn hết hạn, dọn thông báo cũ, và hàng đợi `storage_cleanup_queue` xoá object R2 (ảnh tạm quá 24 giờ, ảnh của tài khoản đã xoá) có retry. Object còn được tham chiếu ở bất kỳ bảng nào sẽ không bị xoá.

Khi tăng số người dùng, nên dùng Supabase **transaction pooler** (port `6543`) và tăng `DATABASE_POOL_MAX`; các khoá trong code đều là khoá theo transaction nên tương thích. Gói free của Render ngủ sau 15 phút không có request và chỉ có một instance.

### Giữ cho service free không ngủ

Render cho mỗi **workspace** 750 giờ chạy mỗi tháng và ngủ sau 15 phút không có request; đánh thức mất khoảng một phút, nên lần tạo ảnh đầu tiên sau khi ngủ lâu hơn hẳn (đo thực tế: tạo ảnh ~13 đến 17 giây, cộng thêm thời gian thức dậy).

Cách giữ cho máy thức mà không tốn tiền: tạo một cron ping ở <https://cron-job.org> (miễn phí, tối đa 1 lần/phút) gọi `https://your-app.example/api/health` mỗi 10 phút. Lưu ý:

- **Đừng chạy 24/7.** Tháng 31 ngày tốn 744/750 giờ, gần như không còn dư; vượt quota thì Render **treo toàn bộ service free của workspace tới đầu tháng sau**. Giới hạn ping trong khung giờ có người dùng (ví dụ 05:00 đến 01:00 giờ VN ≈ 620 giờ/tháng) để còn dư.
- Phải ping một đường dẫn thật của app. Request tới `/robots.txt` khi service đang ngủ **không** đánh thức nó.
- cron-job.org timeout sau 30 giây và tự tắt job khi hỏng quá 25 lần liên tiếp; lần ping đầu lúc máy đang ngủ có thể bị tính là lỗi, các lần sau thì không vì máy đã thức.
- `/api/health` có kiểm tra kết nối database, nên ping cũng giữ cho Supabase free không bị tạm dừng vì không hoạt động.

Supabase Auth có thể yêu cầu xác minh email. Nếu bật, sau đăng ký người dùng nhập mã hoặc bấm liên kết trong email, kèm mật khẩu muốn dùng; mật khẩu chỉ được ghi ở bước này, nên người đăng ký trước bằng email của người khác không giữ được mật khẩu. Nếu tắt, đăng ký tạo phiên ngay. `SUPABASE_SERVICE_ROLE_KEY` chỉ dùng cho xoá tài khoản, không dùng cho đăng ký/đăng nhập.

Để tính năng **Quên mật khẩu** hoạt động, vào Supabase **Authentication → URL Configuration**:

- đặt **Site URL** thành URL production, ví dụ `https://your-app.example`;
- thêm chính xác `https://your-app.example/reset-password` vào **Redirect URLs**;
- khi chạy local, có thể thêm `http://127.0.0.1:8787/reset-password`;
- App mobile cần thêm `fitsy://auth-callback` và `fitsy://reset-password`.

Backend gọi Supabase gửi email và frontend chỉ nhận recovery token từ phần URL fragment. API trả thông báo chung dù email có tồn tại hay không để tránh dò tài khoản. Email production gửi qua SMTP riêng (Brevo) cấu hình tại Supabase **Authentication → SMTP Settings**, không dùng dịch vụ email mặc định bị giới hạn của Supabase.

Các mục bảo mật phải đặt tay trên Supabase hosted (`supabase/config.jsonc` chỉ áp dụng cho stack local):

- **Authentication → Providers → Email**: **Email OTP length** `8`, **Email OTP expiration** `900` giây (như `otp_length` và `otp_expiry` trong `config.jsonc`). App mobile gọi thẳng Supabase nên giới hạn số lần thử của backend không che được mã ngắn.
- Bật **Secure email change** và **Require current password when updating**. Để tắt **Secure password change**: app chưa hỗ trợ mã xác thực lại, nên khi bật, phiên đăng nhập quá 24 giờ không đổi được mật khẩu.
- **Authentication → Multi-Factor**: tắt mọi loại, vì Fitsy không có xác thực hai lớp; người biết mật khẩu có thể tự gắn thiết bị để khoá chủ tài khoản.

**Mẫu email** nằm ở `supabase/templates/` (song ngữ, chọn theo `lang` trong metadata người dùng, thiếu thì dùng tiếng Việt; web và mobile tự cập nhật `lang` khi đăng nhập hoặc đổi ngôn ngữ, qua `PUT /api/auth/mail-language`). Trên Supabase hosted phải dán tay, **sau khi** đã deploy bản web có trang `/verify-email`:

| Mục trong Supabase **Authentication → Emails** | File | Tiêu đề |
| --- | --- | --- |
| Confirm sign up | `confirmation.html` | `{{ if eq .Data.lang "en" }}Verify your Fitsy email{{ else }}Xác minh email Fitsy{{ end }}` |
| Reset password | `recovery.html` | `{{ if or (eq .RedirectTo (printf "%s/reset-password?lang=en" .SiteURL)) (and (eq .Data.lang "en") (ne .RedirectTo (printf "%s/reset-password?lang=vi" .SiteURL))) }}Reset your Fitsy password{{ else }}Đặt lại mật khẩu Fitsy{{ end }}` |
| Change email address | `email_change.html` | `{{ if eq .Data.lang "en" }}Confirm your Fitsy email change{{ else }}Xác nhận đổi email Fitsy{{ end }}` |
| Password changed (bật thông báo) | `password_changed_notification.html` | `{{ if eq .Data.lang "en" }}Your Fitsy password was changed{{ else }}Mật khẩu Fitsy vừa được đổi{{ end }}` |
| Email address changed (bật thông báo) | `email_changed_notification.html` | `{{ if eq .Data.lang "en" }}Your Fitsy email was changed{{ else }}Email Fitsy vừa được đổi{{ end }}` |

- **Site URL** không có dấu `/` ở cuối, vì mẫu ghép thẳng `{{ .SiteURL }}/verify-email`.
- Tắt theo dõi lượt bấm (click tracking) ở Brevo cho các email này để link không bị viết lại.
- Link chỉ được dùng khi người dùng bấm nút trên trang Fitsy, nên hộp thư tự mở link để quét virus không làm mất hiệu lực. Email đăng ký và đặt lại mật khẩu có thêm mã để nhập tay.

## Đăng nhập, tài khoản và credit

- Đăng ký bằng tên hiển thị, email và mật khẩu ít nhất 8 ký tự, gồm chữ thường, chữ hoa, số và ký tự đặc biệt. Luật nằm ở `src/shared/password-rules.ts` và phải khớp **Password requirements** trong Supabase Auth. Lỗi mật khẩu được báo rõ, các lỗi đăng ký khác dùng thông báo chung để không lộ email đã tồn tại.
- Production (`AUTH_BACKEND=supabase`): Supabase Auth quản lý mật khẩu và phiên; backend xác thực access token bằng `getClaims`. Role ứng dụng (`user`, `koc`, `moderator`, `admin`) và trạng thái khoá nằm trong bảng `profiles`.
- **Đăng nhập bằng Google** (`AUTH_BACKEND=supabase` + `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`). Backend tự chạy OAuth với Google thay vì để Supabase chạy, nên màn chọn tài khoản của Google hiện tên miền Fitsy chứ không phải `<project>.supabase.co`:
  1. `GET /api/auth/oauth/google?next=/…` (web) hoặc `POST /api/auth/oauth/google/mobile` với `{redirect}` (mobile, trả `url` để mở và `claimSecret` để app giữ; app bản cũ vẫn dùng `GET …?client=mobile&redirect=…`) → tạo PKCE verifier + `state` lưu trong bộ nhớ máy chủ (10 phút, dùng một lần); web nhận thêm cookie `HttpOnly` `fitting_room_oauth` để ràng buộc đúng trình duyệt → chuyển sang `accounts.google.com`.
  2. `GET /api/auth/oauth/callback` đổi mã với Google (client secret + verifier, back channel) lấy `id_token` → `POST /auth/v1/token?grant_type=id_token` của Supabase lấy phiên.
  3. Web: đặt cookie phiên rồi quay về `next` (chỉ nhận đường dẫn nội bộ). Mobile: redirect về deep link kèm mã dùng một lần, app gửi mã cùng `claimSecret` tới `POST /api/auth/oauth/session` (2 phút, dùng một lần) rồi `setSession`.
  - Lỗi quay về `/?auth_error=…` (web) hoặc `…?auth_error=…` (mobile): `google_cancelled`, `google_expired`, `google_failed`, `google_unavailable`.
  - `state`, mã hand-off và PKCE verifier nằm trong bộ nhớ tiến trình: nhiều instance cần sticky routing, restart giữa chừng thì người dùng đăng nhập lại.
  - Tài khoản Google trùng email đã xác minh được Supabase gộp vào tài khoản cũ. Tài khoản chỉ có Google không có mật khẩu (`hasPassword=false`) nên phần đổi email/mật khẩu được ẩn.
  - Cấu hình: Google Cloud Console → OAuth client (Web application), Authorized redirect URI là **`<APP_BASE_URL>/api/auth/oauth/callback`** (không phải domain Supabase); Supabase → Authentication → Providers → Google: bật và dán **cùng** Client ID/Secret để Supabase chấp nhận `id_token`. Không cần thêm Redirect URL nào trong Supabase cho luồng này. Chạy migration 010 để tên Google vào `profiles`.
- Local (`AUTH_BACKEND=local`): mật khẩu băm `scrypt` với salt riêng, chỉ hash token phiên được lưu trong SQLite. Cookie `HttpOnly`, `SameSite=Lax`.
- Tủ đồ, ảnh người, kết quả và “Bộ đồ của tôi” đều phân vùng theo `user_id`.
- **Xoá tài khoản** (Cài đặt → Tài khoản, cả web và mobile): xoá tài khoản Supabase Auth; các bảng dữ liệu xoá theo `ON DELETE CASCADE`; ảnh trên R2 được đưa vào hàng đợi dọn dẹp có retry. Đơn thanh toán được giữ lại nhưng ẩn danh (migration 008). Server giữ thêm mã băm có khoá của email và số lượt miễn phí còn lại trong 12 tháng (`deleted_account_credits`, migration 046): đăng ký lại cùng email thì nhận đúng số lượt còn lại đó, không có 5 lượt mới. Đổi email cũng ghi mã băm của email cũ với 0 lượt, vì số lượt đi theo tài khoản.
- **Credit**: tài khoản mới có 5 lượt tạo ảnh trọn đời (gói Free). Tạo ảnh và tách đồ bằng AI (mỗi món tách ra 1 lượt, tối đa 5 món một lần) đều trừ credit; request lỗi được hoàn. Admin không tiêu credit. Mọi thay đổi số dư (dùng, hoàn, mua gói, admin chỉnh, hết hạn gói) đều ghi vào sổ `credit_ledger`.
- **Gói trả phí** (Plus/Pro/Max) cộng thêm credit vào số dư hiện có và gia hạn 30 ngày; mua gói khác khi gói cũ còn hạn thì thời gian còn lại được quy đổi theo giá (`server/billing/plan-time.ts`); hết hạn thì về Free và số dư về 0. Webhook payOS/MoMo gửi lặp không cộng hai lần.
- Bản mobile phát hành qua cửa hàng gửi header `X-Client-Channel: store`; backend không trả cổng thanh toán ngoài cho bản này.
- Dữ liệu local cũ **không** tự chuyển cho người đăng ký đầu tiên. Muốn claim, operator cấu hình `LEGACY_DATA_CLAIM_TOKEN` và gửi token qua header `X-Legacy-Data-Claim-Token` đúng một lần khi đăng ký account đầu tiên.

### Chạy với OpenRouter / FLUX 3 Image Klein

Tạo key tại OpenRouter và đảm bảo tài khoản còn hạn mức. Trên Render, đặt key trong mục Environment. Khi chạy local, ưu tiên biến môi trường của tiến trình thay vì ghi key vào file được chia sẻ:

```env
IMAGE_PROVIDER=openrouter
OPENROUTER_API_KEY=YOUR_SERVER_SIDE_API_KEY
OPENROUTER_IMAGE_MODEL=black-forest-labs/flux-3-image-klein
OPENROUTER_IMAGE_RESOLUTION=768
OPENROUTER_IMAGE_ASPECT_RATIO=match
```

Nếu một key từng xuất hiện trong ảnh chụp, chat, log hoặc workspace gửi cho người khác, phải revoke/rotate key đó; chỉ xoá chuỗi khỏi file không làm key cũ an toàn trở lại.

Backend đọc ảnh local, chuyển thành data URL và gửi qua `input_references`. OpenRouter trả ảnh base64; backend lưu output bằng `ImageStorage`. Chi phí thật của mỗi request được ghi từ `usage.cost` nhưng không log ảnh người dùng.

### Chuyển lại Gemini

Tạo API key trong Google AI Studio, sau đó sửa `.env` ở backend:

```env
IMAGE_PROVIDER=gemini
GEMINI_API_KEY=YOUR_SERVER_SIDE_API_KEY
GEMINI_IMAGE_MODEL=gemini-3.1-flash-image
GEMINI_TIMEOUT_MS=120000
```

Không commit `.env`. Backend đọc ảnh người và ảnh đồ từ storage local, chuyển chúng thành inline image data rồi mới gọi Gemini; Google không cần truy cập URL localhost. Output Gemini được lưu lại qua `ImageStorage` và chỉ key ảnh được ghi vào database.

## Thử trực tiếp bằng camera (Decart)

Người dùng gói trả phí bật camera và thấy món đồ được "mặc" lên người trong video trực tiếp (Decart Lucy VTON realtime, 720p), trước khi tạo ảnh chất lượng cao bằng luồng FLUX.

- **Lượt theo gói** (`server/plans/catalog.ts`): Free 0 · Plus 3 · Pro 10 · Max 30 lượt mỗi 30 ngày, mỗi lượt 10 giây (`livePreviewSeconds`). Quản trị viên không giới hạn.
- **Chế độ**: Tiêu chuẩn cho mọi gói trả phí; **Nhanh** (độ trễ thấp hơn, Decart tính 0,04 USD/giây) chỉ cho Pro và Max (`livePreviewFastMode`). Máy chủ từ chối `speed: fast` với gói khác (403 `fast_mode_not_included`); mỗi phiên Nhanh trừ `LIVE_PREVIEW_FAST_COST` lượt. Decart chưa có ràng buộc tốc độ trong client token, nên một client bị sửa vẫn có thể tự bật Nhanh. Cột `speed` trong `live_preview_sessions` và metadata token giúp đối soát.
- **Ảnh tham chiếu**: một món trong tủ đồ (máy chủ đọc ảnh đã tách nền và gửi về client dạng base64) hoặc ảnh người dùng tự chọn trên máy (đi thẳng từ thiết bị tới Decart, không lưu vào tủ đồ). Prompt chọn theo loại món đồ (`server/live-preview/prompts.ts`), `enhance` bật.
- **Luồng**: `POST /api/live-preview/sessions` kiểm gói, trừ 1 lượt (ghi bảng `live_preview_sessions`) → SDK gọi `POST /api/live-preview/sessions/:id/token` mỗi lần kết nối → máy chủ xin Decart client token sống 60 giây, chỉ dùng được model VTON và có `constraints.realtime.maxSessionDuration` = 10 giây, nên Decart tự cắt phiên dù client có bị sửa. Mỗi phiên tối đa 2 token (lần đầu + 1 lần tự kết nối lại) trong 2 phút. Token web còn bị khoá theo origin của site.
- **Hoàn lượt**: Decart từ chối cấp token đầu tiên thì xoá phiên (không mất lượt). Đã có hình thì không hoàn.
- **Chi phí**: 0,02 USD/giây → khoảng 0,2 USD (≈5.000đ) mỗi phiên 10 giây, tệ nhất 0,4 USD khi kết nối lại. Đặt `LIVE_PREVIEW_DAILY_LIMIT` làm cầu chì.
- **Web**: nút "Thử trực tiếp" ở trang Tạo ảnh (`src/features/live-preview/LivePreviewModal.tsx`, SDK `@decartai/sdk` nạp lười). Khi có `DECART_API_KEY`, `Permissions-Policy` mở `camera=(self)` và CSP `connect-src` thêm host Decart/LiveKit.
- **Mobile**: màn `mobile/src/app/live-preview.tsx` dùng LiveKit WebRTC, **không chạy trong Expo Go** (màn sẽ báo cần bản cài đặt). Xem [hướng dẫn mobile](mobile/README.md).
- Migration: `supabase/migrations/012_live_preview_sessions.sql`.

## Hiệu năng khi nhiều người dùng

- **Ảnh thu nhỏ**: `/uploads/:key?w=160|320|640` trả bản WebP thu nhỏ, tạo lần đầu có người xem rồi lưu cạnh ảnh gốc (`<khoá>__w320.webp`, `server/storage/thumbnails.ts`), tối đa 2 ảnh resize cùng lúc. Quyền xem luôn kiểm trên ảnh gốc; xin thẳng khoá thumbnail trả 404; xoá ảnh gốc thì xoá kèm thumbnail. Web dùng `thumbnailProps`/`thumbnailUrl` (`src/services/image-url.ts`, có `srcSet` 320/640), mobile dùng tham số `width` của `protectedImageSource`.
- **Nén phản hồi**: middleware `compression` (brotli/gzip) cho JSON, HTML, JS/CSS từ 1KB; bỏ qua `/uploads`.
- **Hàng đợi AI**: Render đặt 8 ảnh song song, 24 chờ, chờ tối đa 75 giây (tổng vẫn dưới timeout 150 giây của app). Server chủ yếu chờ OpenRouter nên tăng số song song không tốn CPU.
- **Mất mạng khi đang tạo ảnh**: web và mobile giữ trạng thái "đang tạo" rồi kiểm tra lại kết quả sau 8/20/40/70 giây, vì máy chủ vẫn tạo xong và lưu ảnh.
- **Nhiều instance**: khi `PERSISTENCE_BACKEND=postgres`, trạng thái đăng nhập Google và mã chuyển phiên mobile lưu ở bảng `oauth_states` (migration `013`, chỉ lưu hash của khoá) nên callback về instance nào cũng được. Lượt tách đồ chạy nền của web lưu ở `generation_requests` (khoá `extract:…`) nên hỏi kết quả ở instance nào cũng được, và kết quả đã xong không mất khi deploy. Hàng đợi AI và cache quyền xem ảnh là riêng từng instance, không ảnh hưởng đúng/sai.
- **Database**: `DATABASE_POOL_MAX=10` trên Render; `DATABASE_URL` nên là transaction pooler của Supabase (cổng 6543).

## Cấu trúc

Cả web lẫn server đều chia **theo tính năng**: mỗi thư mục giữ router/màn hình, logic và repository của đúng một tính năng; phần dùng chung nằm riêng.

```text
src/                      Web (React + Vite)
  App.tsx main.tsx        Khung ứng dụng và điều hướng (navigation.ts)
  features/
    auth/                 Đăng nhập, đăng ký, quên mật khẩu, Google
    onboarding/           Hướng dẫn lần đầu
    fitting-room/         Phòng thử: ảnh người, kết quả, hook tạo ảnh
    wardrobe/             Tủ đồ, thêm/sửa món đồ (upload-garment/ là các mảnh của hộp thoại tải lên)
    outfits/              Bộ sưu tập outfit
    live-preview/         Thử trực tiếp bằng camera (Decart)
    plans/                Gói đăng ký, trạng thái gói
    profile/ settings/    Hồ sơ, ảnh đại diện, cài đặt tài khoản
    social/ koc/          Bạn bè, bình chọn, bài đăng; KOC Studio
    recommendations/ shop/ Gợi ý outfit, cửa hàng
    admin/                Trang quản trị
  shared/
    components/           Thành phần dùng nhiều nơi (ConfirmDialog, ImageLightbox, Avatar, BrandMark…)
    layout/               Header, thanh điều hướng mobile
    hooks/                Hook chung
  lib/garment-normalizer/ Chuẩn hoá ảnh món đồ chạy trong Web Worker
  services/               Lớp gọi API (thêm header chống CSRF), tách nền trên trình duyệt
  store/ types/ styles/   Zustand store, kiểu dữ liệu dùng chung, CSS
server/                   Express API
  index.ts app.ts         Khởi tạo backend theo env; ráp router và middleware
  auth/                   Auth local (SQLite) và Supabase, Google OAuth, xoá tài khoản
  garments/               Tủ đồ: router /api/garments, AI Extract, repository SQLite/PostgreSQL
  generations/            Tạo ảnh thử đồ /api/generations
  user-data/              Ảnh toàn thân, kết quả, outfit đã lưu và repository của chúng
  live-preview/           Thử trực tiếp: phiên, lượt theo gói, token Decart
  billing/ credits/ plans/  Thanh toán payOS/MoMo, sổ credit, gói Free/Plus/Pro/Max
  social/ admin/ shop/    Mạng xã hội, quản trị + moderation, Shopee Affiliate
  koc/ recommendations/   KOC Studio và duyệt bài; gợi ý outfit (closet-search/ tìm món, starter/ thời tiết theo thành phố)
  features/ feedback/     Cờ tính năng (/api/config), gửi phản hồi qua SMTP
  db/                     Runner migration (db:migrate/status/verify), kiểm tra schema
  providers/              Adapter OpenRouter/Gemini/mock, hàng đợi AI có giới hạn
  prompts/                Prompt FLUX
  http/ config/           Security headers/CSP, rate limit, upload ảnh, phân trang; đọc env
  storage/                Hạ tầng lưu trữ: ảnh local/R2, pool PostgreSQL, hàng đợi dọn ảnh
  __tests__/              Helper PGlite cho test PostgreSQL
supabase/migrations/      Migration 001 đến 047, chạy theo thứ tự
mobile/                   App Expo/React Native dùng chung backend
```

## Đã hoàn thành ở Giai đoạn 1

- Layout ba vùng responsive, không có Three.js hoặc mô hình 3D.
- Upload ảnh mặt trước bắt buộc và mặt sau tùy chọn. Mỗi mặt gửi AI là một lượt riêng; AI lỗi hoặc hết lượt thì tách nền trên trình duyệt.
- Kiểm tra JPG/PNG/WebP và giới hạn 10MB cho ảnh món đồ.
- Xem ảnh gốc và ảnh đã tách nền cạnh nhau; có thể chọn ảnh khác và tách lại.
- Lưu, tải và xóa món đồ qua Express + SQLite + thư mục ảnh.
- Mỗi nhóm chỉ chọn một món, có nút bỏ chọn và phần tóm tắt bộ đồ.

## Đã hoàn thành ở Giai đoạn 2

- Upload ảnh người dùng dạng JPG/PNG/WebP, tối đa 10MB.
- Resize trên trình duyệt để cạnh dài tối đa 1024px; backend chỉ lưu bản đã resize.
- Cảnh báo ảnh ngang, tỷ lệ bất thường hoặc độ phân giải thấp. Kiểm tra tư thế hiện là heuristic và checklist người dùng, chưa dùng model pose detection.
- Checkbox bắt buộc xác nhận ảnh chính chủ và đồng ý gửi tới dịch vụ AI bên thứ ba.
- Checkbox tự reset khi đổi hoặc xoá ảnh.
- API xoá ảnh người dùng và toàn bộ kết quả; schema kết quả đã sẵn sàng cho Giai đoạn 3.

## Đã hoàn thành Giai đoạn 3 với OpenRouter và Gemini

- Interface `ImageProvider` dùng chung cho mock, Gemini và OpenRouter.
- Prompt hai góc nằm riêng trong `server/prompts/try-on-prompt.ts`.
- FLUX nhận ảnh người, tối đa bốn món đồ và dùng ảnh TRƯỚC làm reference cho ảnh SAU.
- Góc SAU ưu tiên ảnh mặt sau của món đồ khi có.
- Nút chính chỉ tạo ảnh TRƯỚC. Khi thành công, người dùng chủ động bấm “Tạo ảnh sau”; mỗi ảnh là một request tính phí riêng.
- Loading, lỗi và nút tạo lại được quản lý riêng theo từng góc.
- Phân loại lỗi quota, timeout, nội dung bị từ chối và provider không khả dụng.
- Output OpenRouter/Gemini được lưu bằng `ImageStorage`; file cũ được dọn khi tạo lại, đổi ảnh người hoặc xoá dữ liệu.

## Đã hoàn thành Giai đoạn 4 cho mục Bộ đồ của tôi

- Ảnh TRƯỚC được lưu ngay vào lịch sử; ảnh SAU là tuỳ chọn và được cập nhật vào đúng bộ khi người dùng chủ động tạo.
- Trang “Bộ đồ của tôi” hiển thị nhiều lần thử, hỗ trợ phóng to cặp ảnh và xoá từng bộ.
- Ảnh lịch sử được bảo toàn khi tạo bộ mới; “Xoá toàn bộ dữ liệu” dọn cả lịch sử và file liên quan.
- Chưa có tải ZIP; tính năng này vẫn nằm trong phần còn lại của Giai đoạn 4.

## Chưa làm

- Tải ZIP bộ đồ (phần còn lại của Giai đoạn 4).
- Provider MuAPI.
- Google Play Billing / App Store in-app purchase cho bản mobile trên cửa hàng.
- Cửa hàng và gợi ý sản phẩm có liên kết tiếp thị của KOL/KOC đang chờ chốt nguồn sản phẩm. Xem [lộ trình triển khai](docs/implementation-roadmap.md).

## Chuẩn hoá trang phục (Module garment-normalizer)

Module độc lập tại [`src/lib/garment-normalizer/`](src/lib/garment-normalizer) nhận ảnh món đồ sau khi tách nền (PNG RGBA) và chuẩn hoá để mọi món đồ nằm đúng khung, thẳng, cùng tỉ lệ:

- **Kiến trúc 2 tầng độc lập**:
  1. `core/`: Hàm thuần trên `RGBAImage = { data: Uint8ClampedArray; width; height }`, không DOM, chạy và test trực tiếp trong Node.js/Vitest.
  2. `io/`: Xử lý I/O, canvas multi-step halving resize, và chạy ngầm qua **Web Worker** (`postMessage` truyền `ArrayBuffer` dạng transferable, không đơ UI).
- **Lưu ý Safari di động**: Mobile Safari có giới hạn bộ nhớ/diện tích Canvas (`canvas.maxArea`), do đó `max_input_px` được mặc định là `2048` (trên các thiết bị iOS cũ hoặc bộ nhớ thấp có thể điều chỉnh xuống `1536`).
- **Hiệu năng thực tế (Benchmark)**: Ảnh độ phân giải $2048 \times 2048$ hoàn thành toàn bộ pipeline core trong **~930ms** (ngưỡng yêu cầu < 1.5 giây).
- **Kiểm thử tự động**: 10 kịch bản kiểm thử toàn diện tại `src/lib/garment-normalizer/__tests__/phase8_comprehensive.test.ts` (kiểm tra lệch tâm, nghiêng ±10°, nghiêng 25°, cắt mép, xoá rác, lấp lỗ, khử viền đỏ, tính lũy đẳng idempotent, và tỉ lệ relative).

## Module bạn bè & bình chọn

Đã thêm **Bảng tin** (/bang-tin) và **Bạn bè** (/ban-be): lời mời, nhóm, QR/link cá nhân, chia sẻ outfit và bình chọn 1 đến 3 bộ. Xem [hướng dẫn social](docs/social-module.md) để test bằng nhiều tài khoản và hiểu quyền ảnh, tuổi tự khai, báo cáo và giới hạn MVP. Không cần API key mới.

## Kiểm thử với mock provider

Để kiểm thử không tốn phí, đặt trong `.env`:

```env
IMAGE_PROVIDER=mock
MOCK_DELAY_MS=2000
```

Mock tạo từng ảnh theo đúng thao tác của người dùng. Mỗi ảnh là SVG có nhãn `NOT AI OUTPUT`; đây chỉ là dữ liệu giả để kiểm thử loading, lỗi, tạo lại và bố cục, không phải kết quả thử đồ AI.

## Cập nhật 2026-11-18: quyền xem trang cá nhân và bình chọn

- **Chạy `supabase/migrations/014_profile_visibility.sql` trước khi deploy.** Code mới đọc cột `social_profiles.profile_visibility`; deploy trước khi chạy migration sẽ làm mọi API mạng xã hội trả lỗi 500.
- **Chạy `supabase/migrations/015_poll_audience.sql` trước khi deploy.** Code mới đọc cột `social_polls.audience` (quyền riêng tư của bình chọn). Người tạo đổi quyền qua `POST /api/social/poll-audience` với `{ id, audience, excludedIds?, recipientIds? }`.
- **Chạy `supabase/migrations/016_generation_requests.sql` trước khi deploy.** Migration thêm bảng `generation_requests` (biên nhận theo `Idempotency-Key`): app gửi lại cùng mã khi mất mạng thì server trả kết quả đã lưu thay vì tạo ảnh và trừ lượt lần nữa. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/020_saved_looks_worn_log.sql` trước khi deploy** (trước đây đánh số 016; nội dung không đổi, dùng `if not exists` nên chạy lại an toàn). Migration thêm bảng `saved_looks` và `outfit_worn_log` cho `/api/saved-looks` và `/api/worn-log` (bộ đã lưu và lịch sử "Mặc hôm nay" của app theo tài khoản). Chưa chạy thì kiểm tra schema lúc khởi động báo thiếu migration, `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/021_garment_attributes.sql` trước khi deploy** (trước đây đánh số 017; nội dung không đổi). Migration thêm cột `garments.attributes` (thuộc tính AI: phong cách, độ trang trọng, độ ấm, màu, vùng cơ thể, lớp áo, mã bộ gốc) và loại đồ `onepiece` (đồ một mảnh). Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/018_outfit_feedback.sql` trước khi deploy.** Migration thêm bảng `outfit_feedback` (tín hiệu hành vi: áp dụng, lưu, mặc, đổi món, bỏ qua) cho `/api/outfit-feedback` để gợi ý học theo gu từng người. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/029_koc_review.sql` trước khi deploy.** Migration thêm bảng `koc_posts`, `koc_post_items` (bài KOC đi qua nháp, chờ duyệt, lên lịch, đã đăng, bị từ chối; mỗi món gắn sản phẩm cửa hàng, đúng sản phẩm hoặc món tương tự), cột `profiles.koc_trusted` (KOC tin cậy), trạng thái `pending`/`rejected` và cột duyệt cho `shop_products` (sản phẩm KOC đề xuất phải được duyệt mới hiện trong cửa hàng), thêm loại thông báo và hành động nhật ký admin. KOC không đăng bài qua `/api/social/publish` nữa mà dùng KOC Studio (`/api/koc`); admin/moderator duyệt ở `/api/admin/koc`. Chi tiết: `docs/koc-review.md`. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/030_koc_inspiration.sql` trước khi deploy.** Migration thêm bảng `koc_post_saves` (lưu bài KOC), `wishlist_products` ("Muốn mua"), `koc_item_reports` (báo sản phẩm không đúng), cột `koc_post_items.category`, `koc_posts.report_hidden_at`, cột `koc_items`, `inspiration_post_id`, `inspiration_credit` cho `saved_outfits` (phối lại từ bài KOC, ghi nguồn cảm hứng) và loại thông báo `koc-post-report-hidden`. Dùng cho bảng tin "Cảm hứng" (`/api/koc-feed`) và "Phối lại". Biến mới `KOC_REPORT_HIDE_THRESHOLD` (mặc định `3`): số người khác nhau báo sai sản phẩm thì bài tự tạm ẩn chờ duyệt lại. Chi tiết: `docs/koc-review.md`. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/032_koc_post_events.sql` trước khi deploy** (sau 030, 031). Migration thêm bảng `koc_post_events`: số liệu ẩn danh cho bài KOC (lượt xem, lưu món, phối lại, bấm Mua), dùng cho mục Số liệu trong KOC Studio (`/api/koc/stats`). Chi tiết: `docs/koc-review.md`. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy mọi migration từ `033` đến `043` trước khi deploy** (đều chạy lại được): `033_hidden_posts` và `040_hidden_polls` (ẩn bài/bình chọn cho riêng người dùng), `034_garment_names` (`garments.name_i18n` tên vi/en), `035_wardrobe_analysis_consent` (đồng ý cho AI phân tích tủ đồ), `036_auth_profile_trigger_insert_only` (trigger auth không ghi đè tên hồ sơ), `037_onboarding_states` (`/api/onboarding`), `038_db_hardening` (quyền bảng, cột `credit_ledger.generation_key`), `039_social_feed_indexes` và `041_review_indexes` (index), `042_recommendation_impressions` (đo tỉ lệ chọn gợi ý), `043_function_execute_defaults` (quyền chạy hàm).
- **Chạy `supabase/migrations/044_extraction_reservations.sql` trước khi deploy** (chạy lại được): bảng `extraction_reservations` để hoàn credit khi lượt tách đồ bị ngắt giữa chừng. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/045_social_privacy.sql` trước khi deploy** (chạy lại được): cột `friend_group_members.joined_at` (bài chia sẻ cho nhóm chỉ hiện với người đã ở trong nhóm lúc đăng) và index dọn link bình chọn công khai hết hạn. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ.
- **Chạy `supabase/migrations/046_deleted_account_credits.sql` trước khi deploy** (chạy lại được): bảng `deleted_account_credits` và trigger xếp hàng dọn ảnh khi `auth.users` bị xoá. Chưa chạy thì `/api/health` trả 503 và Render giữ bản cũ. `047_drop_social_state.sql` xoá bảng `social_state` cũ, chạy lúc nào cũng được sau 009.
- `/api/social` không trả danh sách người theo dõi. `followerCount` chỉ gửi cho chính chủ tài khoản (KOC chỉ thấy tổng số, không thấy danh tính); người khác không thấy số này.
- Tài khoản KOL/KOC (role `koc`) không kết bạn, theo dõi, lập nhóm, tạo hay bỏ phiếu bình chọn, kể cả link bình chọn công khai (`POST /api/shared-polls`); người dùng khác cũng không gửi hay chấp nhận được lời mời kết bạn với KOC. Máy chủ trả 403. Admin không bị giới hạn.
- `poll-create` nhận `audience` (`public` | `friends` | `friends_except` | `specific`), `excludedIds`, `recipientIds`; `hours` từ 1 đến 24, bỏ trống là 24.
- `GET /api/social/profile/:id` trả `locked: true` (chỉ tên, ảnh đại diện) thay vì 404 khi chủ hồ sơ giới hạn người xem, và trả thêm `polls`.

## Chạy bằng Docker

`Dockerfile` build hai tầng: tầng build cài toàn bộ thư viện và tạo `dist/` + `dist-server/`; tầng chạy chỉ cài thư viện server (`dependencies`). Thư viện chỉ dùng cho giao diện web nằm ở `devDependencies` vì Vite đã gói chúng vào `dist/`, nên **không thêm thư viện web vào `dependencies`** (server không import chúng; image sẽ phình thêm vài trăm MB).

```bash
docker build -t fitsy .                       # thêm --build-arg VITE_SENTRY_DSN=... nếu dùng Sentry web
docker run --env-file .env -p 8787:8787 fitsy
```

Image chạy bằng user `node`, có `HEALTHCHECK` gọi `/api/health`, không chứa `.env` hay dữ liệu local (xem `.dockerignore`). Production vẫn cần `PERSISTENCE_BACKEND=postgres`, `AUTH_BACKEND=supabase`, `IMAGE_STORAGE=r2` như trên Render.

## Cấu hình môi trường cho dev

| File mẫu | Dùng khi | Cần key thật? |
|---|---|---|
| `.env.local.example` | Dev hoàn toàn trên máy: Supabase CLI (Docker) cho database + đăng nhập + hộp thư giả, ảnh trên đĩa, AI giả lập | Không |
| `.env.staging.example` | Chạy trên máy nhưng dùng môi trường staging dùng chung (Supabase/R2 staging, key AI riêng) | Có, lấy từ kho bí mật của nhóm |
| `.env.example` | Danh sách đầy đủ mọi biến (tham khảo, cấu hình Render) | Không áp dụng |

Copy file phù hợp thành `.env` rồi điền. **Không copy key production từ Render về máy**; production key chỉ nằm trên Render. Email (Brevo) được cấu hình làm SMTP trong Supabase project, server không cần key Brevo; khi dev local, email vào Mailpit `http://127.0.0.1:54324`.
