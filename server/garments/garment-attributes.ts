/**
 * Thuộc tính "thật" của một món đồ, do model vision đọc từ ảnh lúc tách đồ (hoặc suy ra từ loại
 * cho đồ cũ). Bộ máy gợi ý dùng các trường này thay cho việc đoán qua tên món.
 *
 * - styles: phong cách, để không phối áo bóng đá với hakama.
 * - coverage + layer: món che vùng cơ thể nào và nằm lớp nào, để đồ một mảnh khoá ô quần,
 *   không ghép hai áo khoác, không đeo hai thắt lưng.
 * - setId: các món tách từ cùng một ảnh outfit, để gợi ý lại nguyên bộ.
 */
export const GARMENT_STYLES = ['casual', 'street', 'sport', 'office', 'formal', 'party', 'traditional', 'cosplay', 'loungewear'] as const
export type GarmentStyle = (typeof GARMENT_STYLES)[number]

export const BODY_ZONES = ['head', 'neck', 'torso', 'arms', 'waist', 'legs', 'feet', 'hands', 'carry'] as const
export type BodyZone = (typeof BODY_ZONES)[number]

export const GARMENT_LAYERS = ['base', 'mid', 'outer'] as const
export type GarmentLayer = (typeof GARMENT_LAYERS)[number]

export const GARMENT_PATTERNS = ['solid', 'striped', 'checked', 'floral', 'graphic', 'print', 'other'] as const
export type GarmentPattern = (typeof GARMENT_PATTERNS)[number]

export const GARMENT_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type GarmentSeason = (typeof GARMENT_SEASONS)[number]

export const ATTRIBUTE_SOURCES = ['vision', 'inferred', 'user'] as const
export type AttributeSource = (typeof ATTRIBUTE_SOURCES)[number]

/** Kiểu món cụ thể (phiên bản 2): luật cấm của bộ máy gợi ý dựa vào đây (cà vạt, giày tây, đồ bơi…). */
export const GARMENT_SUBTYPES = [
  'dress', 'jumpsuit', 'romper', 'ao_dai', 'slip_dress', 'overalls', 'kimono', 'hanbok', 'swimsuit', 'bodysuit',
  'shirt', 'polo', 't_shirt', 'tank_top', 'sweater', 'hoodie', 'turtleneck',
  'blazer', 'suit_jacket', 'puffer', 'leather_jacket', 'coat', 'trench', 'windbreaker', 'cardigan', 'denim_jacket',
  'jeans', 'trousers', 'shorts', 'sport_shorts', 'skirt', 'joggers', 'leggings', 'hakama',
  'sneakers', 'running_shoes', 'loafers', 'oxfords', 'derby', 'heels', 'boots', 'sandals', 'flip_flops', 'slippers',
  'suede_shoes', 'canvas_shoes', 'geta',
  'belt', 'suspenders', 'tie', 'socks', 'bag', 'backpack', 'hat', 'scarf', 'gloves', 'watch', 'jewelry', 'sunglasses', 'umbrella',
  'other',
] as const
export type GarmentSubType = (typeof GARMENT_SUBTYPES)[number]

export const GARMENT_FITS = ['tight', 'regular', 'loose'] as const
export type GarmentFit = (typeof GARMENT_FITS)[number]

export const GARMENT_LENGTHS = ['crop', 'regular', 'long'] as const
export type GarmentLength = (typeof GARMENT_LENGTHS)[number]

export const GARMENT_MATERIALS = ['linen', 'cotton', 'denim', 'wool', 'leather', 'silk', 'synthetic', 'knit', 'fleece', 'other'] as const
export type GarmentMaterial = (typeof GARMENT_MATERIALS)[number]

export const PATTERN_SCALES = ['solid', 'small', 'large'] as const
export type PatternScale = (typeof PATTERN_SCALES)[number]

/** Phiên bản 2 thêm các trường cho bộ luật gợi ý; món còn phiên bản cũ được phân tích lại ở nền. */
export const CURRENT_ATTRIBUTES_VERSION = 2

export type GarmentAttributes = {
  styles: GarmentStyle[]
  /** 1 = rất thoải mái (đồ tập), 5 = rất trang trọng (vest, dạ hội). */
  formality: 1 | 2 | 3 | 4 | 5
  /** 1 = rất mát (ba lỗ, quần đùi), 5 = rất ấm (áo phao). */
  warmth: 1 | 2 | 3 | 4 | 5
  /** Tên màu tiếng Anh viết thường, màu chính đứng đầu (tối đa 3). */
  colors: string[]
  pattern: GarmentPattern
  seasons: GarmentSeason[]
  coverage: BodyZone[]
  /** Chỉ có nghĩa với đồ che thân trên; null với quần, giày, phụ kiện. */
  layer: GarmentLayer | null
  setId: string | null
  source: AttributeSource
  /** Phiên bản 2: các trường dưới đây có thể có (chỉ có mặt khi model trả giá trị hợp lệ). */
  version: 1 | 2
  subType?: GarmentSubType
  fit?: GarmentFit
  /** Độ dài thân với áo/áo khoác; với quần: long = chạm/quét đất. */
  length?: GarmentLength
  material?: GarmentMaterial
  waterproof?: boolean
  patternScale?: PatternScale
}

const pickAll = <T extends string>(allowed: readonly T[], value: unknown, max: number): T[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<T>()
  for (const item of value) {
    const normalized = typeof item === 'string' ? item.trim().toLowerCase() : ''
    if ((allowed as readonly string[]).includes(normalized)) seen.add(normalized as T)
    if (seen.size >= max) break
  }
  return [...seen]
}

const pickOne = <T extends string>(allowed: readonly T[], value: unknown): T | null => {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return (allowed as readonly string[]).includes(normalized) ? normalized as T : null
}

const level = (value: unknown, fallback: 1 | 2 | 3 | 4 | 5): 1 | 2 | 3 | 4 | 5 => {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  if (!Number.isFinite(number)) return fallback
  return Math.min(5, Math.max(1, Math.round(number))) as 1 | 2 | 3 | 4 | 5
}

const COLOR_PATTERN = /^[a-z][a-z -]{1,23}$/

/** Mặc định theo loại đồ: dùng cho đồ cũ chưa có thuộc tính và để lấp trường vision bỏ trống. */
export const defaultAttributesFor = (category: string): GarmentAttributes => {
  const base = {
    styles: ['casual'] as GarmentStyle[],
    formality: 2 as const,
    warmth: 2 as const,
    colors: [] as string[],
    pattern: 'solid' as const,
    seasons: [] as GarmentSeason[],
    setId: null,
    source: 'inferred' as const,
    version: CURRENT_ATTRIBUTES_VERSION as 1 | 2,
  }
  switch (category) {
    case 'outerwear': return { ...base, warmth: 3, coverage: ['torso', 'arms'], layer: 'outer' }
    case 'bottoms': return { ...base, coverage: ['legs'], layer: null }
    case 'onepiece': return { ...base, coverage: ['torso', 'legs'], layer: 'base' }
    case 'shoes': return { ...base, coverage: ['feet'], layer: null }
    case 'accessories': return { ...base, coverage: ['carry'], layer: null }
    default: return { ...base, coverage: ['torso'], layer: 'base' }
  }
}

/**
 * Làm sạch thuộc tính đến từ model vision hoặc client: chỉ giữ giá trị hợp lệ, trường thiếu
 * lấy theo mặc định của loại đồ. Không bao giờ ném lỗi; dữ liệu rác cho ra bản mặc định.
 */
export const sanitizeGarmentAttributes = (
  raw: unknown,
  category: string,
  source: AttributeSource,
  setId: string | null = null,
): GarmentAttributes => {
  const fallback = defaultAttributesFor(category)
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const styles = pickAll(GARMENT_STYLES, value.styles ?? value.style, 3)
  const coverage = pickAll(BODY_ZONES, value.coverage, BODY_ZONES.length)
  const colors = Array.isArray(value.colors)
    ? value.colors
      .map((color) => typeof color === 'string' ? color.trim().toLowerCase() : '')
      .filter((color) => COLOR_PATTERN.test(color))
      .slice(0, 3)
    : []
  const layer = pickOne(GARMENT_LAYERS, value.layer)
  const coversTorso = (coverage.length ? coverage : fallback.coverage).includes('torso')
  // Trường phiên bản 2: chỉ thêm key khi giá trị hợp lệ, để "không có" khác hẳn "có nhưng sai".
  const extras: Partial<GarmentAttributes> = {}
  const subType = pickOne(GARMENT_SUBTYPES, typeof value.subType === 'string' ? value.subType.replace(/[\s-]+/g, '_') : value.subType)
  if (subType) extras.subType = subType
  const fit = pickOne(GARMENT_FITS, value.fit)
  if (fit) extras.fit = fit
  const length = pickOne(GARMENT_LENGTHS, value.length)
  if (length) extras.length = length
  const material = pickOne(GARMENT_MATERIALS, value.material)
  if (material) extras.material = material
  if (typeof value.waterproof === 'boolean') extras.waterproof = value.waterproof
  const patternScale = pickOne(PATTERN_SCALES, value.patternScale)
  if (patternScale) extras.patternScale = patternScale
  return {
    styles: styles.length ? styles : fallback.styles,
    formality: level(value.formality, fallback.formality),
    warmth: level(value.warmth, fallback.warmth),
    colors,
    pattern: pickOne(GARMENT_PATTERNS, value.pattern) ?? fallback.pattern,
    seasons: pickAll(GARMENT_SEASONS, value.seasons, 4),
    coverage: coverage.length ? coverage : fallback.coverage,
    // Lớp áo chỉ có nghĩa khi món che thân trên.
    layer: coversTorso ? layer ?? fallback.layer ?? 'base' : null,
    setId: typeof setId === 'string' && setId ? setId : null,
    source,
    version: CURRENT_ATTRIBUTES_VERSION,
    ...extras,
  }
}

/** Đọc lại từ cột JSON trong DB; dữ liệu hỏng thì coi như chưa có. */
export const parseStoredAttributes = (raw: unknown, category: string): GarmentAttributes | null => {
  if (raw === null || raw === undefined || raw === '') return null
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const source = pickOne(ATTRIBUTE_SOURCES, record.source) ?? 'inferred'
  const parsed = sanitizeGarmentAttributes(record, category, source, typeof record.setId === 'string' ? record.setId : null)
  // Bản lưu trước phiên bản 2 không có trường version: giữ nhãn 1 để backfill phân tích lại.
  return record.version === CURRENT_ATTRIBUTES_VERSION ? parsed : { ...parsed, version: 1 }
}

/**
 * Gộp kết quả phân tích lại (backfill) vào thuộc tính đang có: luôn giữ liên kết bộ gốc (setId);
 * thuộc tính người dùng tự chỉnh (source 'user') chỉ được bổ sung các trường phiên bản 2 còn thiếu.
 */
export function mergeReanalyzedAttributes(previous: GarmentAttributes | null, fresh: GarmentAttributes): GarmentAttributes {
  if (!previous) return fresh
  if (previous.source === 'user') {
    const extras: Partial<GarmentAttributes> = {}
    for (const key of ['subType', 'fit', 'length', 'material', 'waterproof', 'patternScale'] as const) {
      if (previous[key] === undefined && fresh[key] !== undefined) (extras as Record<string, unknown>)[key] = fresh[key]
    }
    return { ...previous, ...extras, version: CURRENT_ATTRIBUTES_VERSION }
  }
  return { ...fresh, setId: previous.setId ?? fresh.setId }
}
