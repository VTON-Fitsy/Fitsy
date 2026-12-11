import { useEffect, useState } from 'react'
import { appLanguage, setAppLanguageLive } from '../../i18n'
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

  return { language, copy: landingCopy[language], setLanguage }
}
