/** Mã cảnh báo về ảnh toàn thân, lưu chung trong `warnings` của ảnh; app tự dịch ra câu chữ. */
export type PhotoIssue = 'face:none' | 'face:many' | 'face:small'

export const PHOTO_ISSUE_PREFIX = 'face:'

/** Khuôn mặt tìm thấy; kích thước tính theo cạnh dài của ảnh (0–1). */
export type DetectedFace = { score: number; width: number; height: number }

/** Từ mức này thì chắc chắn là mặt người, khỏi xem lại. */
const CLEAR_SCORE = 0.88
/**
 * Điểm trung bình qua các lần xem. Mặt người thật giữ điểm khi lật và thu nhỏ ảnh, mặt mèo và hình in thì tụt.
 * Đo trên ảnh thử: người thật từ 0,60 (kể cả ảnh tối, mặt bị điện thoại che), mèo 0,32–0,37.
 */
const FACE_SCORE = 0.48
// Tranh, áp phích phía sau hay nhận nhầm với điểm thấp, nên chỉ tính người thứ hai khi rất chắc.
const EXTRA_FACE_SCORE = 0.85
const EXTRA_FACE_RATIO = 0.5
const SMALL_FACE = 0.045

export const topScore = (faces: DetectedFace[]) => faces.reduce((top, face) => Math.max(top, face.score), 0)
export const needsAnotherLook = (faces: DetectedFace[]) => topScore(faces) < CLEAR_SCORE

/** `otherViews`: điểm cao nhất ở các lần xem lại (ảnh lật, thu nhỏ). */
export function judgeFaces(faces: DetectedFace[], otherViews: number[] = []): PhotoIssue | null {
  const scores = [topScore(faces), ...otherViews]
  if (scores.reduce((sum, score) => sum + score, 0) / scores.length < FACE_SCORE) return 'face:none'
  const main = [...faces].sort((a, b) => b.score - a.score)[0]
  // Chỉ lần xem lại mới thấy mặt: có người, nhưng không đủ chắc để nói gì thêm.
  if (!main) return null
  const others = faces.filter((face) => face !== main && face.score >= EXTRA_FACE_SCORE && face.height >= main.height * EXTRA_FACE_RATIO)
  if (others.length) return 'face:many'
  return main.height < SMALL_FACE ? 'face:small' : null
}
