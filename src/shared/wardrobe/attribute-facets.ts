import type { WardrobeLanguage } from './ui-language'

/**
 * Bộ lọc nhanh của Tủ đồ dựng từ thuộc tính AI (màu, phong cách, mùa) của các món đang có.
 * Dùng chung web và mobile; nhãn tự mang hai ngôn ngữ vì mobile không dùng chung bộ dịch của web.
 */

export type FacetKind = 'color' | 'style' | 'season'
export type FacetKey = `${FacetKind}:${string}`
export type WardrobeFacet = { key: FacetKey; kind: FacetKind; code: string; count: number }

type FacetAttributes = {
  colors?: readonly string[]
  styles?: readonly string[]
  seasons?: readonly string[]
} | null | undefined

type Label = { vi: string; en: string }

/** Màu gốc kèm mã hex cho chấm màu trên chip. Màu nhiều chữ ("light blue") quy về chữ có trong bảng. */
export const COLOR_FAMILIES: Record<string, Label & { hex: string }> = {
  white: { vi: 'Trắng', en: 'White', hex: '#f7f7f4' },
  black: { vi: 'Đen', en: 'Black', hex: '#16171b' },
  gray: { vi: 'Xám', en: 'Grey', hex: '#8f9094' },
  silver: { vi: 'Bạc', en: 'Silver', hex: '#c4c6ca' },
  red: { vi: 'Đỏ', en: 'Red', hex: '#c83737' },
  burgundy: { vi: 'Đỏ đô', en: 'Burgundy', hex: '#6d1f2b' },
  pink: { vi: 'Hồng', en: 'Pink', hex: '#eda4b8' },
  purple: { vi: 'Tím', en: 'Purple', hex: '#7b5aa6' },
  blue: { vi: 'Xanh dương', en: 'Blue', hex: '#3b6fc4' },
  navy: { vi: 'Xanh navy', en: 'Navy', hex: '#1f2b4d' },
  teal: { vi: 'Xanh ngọc', en: 'Teal', hex: '#2b8a8a' },
  green: { vi: 'Xanh lá', en: 'Green', hex: '#4c8a4a' },
  olive: { vi: 'Xanh rêu', en: 'Olive', hex: '#6b6b3a' },
  yellow: { vi: 'Vàng', en: 'Yellow', hex: '#e8c547' },
  orange: { vi: 'Cam', en: 'Orange', hex: '#e07b39' },
  brown: { vi: 'Nâu', en: 'Brown', hex: '#7a5134' },
  beige: { vi: 'Be', en: 'Beige', hex: '#d9c7a7' },
  cream: { vi: 'Kem', en: 'Cream', hex: '#efe6d2' },
  khaki: { vi: 'Kaki', en: 'Khaki', hex: '#b5a77a' },
}

const COLOR_ALIASES: Record<string, string> = {
  grey: 'gray', charcoal: 'gray', maroon: 'burgundy', wine: 'burgundy', violet: 'purple', lavender: 'purple',
  lilac: 'purple', turquoise: 'teal', mint: 'green', sage: 'olive', gold: 'yellow', mustard: 'yellow',
  coral: 'orange', tan: 'brown', camel: 'brown', chocolate: 'brown', ivory: 'cream', denim: 'blue',
}

const STYLE_LABELS: Record<string, Label> = {
  casual: { vi: 'Thường ngày', en: 'Casual' },
  street: { vi: 'Đường phố', en: 'Street' },
  sport: { vi: 'Thể thao', en: 'Sport' },
  office: { vi: 'Công sở', en: 'Office' },
  formal: { vi: 'Trang trọng', en: 'Formal' },
  party: { vi: 'Dự tiệc', en: 'Party' },
  traditional: { vi: 'Truyền thống', en: 'Traditional' },
  cosplay: { vi: 'Cosplay', en: 'Cosplay' },
  loungewear: { vi: 'Mặc nhà', en: 'Loungewear' },
}

const SEASON_LABELS: Record<string, Label> = {
  spring: { vi: 'Xuân', en: 'Spring' },
  summer: { vi: 'Hè', en: 'Summer' },
  autumn: { vi: 'Thu', en: 'Autumn' },
  winter: { vi: 'Đông', en: 'Winter' },
}

const KIND_ORDER: Record<FacetKind, number> = { color: 0, style: 1, season: 2 }

/** Nhóm màu của một tên màu AI trả về; null khi không nhận ra (không thành chip lọc). */
export function colorFamily(color: string): string | null {
  const name = color.trim().toLowerCase()
  const direct = COLOR_ALIASES[name] ?? name
  if (COLOR_FAMILIES[direct]) return direct
  for (const word of name.split(/[\s-]+/).reverse()) {
    const family = COLOR_ALIASES[word] ?? word
    if (COLOR_FAMILIES[family]) return family
  }
  return null
}

/** Các khoá lọc một món thoả mãn. Chỉ tính màu chính đứng đầu để chip màu không bị loãng. */
export function garmentFacetKeys(attributes: FacetAttributes): Set<FacetKey> {
  const keys = new Set<FacetKey>()
  if (!attributes) return keys
  const family = attributes.colors?.[0] ? colorFamily(attributes.colors[0]) : null
  if (family) keys.add(`color:${family}`)
  for (const style of attributes.styles ?? []) if (STYLE_LABELS[style]) keys.add(`style:${style}`)
  for (const season of attributes.seasons ?? []) if (SEASON_LABELS[season]) keys.add(`season:${season}`)
  return keys
}

/** Chip lọc cho danh sách món: màu → phong cách → mùa, mỗi nhóm xếp theo số món giảm dần. */
export function wardrobeFacets(garments: readonly { attributes?: FacetAttributes }[]): WardrobeFacet[] {
  const counts = new Map<FacetKey, number>()
  for (const garment of garments) {
    for (const key of garmentFacetKeys(garment.attributes)) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].map(([key, count]) => {
    const [kind, code] = key.split(':') as [FacetKind, string]
    return { key, kind, code, count }
  }).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.count - a.count)
}

/** Chọn nhiều chip: cùng nhóm là "hoặc" (trắng hoặc đen), khác nhóm là "và" (trắng và công sở). */
export function matchesFacets(attributes: FacetAttributes, selected: ReadonlySet<FacetKey> | readonly FacetKey[]): boolean {
  const chosen = [...selected]
  if (!chosen.length) return true
  const own = garmentFacetKeys(attributes)
  const byKind = new Map<FacetKind, FacetKey[]>()
  for (const key of chosen) {
    const kind = key.split(':')[0] as FacetKind
    byKind.set(kind, [...(byKind.get(kind) ?? []), key])
  }
  return [...byKind.values()].every(keys => keys.some(key => own.has(key)))
}

export function facetLabel(facet: Pick<WardrobeFacet, 'kind' | 'code'>, language: WardrobeLanguage): string {
  const labels = facet.kind === 'color' ? COLOR_FAMILIES : facet.kind === 'style' ? STYLE_LABELS : SEASON_LABELS
  return labels[facet.code]?.[language] ?? facet.code
}

export function facetSwatch(facet: Pick<WardrobeFacet, 'kind' | 'code'>): string | null {
  return facet.kind === 'color' ? COLOR_FAMILIES[facet.code]?.hex ?? null : null
}
