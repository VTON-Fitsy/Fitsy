/**
 * Công tắc AI_PROVIDER: điền sẵn cấu hình cả hai bên rồi chọn bên chạy.
 * Gói trả phí luôn dùng OpenRouter ở mọi tính năng, công tắc chỉ đổi phần của gói Free và admin.
 * - `vilao`: gói Free và admin gọi Vilao ở mọi tính năng đã đặt model Vilao.
 * - `openrouter`: bỏ qua toàn bộ biến VILAO_*.
 * Admin gạt nút `vilao` ở trang admin thì lựa chọn đó thắng biến môi trường, đổi ngay không cần khởi động lại.
 * - trống: như trước khi có công tắc (IMAGE_PROVIDER + từng biến VILAO_*_MODEL).
 */
export type AiProviderSwitch = 'vilao' | 'openrouter' | undefined

/** Lựa chọn từ trang admin (FeatureFlagService nạp từ CSDL); undefined = admin chưa gạt lần nào. */
let adminChoice: AiProviderSwitch

export const setAdminAiProvider = (choice: AiProviderSwitch) => { adminChoice = choice }

export function aiProviderSwitch(): AiProviderSwitch {
  if (adminChoice) return adminChoice
  const value = process.env.AI_PROVIDER?.trim().toLowerCase()
  if (!value) return undefined
  if (value === 'vilao' || value === 'openrouter') return value
  throw new Error(`AI_PROVIDER="${value}" không được hỗ trợ. Dùng "vilao", "openrouter" hoặc để trống.`)
}

/** Khoá Vilao được phép dùng; công tắc ở `openrouter`, hoặc ở `vilao` mà người dùng trả phí, thì coi như không có khoá. */
export const activeVilaoKey = (configured?: string, paidPlan = false): string | undefined => {
  const chosen = aiProviderSwitch()
  if (chosen === 'openrouter' || (chosen === 'vilao' && paidPlan)) return undefined
  return configured || process.env.VILAO_API_KEY
}

/** Người dùng gói trả phí; admin không tính (chạy như gói Free để thử model). */
export const isPaidUser = (planId: string | undefined, role: string): boolean =>
  planId !== undefined && planId !== 'free' && role !== 'admin'

const missingEnv = (names: string[]) => names.filter((name) => !process.env[name]?.trim())

const VILAO_FEATURE_MODELS = ['VILAO_SINGLE_ITEM_IMAGE_MODEL', 'VILAO_OUTFIT_ITEM_IMAGE_MODEL', 'VILAO_VISION_MODEL', 'VILAO_TAGGING_MODEL']

/** Nút gạt hiện bật hay tắt khi admin chưa đổi: bật nếu biến môi trường đang cho dùng Vilao. */
export const vilaoOnByEnv = (): boolean => {
  const value = process.env.AI_PROVIDER?.trim().toLowerCase()
  if (value) return value === 'vilao'
  const models = ['VILAO_TRYON_MODEL', ...VILAO_FEATURE_MODELS]
  return missingEnv(['VILAO_API_KEY']).length === 0 && missingEnv(models).length < models.length
}

/** Bật AI_PROVIDER=vilao thì phải đủ khoá và model thử đồ; tính năng khác thiếu model thì vẫn chạy OpenRouter. */
export function checkVilaoConfig() {
  if (missingEnv(['VILAO_API_KEY', 'VILAO_TRYON_MODEL']).length) {
    throw new Error('AI_PROVIDER=vilao cần VILAO_API_KEY và VILAO_TRYON_MODEL.')
  }
  const missing = missingEnv(VILAO_FEATURE_MODELS)
  if (missing.length) console.warn(`[AI] Chưa đặt ${missing.join(', ')}: các tính năng này vẫn dùng OpenRouter.`)
}

/** Lý do chưa gạt được nút trong trang admin, null nếu máy chủ đủ cấu hình cho bên sắp chuyển sang. */
export function adminSwitchProblem(vilao: boolean): string | null {
  const provider = process.env.IMAGE_PROVIDER ?? (process.env.AI_PROVIDER?.trim() ? 'openrouter' : 'mock')
  if (provider === 'mock') return 'Máy chủ đang chạy ảnh giả (IMAGE_PROVIDER=mock) nên chưa đổi được nhà cung cấp AI.'
  // Gói trả phí luôn dùng OpenRouter nên bật Vilao vẫn cần đủ cấu hình OpenRouter.
  const missing = missingEnv(['OPENROUTER_API_KEY', 'OPENROUTER_IMAGE_MODEL', ...(vilao ? ['VILAO_API_KEY', 'VILAO_TRYON_MODEL'] : [])])
  return missing.length ? `Máy chủ chưa cấu hình ${missing.join(', ')}.` : null
}
