# Gợi ý phối đồ trên máy chủ (bộ luật mới) – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thay bộ máy gợi ý phối đồ chạy trên máy người dùng bằng bộ máy luật hai tầng chạy trên máy chủ, chọn theo 7 tính chất, dùng chung cho web và app.

**Architecture:** Module mới `server/recommendations/` (thuần TypeScript, không I/O) gồm luật cấm, bốn phần chấm điểm và bộ ghép bộ; một router Express đọc tủ đồ, hồ sơ gu, điểm gu và lịch sử mặc rồi gọi bộ máy. Thuộc tính món đồ được mở rộng (phiên bản 2) và đồ cũ được phân tích lại qua luồng backfill sẵn có. Web (`OutfitRecommendationModal`) và app (`services/recommendation.ts`) chuyển sang gọi API; bộ máy cũ `rule-engine.ts` bị gỡ.

**Tech Stack:** Node + Express + TypeScript (NodeNext, `noUncheckedIndexedAccess`), Vitest (project `server` và `web`), SQLite (better-sqlite3) + Postgres/Supabase, React + Vite (web), Expo SDK 58 + React Query (app).

**Spec:** `docs/superpowers/specs/2026-12-05-outfit-recommendation-server-design.md`

## Global Constraints

- **Không chạy `git commit`/`git push`** ở bất kỳ bước nào; chủ dự án tự làm git. Mỗi task kết thúc bằng bước "Kiểm tra" thay cho commit.
- Không chạy `expo export`, `eas build`, `eas update`. App chỉ kiểm bằng `npx tsc --noEmit` và `npx expo lint` trong `mobile/`.
- `server/` không import được từ `src/` (`rootDir: server`). Mọi logic bộ máy nằm trong `server/recommendations/`.
- App import mã dùng chung qua đường dẫn tương đối `../../../src/shared/...` (đã có tiền lệ).
- Không gửi vị trí lên máy chủ: request chỉ có nhiệt độ, tình trạng, độ ẩm, gió.
- Ngưỡng điểm: Xuất sắc 85–100, Tốt 70–84, Chấp nhận được 55–69 (chỉ hiện khi tủ thiếu lựa chọn), dưới 55 không gợi ý.
- Tổng điểm = 0.25 × (Thời tiết + Tỷ lệ + Màu + Gu), mỗi phần thang 0–100; cộng +5 nếu là bộ gốc; kẹp 0–100.
- Bỏ mục 4.3 (dáng người, chiều cao) và 5.3 (tông da) của file luật.
- Thuộc tính thiếu thì luật cần thuộc tính đó bỏ qua (không loại, không cộng/trừ).
- 7 tính chất (id → nhãn → khoảng trang trọng → phong cách ưu tiên):
  `everyday` Bình thường [1,2] casual, street · `active` Năng động [1,2] sport, casual · `edgy` Cá tính [2,3] street, party · `preppy` Thư sinh [2,3] casual, office · `smart` Lịch sự [3,4] office, formal · `elegant` Sang trọng [4,5] formal, party · `traditional` Truyền thống [1,5] traditional.
- Đổi hoàn cảnh cũ: `casual → everyday`, `work → smart`, `party → elegant`, `sport → active`.
- Chữ hiển thị theo quy tắc dự án: không thêm dòng chú thích giải thích tính năng; chỉ chữ thao tác, lỗi và giới hạn khi xảy ra.
- Migration mới đánh số `028`.

## Review Focus

1. **Tủ đồ rỗng hoặc chỉ có áo (chưa có quần/giày):** API trả 200 với `outfits: []`, `gaps` nêu ô thiếu, `missingShoes` đúng; giao diện hiện lời nhắc chứ không vỡ. → test ở Task 6 và Task 7.
2. **Món cũ chưa có thuộc tính (`attributes: null`) hoặc thuộc tính phiên bản 1 (thiếu `fit`, `material`…):** vẫn được gợi ý, không bị loại oan. → test ở Task 4 và Task 6.
3. **Tủ 1.000 món:** `recommendOutfits` trả trong < 400 ms trên máy dev và không quét toàn bộ tổ hợp. → test ở Task 6.
4. **Request rác** (tính chất lạ, nhiệt độ không phải số, `limit` 0 hoặc 99, id món của người khác khi đổi món): 400 hoặc bỏ qua id lạ, không 500. → test ở Task 7.
5. **Mất mạng / server ngủ trên app và web:** hiện kết quả gần nhất đã lưu kèm nút thử lại thay vì màn trống. → kiểm ở Task 8 (test web) và Task 10 (lưu cache trên app).

---

## File Structure

**Máy chủ – mới**
- `server/recommendations/types.ts` — `Vibe`, `VIBES`, `VIBE_RULES`, `WeatherInput`, `EngineGarment`, `OutfitSlots`, `StyleProfile`, `EngineContext`, `ScoredOutfit`, `ScoreTier`, `RuleCode`.
- `server/recommendations/colors.ts` — họ màu, trung tính, độ sáng, quan hệ màu.
- `server/recommendations/hard-rules.ts` — luật cấm từng món và cả bộ (HC-01…HC-12).
- `server/recommendations/scoring.ts` — bốn phần điểm, tổng điểm, xếp mức.
- `server/recommendations/engine.ts` — ghép bộ, chọn phụ kiện, đổi món, khoảng trống tủ đồ.
- `server/recommendations/sample-wardrobe.ts` — tủ đồ mẫu có sẵn thuộc tính (chuyển từ `src/features/outfits/recommendation/sample-wardrobe.ts`).
- `server/recommendations/router.ts` — `POST /api/outfit-recommendations`, `POST /api/outfit-recommendations/swap`.
- Test cạnh từng file: `*.test.ts`.
- `supabase/migrations/028_style_profiles.sql`.

**Máy chủ – sửa**
- `server/garments/garment-attributes.ts` (+ test) — trường mới, `version: 2`.
- `server/garments/garment-extractor.ts` — `ATTRIBUTE_INSTRUCTIONS` thêm trường mới.
- `server/garments/garment-repository.ts`, `sqlite-garment-repository.ts`, `postgres-garment-repository.ts` — `listMissingAttributes` gồm cả bản v1.
- `server/garments/router.ts` — export `toResponse`.
- `server/user-data/user-data-repository.ts`, `sqlite-…`, `postgres-…`, `router.ts` — hồ sơ gu.
- `server/storage/schema-check.ts` — kiểm bảng `style_profiles`.
- `server/app.ts` — gắn router mới.

**Web**
- Mới: `src/shared/recommendation/vibes.ts` (id, nhãn vi/en/zh, biểu tượng, bảng đổi hoàn cảnh cũ — dùng chung web + app), `src/services/recommendation-api.ts`, `src/services/style-profile-api.ts`, `src/types/recommendation-api.ts`.
- Sửa: `src/features/outfits/recommendation/OutfitRecommendationModal.tsx` (+ test), `schedule-assistant.ts` (+ test), `src/features/settings/SettingsPage.tsx`, `src/features/onboarding/OnboardingFlow.tsx`.
- Xoá: `src/features/outfits/recommendation/rule-engine.ts`, `rule-engine.test.ts`, `garment-profile.ts`, `sample-wardrobe.ts` (khi không còn ai import).

**App**
- Sửa: `mobile/src/services/recommendation.ts`, `mobile/src/services/device-store.ts`, `mobile/src/types/api.ts`, `mobile/src/components/recommendation/occasion-chips.tsx` (đổi thành chip tính chất), `outfit-preview.tsx`, `outfit-thumbnails.tsx`, `mobile/src/components/weather-card.tsx`, `mobile/src/screens/try-on/index.tsx`, `mobile/src/app/settings.tsx`.

---

### Task 1: Thuộc tính món đồ phiên bản 2

**Files:**
- Modify: `server/garments/garment-attributes.ts`, `server/garments/garment-extractor.ts` (hằng `ATTRIBUTE_INSTRUCTIONS`), `server/garments/garment-repository.ts`, `server/garments/sqlite-garment-repository.ts:175-180`, `server/garments/postgres-garment-repository.ts:119-125`
- Test: `server/garments/garment-attributes.test.ts`, `server/garments/sqlite-garment-repository.test.ts`

**Interfaces:**
- Produces (export từ `garment-attributes.ts`):
  - `GARMENT_SUBTYPES` = `['dress','jumpsuit','romper','ao_dai','slip_dress','overalls','kimono','hanbok','swimsuit','bodysuit','shirt','polo','t_shirt','tank_top','sweater','hoodie','turtleneck','blazer','suit_jacket','puffer','leather_jacket','coat','trench','windbreaker','cardigan','denim_jacket','jeans','trousers','shorts','sport_shorts','skirt','joggers','leggings','hakama','sneakers','running_shoes','loafers','oxfords','derby','heels','boots','sandals','flip_flops','slippers','suede_shoes','canvas_shoes','geta','belt','suspenders','tie','socks','bag','backpack','hat','scarf','gloves','watch','jewelry','sunglasses','umbrella','other']` và `type GarmentSubType`.
  - `GARMENT_FITS = ['tight','regular','loose']`, `GARMENT_LENGTHS = ['crop','regular','long']`, `GARMENT_MATERIALS = ['linen','cotton','denim','wool','leather','silk','synthetic','knit','fleece','other']`, `PATTERN_SCALES = ['solid','small','large']`, cùng các type tương ứng.
  - `GarmentAttributes` thêm các trường **tuỳ chọn**: `subType?: GarmentSubType`, `fit?: GarmentFit`, `length?: GarmentLength`, `material?: GarmentMaterial`, `waterproof?: boolean`, `patternScale?: PatternScale`, và trường bắt buộc `version: 1 | 2`.
  - `CURRENT_ATTRIBUTES_VERSION = 2`.
  - `sanitizeGarmentAttributes(raw, category, source, setId?)` giữ chữ ký cũ; trả `version: 2`; trường mới chỉ có mặt khi giá trị hợp lệ (bỏ hẳn key, không để `undefined`).
  - `parseStoredAttributes` đọc bản cũ không có `version` thành `version: 1`.
- `GarmentRepository.listMissingAttributes(userId, limit)` giữ chữ ký; trả cả món `attributes IS NULL` lẫn món có `version` < 2.

- [ ] **Step 1: Viết test thất bại** trong `garment-attributes.test.ts`:
  - `sanitizeGarmentAttributes({ subType: 'Polo', fit: 'LOOSE', length: 'crop', material: 'linen', waterproof: true, patternScale: 'large' }, 'tops', 'vision')` → `subType: 'polo'`, `fit: 'loose'`, `length: 'crop'`, `material: 'linen'`, `waterproof: true`, `patternScale: 'large'`, `version: 2`.
  - Giá trị rác (`fit: 'baggy'`, `waterproof: 'yes'`) → `'fit' in result === false`, `'waterproof' in result === false`.
  - `parseStoredAttributes(JSON.stringify({ styles: ['casual'], formality: 2, warmth: 2, colors: [], pattern: 'solid', seasons: [], coverage: ['torso'], layer: 'base', setId: null, source: 'vision' }), 'tops')?.version === 1`.
- [ ] **Step 2: Viết test thất bại** trong `sqlite-garment-repository.test.ts`: tạo 3 món (một `attributes: null`, một v1, một v2) → `listMissingAttributes(user, 10)` trả đúng 2 món (null và v1).
- [ ] **Step 3: Chạy** `npx vitest run server/garments/garment-attributes.test.ts server/garments/sqlite-garment-repository.test.ts` → FAIL.
- [ ] **Step 4: Sửa `garment-attributes.ts`** theo Interfaces (dùng `pickOne` sẵn có; `waterproof` chỉ nhận boolean thật).
- [ ] **Step 5: Sửa truy vấn backfill:** SQLite `WHERE user_id = ? AND (attributes IS NULL OR COALESCE(json_extract(attributes, '$.version'), 1) < 2)`; Postgres `AND (attributes IS NULL OR COALESCE((attributes->>'version')::int, 1) < 2)` (cột `attributes` là JSONB — kiểm lại kiểu cột trong migration gốc; nếu là TEXT thì `(attributes::jsonb->>'version')`).
- [ ] **Step 6: Thêm vào `ATTRIBUTE_INSTRUCTIONS`** (prompt tiếng Anh, giữ phong cách hiện có) các trường: `"subType"` (một giá trị trong `GARMENT_SUBTYPES`, nối bằng ` | `), `"fit"`, `"length"` (độ dài thân với áo/áo khoác; với quần: `long` = chạm/quét đất), `"material"`, `"waterproof"` (true chỉ khi rõ là đồ chống nước), `"patternScale"`. Cập nhật mẫu JSON trong prompt cho khớp.
- [ ] **Step 7: Kiểm tra** `npx vitest run server/garments` → PASS; `npx tsc -p tsconfig.server.json --noEmit` không lỗi ngoài file test.

---

### Task 2: Hồ sơ gu người dùng trên máy chủ

**Files:**
- Create: `supabase/migrations/028_style_profiles.sql`
- Modify: `server/user-data/user-data-repository.ts`, `sqlite-user-data-repository.ts` (khối `CREATE TABLE IF NOT EXISTS`), `postgres-user-data-repository.ts`, `server/user-data/router.ts`, `server/storage/schema-check.ts`
- Test: `server/user-data/router.test.ts`, `server/user-data/sqlite-user-data-repository.test.ts`

**Interfaces:**
- Produces: type `StyleProfile` (định nghĩa ở `server/recommendations/types.ts`, Task 3 — task này tạo file đó với riêng type này nếu Task 3 chưa chạy):
  `{ favoriteStyles: GarmentStyle[]; favoriteColors: ColorFamily[]; bannedStyles: GarmentStyle[]; bannedColors: ColorFamily[]; comfortPriority: 1 | 2 | 3 | 4 | 5 }`, `DEFAULT_STYLE_PROFILE` với mảng rỗng và `comfortPriority: 3`.
- Repository: `getStyleProfile(userId: string): Promise<StyleProfile | null>`, `saveStyleProfile(userId: string, profile: StyleProfile): Promise<StyleProfile>`.
- Routes (trong `createUserDataRouter`, đã mount dưới `/api` có `requireAuth`): `GET /style-profile` → `StyleProfile` (mặc định nếu chưa lưu); `PUT /style-profile` → làm sạch body, lưu, trả bản đã lưu; 400 khi `comfortPriority` không phải số nguyên 1–5.
- Bảng `style_profiles(user_id PK, profile_json/profile JSONB, updated_at)`; Postgres có RLS như các bảng user-data khác (sao chép mẫu từ `020_saved_looks_worn_log.sql`).

- [ ] **Step 1: Viết test thất bại** `router.test.ts`: `GET /api/style-profile` lần đầu → `{ favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 }`; `PUT` với `{ favoriteStyles: ['street','bogus'], bannedColors: ['red'], comfortPriority: 5 }` → trả `favoriteStyles: ['street']`, `bannedColors: ['red']`, `comfortPriority: 5`; `GET` lại trả đúng bản đó; `PUT` `comfortPriority: 9` → 400.
- [ ] **Step 2: Chạy** `npx vitest run server/user-data/router.test.ts` → FAIL.
- [ ] **Step 3: Viết migration 028, bảng SQLite, hai repository, hai route, mục schema-check** `{ table: 'style_profiles', column: 'user_id', migration: '028_style_profiles.sql' }`. Làm sạch bằng danh sách `GARMENT_STYLES` và `COLOR_FAMILIES` (Task 3 export `COLOR_FAMILIES`; nếu chạy trước Task 3 thì tạo `server/recommendations/colors.ts` với hằng này trước).
- [ ] **Step 4: Kiểm tra** `npx vitest run server/user-data` → PASS (gồm test Postgres PGlite sẵn có).

---

### Task 3: Kiểu dữ liệu, tính chất và màu sắc của bộ máy

**Files:**
- Create: `server/recommendations/types.ts`, `server/recommendations/colors.ts`
- Test: `server/recommendations/colors.test.ts`

**Interfaces:**
- `types.ts`:
  - `VIBES = ['everyday','active','edgy','preppy','smart','elegant','traditional'] as const`, `type Vibe`.
  - `VIBE_RULES: Record<Vibe, { formality: [number, number]; preferredStyles: GarmentStyle[] }>` đúng bảng ở Global Constraints.
  - `LEGACY_OCCASION_TO_VIBE = { casual: 'everyday', work: 'smart', party: 'elegant', sport: 'active' } as const`.
  - `WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'windy' | 'cold' | 'humid' | 'snowy'`; `WeatherInput = { temperatureC: number; condition: WeatherCondition; humidity?: number; windKph?: number }`.
  - `EngineGarment = { id: string; name: string; category: GarmentCategory; attributes: GarmentAttributes | null; setId: string | null }`.
  - `SlotName = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes'`; `OutfitSlots = { tops?: EngineGarment; bottoms?: EngineGarment; onepiece?: EngineGarment; outerwear?: EngineGarment; shoes?: EngineGarment; accessories: EngineGarment[] }`.
  - `EngineContext = { vibe: Vibe; weather: WeatherInput; profile: StyleProfile; affinity: AffinityProfile | null; recentWornIds: string[]; wardrobeHasShoes: boolean; avoidHeavyLayers?: boolean; preferLight?: boolean }` (`AffinityProfile` từ `server/user-data/outfit-feedback.ts`).
  - `RuleCode = 'HC-01' | … | 'HC-12' | 'VIBE'`.
  - `ScoreParts = { weather: number; proportion: number; color: number; preference: number }`; `ScoreTier = 'excellent' | 'good' | 'acceptable'`.
  - `ScoredOutfit = { id: string; slots: OutfitSlots; score: number; tier: ScoreTier; parts: ScoreParts; isOriginalSet: boolean; tags: string[]; explanation: string }`.
- `colors.ts`:
  - `COLOR_FAMILIES = ['black','white','gray','beige','navy','brown','red','orange','yellow','green','blue','purple','pink'] as const`, `type ColorFamily`; `NEUTRAL_FAMILIES: ReadonlySet<ColorFamily>` = black, white, gray, beige, navy.
  - `colorFamilyOf(name: string): ColorFamily | null` — tên màu tiếng Anh từ Gemini (`colors[]`), so khớp từ khoá (vd. `charcoal→gray`, `cream/ivory/off-white→beige`, `tan/camel→brown`, `burgundy/maroon→red`, `olive/khaki→green`, `teal/turquoise→blue`, `lavender/violet→purple`).
  - `isOffWhite(name: string): boolean` (cream, ivory, off-white, ecru).
  - `lightnessOf(name: string): 'light' | 'medium' | 'dark'` (tiền tố `light/pale/pastel` → light, `dark/deep/navy/black/charcoal` → dark).
  - `areAnalogous(a: ColorFamily, b: ColorFamily): boolean` — cặp liền kề: red–orange, orange–yellow, yellow–green, green–blue, blue–purple, purple–pink, pink–red, blue–navy.
  - `areComplementary(a, b): boolean` — blue/navy–orange, blue/navy–brown, red–green, yellow–purple.
- Ghi chú: spec ghi nhóm màu tính "từ mã màu"; kế hoạch dùng tên màu Gemini đã lưu trong thuộc tính để khỏi đọc ảnh mỗi lần gợi ý (cùng mục đích, không tốn I/O).

- [ ] **Step 1: Viết test thất bại** `colors.test.ts`: `colorFamilyOf('Charcoal Grey') === 'gray'`, `colorFamilyOf('navy blue') === 'navy'`, `colorFamilyOf('burgundy') === 'red'`, `colorFamilyOf('xyz') === null`, `isOffWhite('ivory') === true`, `lightnessOf('pastel pink') === 'light'`, `areAnalogous('blue','green') === true`, `areComplementary('navy','orange') === true`, `areComplementary('red','blue') === false`.
- [ ] **Step 2: Chạy** `npx vitest run server/recommendations/colors.test.ts` → FAIL.
- [ ] **Step 3: Viết `types.ts` và `colors.ts`** theo Interfaces.
- [ ] **Step 4: Kiểm tra** test PASS; `npx tsc -p tsconfig.server.json --noEmit` sạch.

---

### Task 4: Luật cấm (Tầng 1)

**Files:**
- Create: `server/recommendations/hard-rules.ts`
- Test: `server/recommendations/hard-rules.test.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `itemViolation(garment: EngineGarment, ctx: EngineContext): RuleCode | null` — luật xét được trên từng món, dùng để lọc trước:
    - HC-02 `subType === 'swimsuit'` → loại.
    - HC-08 `temperatureC >= 30` và `warmth >= 4` → loại.
    - HC-10 màu chính (`colorFamilyOf(colors[0])`) thuộc `bannedColors`, hoặc `styles` giao `bannedStyles` → loại.
    - `VIBE` (thuộc HC-06): `formality` ngoài `[min - 1, max + 1]` của tính chất → loại; tính chất `traditional`: món chính (không phải phụ kiện) thiếu style `traditional` → loại.
  - `outfitViolation(slots: OutfitSlots, ctx: EngineContext): RuleCode | null` — trả mã luật đầu tiên bị vi phạm:
    - HC-01 có `onepiece` (subType không thuộc `ao_dai`, `slip_dress`, `overalls`) mà có `bottoms` khác `setId` với onepiece, hoặc có `tops`.
    - HC-02 `tops.subType === 'bodysuit'` mà không có `bottoms`.
    - HC-03 `outerwear.subType ∈ {shirt, polo}` và `tops.subType ∈ {shirt, polo}`; phụ kiện có cả `belt` và `suspenders`.
    - HC-04 `ctx.wardrobeHasShoes` mà không có `shoes`; thiếu (`onepiece` hoặc `tops`+`bottoms`).
    - HC-05 `max(formality) - min(formality) > 1` trên các món chính; ngoại lệ: bỏ `shoes` khỏi phép tính khi `shoes.subType === 'sneakers'`, `shoes.formality === 2` và các món còn lại nằm trong 3–4.
    - HC-06 trung bình `formality` các món chính ngoài `[min - 1, max + 1]`; các cặp cấm: món `formality >= 4` cùng `subType ∈ {sport_shorts, flip_flops}`; onepiece `formality === 5` cùng `subType ∈ {windbreaker, backpack, running_shoes}`; giày `subType ∈ {oxfords, derby}` hoặc giày `formality >= 4` cùng quần `subType ∈ {shorts, sport_shorts, joggers}` hoặc `jeans` có `formality <= 2`.
    - HC-07 `max(warmth) - min(warmth) > 2` trên các món chính.
    - HC-08 `temperatureC <= 15`: không có `outerwear` và `max(warmth của tops/onepiece) < 4` → loại; có `subType ∈ {shorts, sport_shorts, tank_top}` mà không có `outerwear` → loại.
    - HC-09 `condition === 'rainy'`: giày `suede_shoes`, hoặc `canvas_shoes` có màu chính `white`; quần `length === 'long'` và `fit === 'loose'`.
    - HC-11 phụ kiện `tie` cùng `tops.subType ∈ {polo, t_shirt, tank_top}`; phụ kiện `socks` màu trắng cùng giày `oxfords/derby`; giày và thắt lưng đều `material === 'leather'`, một cái màu `black` và cái kia `brown` có `lightnessOf` là `light`.
    - HC-12 nếu một món chính có style `traditional` (hoặc `cosplay`) thì mọi món chính phải có style đó.
  - Mọi phép so sánh với trường tuỳ chọn (`subType`, `fit`, `length`, `material`, `waterproof`) chỉ áp dụng khi trường có giá trị; `attributes === null` thì dùng `defaultAttributesFor(category)` cho `formality`, `warmth`, `styles` và bỏ qua các luật cần trường mới.

- [ ] **Step 1: Viết test thất bại**, một `it` cho mỗi luật, tên theo mã luật, mỗi luật một ca vi phạm và một ca hợp lệ. Bắt buộc có:
  - `it('HC-12 loại áo bóng đá + kimono + hakama + geta dù cùng có style casual')`: áo `styles: ['sport','casual']`, áo khoác kimono `styles: ['traditional','casual']`, hakama và geta `styles: ['traditional']` cùng `setId` → `'HC-12'`.
  - `it('HC-12 cho qua kimono + hakama + geta cùng bộ')` → `null`.
  - `it('HC-04 không bắt giày khi tủ chưa có giày')`: `wardrobeHasShoes: false`, áo + quần → `null`.
  - `it('món attributes null không bị loại vì thiếu trường mới')`: áo + quần + giày `attributes: null`, tính chất `everyday` → `null`.
  - `it('HC-05 cho sneaker tối giản đi với smart casual')`: áo 3, quần 4, sneaker 2 → `null`.
  - `it('HC-08 trời 15°C áo ba lỗ không áo khoác bị loại')` → `'HC-08'`.
- [ ] **Step 2: Chạy** `npx vitest run server/recommendations/hard-rules.test.ts` → FAIL.
- [ ] **Step 3: Viết `hard-rules.ts`** theo Interfaces. Một helper `attrs(g: EngineGarment): GarmentAttributes` trả `g.attributes ?? defaultAttributesFor(g.category)`; `coreItems(slots)` trả `[outerwear, onepiece ?? tops, bottoms, shoes]` đã lọc rỗng.
- [ ] **Step 4: Kiểm tra** test PASS.

---

### Task 5: Chấm điểm (Tầng 2)

**Files:**
- Create: `server/recommendations/scoring.ts`
- Test: `server/recommendations/scoring.test.ts`

**Interfaces:**
- Consumes: Task 3, helper `attrs`/`coreItems` từ Task 4 (export chúng từ `hard-rules.ts`).
- Produces (mỗi hàm trả số nguyên 0–100):
  - `targetWarmth(temperatureC: number): number` — `> 32 → 1`, `25–32 → 1.75`, `18–24 → 2.75`, `10–17 → 3.75`, `< 10 → 4.75`.
  - `weatherScore(slots, ctx)`: `effective = max(warmth lớp thân trên) + (outerwear ? 0.5 : 0)`; khởi điểm `100 - 30 × |effective - targetWarmth|`; số lớp mong muốn (1 khi ≥ 25°C, 2 khi 10–24°C, 2–3 khi < 10°C) lệch → −15; `≥ 25°C`: mỗi món chính chất liệu `linen/cotton/silk` +5 (tối đa +10), `wool/leather/fleece` −10; `> 32°C` và áo `lightnessOf === 'light'` +5; `humid` (hoặc `humidity > 80`): `synthetic/leather` −10, `cotton/linen` +5; `windy`: áo khoác `trench/windbreaker/leather_jacket` +10, chân váy `skirt` + `length === 'crop'` −10; `rainy`: giày `waterproof` +10, áo khoác `waterproof` +10.
  - `proportionScore(slots, ctx)`: khởi điểm 50; áo `length === 'crop'` +20; áo khoác `length === 'long'` +15; phom áo/quần: (tight, loose) hoặc (loose, tight|regular) +30, (regular, regular) +24, (loose, loose) +9 chỉ khi có style `street` (ngược lại 0), (tight, tight) −15 trừ khi tính chất `active` hoặc là onepiece tight ở `elegant`; thiếu `fit` thì phần phom = 0.
  - `colorScore(slots)`: `raw` = số màu nhấn (màu chính không trung tính của các món chính): 0–1 → 10, 2 → 9, 3 → 5, ≥ 4 → −10; hòa sắc: các màu nhấn cùng họ (monochrome) → 10, trung tính + 1 màu nhấn → 9, toàn trung tính → 9, có cặp liền kề → 8, có cặp tương phản → 8, còn lại 0; phạt `black` + `navy` −5, `white` cạnh `isOffWhite` −4; họa tiết (`pattern !== 'solid'`): 0–1 món → 10, 2 món một `small` một `large` có chung họ màu → 10, còn lại −8; giày và thắt lưng cùng da cùng họ màu → +5. Kết quả `clamp(round(raw × 100 / 35))`.
  - `preferenceScore(slots, ctx)`: khởi điểm 50; mỗi món chính có màu chính thuộc `favoriteColors` +10 (tối đa +20); tỷ lệ món chính có style trong `favoriteStyles`: ≥ 75% +20, ≥ 50% +10; tỷ lệ có style trong `VIBE_RULES[vibe].preferredStyles` ≥ 50% +10; `comfortPriority >= 4`: phom regular/loose và giày `sneakers/loafers/sandals/flip_flops/slippers` +10, giày `heels` hoặc món `tight` −10; `comfortPriority <= 2`: có `blazer/suit_jacket` hoặc giày `heels/oxfords/derby/loafers` +10; cộng điểm gu `affinity` (cặp × 1.2 + món × 0.5, kẹp −15…+10, công thức hiện có ở `rule-engine.ts` `affinityScore`); mỗi món chính trong `recentWornIds` −8.
  - `totalScore(parts: ScoreParts, isOriginalSet: boolean): number` = `clamp(round(0.25 × (w + p + c + pref)) + (isOriginalSet ? 5 : 0))`.
  - `tierOf(score: number): ScoreTier | null` — ≥ 85 excellent, ≥ 70 good, ≥ 55 acceptable, còn lại null.

- [ ] **Step 1: Viết test thất bại**: `targetWarmth(33) === 1`, `targetWarmth(20) === 2.75`; bộ áo len warmth 4 lúc 33°C có `weatherScore` < bộ áo thun warmth 1; `proportionScore` của áo crop tight + quần loose ≥ 95 và của tight + tight < 40; `colorScore` bộ đen–trắng–xám ≥ 80, bộ đỏ–xanh lá–vàng–tím < 20; `preferenceScore` tăng khi màu chính thuộc `favoriteColors`; `totalScore({weather:100,proportion:100,color:100,preference:100}, true) === 100`; `tierOf(84) === 'good'`, `tierOf(54) === null`.
- [ ] **Step 2: Chạy** `npx vitest run server/recommendations/scoring.test.ts` → FAIL.
- [ ] **Step 3: Viết `scoring.ts`** theo Interfaces.
- [ ] **Step 4: Kiểm tra** test PASS.

---

### Task 6: Bộ ghép bộ, đổi món, khoảng trống tủ đồ

**Files:**
- Create: `server/recommendations/engine.ts`, `server/recommendations/sample-wardrobe.ts`
- Test: `server/recommendations/engine.test.ts`

**Interfaces:**
- Consumes: Task 3–5.
- Produces:
  - `recommendOutfits(garments: EngineGarment[], ctx: EngineContext, limit: number): { outfits: ScoredOutfit[]; gaps: ClosetGap[]; missingShoes: boolean }`.
  - `swapOutfitSlot(garments: EngineGarment[], current: OutfitSlots, slot: SlotName, ctx: EngineContext): ScoredOutfit | null` — giữ nguyên các ô khác (kể cả phụ kiện), thử mọi món cùng loại khác món hiện tại, trả bộ hợp lệ điểm cao nhất (không cần ≥ 55), `null` nếu không có.
  - `type ClosetGap = { slot: 'tops' | 'bottoms' | 'shoes'; message: string }` — tiếng Việt, vd. `'Thêm quần hoặc váy để có gợi ý trọn bộ.'`.
  - `SAMPLE_WARDROBE: EngineGarment[]` cùng `SAMPLE_GARMENT_KEYS: Record<string, string>` (id → khoá ảnh `/uploads/...` lấy từ `src/features/outfits/recommendation/sample-wardrobe.ts`), mỗi món có `attributes` v2 điền tay hợp lý.
- Thuật toán ghép (bắt buộc để giữ hiệu năng):
  1. Lọc từng món bằng `itemViolation`.
  2. Điểm sơ bộ mỗi món = `preferenceScore` của bộ chỉ có món đó + độ gần `targetWarmth`; giữ tối đa **30 áo, 30 quần, 20 đồ một mảnh, 12 áo khoác, 12 giày**.
  3. Thân bộ: mọi cặp áo × quần, mọi đồ một mảnh, đồ một mảnh + quần cùng `setId`.
  4. Áo khoác: `null` luôn được thử; thử áo khoác khi `temperatureC < 25`, hoặc cùng `setId` với thân, hoặc tính chất `smart`/`elegant`; bỏ áo khoác khi `avoidHeavyLayers`.
  5. Giày: chọn đôi cho tổng điểm cao nhất trong các đôi qua `outfitViolation`.
  6. Phụ kiện (tối đa 2, chỉ khi bộ vẫn qua luật): `scarf/gloves` khi ≤ 15°C; `sunglasses/hat` khi `sunny` và ≥ 25°C; `umbrella` khi `rainy`; `belt` khi quần là `jeans/trousers`.
  7. Dừng ghép khi quá **300 ms** (dùng kết quả đã có).
  8. Sắp theo điểm; mỗi áo/đồ một mảnh chỉ đứng đầu một bộ trước khi cho lặp; lấy bộ ≥ 70 trước; chỉ thêm bộ 55–69 khi số bộ ≥ 70 ít hơn 3; tổng tối đa `limit`.
- `id` của bộ = các id món chính nối bằng `:` (ổn định giữa các lần gọi).
- `tags`: nhãn tính chất (từ `src/shared/recommendation/vibes.ts` không import được ở server → định nghĩa nhãn tiếng Việt trong `types.ts` cạnh `VIBE_RULES`), nhãn thời tiết (`'Mát mẻ'` ≥ 25°C, `'Ấm áp'` < 18°C, còn lại `'Dễ chịu'`), `'Bộ gốc'` khi `isOriginalSet`.
- `explanation`: một câu tiếng Việt nêu tính chất và phần điểm cao nhất, vd. `'Lịch sự, màu sắc hài hòa, hợp 24°C.'`.

- [ ] **Step 1: Viết test thất bại**:
  - `it('không bao giờ trả bộ áo bóng đá + kimono')`: tủ gồm áo bóng đá (`sport, casual`), kimono outerwear + hakama + geta (`traditional, casual` / `traditional`, cùng `setId`), quần jeans, sneaker; với mọi tính chất, không bộ nào chứa đồng thời áo bóng đá và một món `traditional`.
  - `it('tính chất traditional chỉ trả bộ toàn đồ truyền thống')`.
  - `it('tủ rỗng trả outfits rỗng và gaps đủ ba ô')`.
  - `it('tủ chưa có giày vẫn gợi ý và báo missingShoes')`.
  - `it('món attributes null vẫn được gợi ý')`.
  - `it('tủ 1000 món trả trong dưới 400ms')`: sinh 300 áo, 300 quần, 150 áo khoác, 150 giày, 100 phụ kiện ngẫu nhiên có seed; đo `performance.now()`.
  - `it('swapOutfitSlot đổi áo giữ nguyên quần và giày')` và `it('swapOutfitSlot trả null khi không còn áo hợp lệ')`.
  - `it('không trả bộ dưới 55 điểm')`.
- [ ] **Step 2: Chạy** `npx vitest run server/recommendations/engine.test.ts` → FAIL.
- [ ] **Step 3: Viết `engine.ts` và `sample-wardrobe.ts`** theo Interfaces.
- [ ] **Step 4: Kiểm tra** `npx vitest run server/recommendations` → PASS.

---

### Task 7: API gợi ý và đổi món

**Files:**
- Create: `server/recommendations/router.ts`
- Modify: `server/garments/router.ts` (export `toResponse`), `server/app.ts` (gắn router cạnh `app.use('/api/garments', …)` ở dòng ~335)
- Test: `server/recommendations/router.test.ts`

**Interfaces:**
- Consumes: Task 2 (`getStyleProfile`), Task 6, `repository.list(userId)` (garments), `userDataRepository.listFeedbackSince` + `computeAffinity`, `userDataRepository.listWornLog`.
- Produces: `createRecommendationRouter(garments: GarmentRepository, userData: UserDataRepository, images: ImageStorage): Router`, mount `app.use('/api/outfit-recommendations', requireAuth, createRecommendationRouter(repository, userDataRepository, images))`.
  - `POST /` body `{ vibe: Vibe; weather: WeatherInput; limit?: number; sample?: boolean; avoidHeavyLayers?: boolean; preferLight?: boolean }`. Kiểm: `vibe ∈ VIBES`, `weather.temperatureC` là số trong −40…60, `condition` hợp lệ, `limit` nguyên 1–6 (mặc định 5) → sai trả 400 `{ message }`. `sample: true` dùng `SAMPLE_WARDROBE`, bỏ qua hồ sơ gu và điểm gu.
  - Trả `{ outfits: OutfitResponse[]; gaps: ClosetGap[]; missingShoes: boolean }` với `OutfitResponse = Omit<ScoredOutfit, 'slots'> & { slots: { tops?: GarmentResponse; bottoms?: GarmentResponse; onepiece?: GarmentResponse; outerwear?: GarmentResponse; shoes?: GarmentResponse; accessories: GarmentResponse[] } }`.
  - `POST /swap` body `{ vibe; weather; slot: SlotName; garmentIds: string[]; sample?: boolean }` → `{ outfit: OutfitResponse | null }`; id không thuộc tủ người dùng bị bỏ qua; `slot` lạ → 400.
  - `recentWornIds` = id các món trong `listWornLog` 3 ngày gần nhất.
  - `Cache-Control: private, no-store`.

- [ ] **Step 1: Viết test thất bại** (`supertest` theo mẫu `server/user-data/router.test.ts`): 400 với `vibe: 'party'`, `temperatureC: 'hot'`, `limit: 0`, `limit: 99`; 200 và `outfits: []` + `gaps` khi tủ rỗng; 200 với `sample: true` có ít nhất 1 bộ; `/swap` với id món của người dùng khác → không lỗi 500, id đó không xuất hiện trong kết quả; ảnh trong `slots` có `frontProcessedUrl` bắt đầu bằng `/uploads/`.
- [ ] **Step 2: Chạy** `npx vitest run server/recommendations/router.test.ts` → FAIL.
- [ ] **Step 3: Viết router, export `toResponse`, gắn vào `app.ts`.** Chuyển `GarmentRecord` → `EngineGarment` bằng `{ id, name, category, attributes, setId: attributes?.setId ?? null }`.
- [ ] **Step 4: Kiểm tra** `npx vitest run server` → PASS; `npx tsc -p tsconfig.server.json --noEmit` sạch.

---

### Task 8: Web dùng API gợi ý

**Files:**
- Create: `src/shared/recommendation/vibes.ts`, `src/types/recommendation-api.ts`, `src/services/recommendation-api.ts`
- Modify: `src/features/outfits/recommendation/OutfitRecommendationModal.tsx`, `OutfitRecommendationModal.test.tsx`, `schedule-assistant.ts`, `schedule-assistant.test.ts`, `types.ts` (thay `Occasion` bằng `Vibe` nơi còn dùng), `src/services/local-storage-keys.ts`
- Delete: `src/features/outfits/recommendation/rule-engine.ts`, `rule-engine.test.ts`, `garment-profile.ts`, `sample-wardrobe.ts` — chỉ sau khi `grep` xác nhận không còn import (lưu ý app import `@recommendation/rule-engine` cho tới Task 10; nếu Task 10 chưa xong thì để việc xoá sang Task 10).

**Interfaces:**
- `src/shared/recommendation/vibes.ts`: `VIBE_IDS` (cùng thứ tự `VIBES` ở server), `type Vibe`, `VIBE_OPTIONS: { id: Vibe; icon: string; label: Record<WardrobeLanguage, string> }[]` (vi: Bình thường, Năng động, Cá tính, Thư sinh, Lịch sự, Sang trọng, Truyền thống), `LEGACY_OCCASION_TO_VIBE`, `defaultVibe(date: Date): Vibe` (thứ 2–6 → `smart`, cuối tuần → `everyday`), `SCORE_TIER_LABELS: Record<WardrobeLanguage, Record<'excellent'|'good'|'acceptable', string>>` (vi: Xuất sắc, Tốt, Chấp nhận được).
- `src/types/recommendation-api.ts`: `RecommendationResponse`, `OutfitSuggestion`, `ClosetGap` khớp Task 7.
- `src/services/recommendation-api.ts`: `fetchRecommendations(input: { vibe: Vibe; weather: { temperatureC: number; condition: string; humidity?: number; windKph?: number }; limit?: number; sample?: boolean; avoidHeavyLayers?: boolean; preferLight?: boolean }): Promise<RecommendationResponse>`; `swapRecommendation(input: { vibe; weather; slot; garmentIds; sample? }): Promise<OutfitSuggestion | null>`; lưu kết quả thành công gần nhất vào `localStorage` key `storageKeys.lastRecommendations` và `readCachedRecommendations(): RecommendationResponse | null`.
- `schedule-assistant.ts`: `inferOccasionFromEventText` đổi tên thành `inferVibeFromEventText(text): { vibe: Vibe; … }` (giữ các trường còn lại), map theo `LEGACY_OCCASION_TO_VIBE`.

- [ ] **Step 1: Sửa test thất bại** `OutfitRecommendationModal.test.tsx`: mock `fetchRecommendations`; hiện 7 chip tính chất với nhãn tiếng Việt; bấm "Lịch sự" gọi `fetchRecommendations` với `vibe: 'smart'`; nhãn mức "Xuất sắc" hiện cho bộ `tier: 'excellent'`; khi `missingShoes: true` hiện "Thêm giày để hoàn thiện"; khi fetch lỗi và có cache thì vẫn hiện bộ trong cache cùng nút "Thử lại"; bấm nút đổi món gọi `swapRecommendation` với `slot` đúng. Sửa `schedule-assistant.test.ts` sang `vibe`.
- [ ] **Step 2: Chạy** `npx vitest run --project web src/features/outfits/recommendation` → FAIL.
- [ ] **Step 3: Viết các file mới và sửa modal**: bỏ `generateOutfitRecommendations`, `swapGarmentInOutfit`, `SAMPLE_WARDROBE`; gọi API khi đổi tính chất / thời tiết / chế độ tủ mẫu (debounce 250 ms); trạng thái đang tải; tab "Món nên mua" giữ nguyên (`analyzeClosetGaps`, `generateSmartShoppingList` vẫn chạy trên client); gửi `sendOutfitFeedback` như cũ.
- [ ] **Step 4: Kiểm tra** `npx vitest run --project web` → PASS; `npx tsc -p tsconfig.app.json --noEmit` không lỗi mới (lỗi cũ ở `PlansPage.test.tsx` do thiếu `extractItemsPerPhoto` sửa luôn bằng cách thêm trường vào dữ liệu test).

---

### Task 9: Cài đặt "Gu phối đồ" trên web và đồng bộ onboarding

**Files:**
- Create: `src/services/style-profile-api.ts`
- Modify: `src/features/settings/SettingsPage.tsx`, `src/features/onboarding/OnboardingFlow.tsx`, `src/features/outfits/recommendation/OutfitRecommendationModal.tsx` (bỏ đọc `storageKeys.stylePreferences`)
- Test: `src/features/settings/SettingsPage.test.tsx` (tạo mới nếu chưa có), `src/services/style-profile-api.test.ts`

**Interfaces:**
- `fetchStyleProfile(): Promise<StyleProfile>`, `saveStyleProfile(profile: StyleProfile): Promise<StyleProfile>`, `migrateLegacyStylePreferences(userId: string): Promise<void>` — nếu `localStorage` còn `storageKeys.stylePreferences(userId)` và hồ sơ máy chủ đang mặc định thì đẩy lên rồi xoá key: `minimal → casual`, `smart_casual → office`, `streetwear → street`; palette `neutral → black, white, gray, beige`; `priority: 'comfort' → comfortPriority 5`, `'neat' → 2`, còn lại 3.
- `StyleProfile` web định nghĩa trong `src/types/recommendation-api.ts` khớp Task 2.
- Mục Cài đặt "Gu phối đồ": chọn nhiều phong cách yêu thích, màu yêu thích, phong cách không bao giờ mặc, màu không bao giờ mặc (chip theo `COLOR_FAMILIES` với nhãn tiếng Việt), thanh 1–5 "Ưu tiên thoải mái ↔ Ưu tiên chỉn chu", nút Lưu. Một phong cách/màu không thể vừa yêu thích vừa cấm (chọn bên này thì bỏ bên kia).
- Onboarding: sau bước chọn gu, gọi `saveStyleProfile` (thay cho chỉ ghi localStorage).

- [ ] **Step 1: Viết test thất bại**: `migrateLegacyStylePreferences` gửi đúng hồ sơ quy đổi và xoá key; mục Cài đặt chọn màu cấm "Đỏ" rồi Lưu gọi `saveStyleProfile` với `bannedColors: ['red']`; chọn "Đỏ" ở yêu thích sau khi đã cấm thì nó rời danh sách cấm.
- [ ] **Step 2: Chạy** `npx vitest run --project web src/features/settings src/services/style-profile-api.test.ts` → FAIL.
- [ ] **Step 3: Viết service, mục Cài đặt, sửa onboarding; gọi `migrateLegacyStylePreferences` một lần khi mở modal gợi ý.**
- [ ] **Step 4: Kiểm tra** test PASS; `npx tsc -p tsconfig.app.json --noEmit` sạch.

---

### Task 10: App dùng API gợi ý

**Files:**
- Modify: `mobile/src/services/recommendation.ts`, `mobile/src/services/device-store.ts`, `mobile/src/types/api.ts`, `mobile/src/components/recommendation/occasion-chips.tsx`, `outfit-preview.tsx`, `outfit-thumbnails.tsx`, `mobile/src/components/weather-card.tsx`, `mobile/src/screens/try-on/index.tsx`
- Delete (nếu Task 8 hoãn): các file client bộ máy cũ ở `src/features/outfits/recommendation/` khi `grep -rn "@recommendation/rule-engine\|garment-profile\|sample-wardrobe" src mobile/src` trống.

**Interfaces:**
- `mobile/src/types/api.ts`: `OutfitSuggestion`, `RecommendationResponse`, `ClosetGap` khớp Task 7 (slots chứa `Garment` của app).
- `mobile/src/services/recommendation.ts`:
  - `useOutfitRecommendations(input: { vibe: Vibe; weather: RecommendationWeatherInput; enabled?: boolean }): { data: RecommendationResponse | undefined; isLoading: boolean; isError: boolean; isStale: boolean; refetch: () => void }` — React Query key `['outfit-recommendations', vibe, Math.round(temperatureC), condition]`, `staleTime` 5 phút; khi lỗi trả dữ liệu cache từ `readLastRecommendations()` với `isStale: true`.
  - `swapSlotGarment(input: { vibe; weather; slot: SlotName; garmentIds: string[] }): Promise<OutfitSuggestion | null>` (gọi `/api/outfit-recommendations/swap`).
  - `outfitScoreLabel(outfit: OutfitSuggestion, language: WardrobeLanguage): string` dùng `SCORE_TIER_LABELS`.
  - Bỏ `recommendOutfits`, `FallbackOutfit`, `OCCASIONS`, `getDefaultOccasion`; dùng `VIBE_OPTIONS`, `defaultVibe` từ `../../../src/shared/recommendation/vibes`.
- `device-store.ts`: `readLastRecommendations(): Promise<RecommendationResponse | null>`, `writeLastRecommendations(value: RecommendationResponse): Promise<void>` (key `fitsy.last-recommendations`).
- `occasion-chips.tsx` → hiển thị 7 tính chất (giữ tên file để giảm thay đổi import, đổi tên component thành `VibeChips`).
- `weather-card.tsx` và `screens/try-on/index.tsx`: dùng hook, hiện trạng thái tải, lời nhắc "Thêm giày để hoàn thiện" khi `missingShoes`, và khi `isStale` hiện nút "Thử lại".

- [ ] **Step 1: Sửa code theo Interfaces.**
- [ ] **Step 2: Kiểm tra** trong `mobile/`: `npx tsc --noEmit` chỉ còn lỗi `/starter-closet` có từ trước; `npx expo lint` không lỗi.

---

### Task 11: Cài đặt "Gu phối đồ" trên app

**Files:**
- Modify: `mobile/src/app/settings.tsx`, `mobile/src/services/recommendation.ts` (hoặc file service mới `mobile/src/services/style-profile.ts`)

**Interfaces:**
- `useStyleProfile()` (React Query `['style-profile']`) và `useSaveStyleProfile()` gọi `GET/PUT /api/style-profile`.
- `SettingsCard title="Gu phối đồ"` với cùng các lựa chọn như web (Task 9), chip vùng chạm 44pt, nút "Lưu gu phối đồ"; lưu xong làm mới `['outfit-recommendations']`.

- [ ] **Step 1: Sửa code theo Interfaces.**
- [ ] **Step 2: Kiểm tra** `npx tsc --noEmit` và `npx expo lint` trong `mobile/` như Task 10.

---

### Task 12: Kiểm tra toàn bộ

- [ ] **Step 1:** `npm test` ở thư mục gốc → PASS (vitest web + server, plugins, release).
- [ ] **Step 2:** `npm run typecheck` → không lỗi.
- [ ] **Step 3:** Trong `mobile/`: `npx tsc --noEmit` (chỉ còn lỗi `/starter-closet` cũ) và `npx expo lint`.
- [ ] **Step 4:** `grep -rn "generateOutfitRecommendations\|swapGarmentInOutfit\|'casual' | 'work'" src mobile/src server` → không còn mã bộ máy cũ.
- [ ] **Step 5:** Báo chủ dự án các bước họ tự làm: chạy migration `028` trên Supabase, deploy server trước rồi web, build app sau; commit theo nhóm (server / web / app).
