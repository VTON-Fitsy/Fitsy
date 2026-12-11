/**
 * Họ màu cho bộ luật gợi ý, suy từ tên màu tiếng Anh mà Gemini lưu trong thuộc tính món đồ
 * (`attributes.colors`). Không đọc ảnh, nên mỗi lần gợi ý không tốn I/O.
 */
export const COLOR_FAMILIES = ['black', 'white', 'gray', 'beige', 'navy', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'] as const
export type ColorFamily = (typeof COLOR_FAMILIES)[number]

/** Trung tính theo file luật: Đen, Trắng, Xám, Be, Navy cơ bản. */
export const NEUTRAL_FAMILIES: ReadonlySet<ColorFamily> = new Set(['black', 'white', 'gray', 'beige', 'navy'])

// Thứ tự quan trọng: từ cụ thể ("navy blue", "off-white") phải khớp trước từ chung ("blue", "white").
const FAMILY_KEYWORDS: Array<[RegExp, ColorFamily]> = [
  [/navy|midnight/, 'navy'],
  [/cream|ivory|off[ -]?white|ecru|beige|sand|nude|oatmeal|taupe|khaki/, 'beige'],
  [/charcoal|gr[ae]y|silver|slate/, 'gray'],
  [/black|jet|onyx/, 'black'],
  [/white|snow/, 'white'],
  [/\btan\b|camel|brown|chocolate|coffee|mocha|rust|cognac|chestnut/, 'brown'],
  [/burgundy|maroon|wine|crimson|scarlet|red|cherry/, 'red'],
  [/orange|tangerine|coral|peach|apricot|terracotta/, 'orange'],
  [/yellow|mustard|gold|lemon/, 'yellow'],
  [/olive|green|mint|sage|emerald|lime/, 'green'],
  [/teal|turquoise|cyan|aqua|blue|denim|cobalt|indigo|sky/, 'blue'],
  [/purple|violet|lavender|lilac|plum|mauve/, 'purple'],
  [/pink|rose|fuchsia|magenta|blush/, 'pink'],
]

export function colorFamilyOf(name: string): ColorFamily | null {
  const value = name.trim().toLowerCase()
  if (!value) return null
  for (const [pattern, family] of FAMILY_KEYWORDS) if (pattern.test(value)) return family
  return null
}

export function isOffWhite(name: string): boolean {
  return /cream|ivory|off[ -]?white|ecru/.test(name.trim().toLowerCase())
}

export function lightnessOf(name: string): 'light' | 'medium' | 'dark' {
  const value = name.trim().toLowerCase()
  if (/light|pale|pastel|baby|soft|\btan\b|camel|cognac/.test(value)) return 'light'
  if (/dark|deep|navy|black|charcoal|midnight|burgundy|maroon|chocolate/.test(value)) return 'dark'
  if (/white|cream|ivory|beige|sand/.test(value)) return 'light'
  return 'medium'
}

const pairSet = (pairs: Array<[ColorFamily, ColorFamily]>) => new Set(pairs.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))

const ANALOGOUS = pairSet([
  ['red', 'orange'], ['orange', 'yellow'], ['yellow', 'green'], ['green', 'blue'],
  ['blue', 'purple'], ['purple', 'pink'], ['pink', 'red'], ['blue', 'navy'],
])

const COMPLEMENTARY = pairSet([
  ['blue', 'orange'], ['navy', 'orange'], ['blue', 'brown'], ['navy', 'brown'], ['red', 'green'], ['yellow', 'purple'],
])

export const areAnalogous = (a: ColorFamily, b: ColorFamily) => ANALOGOUS.has(`${a}|${b}`)
export const areComplementary = (a: ColorFamily, b: ColorFamily) => COMPLEMENTARY.has(`${a}|${b}`)
