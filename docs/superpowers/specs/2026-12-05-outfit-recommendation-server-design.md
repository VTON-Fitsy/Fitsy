# Gợi ý phối đồ: bộ luật mới chạy trên máy chủ

Ngày: 2026-12-05 · Trạng thái: chờ duyệt

## Vì sao làm

Gợi ý phối đồ trên production đang ra bộ sai rõ ràng (áo bóng đá + áo khoác kimono + hakama + guốc geta,
chấm "90% hài hòa", nhãn "trang phục truyền thống đồng bộ"). Nguyên nhân đã thấy trong code: luật phong
cách ở `garment-profile.ts` cho qua chỉ cần **một** cặp phong cách bất kỳ hợp nhau, nên món được Gemini gắn
`traditional` + `casual` lọt qua cạnh áo `sport` + `casual`; điểm "bộ gốc" còn đẩy bộ lên cao.

Chủ dự án muốn thay cả cách chấm bằng bộ luật hai tầng khắt khe hơn (file `rule_engine.txt` của chủ dự án:
tầng 1 luật cấm, tầng 2 chấm điểm 4 phần × 25%), và chạy bộ máy trên máy chủ để web và app luôn ra cùng
một kết quả, đổi luật không cần cập nhật app.

## Mục tiêu

- Không bao giờ gợi ý bộ vi phạm luật cấm (phong cách lệch, trang trọng lệch, thời tiết cực đoan, trùng
  ô đồ, màu/phong cách người dùng đã cấm).
- Điểm phản ánh đúng chất lượng: Xuất sắc 85–100, Tốt 70–84, Chấp nhận được 55–69 (chỉ hiện khi tủ thiếu
  lựa chọn), dưới 55 không gợi ý.
- Một bộ máy duy nhất trên máy chủ cho cả web và app (gợi ý, đổi món, khoảng trống tủ đồ).
- Mỗi luật có test riêng.

## Không làm (non-goals)

- Không dùng dáng người, chiều cao, tông da (bỏ mục 4.3 và 5.3 của file luật) để không thu dữ liệu riêng tư.
- Không dùng embedding / vector DB / LLM để chọn đồ. Hướng FashionCLIP để dành cho "Món nên mua" và Shop
  như một dự án riêng sau này.
- Không đụng bộ máy phối đồ của tủ đồ mẫu (`server/starter/engine.ts`); hợp nhất để sau.
- Không đổi khung giao diện gợi ý (chỉ đổi hàng chip hoàn cảnh thành tính chất và nhãn điểm).

## Điều sẽ là thất bại dù code chạy (anti-goals)

- Bộ lệch phong cách kiểu áo bóng đá + kimono vẫn xuất hiện.
- Người mới (tủ ít đồ, chưa có giày) không thấy gợi ý nào.
- Mở gợi ý làm server Render chậm cho các API khác, hoặc người dùng chờ lâu hơn ~2 giây khi đổi tính chất.
- Gửi vị trí của người dùng lên máy chủ (app đang hứa "Fitsy không lưu vị trí của bạn trên máy chủ").

## Ràng buộc

- Máy chủ là Render gói nhỏ, có lúc "ngủ"; tủ đồ tối đa 1.000 món (gói Max).
- Thời tiết vẫn lấy trên máy người dùng (open-meteo theo vị trí cấp thành phố); client chỉ gửi nhiệt độ và
  tình trạng thời tiết lên, không gửi tọa độ.
- Web deploy độc lập với app; app cũ đang dùng bộ máy cũ trên máy vẫn phải chạy được cho tới khi cập nhật.
- Lưu trữ có hai backend: SQLite (dev) và Postgres/Supabase (production); migration tiếp theo là `028`.

## Các hướng đã cân nhắc

| Hướng | Đổi lại | Kết quả |
|---|---|---|
| A. Viết lại bộ máy tại chỗ, vẫn chạy trên máy người dùng | Nhẹ server, nhanh; đổi luật phải cập nhật app | Không chọn |
| B. Bộ máy mới song song có công tắc | An toàn khi chuyển; phải giữ hai bộ máy | Không chọn |
| **C. Bộ máy mới chạy trên máy chủ, trả qua API** | Một nguồn luật, đổi luật không cần cập nhật app; server gánh tính toán, cần giới hạn khối lượng và chịu độ trễ mạng | **Chủ dự án chọn** |
| Hybrid embedding (FashionCLIP + vector DB) | Đo độ giống chứ không đo độ hợp, không xử lý thời tiết/tính chất, thêm hạ tầng | Không chọn cho phối đồ; để dành cho Shop |

## Những gì đã quyết

### Bộ luật

Theo file luật của chủ dự án, với các điều chỉnh đã thống nhất:

**Tầng 1 – luật cấm (vi phạm = loại):**
- HC-01 đồ một mảnh không đi với quần/áo trùm (trừ áo dài, slip dress, yếm — và đồ một mảnh có quần cùng bộ gốc như kimono + hakama).
- HC-02 đồ bơi không bao giờ được tự gợi ý (không còn hoàn cảnh Đi biển); bodysuit phải có quần.
- HC-03 trùng chức năng (2 áo cổ cứng, 2 áo khoác nặng, 2 quần, thắt lưng + dây đeo quần).
- HC-04 đủ bộ tối thiểu: (đồ một mảnh hoặc áo + quần) + giày. **Ngoại lệ:** tủ chưa có đôi giày nào thì
  vẫn gợi ý phần quần áo và kèm lời nhắc "Thêm giày để hoàn thiện".
- HC-05 biên độ trang trọng ≤ 2, bỏ qua món chưa phân tích (ngoại lệ sneaker tối giản với smart casual/suit trẻ). Nới từ ≤ 1 sau khi chấm với 100 bộ stylist (16/12).
- HC-06 trang trọng trung bình phải nằm trong khoảng của tính chất đã chọn (lệch tối đa 1), cùng các cặp
  cấm liệt kê trong file. Tính chất Truyền thống chỉ nhận bộ toàn đồ `traditional`.
- HC-07 biên độ độ ấm ≤ 2 trên thân bộ (áo, quần/váy, đồ một mảnh; không tính áo khoác và giày); HC-08 giới hạn theo nhiệt độ; HC-09 điều kiện mưa.
- HC-10 món thuộc màu/phong cách người dùng đã cấm.
- HC-11 phụ kiện (cà vạt, tất trắng với giày tây, đồ da lệch tông).
- **HC-12 (thêm):** đồ truyền thống và đồ hóa trang chỉ đi với đồ cùng loại. Kiểm tra theo phong cách
  "chính" của từng món: món có `traditional`/`cosplay` thì mọi món khác trong bộ cũng phải có phong cách đó.

**Tầng 2 – chấm điểm (mỗi phần 25%, thang 0–100):**
- Thời tiết (mục 3): độ ấm mục tiêu theo nhiệt độ, số lớp áo, chất liệu và màu theo nắng/ẩm/gió.
- Tỷ lệ (mục 4.1 + 4.2): tỷ lệ 1/3–2/3 và cân bằng phom. **Bỏ 4.3.**
- Màu (mục 5.1, 5.2, 5.4): số màu nhấn, hòa sắc, họa tiết, đồng bộ kim loại/da. **Bỏ 5.3.**
- Gu (mục 6): màu/phong cách yêu thích, mức ưu tiên thoải mái, cộng thêm điểm gu học từ hành vi
  (`/api/outfit-feedback/affinity`, đã có) và giảm điểm món vừa mặc (`worn-log`, đã có).
- Bộ gốc (các món tách từ cùng một ảnh): cộng nhẹ, chỉ sau khi qua hết luật cấm.

Luật cần một thuộc tính mà món đồ chưa có thì **bỏ qua luật đó** cho món ấy (không loại oan); phần điểm
liên quan tính theo các luật còn áp dụng được.

### Tính chất (thay hẳn hoàn cảnh)

Người dùng chọn bộ đồ theo tính chất muốn thể hiện thay vì nơi chốn. Mỗi tính chất quy về khoảng trang
trọng (cho HC-06) và nhóm phong cách ưu tiên (cộng điểm ở phần Gu):

| Tính chất | Trang trọng | Phong cách ưu tiên | Ví dụ |
|---|---|---|---|
| Bình thường | 1–2 | casual, street | áo thun, jeans, sneaker |
| Năng động | 1–2 | sport, casual | đồ tập, jogger, giày chạy |
| Cá tính | 2–3 | street, party | oversize, họa tiết, boots |
| Thư sinh | 2–3 | casual, office | sơ mi, polo, quần kaki, loafer; tông trung tính/pastel |
| Lịch sự | 3–4 | office, formal | sơ mi, quần âu, blazer, giày da |
| Sang trọng | 4–5 | formal, party | vest, đầm, lụa, len; tông tối/trung tính |
| Truyền thống | theo bộ | traditional | áo dài, kimono, hanbok |

Mất các luật gắn nơi chốn: đồ bơi không còn được tự gợi ý; "đi gym" gộp vào Năng động.
Dữ liệu đã lưu theo hoàn cảnh cũ được đổi: casual → Bình thường, work → Lịch sự, party → Sang trọng,
sport → Năng động.

### Thuộc tính món đồ

Gemini (khi tách đồ và khi phân tích lại) trả thêm: kiểu món (`subType`), phom (ôm/vừa/rộng), độ dài
(ngắn/ngang hông/dài), chất liệu, chống nước, cỡ họa tiết (trơn/nhỏ/to). Nhóm màu nóng/lạnh/trung tính và
độ sáng tính trên máy chủ từ mã màu đã có (`garment-colors.ts`), không hỏi Gemini.
Đồ cũ được phân tích lại tự động qua luồng bổ sung thuộc tính hiện có (`/attributes/backfill`, mở rộng để
nhận ra món thiếu trường mới); không trừ lượt người dùng, tốn credit OpenRouter của chủ dự án.

### Hồ sơ gu người dùng

Lưu trên máy chủ (hiện sở thích onboarding chỉ nằm trong localStorage của web): phong cách yêu thích,
bảng màu yêu thích, **màu không bao giờ mặc, phong cách không bao giờ mặc, mức ưu tiên thoải mái 1–5**.
Chỉnh trong Cài đặt trên web và app. Lần đầu mở bản mới, web tự đẩy sở thích onboarding đang có trong
localStorage lên máy chủ.

### API

- `POST /api/outfit-recommendations` — vào: tính chất, thời tiết (nhiệt độ, tình trạng, độ ẩm, gió), số
  bộ tối đa. Ra: danh sách bộ (món theo ô, điểm, mức Xuất sắc/Tốt/Chấp nhận được, nhãn, lời giải thích),
  khoảng trống tủ đồ, cờ "thiếu giày".
- `POST /api/outfit-recommendations/swap` — vào: bộ hiện tại (id các món), ô cần đổi, tính chất, thời
  tiết. Ra: bộ sau khi đổi, hoặc báo không có món thay hợp lệ.
- Máy chủ tự đọc tủ đồ, thuộc tính, hồ sơ gu, điểm gu và lịch sử mặc của người dùng.

### Giao diện

Giữ khung hiện tại trên web (`OutfitRecommendationModal`) và app (`weather-card` + các component
`recommendation/`): thay hàng chip hoàn cảnh bằng 7 tính chất, nhãn điểm theo 3 mức, thêm lời nhắc thiếu
giày, trạng thái đang tải và lỗi mạng (có nút thử lại).

## Để người xây quyết

- Cách chia file của bộ máy trên máy chủ (gợi ý: `server/recommendations/` với `hard-rules`, từng phần
  điểm, `engine`, `router`) và chuyển các phần dùng chung từ `src/features/outfits/recommendation/` sang.
- Giới hạn khối lượng tính: lọc từng món theo luật cấm đơn lẻ trước, giữ tối đa vài chục ứng viên mỗi ô
  theo điểm sơ bộ rồi mới ghép bộ; có thời gian chờ tối đa. Mục tiêu: tủ 1.000 món vẫn trả trong vài trăm
  mili giây trên server hiện tại.
- Bộ nhớ đệm ngắn hạn theo (người dùng, tính chất, dải nhiệt độ, phiên bản tủ đồ) nếu cần.
- Bảng giá trị cụ thể cho thuộc tính mới và cách quy đổi phong cách hiện có sang bộ luật (giữ tập phong
  cách hiện tại: casual, street, sport, office, formal, party, traditional, cosplay, loungewear).
- Migration `028` cho hồ sơ gu (SQLite + Postgres) và cách đổi hoàn cảnh cũ sang tính chất trong dữ liệu đã lưu.
- Bộ máy cũ trên client: gỡ khỏi web khi chuyển; app giữ mã cũ cho đến khi bản app mới dùng API được phát hành.

## Các điểm người viết tự quyết (chủ dự án kiểm tra lại khi đọc)

- HC-12 kiểm tra theo phong cách "chính" thay vì "có cặp nào hợp" — để chặn đúng lỗi kimono.
- HC-01 cho phép đồ một mảnh + quần cùng bộ gốc (kimono + hakama) như bộ máy hiện tại.
- Nhóm màu nóng/lạnh tính từ mã màu thay vì hỏi Gemini.
- Danh sách 7 tính chất và khoảng trang trọng của từng tính chất (bảng ở trên); party → Sang trọng.
- Mục tiêu độ trễ ~2 giây cho mỗi lần đổi tính chất (gồm cả mạng).
- Mất mạng hoặc server đang "ngủ": app và web hiện kết quả gợi ý gần nhất đã lưu trên máy (kèm nút thử lại)
  thay vì màn trống, vì bộ máy không còn chạy được khi offline.
- Thứ tự phát hành: máy chủ trước (API mới + thuộc tính mới, giữ tương thích với app cũ), rồi web, rồi app.
