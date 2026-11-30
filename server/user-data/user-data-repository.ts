import type { SharedPollStore } from '../social/shared-poll-store.js'
import type { Closet } from '../starter/closet.js'
import type { PersonImageRecord } from './person-image.js'
import type { SavedOutfitRecord } from './saved-outfit.js'
import type { SavedLookRecord, WornDayRecord } from './saved-look.js'
import type { FeedbackEventRecord } from './outfit-feedback.js'
import type { TryOnResultRecord } from './try-on-result.js'
import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ListOptions } from '../http/pagination.js'

export type DeletedUserData = {
  personImageKey: string | null
  resultImageKeys: string[]
}

export interface UserDataRepository {
  readonly publicPolls: SharedPollStore
  getStarterCloset(userId: string): MaybePromise<Closet>
  saveStarterCloset(userId: string, ids: string[], revision: number): MaybePromise<boolean>
  getPersonImage(userId: string): MaybePromise<PersonImageRecord | null>
  upsertPersonImage(userId: string, record: PersonImageRecord): MaybePromise<string | null>
  deletePersonImage(userId: string): MaybePromise<string | null>
  listTryOnResults(userId: string): MaybePromise<TryOnResultRecord[]>
  upsertTryOnResult(userId: string, record: TryOnResultRecord): MaybePromise<void>
  deleteTryOnResult(userId: string, angle: TryOnResultRecord['angle']): MaybePromise<string | null>
  listSavedOutfits(userId: string, options?: ListOptions): MaybePromise<SavedOutfitRecord[]>
  renameOutfit(userId: string, id: string, title: string, onlyIfUnset?: boolean): MaybePromise<boolean>
  countSavedOutfits(userId: string): MaybePromise<number>
  findPendingOutfit(userId: string, frontImageUrl: string): MaybePromise<SavedOutfitRecord | null>
  saveOutfit(userId: string, record: SavedOutfitRecord): MaybePromise<void>
  saveOutfitIfBelowLimit(userId: string, record: SavedOutfitRecord, maxItems: number): MaybePromise<boolean>
  deleteSavedOutfit(userId: string, id: string): MaybePromise<SavedOutfitRecord | null>
  isImageKeySaved(userId: string, key: string): MaybePromise<boolean>
  /** Bộ đã lưu từ thẻ gợi ý, mới nhất trước. */
  listSavedLooks(userId: string): MaybePromise<SavedLookRecord[]>
  /**
   * Lưu một bộ. Đã có bộ cùng tập món thì chỉ đưa bộ đó lên mới nhất, không tạo bản trùng;
   * sau đó chỉ giữ `maxItems` bộ mới nhất. Trả danh sách sau khi lưu.
   * `savedAt` (ISO, đã kiểm tra): bộ cũ chuyển từ máy lên, ghi đúng lúc lưu thật thay vì "vừa lưu"
   * (xem lookTimestamp), nên không đẩy bộ mới hơn ra khỏi danh sách.
   */
  addSavedLook(userId: string, garmentIds: string[], maxItems: number, savedAt?: string): MaybePromise<SavedLookRecord[]>
  deleteSavedLook(userId: string, id: string): MaybePromise<boolean>
  /** Các ngày đã mặc từ `sinceDate` (YYYY-MM-DD, tính cả ngày đó), mới nhất trước. */
  listWornLog(userId: string, sinceDate: string): MaybePromise<WornDayRecord[]>
  /** Ghi đè bộ đã mặc của một ngày; đồng thời bỏ các ngày trước `keepSince`. */
  setWornDay(userId: string, date: string, garmentIds: string[], keepSince: string): MaybePromise<void>
  clearWornDay(userId: string, date: string): MaybePromise<boolean>
  /** Ghi một tín hiệu hành vi; bỏ sự kiện cũ hơn keepSince và giữ tối đa maxEvents mới nhất. */
  addFeedbackEvent(userId: string, event: Omit<FeedbackEventRecord, 'createdAt'>, keepSince: string, maxEvents: number): MaybePromise<void>
  listFeedbackSince(userId: string, since: string, limit: number): MaybePromise<FeedbackEventRecord[]>
  clearAllUserData(userId: string): MaybePromise<DeletedUserData>
  close(): MaybePromise<void>
}
