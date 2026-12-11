import { localeOf, translate } from './shared/i18n/translate'
import { readWebWardrobeLanguage, webWardrobeLanguageKey, type WardrobeLanguage } from './shared/wardrobe/ui-language'

/**
 * Ngôn ngữ của toàn app web, đọc một lần khi chạy (lần đầu gọi `t`). Đổi ngôn ngữ thì lưu rồi tải lại trang,
 * để cả những câu khai báo sẵn ở cấp module cũng đổi theo.
 */
let current: WardrobeLanguage | null = null

export function appLanguage(): WardrobeLanguage {
  if (current === null) current = readWebWardrobeLanguage()
  return current
}

/** Dịch thông báo do máy chủ trả về (tiếng Việt) nếu có trong từ điển; không có thì giữ nguyên. */
export function tServer(message: string | null | undefined): string | undefined {
  return message ? t(message) : undefined
}

export function t(source: string, ...args: unknown[]): string {
  return translate(appLanguage(), source, args)
}

/** Locale cho Intl / toLocaleString theo ngôn ngữ đang dùng. */
export function appLocale() {
  return localeOf(appLanguage())
}

/** Đổi ngôn ngữ ngay trong trang (landing) mà không tải lại. */
export function setAppLanguageLive(next: WardrobeLanguage) {
  current = next
  try { window.localStorage.setItem(webWardrobeLanguageKey, next) } catch { /* bỏ qua */ }
}

/** Đổi ngôn ngữ cho cả app: lưu rồi tải lại trang. */
export function setAppLanguage(next: WardrobeLanguage) {
  if (next === appLanguage()) return
  setAppLanguageLive(next)
  window.location.reload()
}
