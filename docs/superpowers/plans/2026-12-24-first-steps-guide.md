# Bảng việc "Bắt đầu với Fitsy" (web) – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tài khoản mới thấy bảng 4 việc nên thử và được chỉ từng nút cho tới khi làm xong mỗi việc.

**Architecture:** Thư mục mới `src/features/guide/` giữ định nghĩa việc/ô (hàm thuần), store lưu localStorage và lớp giao diện gắn một lần ở `App.tsx`. Các màn hình có sẵn chỉ thêm thuộc tính `data-guide="<ô>"`, đặt đúng lúc ô đó có nghĩa. Lớp hướng dẫn tìm các thuộc tính này trong DOM và hiện ô xa nhất đang bấm được.

**Tech Stack:** React 18, Zustand, Tailwind, lucide-react, vitest + Testing Library. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-24-first-steps-guide-design.md`

## Global Constraints

- Chỉ sửa web (`src/`). Không đổi `server/`, `mobile/`, không migration.
- Chuỗi giao diện viết tiếng Việt qua `t(...)`; mỗi chuỗi mới có bản dịch trong `src/shared/i18n/en.ts` (kiểm tra trùng khoá trước khi thêm).
- Comment ít, tiếng Việt, chỉ khi lý do không rõ từ code.
- **Không tự chạy test, typecheck, lint, build.** Viết test cùng code; chỉ chạy khi chủ dự án yêu cầu (Task 7).
- **Không chạy lệnh git ghi** (branch, commit, push) trừ khi chủ dự án yêu cầu.
- Tài khoản cũ không bao giờ tự thấy bảng việc.
- KOC và cửa hàng ngoài phạm vi: tài khoản KOC không thấy bảng việc, không sửa màn KOC/cửa hàng.
- Lớp mờ dùng `pointer-events: none`; chỉ khung chữ nhận bấm.
- z-index: bảng việc và thanh nhỏ `z-[45]` (dưới mọi hộp thoại, thấp nhất là 50); ô hướng dẫn `z-[130]`.

## Review Focus

1. Đang tách nền trong hộp thoại (mọi nút bị khoá): không được chỉ xuống nút phía sau hộp thoại. → Task 1
2. localStorage hỏng hoặc bị chặn: coi như chưa có bảng, app vẫn chạy. → Task 1
3. Tài khoản cũ hoặc mở lại thiết lập từ Cài đặt: bảng không tự bật. → Task 3
4. Vào thẳng Bảng tin khi tủ đồ chưa tải: không báo khoá sai "Cần 1 món". → Task 3
5. Đăng bài lỗi mạng: việc Đăng bộ đồ chưa được tích cho tới khi gửi lại thành công. → Task 2

---

### Task 1: Định nghĩa việc, chọn ô, lưu trạng thái

**Files:**
- Create: `src/features/guide/guide-tasks.ts`, `src/features/guide/guide-store.ts`
- Modify: `src/services/local-storage-keys.ts`
- Test: `src/features/guide/guide-tasks.test.ts`, `src/features/guide/guide-store.test.ts`

**Interfaces (Produces):**

```ts
// guide-tasks.ts
export type GuideTaskId = 'add' | 'try' | 'post' | 'poll'
export type GuideStep = {
  id: string                       // trùng giá trị data-guide
  body: string
  /** click: nút chính bấm hộ mục tiêu; ack: nút "Tiếp"; none: chờ người dùng tự làm. */
  action: 'click' | 'ack' | 'none'
  actionLabel?: string
}
export type GuideTask = { id: GuideTaskId; title: string; steps: GuideStep[] }
export type GuideCounts = { garments: number; outfits: number }
export const GUIDE_TASKS: GuideTask[]
export function visibleTasks(options: { tryOn: boolean; social: boolean }): GuideTask[]
export function lockReason(id: GuideTaskId, counts: GuideCounts): string | null
export function pickStep(steps: GuideStep[], isReady: (id: string) => boolean, acked: string[]): GuideStep | null
export function findAnchor(id: string): HTMLElement | null

// guide-store.ts (zustand)
export type GuideStatus = 'none' | 'open' | 'minimized' | 'off'
type GuideState = {
  userId: string | null; status: GuideStatus; done: GuideTaskId[]; active: GuideTaskId | null; acked: string[]
  load(userId: string): void       // đọc localStorage; hỏng hoặc thiếu → 'none'
  open(): void                     // 'open', active = null; giữ done
  minimize(): void
  turnOff(): void
  start(id: GuideTaskId): void     // active = id, acked = [], status 'minimized'
  stop(): void                     // active = null, status 'open'
  ack(stepId: string): void
  complete(id: GuideTaskId): void  // thêm vào done một lần; nếu đang active thì như stop(); status 'none'/'off' giữ nguyên
}
export const useGuideStore: UseBoundStore<StoreApi<GuideState>>
```

Khoá lưu: `storageKeys.guide(userId)` = `fitsy:guide:<userId>:v1`, JSON `{ status, done, active }`. Khi `status` là `'none'` thì không ghi, để tài khoản cũ không sinh khoá.

**Nội dung các ô** (`id` · hành động · nhãn nút · chữ):

| Việc | id | action | actionLabel | body |
|---|---|---|---|---|
| add | `add-open` | click | Mở khung thêm món | Bấm vào đây để thêm món đầu tiên. |
| add | `add-photo` | click | Chọn ảnh | Chọn ảnh chụp rõ một món đồ, đủ sáng. |
| add | `add-category` | ack | | Kiểm tra loại đồ. Chọn đúng loại thì AI nhận ra món dễ hơn. |
| add | `add-extract` | click | Tách nền | AI tạo ảnh sản phẩm từ ảnh của bạn. Trừ 1 lượt. |
| add | `add-save` | click | Lưu món đồ | Xem lại tên và ảnh rồi lưu vào tủ. |
| try | `try-pick` | none | | Bấm vào món bạn muốn thử. |
| try | `try-go` | click | Vào Phòng thử | Đã chọn món. Giờ vào Phòng thử. |
| try | `try-photo` | click | Tải ảnh lên | Tải một ảnh toàn thân, rõ người và đủ sáng. |
| try | `try-consent` | none | | Đọc rồi tích vào ô này để cho phép dùng ảnh. |
| try | `try-generate` | click | Tạo ảnh | Mọi thứ đã sẵn sàng. Trừ 1 lượt. |
| post | `post-open` | click | Mở khung đăng | Bấm vào đây để đăng bộ đồ. |
| post | `post-pick` | none | | Chọn từ bộ đã lưu, hoặc lấy ảnh trong máy. |
| post | `post-visibility` | ack | | Chọn ai được xem bài này. |
| post | `post-submit` | click | Đăng | Xong rồi, đăng thôi. |
| poll | `poll-friends` | click | Xin ý kiến | Gửi vài bộ cho bạn bè chọn giúp. |
| poll | `poll-link` | click | Mở | Chưa có bạn bè trên Fitsy thì gửi link, người nhận không cần tài khoản. |
| poll | `poll-pick` | none | | Chọn 2 bộ bạn đang phân vân. |
| poll | `poll-consent` | none | | Tích để người có link xem được hai ảnh trong 24 giờ. |
| poll | `poll-review` | click | Xem lại | Kiểm tra lại trước khi gửi. |
| poll | `poll-submit` | click | Gửi | Gửi đi và chờ mọi người chọn. |

Tên việc: "Thêm món đầu tiên", "Thử đồ lên ảnh của bạn", "Đăng bộ đồ", "Tạo bình chọn".

- [ ] **Step 1: Viết test `guide-tasks.test.ts`**

```ts
const steps = (...ids: [string, GuideStep['action']][]) => ids.map(([id, action]) => ({ id, action, body: id }))
const ready = (...ids: string[]) => (id: string) => ids.includes(id)

it('chọn ô xa nhất đang bấm được', () => {
  const list = steps(['a', 'click'], ['b', 'click'], ['c', 'click'])
  expect(pickStep(list, ready('a', 'b'), [])?.id).toBe('b')
  expect(pickStep(list, ready(), [])).toBeNull()
})
it('ô "Tiếp" chặn các ô sau cho tới khi bấm', () => {
  const list = steps(['a', 'click'], ['b', 'ack'], ['c', 'click'])
  expect(pickStep(list, ready('a', 'b', 'c'), [])?.id).toBe('b')
  expect(pickStep(list, ready('a', 'b', 'c'), ['b'])?.id).toBe('c')
  expect(pickStep(list, ready('a', 'c'), [])?.id).toBe('c')
})
it('khoá việc theo số món và số bộ', () => {
  expect(lockReason('add', { garments: 0, outfits: 0 })).toBeNull()
  expect(lockReason('try', { garments: 0, outfits: 0 })).toBe('Cần 1 món')
  expect(lockReason('post', { garments: 1, outfits: 0 })).toBe('Cần 1 bộ đã lưu')
  expect(lockReason('poll', { garments: 1, outfits: 1 })).toBe('Cần 2 bộ đã lưu')
  expect(lockReason('poll', { garments: 0, outfits: 2 })).toBeNull()
})
it('ẩn việc theo cờ tính năng', () => {
  const ids = (o: Parameters<typeof visibleTasks>[0]) => visibleTasks(o).map(task => task.id)
  expect(ids({ tryOn: true, social: true })).toEqual(['add', 'try', 'post', 'poll'])
  expect(ids({ tryOn: false, social: false })).toEqual(['add'])
})
it('có hộp thoại mở thì chỉ nhận nút nằm trong hộp thoại, bỏ qua nút bị khoá', () => {
  // jsdom không có layout: giả getClientRects trả một ô cho mọi phần tử.
  document.body.innerHTML = `<button data-guide="add-open"></button>
    <div aria-modal="true"><button data-guide="add-extract" disabled></button></div>`
  expect(findAnchor('add-open')).toBeNull()
  expect(findAnchor('add-extract')).toBeNull()
  document.querySelector('[aria-modal]')!.remove()
  expect(findAnchor('add-open')).not.toBeNull()
})
```

- [ ] **Step 2: Viết `guide-tasks.ts`.** `pickStep`: lấy ô sẵn sàng có thứ tự lớn nhất; nếu trước nó có ô `ack` sẵn sàng mà chưa bấm thì trả ô `ack` đầu tiên như vậy; nếu ô lớn nhất là `ack` đã bấm thì lùi về ô sẵn sàng liền trước, không có thì `null`. `findAnchor`: phần tử phải hiện (`getClientRects().length > 0`), không `disabled`; khi có `[aria-modal="true"]` thì phải nằm trong phần tử cuối cùng khớp bộ chọn đó.

- [ ] **Step 3: Viết test `guide-store.test.ts`**: (a) `load` với khoá trống và với JSON hỏng đều ra `'none'`, không ghi localStorage; (b) `open` rồi `load` lại giữ `status: 'open'`; (c) `start('try')` rồi `complete('try')` cho `active: null`, `status: 'open'`, `done: ['try']`, gọi `complete` lần hai không nhân đôi; (d) `complete('add')` khi `'none'` giữ `'none'` và không ghi khoá; (e) `turnOff` rồi `open` giữ nguyên `done`; (f) `load` người dùng khác không mang `done` của người trước.

- [ ] **Step 4: Viết `guide-store.ts`** và thêm `guide` vào `storageKeys`. Dùng `readStoredValue`/`writeStoredValue` (đã tự nuốt lỗi khi bộ nhớ bị chặn); lọc `done`/`active` chỉ nhận `GuideTaskId` hợp lệ.

---

### Task 2: Bảng việc, ô chỉ nút và lớp ghép

**Files:**
- Create: `src/features/guide/GuideBoard.tsx`, `src/features/guide/GuideCoach.tsx`, `src/features/guide/GuideLayer.tsx`
- Modify: `src/shared/i18n/en.ts`
- Test: `src/features/guide/GuideLayer.test.tsx`

**Interfaces:**
- Consumes: Task 1; `useOnPublished`, `usePublishEntries` từ `src/features/social/publish-queue.ts`; `socialApi.snapshot()`.
- Produces:

```ts
export function GuideLayer(props: {
  tasks: GuideTask[]
  counts: GuideCounts | null       // null: tủ đồ / bộ đã lưu chưa tải xong
  hasTryOn: boolean
  onStart: (id: GuideTaskId) => void   // App chuyển tới trang bắt đầu của việc
}): JSX.Element | null
```

- [ ] **Step 1: Viết test `GuideLayer.test.tsx`** (giả `socialApi.snapshot`):
  - `status 'none'` và `'off'`: không vẽ gì, không gọi `socialApi.snapshot`.
  - `counts` 0 món: hiện "0/4"; việc add có nút "Bắt đầu"; việc try hiện "Cần 1 món" và không có nút.
  - `counts: null`: các việc khoá theo số lượng hiện "Đang tải…", không hiện "Cần 1 món".
  - `counts.garments: 1`: add được tích, "1/4".
  - Snapshot có bài đăng của `me.id` thì tích post; có bình chọn của `me.id` thì tích poll; bài của người khác thì không.
  - Bấm "Bắt đầu" ở add: gọi `onStart('add')`; có `<button data-guide="add-open">` trong DOM thì hiện "Bấm vào đây để thêm món đầu tiên."; bấm "Mở khung thêm món" thì nút đó nhận click.
  - Bấm "Bỏ qua" trong ô: quay về bảng. Không có ô nào khớp: hiện "Đang hướng dẫn: Thêm món đầu tiên", bấm "Tiếp tục" gọi lại `onStart('add')`.
  - "Để sau" thu thành nút "Bắt đầu 0/4", bấm nút mở lại bảng. "Tắt hướng dẫn" ẩn hẳn.
  - Đủ mọi việc: hiện "Bạn đã thử hết các tính năng chính!", bấm "Đóng" thì `status` là `'off'`.
  - Mục đăng đang `failed` trong hàng đợi: post chưa được tích.
  - Mở bảng khi mọi việc đã tích sẵn (mở từ Cài đặt): không hiện lời chúc, mỗi việc có nút "Xem lại". Bấm "Xem lại" ở add khi tủ đã có món: hướng dẫn vẫn chạy, không tự dừng ngay; bấm nút ở ô `add-save` thì quay về bảng.

- [ ] **Step 2: Viết `GuideBoard.tsx`.** `<section aria-label={t('Bắt đầu với Fitsy')}>`, không `aria-modal`. Vị trí: điện thoại `inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))]`, từ `sm` trở lên `sm:left-6 sm:right-auto sm:w-[22rem] lg:bottom-6` (góc trái, vì `PublishStatus` ở góc phải). Điện thoại có mục đang đăng thì đẩy lên thêm `5rem`. Dùng `bg-panel`, `text-ink` để hợp chế độ tối.

- [ ] **Step 3: Viết `GuideCoach.tsx`**, nhận `{ step, anchor, onAck, onSkip }`, `createPortal` ra `document.body`.
  - Vùng sáng: khung `fixed` bao mục tiêu, bo góc, `box-shadow: 0 0 0 9999px rgba(0,0,0,.45)`, `pointer-events-none`.
  - Khung chữ: đặt dưới mục tiêu nếu đủ chỗ, không thì đặt trên; kẹp trong màn hình với lề 12px; rộng tối đa 20rem; có `role="status"`.
  - Ô mới: `anchor.scrollIntoView({ block: 'center' })` một lần; `prefers-reduced-motion` thì không cuộn mượt.
  - Nút chính: `click` gọi `anchor.click()`; `ack` hiện "Tiếp"; `none` không có nút chính. Luôn có "Bỏ qua".

- [ ] **Step 4: Viết `GuideLayer.tsx`.** Khi có `active`: vòng `requestAnimationFrame` gọi `pickStep(steps, id => findAnchor(id) !== null, acked)` và đọc `getBoundingClientRect`, chỉ `setState` khi ô hoặc toạ độ đổi; dừng vòng lặp khi không còn `active`. Tính tích xong:
  - add: `counts.garments > 0`; try: `hasTryOn`.
  - post/poll: gọi `socialApi.snapshot()` một lần khi bảng bật lần đầu trong phiên (lỗi thì bỏ qua), sau đó nhận qua `useOnPublished`.
  - Bình chọn bằng link báo qua `complete('poll')` ở Task 6.
  - Chỉ gọi `complete(id)` cho việc chưa có trong `done`, để "Xem lại" không bị dừng ngay. Khi xem lại, một click vào mục tiêu của ô cuối (bấm hộ hoặc bấm thẳng) thì gọi `stop()`.
  - Lời chúc chỉ hiện khi việc cuối cùng được tích ngay trong lúc bảng đang chạy.

- [ ] **Step 5: Thêm bản dịch** cho mọi chuỗi của Task 1 và 2 vào `en.ts`.

---

### Task 3: Gắn vào App, thiết lập ban đầu và Cài đặt

**Files:**
- Modify: `src/App.tsx`, `src/features/onboarding/OnboardingFlow.tsx`, `src/features/settings/SettingsPage.tsx`, `src/shared/i18n/en.ts`
- Test: `src/features/onboarding/OnboardingFlow.test.tsx` (tạo mới)

**Interfaces:**
- Consumes: `GuideLayer`, `useGuideStore`, `visibleTasks`.
- Produces: `OnboardingFlow` nhận thêm `firstRun: boolean`, và `onComplete: (destination: 'upload' | 'fitting' | 'guide') => void`. `SettingsPage` nhận thêm `onOpenGuide: () => void`.

- [ ] **Step 1: Viết test OnboardingFlow** (giả `socialApi`): `firstRun` thì nút bước cuối là "Hoàn tất" và gọi `onComplete('guide')`; không `firstRun`, chưa có món thì vẫn là "Thêm món đầu tiên" và gọi `onComplete('upload')`.

- [ ] **Step 2: Sửa `OnboardingFlow.tsx`** theo test.

- [ ] **Step 3: Sửa `App.tsx`.**
  - `useGuideStore.getState().load(user.id)` trong effect theo `user.id`.
  - State `onboardingFirstRun`: `true` chỉ ở nhánh máy chủ trả `status` rỗng; `onReplayOnboarding` đặt `false`.
  - `onDismiss` và `onComplete('guide')`: nếu `onboardingFirstRun` thì `open()`. `onComplete('guide')` còn `navigate('wardrobe')`.
  - `guideVisible = status !== 'none' && status !== 'off'`. Thêm `guideVisible` vào điều kiện `shouldLoadWorkspace` (kèm mảng phụ thuộc của effect) và tham số `enabled` của `useTryOnGeneration`, để đếm đúng khi đang ở Bảng tin.
  - `counts` là `null` khi tủ đồ chưa tải lần đầu hoặc `generation.isHistoryLoading`. Tủ đồ: thêm state `workspaceReady`, đặt `true` sau `setGarments`.
  - `hasTryOn = generation.states.front.status === 'success' || generation.history.some(o => o.garmentIds.length > 0)`. Ảnh tự tải lên có `garmentIds` rỗng nên không tính.
  - `onStart`: add → `navigate('wardrobe')`; try → `navigate(selectedCount > 0 ? 'fitting' : 'wardrobe')`; post → `navigate('feed')`; poll → `navigate('outfits')`.
  - Vẽ `<GuideLayer>` (lazy, trong `Suspense fallback={null}`) cạnh `PublishStatus` khi `guideVisible && onboardingResolved && !showOnboarding && pendingLook === null`.

- [ ] **Step 4: Sửa `SettingsPage.tsx`:** dưới dòng "Hướng dẫn ban đầu" thêm dòng "Bảng việc bắt đầu" với nút "Mở lại" gọi `onOpenGuide`. App truyền `() => { useGuideStore.getState().open(); navigate('wardrobe') }`.

- [ ] **Step 5: Thêm bản dịch** cho chuỗi mới.

---

### Task 4: Mốc cho Thêm món và Thử đồ

**Files:**
- Modify: `src/features/wardrobe/WardrobePanel.tsx`, `src/features/wardrobe/UploadGarmentModal.tsx`, `src/features/fitting-room/PersonPanel.tsx`
- Test: bổ sung `WardrobePanel.test.tsx`, `UploadGarmentModal.test.tsx`

Chỉ thêm thuộc tính `data-guide`, không đổi hành vi. Giá trị `undefined` khi điều kiện sai.

| Phần tử | Giá trị | Điều kiện |
|---|---|---|
| nút "Thêm 1 món" trên thanh công cụ | `add-open` | luôn (đầy tủ thì nút đã `disabled`) |
| nút chọn ảnh mặt trước | `add-photo` | `!frontFile` |
| nhóm chọn "Loại đồ" | `add-category` | `frontFile && !frontProcessed && !isRemoving` |
| nút "Tách nền" | `add-extract` | `!frontProcessed` |
| nút "Lưu món đồ" | `add-save` | luôn |
| nút chọn của thẻ món đầu tiên | `try-pick` | tổng món đang chọn (`selectedItemCount`) bằng 0 và không ở chế độ chọn nhiều |
| nút "Phòng thử" | `try-go` | tổng món đang chọn lớn hơn 0 |
| nút "Tải ảnh toàn thân" | `try-photo` | luôn (chỉ có khi chưa có ảnh) |
| nhãn xác nhận dùng ảnh | `try-consent` | `personImage && !privacyConsent` |
| nút "Tạo ảnh thử đồ" | `try-generate` | luôn |

- [ ] **Step 1: Viết test:** tủ có 1 món chưa chọn thì có `try-pick`, không có `try-go`; bấm chọn thì ngược lại. Hộp thêm món chưa có ảnh thì có `add-photo`, không có `add-category`.
- [ ] **Step 2: Thêm thuộc tính** theo bảng.

---

### Task 5: Khung Đăng bộ đồ chọn được bộ đã lưu

**Files:**
- Modify: `src/features/social/PostComposer.tsx`, `src/features/social/SocialPage.tsx`, `src/shared/i18n/en.ts`
- Create: `src/features/social/outfit-photo-file.ts`
- Test: `src/features/social/PostComposer.test.tsx` (tạo mới)

**Interfaces (Produces):** `outfitPhotoFile(outfit: { id: string; frontImageUrl: string }): Promise<File>`. Tải `frontImageUrl` kèm `proxy=1` (như `fetchStudioImage` trong `UploadGarmentModal.tsx`, để không bị chuyển hướng sang R2), tên file `<id>.<đuôi theo type>`; phản hồi lỗi hoặc không phải ảnh thì ném lỗi.

- [ ] **Step 1: Viết test PostComposer** (giả `tryOnApi.listOutfits`, `outfitPhotoFile`, `startPublishing`):
  - Bấm "Chọn từ bộ đã lưu", chọn 1 bộ, bấm "Dùng ảnh này": có 1 ảnh xem trước, danh sách đóng lại; bấm "Đăng outfit" thì `startPublishing` nhận đúng `File` đó.
  - Đã có 2 ảnh thì chỉ chọn thêm được 1 bộ (tổng tối đa 3).
  - Chưa có bộ nào: hiện "Bạn chưa có bộ đồ nào được lưu."
  - Tải ảnh lỗi: hiện "Chưa lấy được ảnh bộ đồ. Vui lòng thử lại.", các ảnh đã chọn trước đó vẫn còn.
- [ ] **Step 2: Viết `outfit-photo-file.ts`.**
- [ ] **Step 3: Sửa `PostComposer.tsx`:** nút "Chọn từ bộ đã lưu" ngay dưới ô chọn ảnh, chỉ hiện khi `files.length < 3`. Bấm thì gọi `tryOnApi.listOutfits()` và mở `OutfitPicker` với `slots` dài bằng số ảnh còn thiếu; `onSearch` lọc theo tên bộ, không phân biệt hoa thường.
- [ ] **Step 4: Thêm mốc:** phần chọn ảnh (ô ảnh và nút mới) `post-pick` khi `files.length === 0`; ô "Quyền riêng tư" `post-visibility` khi `files.length > 0`; nút đăng `post-submit` khi `files.length > 0`. Trong `SocialPage.tsx`, nút "Đăng bộ đồ" trên đầu và nút "Đăng ảnh có sẵn" ở bảng tin trống: `post-open` khi khung đăng chưa mở.
- [ ] **Step 5: Thêm bản dịch** cho chuỗi mới.

---

### Task 6: Mốc cho Bình chọn

**Files:**
- Modify: `src/features/outfits/OutfitHistory.tsx`, `src/features/social/Voting.tsx`, `src/features/social/ShareOutfitPoll.tsx`
- Test: bổ sung `src/features/outfits/OutfitHistory.test.tsx`

| Phần tử | Giá trị | Điều kiện |
|---|---|---|
| nút "Xin ý kiến bạn bè" | `poll-friends` | `social.friends.length > 0` |
| `<summary>` "Chia sẻ bình chọn A/B" | `poll-link` | prop mới `guided` và đang đóng |
| khung chọn bộ (cả hai chỗ) | `poll-pick` | đang chọn dưới 2 bộ |
| nhãn cho xem ảnh trong 24 giờ | `poll-consent` | đã chọn 2 bộ, `!consent` |
| nút "Tạo liên kết" | `poll-submit` | luôn |
| nút "Xem lại" | `poll-review` | luôn |
| nút "Gửi bình chọn" | `poll-submit` | luôn |

`ShareOutfitPoll` nhận thêm `guided?: boolean`; `OutfitHistory` truyền `Boolean(social && social.friends.length === 0)`.

- [ ] **Step 1: Viết test:** không có bạn thì có `poll-link`, không có `poll-friends`; có bạn thì ngược lại. Tạo link thành công gọi `complete('poll')`; máy chủ trả lỗi thì không gọi.
- [ ] **Step 2: Thêm mốc và prop**; trong `ShareOutfitPoll.change()` gọi `useGuideStore.getState().complete('poll')` sau khi tạo link thành công (không gọi khi thu hồi).

---

### Task 7: Kiểm tra (chỉ khi chủ dự án yêu cầu)

- [ ] **Step 1:** Hỏi chủ dự án trước, rồi chạy:
  - `npx vitest run src/features/guide src/features/onboarding src/features/wardrobe src/features/social src/features/outfits` → mọi test qua.
  - `npm run typecheck` và `npm run lint` → không lỗi.
- [ ] **Step 2:** Mở web local (`IMAGE_PROVIDER=mock`, không tốn tiền AI) bằng tài khoản mới, đi hết 4 việc ở cỡ máy tính và điện thoại 375px, cả sáng lẫn tối. Xem riêng: ô không lệch khi cuộn, không chỉ xuyên hộp thoại lúc đang tách nền, bảng không đè lên thông báo đăng bài.
