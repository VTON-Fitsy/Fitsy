# Duyệt bài KOC và sản phẩm KOC đề xuất

Migration: `supabase/migrations/029_koc_review.sql` (chạy trước khi deploy, chạy lại được). SQLite tự tạo bảng tương ứng trong `fitting-room.sqlite` khi khởi động.

Toàn bộ `/api/koc`, `/api/koc-feed`, `/api/admin/koc` nằm sau cờ tính năng `koc` (admin bật/tắt, xem `server/features/`, `server/app.ts`); cờ tắt thì server chặn các API này. Giao diện duyệt của admin/moderator ở `src/features/admin/` (`KocPostReviewPanel.tsx`, `ProductReviewPanel.tsx`); KOC Studio ở `src/features/koc/`.

## Quy tắc sản phẩm

1. Mỗi món trong bài KOC gắn với một sản phẩm cửa hàng **của chính KOC đó** (trạng thái `active` hoặc `pending`) **hoặc của tài khoản admin** (trạng thái `active`). Không gắn sản phẩm của KOC khác (hoa hồng sẽ về người khác).
2. Sản phẩm KOC thêm (tay hoặc import) bắt đầu ở `pending`, phải được admin/moderator duyệt mới hiện trong cửa hàng và mua được qua `/go/:id` (chỉ nhận `active`). Sản phẩm admin tạo là `active` ngay.
3. KOC đổi ảnh sản phẩm `active`/`hidden`/`rejected` thì sản phẩm về lại `pending` (xoá thông tin duyệt cũ). Sửa tên, giá giữ trạng thái. Admin sửa thì giữ trạng thái.
4. Chủ sản phẩm chỉ bật/tắt `active` <-> `hidden` khi sản phẩm đang `active` hoặc `hidden`; còn lại trả 409 "Sản phẩm đang chờ duyệt hoặc bị từ chối.".

Trạng thái sản phẩm (`ShopProductStatus`): `active` (Đang bán), `hidden` (Đã ẩn), `pending` (Chờ duyệt), `rejected` (Bị từ chối, xem `reviewNote`).

## Vòng đời bài KOC

```
draft --gửi duyệt--> pending --duyệt--> published (hoặc scheduled nếu hẹn giờ trong tương lai)
  ^                    |   \--từ chối--> rejected --sửa--> draft
  \------rút lại-------/
scheduled --đến giờ (publishDue)--> published
```

| Trạng thái | Nghĩa | KOC sửa được? |
| --- | --- | --- |
| `draft` | Nháp, chưa gửi | Có |
| `pending` | Chờ admin/moderator duyệt | Không (rút lại về nháp được) |
| `scheduled` | Đã duyệt, chờ đến giờ hẹn | Không |
| `published` | Đang hiện trên feed | Không |
| `rejected` | Bị từ chối, có `rejectionReason` | Có (sửa thì về `draft`, lý do giữ đến khi gửi lại) |

- Bài KOC đăng trước tính năng này (dòng `social_posts` không có `koc_posts`) giữ nguyên, hiện trong KOC Studio là bài cũ, chỉ xoá được.
- KOC không còn dùng `post-create` của social (bị chặn trong `server/social/koc-policy.ts`). Admin vẫn đăng qua trình soạn bài social.
- Xoá bài (mọi trạng thái): gỡ dòng `social_posts` nếu đã đăng, xoá `koc_posts` và dọn ảnh.

### KOC tin cậy và duyệt mẫu

- Cờ `profiles.koc_trusted` (SQLite: `users.koc_trusted`), chỉ admin bật/tắt, audit `user.koc_trust_changed`.
- Bài của KOC tin cậy khi gửi: nếu **mọi** sản phẩm gắn đã `active` thì tự đăng (`published`, hoặc `scheduled` nếu hẹn giờ), `reviewMode = 'sampled'`, và với xác suất `KOC_SAMPLE_RATE` (mặc định `0.25`) bài được đánh dấu `sampled = true` để vào hàng **Duyệt mẫu**. Nếu còn sản phẩm chưa duyệt thì bài vào `pending` như thường (`reviewMode = 'full'`).
- Hàng Duyệt mẫu: bài `published`/`scheduled`, `sampled`, `sample_checked_at` null, cũ nhất trước. Duyệt đạt đặt `sampleCheckedAt`; từ chối gỡ bài khỏi social và chuyển `rejected`.

### Đăng và gỡ

- Đăng = chèn dòng `social_posts` cùng id (visibility `public`, `group_ids` rỗng) qua `SocialService.publishCreatorPost`. Feed, trang cá nhân, quyền xem ảnh tiếp tục đọc `social_posts` như cũ.
- Gỡ = xoá dòng đó qua `SocialService.removeCreatorPost` (không dọn ảnh vì `koc_posts` vẫn giữ).
- `KocService.publishDue(now)` chuyển bài `scheduled` đến giờ sang `published`; chạy mỗi 60 giây, lúc khởi động, và đầu `GET /api/koc/posts`, `GET /api/admin/koc/posts`.

### Ảnh

Ảnh bài chưa đăng (nháp, chờ duyệt, bị từ chối, lên lịch) chỉ chủ bài và admin/moderator xem được. Ảnh trong `koc_posts` được tính là đang dùng (hàng đợi dọn ảnh không xoá), nằm trong danh sách ảnh khi xoá tài khoản.

## Bảng dữ liệu (Postgres)

- `koc_posts`: `id`, `owner_id`, `title` (≤120), `caption` (≤500), `image_urls` (1–5), `style_tags`, `occasion_tags`, `status`, `review_mode` (`full`|`sampled`|null), `sampled`, `sample_checked_at`, `rights_confirmed`, `affiliate_disclosed`, `scheduled_at`, `submitted_at`, `published_at`, `reviewed_by`, `reviewed_at`, `rejection_reason` (≤500), `created_at`, `updated_at`.
- `koc_post_items`: khoá (`post_id`, `position` 0–19), `image_index` 0–4, `label` 1–60 ký tự, `product_id` (null khi sản phẩm bị xoá), `match_level` (`exact`|`similar`).
- `shop_products`: thêm `review_note` (≤500), `reviewed_by`, `reviewed_at`; status thêm `pending`, `rejected`.
- `profiles.koc_trusted`.
- Constraint đã đổi: `shop_products_status_check`, `social_notifications_kind_check`, `admin_audit_logs_action_check`; mới: `shop_products_review_note_check`.

## API

Kiểu dữ liệu ở `server/koc/types.ts` (`KocPost`, `KocPostInput`, `KocQueuePost`, ...). Giới hạn ở `KOC_LIMITS`; thẻ phong cách/dịp ở `KOC_STYLE_TAGS`, `KOC_OCCASION_TAGS` (tối đa 3 mỗi loại).

### KOC (`/api/koc`, cần đăng nhập, role `koc`; khác thì 403 "Chỉ tài khoản KOL/KOC dùng được KOC Studio.")

| Method | Đường dẫn | Body | Trả về |
| --- | --- | --- | --- |
| GET | `/posts` | | `{ items: KocPost[], legacyCount?: number }`, mới sửa nhất trước |
| GET | `/products` | | `{ items: KocItemProduct[] }` sản phẩm gắn được |
| POST | `/posts` | multipart: `images` (1–5 ảnh), `data` = JSON `KocPostInput` | 201 `KocPost` (`draft`) |
| PATCH | `/posts/:id` | JSON `KocPostInput` | `KocPost`; chỉ khi `draft`/`rejected`, khác thì 409 |
| POST | `/posts/:id/submit` | | `KocPost` (`pending`, hoặc `published`/`scheduled` với KOC tin cậy) |
| POST | `/posts/:id/withdraw` | | `KocPost` (`pending` -> `draft`) |
| DELETE | `/posts/:id` | | 204 |

`KocPostInput`: `{ title, caption, styleTags, occasionTags, scheduledAt: string | null, rightsConfirmed, affiliateDisclosed, items: [{ imageIndex, label, productId: string | null, matchLevel: 'exact' | 'similar' }] }`. Nháp được để trống tiêu đề và món chưa gắn sản phẩm.

Kiểm tra khi gửi duyệt (400): có tiêu đề; ít nhất 1 món; mọi món có sản phẩm; mọi sản phẩm gắn được theo quy tắc 1; đã xác nhận quyền dùng ảnh và công bố link tiếp thị liên kết; `scheduledAt` null hoặc trong tương lai, tối đa 30 ngày; tiêu đề + dòng trống + mô tả không quá 500 ký tự (đếm theo code point), vì bảng tin ghép tiêu đề lên đầu mô tả và cột `social_posts.caption` giới hạn 500.

### Người duyệt (`/api/admin/koc`, role `admin` hoặc `moderator`)

| Method | Đường dẫn | Body | Trả về |
| --- | --- | --- | --- |
| GET | `/posts?queue=pending\|sampled` | | `{ items: KocQueuePost[] }`, cũ nhất trước, kèm chi tiết sản phẩm |
| POST | `/posts/:id/review` | `KocPostReview` | `KocPost` |
| GET | `/products?status=pending` | | `{ items: KocQueueProduct[] }`, cũ nhất trước |
| POST | `/products/:id/review` | `KocProductReview` | `ShopProduct` |

`KocPostReview`: `{ decision: 'approve' | 'reject', reason?: string, checklist?: { color, style, material, brand } }`.

- Bài `pending`: duyệt cần đủ 4 mục checklist (400 "Hãy đối chiếu đủ màu, kiểu, chất liệu và thương hiệu.") và mọi sản phẩm đã `active` (409 "Còn sản phẩm chưa được duyệt."); kết quả `published` hoặc `scheduled`, báo `koc-post-approved`, audit `koc_post.approved`. Từ chối cần `reason` 5–500 ký tự, báo `koc-post-rejected`, audit `koc_post.rejected`.
- Bài tự đăng được lấy mẫu: duyệt đặt `sampleCheckedAt` (audit `koc_post.sample_passed`); từ chối cần lý do, gỡ khỏi social, `rejected` (audit `koc_post.unpublished`, báo `koc-post-rejected`).
- Trạng thái khác: 409.

`KocProductReview`: `{ decision: 'approve' | 'reject', note?: string, expected?: { title, imageUrl } }`. Chỉ sản phẩm `pending` (khác thì 409); điều kiện nằm ngay trong câu UPDATE nên hai người duyệt cùng lúc thì người sau nhận 409. Có `expected` mà tên/ảnh đã đổi (KOC vừa sửa) thì 409 "Sản phẩm vừa được KOC sửa...". Duyệt -> `active`; từ chối cần `note` 5–500 ký tự -> `rejected`. Báo chủ sản phẩm `product-approved`/`product-rejected` (bỏ qua nếu chủ là người duyệt), audit `shop_product.approved`/`shop_product.rejected`.

### Thay đổi API khác

- `/api/shop`: `POST /products` và import tạo `pending` cho KOC, `active` cho admin; `GET /products/manage` trả thêm `status`, `reviewNote`, `reviewedBy`, `reviewedAt`. `PATCH {status}` chỉ đổi khi sản phẩm đang `active`/`hidden` (kiểm tra trong câu UPDATE, 409 nếu không); KOC đổi ảnh thì về `pending` (so ảnh cũ/mới trong câu UPDATE).
- `GET /api/koc-feed/posts?ids=a,b` (mọi tài khoản đã đăng nhập) -> `{ items: KocPublicPost[] }`: phần KOC của bài đã đăng (thẻ, món, nhãn "Món tương tự", link mua `/go/<id>` chỉ với sản phẩm đang bán, cờ công bố tiếp thị liên kết). Web hiện dưới bài trên bảng tin.
- `PATCH /api/admin/users/:id` nhận thêm `kocTrusted: boolean` (chỉ admin); `AdminUser` có `kocTrusted`.
- `POST /api/social/post-delete` với bài KOC: xoá cả `koc_posts` và ảnh.

## Thông báo

| kind | Nội dung | Web mở |
| --- | --- | --- |
| `koc-post-approved` | Bài đăng KOC của bạn đã được duyệt. | `/koc?post=<id>` |
| `koc-post-rejected` | Bài đăng KOC của bạn bị từ chối. Xem lý do trong KOC Studio. | `/koc?post=<id>` |
| `product-approved` | Sản phẩm bạn đề xuất đã được duyệt. | `/cua-hang` |
| `product-rejected` | Sản phẩm bạn đề xuất bị từ chối. | `/cua-hang` |

Gửi qua `SocialService.notify` (cả hai store). Trên mobile, bấm thông báo chỉ đánh dấu đã đọc (mobile chưa có KOC Studio; mobile chỉ có phần Cảm hứng, chi tiết bài `koc-post/[id]`, Muốn mua và báo sản phẩm).

## Biến môi trường

- `KOC_SAMPLE_RATE` (0–1, mặc định `0.25`): tỉ lệ bài của KOC tin cậy vào hàng Duyệt mẫu.
- `KOC_REPORT_HIDE_THRESHOLD` (số nguyên ≥ 1, mặc định `3`): số người **khác nhau** còn báo cáo mở trên một bài để bài tự tạm ẩn (xem bước 3).

## Bước 3: Cảm hứng, lưu bài, muốn mua, báo sản phẩm, phối lại

Migration: `supabase/migrations/030_koc_inspiration.sql` (chạy trước khi deploy, chạy lại được). SQLite tạo bảng/cột tương ứng trong constructor của repository. Kiểu dữ liệu ở `server/koc/types.ts` (mobile chép lại ở `mobile/src/types/api.ts`).

### Dữ liệu mới

- `koc_post_items.category` (null hoặc `tops`/`outerwear`/`bottoms`/`onepiece`/`shoes`/`accessories`): KOC chọn trong KOC Studio (Áo, Áo khoác, Quần/Váy, Đồ một mảnh, Giày, Phụ kiện; không bắt buộc). Phòng thử dùng để biết món nào thay món nào.
- `koc_posts.report_hidden_at`: bài đang tạm ẩn vì báo cáo. Còn giá trị thì bài phải được admin duyệt lại (KOC tin cậy cũng không tự đăng lại).
- `koc_post_saves(user_id, post_id, created_at)`: "Lưu bài".
- `wishlist_products(user_id, product_id, source_post_id, created_at)`: "Muốn mua" (lưu từng món). `source_post_id` về null khi bài bị xoá.
- `koc_item_reports(id, post_id, position, product_id, reporter_id, reason, note ≤300, status open|resolved, created_at)`, duy nhất theo (`post_id`, `position`, `reporter_id`): mỗi người báo một món một lần.
- `saved_outfits.koc_items` (jsonb, mặc định `[]`), `inspiration_post_id` (null khi bài bị xoá), `inspiration_credit` (mặc định false). SQLite: `koc_items_json`, `inspiration_post_id`, `inspiration_credit`.
- Loại thông báo `koc-post-report-hidden`.
- Constraint mới: `koc_post_items_category_check`; đổi: `social_notifications_kind_check`.

### Bảng tin "Cảm hứng"

- Web: tab "Bảng tin" | "Cảm hứng" trong trang Khám phá (`/bang-tin?tab=cam-hung`). Mobile: công tắc "Bạn bè" | "Cảm hứng" trong tab Khám phá. Không thêm tab mới.
- Hiện bài `published` của **mọi** KOC, mới đăng nhất trước. Lọc: Tất cả / Đang theo dõi (ẩn với tài khoản KOC) / Đã lưu, thẻ phong cách và dịp (chọn nhiều, trùng một thẻ là đủ).
- Thẻ bài: ảnh bìa lớn, tên KOC, số món, nhãn "Có hoa hồng" (`hasCommission`). Không có bình luận, số người theo dõi hay xếp hạng.
- Chặn (hai chiều) thì không thấy bài của nhau. Bài bị admin ẩn trên social (`social_posts.hidden_at`) không hiện.
- Chi tiết bài (web: hộp thoại, link `/bang-tin?koc=<id>`; mobile: màn `koc-post/[id]`): ảnh, tiêu đề, mô tả, KOC, thẻ, dòng công bố hoa hồng, từng món (ảnh sản phẩm, nhãn, tên, giá, nhãn "Món tương tự", "Lưu", "Mua" qua `/go/<id>`, "Báo sản phẩm không đúng"), "Lưu bài" và "Phối lại". Chủ bài không thấy nút báo và lưu.

### Báo sản phẩm không đúng và tự tạm ẩn

- Lý do (`KOC_REPORT_REASONS`): `wrong-color` Sai màu, `wrong-style` Sai kiểu dáng, `wrong-material` Sai chất liệu, `wrong-brand` Sai thương hiệu, `other` Lý do khác; ghi chú tuỳ chọn, tối đa 300 ký tự.
- Chủ bài không tự báo (403). Báo lại cùng món: 409.
- Sau mỗi lần báo, đếm số người **khác nhau** còn báo cáo `open` trên bài. Đạt `KOC_REPORT_HIDE_THRESHOLD` thì (chỉ khi bài còn `published`): `status = 'pending'`, `reviewMode = 'full'`, `sampled = false`, `reportHiddenAt = submittedAt = now`, gỡ khỏi social (`removeCreatorPost`), báo chủ bài `koc-post-report-hidden` (actor là chính chủ bài để không lộ người báo). Kết quả trả `hidden: true`.
- Danh tính người báo không bao giờ trả cho KOC hay trong màn duyệt; người duyệt chỉ thấy số báo cáo, số theo từng lý do và ghi chú theo món (`KocQueueReport`).
- Hàng chờ duyệt (`GET /api/admin/koc/posts?queue=pending`) có thêm `reportHidden` và `reports`. Duyệt hay từ chối bài tạm ẩn đều đóng (`resolved`) các báo cáo đang mở; duyệt xoá `reportHiddenAt`. Điều kiện duyệt như thường (đủ checklist, sản phẩm `active`); đăng lại qua `publishCreatorPost`.

### Muốn mua và lưu bài

- Chỉ bài đang hiện mới lưu được. Danh sách đã lưu chỉ trả bài còn `published`.
- "Muốn mua" chỉ nhận sản phẩm `active`. `sourcePostId` chỉ giữ khi đó là bài đã đăng có chứa sản phẩm đó, không thì bỏ (null). Danh sách trả cả sản phẩm đã ngừng bán (`available: false`, hiện "Hết hàng").
- Web: mục "Muốn mua" trong trang cá nhân. Mobile: mục "Muốn mua" trong màn Hồ sơ.

### Phối lại và ghi nguồn cảm hứng

- "Phối lại" đưa các món có sản phẩm đang bán của bài vào khay **"Từ bài KOC"** trong phòng thử. Đây là món tạm: không ghi vào tủ đồ, không tính vào giới hạn tủ đồ; có tính vào số món tối đa mỗi lần tạo ảnh của gói và trừ 1 lượt như thường.
- Yêu cầu tạo ảnh `POST /api/generations/angles/:angle` nhận thêm `kocItems: [{ postId, position }]` (cùng một bài, tối đa 8, server sắp theo `position` và bỏ trùng) và `creditInspiration?: boolean` (mặc định true). `garmentIds` được rỗng khi có `kocItems`; tổng hai danh sách từ 1 đến giới hạn của gói.
- Server kiểm tra món (`KocService.resolveRemixItems`: bài còn đăng và hiện được, món còn, sản phẩm `active` có ảnh hợp lệ) và tải ảnh sản phẩm qua `server/shop/product-image-fetcher.ts` (URL chỉ lấy từ DB, không theo redirect, hết giờ 8 giây, tối đa 8 MB, kiểm tra bằng sharp, chuyển webp, có cache) **trước khi** trừ lượt; lỗi trả 400 và không mất lượt. Mặt sau dùng lại ảnh sản phẩm mặt trước.
- Bộ đồ lưu ảnh chụp các món KOC (`kocItems`), `inspirationPostId`, `inspirationCredit`. `GET /api/generations/outfits` trả thêm `kocItems` và `inspiration` (`OutfitInspiration`: tên KOC đọc lúc trả, `published`).
- Khi chia sẻ (bình chọn, trang cá nhân), `SharedOutfit.inspiration` ("Lấy cảm hứng từ <KOC>") chỉ có khi chủ bộ đồ bật ghi nguồn, bài còn đăng, và cả người xem lẫn chủ bộ đồ không có chặn với KOC.

### API bước 3 (`/api/koc-feed`, cần đăng nhập, mọi vai trò)

| Method | Đường dẫn | Body | Trả về |
| --- | --- | --- | --- |
| GET | `/inspiration?cursor=&style=a,b&occasion=x&following=1&saved=1&limit=20` | | `KocFeedPage` (`limit` 1–30; `cursor` mờ, gửi lại nguyên văn) |
| GET | `/posts/:id` | | `KocFeedPost`; 404 "Bài không còn hiển thị." nếu chưa đăng, bị chặn hoặc bị ẩn |
| GET | `/posts?ids=a,b` | | `{ items: KocPublicPost[] }` (món có thêm `position`, `category`, `product.id`) |
| POST | `/posts/:id/save` | | `{ saved: true }` |
| DELETE | `/posts/:id/save` | | `{ saved: false }` |
| POST | `/posts/:id/items/:position/report` | `KocReportInput` `{ reason, note? }` | `KocReportResult` `{ reported: true, hidden }`; 400 lý do/ghi chú sai, 403 bài của mình, 404 bài/món không hiện, 409 đã báo |
| GET | `/wishlist` | | `{ items: WishlistItem[] }`, mới thêm nhất trước |
| POST | `/wishlist` | `{ productId, sourcePostId? }` | `{ wishlisted: true }` |
| DELETE | `/wishlist/:productId` | | `{ wishlisted: false }` |

Khác:

| Method | Đường dẫn | Body | Trả về |
| --- | --- | --- | --- |
| POST | `/api/generations/angles/:angle` | thêm `kocItems?`, `creditInspiration?` | như cũ |
| GET | `/api/generations/outfits` | | mỗi bộ đồ thêm `kocItems`, `inspiration` |
| PUT | `/api/generations/outfits/:id/inspiration` | `{ credit: boolean }` | `{ credit }`; chỉ chủ bộ đồ, 404 nếu bộ đồ không có nguồn cảm hứng |

`KocPostInput.items[]` nhận thêm `category?` (một trong 6 loại hoặc null).

### Thông báo bước 3

| kind | Nội dung | Web mở |
| --- | --- | --- |
| `koc-post-report-hidden` | Bài đăng KOC của bạn tạm ẩn vì nhiều người báo sai sản phẩm. Bài đang chờ duyệt lại. | `/koc?post=<id>` |

### Xoá tài khoản

PostgreSQL cascade từ `auth.users` (bài đã lưu, muốn mua, báo cáo). SQLite: `KocRepository.deleteUserData` xoá thêm các dòng này của người dùng.

## Bước 4: Số liệu bài KOC

Migration `032_koc_post_events.sql` thêm bảng `koc_post_events` (SQLite tự tạo bảng tương đương). Mỗi dòng là một lượt tương tác ẩn danh với bài KOC đã đăng:

| Loại | Khi nào ghi | Chống đếm trùng |
|---|---|---|
| `view` | Người dùng mở chi tiết bài (`GET /api/koc-feed/posts/:id`); chủ bài không tính | 1 lượt / người / bài / ngày |
| `item_save` | Lưu một món vào "Muốn mua" từ bài (có `sourcePostId`) | 1 lượt / người / món / ngày |
| `remix` | Tạo ảnh góc trước thành công khi phối lại bài; ghi 1 dòng cấp bài (`position` null) và 1 dòng cho mỗi món đã dùng | 1 lượt / người / ngày |
| `click` | Bấm "Mua" qua `/go/<sản phẩm>?p=<bài>&i=<vị trí món>`; chỉ tính khi món đó đúng là sản phẩm này | Không (không cần đăng nhập; `/go` đã giới hạn theo IP) |

- Ngày tính theo giờ Việt Nam. `dedupe_key` là mã băm SHA-256, không chứa id người xem ở dạng đọc được; `user_id` chỉ dùng trong server và bị bỏ (SET NULL) khi người xem xoá tài khoản. Xoá bài thì xoá số liệu của bài.
- Link "Mua" trong bài KOC (bảng tin, chi tiết bài) có thêm `?p=&i=` để ghi nguồn; link trong "Muốn mua" vẫn là `/go/<id>`.
- Lỗi khi ghi số liệu chỉ ghi log, không làm hỏng thao tác của người dùng.
- Cột "Đơn" chưa có: cần dữ liệu chuyển đổi từ Shopee (bước 5).

### API số liệu (`/api/koc`, role `koc`)

| Method | Đường dẫn | Trả về |
|---|---|---|
| GET | `/api/koc/stats?days=7\|30` | `KocStats`: tổng lượt xem / lưu món / phối lại / bấm Mua, người theo dõi mới (null trên SQLite vì không có lịch sử theo dõi), dãy theo ngày, 5 bài nổi bật (xếp theo lượt xem rồi bấm Mua) |
| GET | `/api/koc/posts/:id/stats?days=7\|30\|all` | `KocPostStats`: số liệu một bài của chính KOC, dãy theo ngày ("Từ đầu" bắt đầu từ ngày đăng, tối đa 1 năm) và bảng theo từng món. Bài của người khác: 404 |

Khoảng thời gian khác trả 400. "Phối lại" trong tổng chỉ đếm dòng cấp bài; bảng theo món dùng dòng từng món. KOC không bao giờ thấy danh tính người xem; tổng người theo dõi vẫn lấy từ `/api/social`.

### Giao diện

KOC Studio (web) có mục **Số liệu**: chọn 7/30 ngày, ô tổng cho từng chỉ số, biểu đồ cột theo ngày (chọn chỉ số, rê chuột xem số, có nút xem dạng bảng), danh sách 5 bài nổi bật. Thẻ bài đã từng đăng có nút **Số liệu** mở số liệu riêng của bài (7/30 ngày/từ đầu, bảng theo từng món).
