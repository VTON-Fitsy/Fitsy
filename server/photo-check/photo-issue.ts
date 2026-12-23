/** Mã cảnh báo về ảnh toàn thân, lưu chung trong `warnings` của ảnh; app tự dịch ra câu chữ. */
export type PhotoIssue = 'face:none' | 'face:many' | 'face:small'

export const PHOTO_ISSUE_PREFIX = 'face:'

/** Khuôn mặt tìm thấy; kích thước tính theo cạnh dài của ảnh (0–1). */
export type DetectedFace = { score: number; width: number; height: number }

// Đo trên ảnh thử: người thật từ 0,72 trở lên kể cả ảnh tối và mặt bị điện thoại che, mặt mèo 0,67.
const FACE_SCORE = 0.7
// Tranh, áp phích phía sau hay nhận nhầm với điểm thấp, nên chỉ tính người thứ hai khi rất chắc.
const EXTRA_FACE_SCORE = 0.85
const EXTRA_FACE_RATIO = 0.5
const SMALL_FACE = 0.045

export function judgeFaces(faces: DetectedFace[]): PhotoIssue | null {
  const main = faces.filter((face) => face.score >= FACE_SCORE).sort((a, b) => b.height - a.height)[0]
  if (!main) return 'face:none'
  const others = faces.filter((face) => face !== main && face.score >= EXTRA_FACE_SCORE && face.height >= main.height * EXTRA_FACE_RATIO)
  if (others.length) return 'face:many'
  return main.height < SMALL_FACE ? 'face:small' : null
}
