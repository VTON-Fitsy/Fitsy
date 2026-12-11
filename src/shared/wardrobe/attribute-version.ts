/** Phiên bản thuộc tính hiện tại (khớp CURRENT_ATTRIBUTES_VERSION ở server/garments/garment-attributes.ts). */
export const CURRENT_ATTRIBUTES_VERSION = 2

/** Món cần nhờ máy chủ phân tích (lại): chưa có thuộc tính, hoặc thuộc tính bản cũ thiếu phom/chất liệu… */
export const needsAttributeAnalysis = (attributes: { version?: number } | null | undefined) =>
  !attributes || (attributes.version ?? 1) < CURRENT_ATTRIBUTES_VERSION
