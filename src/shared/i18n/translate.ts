import type { WardrobeLanguage } from '../wardrobe/ui-language'
import { en } from './en'

/**
 * Dịch theo câu gốc tiếng Việt: `translate('en', 'Lưu tên')` → "Save name".
 * Câu chưa có trong từ điển thì giữ nguyên tiếng Việt. `{0}`, `{1}`… được thay bằng tham số.
 */
export function translate(language: WardrobeLanguage, source: string, args: readonly unknown[]): string {
  const text = language === 'en' ? (en[source] ?? source) : source
  if (args.length === 0) return text
  return text.replace(/\{(\d+)\}/g, (match, index: string) => {
    const position = Number(index)
    return position < args.length ? String(args[position]) : match
  })
}

export const localeOf = (language: WardrobeLanguage) => (language === 'en' ? 'en-US' : 'vi-VN')
