import { useCallback, useEffect, useState } from 'react'
import { appLanguage, englishReady, loadEnglish, setAppLanguageLive } from '../../i18n'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { landingCopy } from './landing-copy'

/**
 * Ngôn ngữ của landing = ngôn ngữ của cả app. Đổi ở landing thì đổi ngay trong trang (không tải lại),
 * và lần sau vào app cũng dùng ngôn ngữ này.
 */
export function useLandingLanguage() {
  const [language, setLanguage] = useState(appLanguage)

  useEffect(() => {
    const root = document.documentElement
    const previous = root.lang
    root.lang = language
    setAppLanguageLive(language)
    return () => { root.lang = previous }
  }, [language])

  // P7: từ điển tiếng Anh tải riêng; đổi sang tiếng Anh thì chờ tải xong rồi mới đổi để chữ không lẫn hai thứ tiếng.
  const choose = useCallback((next: WardrobeLanguage) => {
    if (next === 'en' && !englishReady()) void loadEnglish().catch(() => undefined).then(() => setLanguage(next))
    else setLanguage(next)
  }, [])

  return { language, copy: landingCopy[language], setLanguage: choose }
}
