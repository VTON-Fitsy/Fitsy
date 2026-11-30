import { useEffect, useState } from 'react'
import { landingCopy, landingLanguages, type LandingLanguage } from './landing-copy'

const key = 'fitsy:landing-language'
const isLanguage = (value: string | null): value is LandingLanguage =>
  value !== null && Object.hasOwn(landingLanguages, value)

export function useLandingLanguage() {
  const [language, setLanguage] = useState<LandingLanguage>(() => {
    try {
      const saved = window.localStorage.getItem(key)
      return isLanguage(saved) ? saved : 'vi'
    } catch { return 'vi' }
  })

  useEffect(() => {
    const root = document.documentElement
    const previous = root.lang
    root.lang = language
    try { window.localStorage.setItem(key, language) } catch {}
    return () => { root.lang = previous }
  }, [language])

  return { language, copy: landingCopy[language], setLanguage }
}
