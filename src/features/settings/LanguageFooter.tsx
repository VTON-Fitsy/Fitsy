import { appLanguage, setAppLanguage } from '../../i18n'
import { isWardrobeLanguage, wardrobeLanguages } from '../../shared/wardrobe/ui-language'

export function LanguageFooter() {
  const language = appLanguage()
  return (
    <footer lang={language} className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-ink/15 px-1 py-4">
      <label htmlFor="public-page-language" className="text-sm font-semibold">{language === 'en' ? 'Language' : 'Ngôn ngữ'}</label>
      <select id="public-page-language" value={language} className="min-h-11 max-w-full rounded-lg border border-ink/20 bg-panel px-3 text-sm text-ink"
        onChange={event => { if (isWardrobeLanguage(event.target.value)) setAppLanguage(event.target.value) }}>
        {Object.entries(wardrobeLanguages).map(([value, label]) => <option key={value} value={value} lang={value}>{label}</option>)}
      </select>
    </footer>
  )
}
