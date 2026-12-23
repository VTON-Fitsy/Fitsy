import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ReviewNotificationKind, SocialPerson, SocialSnapshot, SocialNotification } from './types.js'

/** Bài KOC đã duyệt, đăng lên social_posts với cùng id (công khai, không nhóm). */
export type CreatorPostPublication = {
  id: string
  ownerId: string
  caption: string
  imageUrls: string[]
  createdAt: number
}

/**
 * Quan hệ của một người xem: KOL/KOC đang theo dõi và người có chặn với họ.
 * `blockedIds` gồm cả hai chiều (người tôi chặn và người chặn tôi).
 */
export type SocialRelations = { followingIds: string[]; blockedIds: string[] }

export type ModerationReport = {
  id: string
  from: string
  target: string
  reason: string
  createdAt: number
  fromName?: string
  targetName?: string
  /** Nội dung bị báo cáo, chỉ trả cho admin/moderator (kể cả khi bài đã ẩn hoặc bình chọn đã kết thúc). */
  content?: ReportedContent
}

/**
 * Bản xem trước nội dung bị báo cáo.
 * - `missing`: bài đã bị xoá (hoặc id không còn).
 * - `mismatch`: id trong báo cáo trỏ tới bài của người khác, không phải người bị báo cáo.
 */
export type ReportedContent =
  | { kind: 'post'; id: string; state: 'ok'; caption: string; imageUrls: string[]; createdAt: number; hidden: boolean; visibility: string }
  | { kind: 'poll'; id: string; state: 'ok'; title: string; imageUrls: string[]; createdAt: number; expiresAt: number; ended: boolean }
  | { kind: 'profile'; state: 'ok'; username?: string; avatar?: string }
  | { kind: 'post' | 'poll'; id: string; state: 'missing' | 'mismatch' }

export type ModerationResolution = {
  status?: 'resolved' | 'dismissed'
  note?: string
  actorId?: string
}

export interface SocialService {
  snapshot(userId: string): MaybePromise<SocialSnapshot>
  /** Chỉ danh sách thông báo; không có thì router lấy từ snapshot. */
  notifications?(userId: string): MaybePromise<SocialNotification[]>
  /** Đánh dấu đã đọc / xoá một hoặc mọi thông báo mà không dựng snapshot; không có thì router dùng act(). */
  updateNotifications?(userId: string, action: 'read' | 'delete', id?: string): MaybePromise<void>
  search(userId: string, query: string): MaybePromise<SocialPerson[]>
  resolveInvite(userId: string, code: string): MaybePromise<SocialPerson>
  profile(userId: string, targetId: string): MaybePromise<unknown>
  trackTemporaryImage(userId: string, key: string): MaybePromise<void>
  canReadImage(userId: string, key: string): MaybePromise<boolean>
  /** Image keys referenced by the user's social content (avatar, posts, polls, temporary images). */
  listUserImageKeys(userId: string): MaybePromise<string[]>
  deleteUserData(userId: string): MaybePromise<string[]>
  moderationReports(): MaybePromise<ModerationReport[]>
  resolveModerationReport(reportId: string, resolution?: ModerationResolution): MaybePromise<boolean>
  /** Ảnh thuộc bài/bình chọn/ảnh đại diện của người đang có báo cáo mở (để admin/moderator xem khi duyệt). */
  isReportedImage?(key: string): MaybePromise<boolean>
  /** Hides every post of the user from all feeds; returns the number of posts hidden. */
  hideUserPosts?(userId: string): MaybePromise<number>
  /** Starts periodic background maintenance, when the implementation needs it. */
  startMaintenance?(intervalMs?: number): void
  /** Đăng bài KOC đã duyệt: chèn dòng social_posts cùng id, visibility 'public', group_ids rỗng. */
  publishCreatorPost?(post: CreatorPostPublication): MaybePromise<void>
  /** Gỡ bài KOC khỏi social_posts. Không dọn ảnh (koc_posts vẫn giữ ảnh). */
  removeCreatorPost?(postId: string): MaybePromise<void>
  /** Gửi thông báo kết quả duyệt từ ngoài luồng act() (admin duyệt bài/sản phẩm). */
  notify?(userId: string, actorId: string, kind: ReviewNotificationKind, targetId: string): MaybePromise<void>
  /** Theo dõi và chặn (hai chiều) của người xem; bảng tin "Cảm hứng" dùng để lọc (SQLite cần). */
  relations?(viewerId: string): MaybePromise<SocialRelations>
  /** Tên, username, ảnh đại diện của các tài khoản (id không có thì bỏ qua). Không có email. */
  publicPeople?(userIds: string[]): MaybePromise<Record<string, SocialPerson>>
  /**
   * Trong các id bài KOC, những bài còn trên bảng tin (chưa bị admin ẩn / gỡ). Chỉ store không JOIN được
   * với koc_posts (SQLite) cần cài; PostgreSQL lọc bằng JOIN social_posts.hidden_at IS NULL.
   */
  visibleCreatorPostIds?(postIds: string[]): MaybePromise<string[]>
  /** Ảnh đại diện của chính người dùng (rỗng nếu chưa có), không phải dựng cả snapshot. */
  avatarOf?(userId: string): MaybePromise<string>
  /** Ảnh của một bài đăng hoặc bình chọn ảnh do chính `userId` tạo (rỗng nếu không phải của họ). */
  ownedImageUrls?(userId: string, kind: 'post' | 'poll', id: string): MaybePromise<string[]>
  act(userId: string, action: string, body: Record<string, unknown>): MaybePromise<SocialSnapshot>
  close(): MaybePromise<void>
}
