import { FEATURE_KEYS, type FeatureFlags, type FeatureKey } from '../../server/features/types'

/**
 * Cờ tính năng do admin bật/tắt (trang admin → Tính năng). Tải từ /api/config một lần trước khi
 * vẽ giao diện; đổi cờ thì người dùng thấy khi tải lại trang. Máy chủ vẫn tự chặn API của tính năng tắt.
 * Không tải được thì dùng mặc định: KOC theo VITE_FEATURE_KOC, còn lại bật.
 */
const envDefaults = (): FeatureFlags => ({
  ...(Object.fromEntries(FEATURE_KEYS.map(key => [key, true])) as FeatureFlags),
  koc: import.meta.env.VITE_FEATURE_KOC === 'true',
})

/** Tủ mẫu (khối "Tủ mẫu · … món để thử phối" ở Tủ đồ) đang tạm ẩn. Bật lại: VITE_FEATURE_STARTER_CLOSET=true rồi build lại. */
export const starterClosetEnabled = import.meta.env.VITE_FEATURE_STARTER_CLOSET === 'true'

/** Theo dõi KOL/KOC (nút Theo dõi, số người theo dõi/đang theo dõi, lọc "Đang theo dõi") đang tạm ẩn, chỉ còn kết bạn.
 * Máy chủ và dữ liệu giữ nguyên. Bật lại: VITE_FEATURE_FOLLOW=true rồi build lại. */
export const followEnabled = import.meta.env.VITE_FEATURE_FOLLOW === 'true'

let current: FeatureFlags = envDefaults()

export const featureEnabled = (key: FeatureKey): boolean => current[key]

/** Chỉ dùng trong test hoặc sau khi tải cấu hình. */
export const setFeatureFlags = (flags: Partial<FeatureFlags>) => {
  current = { ...current, ...flags }
}

export const resetFeatureFlags = () => {
  current = envDefaults()
}

export async function loadFeatureFlags(timeoutMs = 2500): Promise<void> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch('/api/config', { cache: 'no-store', signal: controller.signal })
    if (!response.ok) return
    const body = await response.json() as { features?: Partial<Record<string, unknown>> }
    const next: Partial<FeatureFlags> = {}
    for (const key of FEATURE_KEYS) {
      const value = body.features?.[key]
      if (typeof value === 'boolean') next[key] = value
    }
    setFeatureFlags(next)
  } catch {
    // Mạng lỗi hoặc quá thời gian: giữ mặc định, máy chủ vẫn chặn tính năng đang tắt.
  } finally {
    window.clearTimeout(timer)
  }
}
