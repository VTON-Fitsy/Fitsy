import { garmentTypes, garmentTagGroups, garmentTagLimit, type CatalogCategory } from './garment-catalog.js'

const words = (text: string) => ' ' + text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '

/** Chỉ dùng tên đã nhận diện. Không gửi thêm ảnh hay suy đoán chất liệu từ màu sắc. */
export function suggestLabels(category: CatalogCategory, names: string[]) {
  const titles = names.map(words)
  const matchLength = (entry: { label: readonly string[] }) =>
    Math.max(0, ...entry.label.map(label => {
      const term = words(label)
      return titles.some(title => title.includes(term)) ? term.length : 0
    }))
  const candidates = garmentTypes[category].map(entry => ({ entry, length: matchLength(entry) }))
    .filter(match => match.length > 0).sort((a, b) => b.length - a.length)
  const itemType = candidates[0]?.entry.id
  const tags = Object.values(garmentTagGroups).flat()
    .filter(entry => matchLength(entry) > 0)
    .map(entry => entry.id).slice(0, garmentTagLimit)
  return { ...(itemType ? { itemType } : {}), ...(tags.length ? { tags } : {}) }
}
