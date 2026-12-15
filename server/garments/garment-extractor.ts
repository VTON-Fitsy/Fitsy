import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { GARMENT_CATEGORIES, parseGarmentNames, type GarmentCategory, type GarmentNames } from './garment.js'
import { ALL_ATTRIBUTE_FIELDS, GARMENT_SUBTYPES, sanitizeGarmentAttributes, type AttributeField, type GarmentAttributes } from './garment-attributes.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { AiQueueBusyError, aiImageSemaphore } from '../providers/ai-concurrency.js'
import { ImageProviderError } from '../providers/image-provider-error.js'

export type ExtractedGarment = {
  id: string
  category: GarmentCategory
  name: string
  /** Tên bằng cả tiếng Việt và tiếng Anh (khi model trả đủ). */
  names?: GarmentNames
  description: string
  studioImageUrl: string
  isAiGenerated: boolean
  /** Thuộc tính đọc từ ảnh (phong cách, độ trang trọng, vùng cơ thể…), kèm mã bộ nếu tách từ outfit. */
  attributes: GarmentAttributes
}

/** Món nhận diện được nhưng không tạo được ảnh sản phẩm (không lưu, không tính lượt). */
export type FailedExtraction = {
  category: GarmentCategory
  name: string
  /**
   * moderated: bộ lọc nội dung chặn ảnh; failed: lỗi khác (mạng, quá giờ, ảnh hỏng);
   * not_detected: AI không nhận ra món nào trong ảnh (không tạo ảnh, không tính lượt).
   */
  reason: 'moderated' | 'failed' | 'not_detected'
}

export type ExtractionReport = {
  items: ExtractedGarment[]
  failed: FailedExtraction[]
}

/** Lỗi HTTP từ OpenRouter khi tạo ảnh; `retryable` cho lỗi tạm thời, `moderated` khi bị kiểm duyệt chặn. */
export class FluxRequestError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean, readonly moderated: boolean) {
    super(message)
    this.name = 'FluxRequestError'
  }
}

export type GarmentExtractorOptions = {
  openrouterApiKey?: string
  fluxModel?: string
  visionModel?: string
  /** Model chấm thuộc tính đồ cũ (rẻ hơn); thiếu thì dùng OPENROUTER_TAGGING_MODEL rồi tới model vision. */
  taggingModel?: string
  /** Mức suy luận khi chấm thuộc tính (none|minimal|low|medium|high); thiếu thì đọc OPENROUTER_TAGGING_REASONING, trống = không gửi. */
  taggingReasoning?: string
  isMock?: boolean
  fetchImpl?: typeof fetch
}

export type ExtractTargetsOptions = {
  /** Chỉ tách 1 món đúng loại `defaultCategory` (luồng "Thêm món đồ"), không tách cả bộ. */
  single?: boolean
  extractOutfit?: boolean
  extractAccessories?: boolean
  maxItems?: number
  /** Ngôn ngữ giao diện của người dùng: tên món được đặt bằng ngôn ngữ này (mặc định tiếng Việt). */
  language?: NameLanguage
}

export type NameLanguage = 'vi' | 'en'

/** Đọc ngôn ngữ đặt tên từ request; giá trị lạ hoặc thiếu (bản app cũ) thì dùng tiếng Việt. */
export const parseNameLanguage = (value: unknown): NameLanguage => (value === 'en' ? 'en' : 'vi')

/** Loại dễ bị model gọi lẫn nhau: chọn "Áo" mà model thấy áo khoác (hoặc váy liền) vẫn nhận, giữ loại người dùng chọn. */
const RELATED_CATEGORIES: Partial<Record<GarmentCategory, readonly GarmentCategory[]>> = {
  tops: ['outerwear', 'onepiece'],
  outerwear: ['tops'],
  onepiece: ['tops', 'bottoms'],
  bottoms: ['onepiece'],
}

const DEFAULT_CATEGORY_NAMES: Record<GarmentCategory, string> = {
  tops: 'Áo trong',
  outerwear: 'Áo khoác',
  bottoms: 'Quần',
  onepiece: 'Đồ một mảnh',
  shoes: 'Giày',
  accessories: 'Phụ kiện',
}

const DEFAULT_CATEGORY_NAMES_EN: Record<GarmentCategory, string> = {
  tops: 'Top',
  outerwear: 'Jacket',
  bottoms: 'Bottoms',
  onepiece: 'One-piece',
  shoes: 'Shoes',
  accessories: 'Accessory',
}

const defaultName = (category: GarmentCategory, language: NameLanguage = 'vi') =>
  (language === 'en' ? DEFAULT_CATEGORY_NAMES_EN : DEFAULT_CATEGORY_NAMES)[category] || (language === 'en' ? 'Item' : 'Món đồ')

const defaultNames = (category: GarmentCategory): GarmentNames => ({ vi: defaultName(category, 'vi'), en: defaultName(category, 'en') })

/** L21: tên mặc định theo loại (vd. "Áo trong", "Top") để router đánh số khi tủ đã có món trùng tên. */
export const isDefaultGarmentName = (category: GarmentCategory, name: string) =>
  name === defaultName(category, 'vi') || name === defaultName(category, 'en')

const DEFAULT_CATEGORY_DESCRIPTIONS: Record<GarmentCategory, string> = {
  tops: 'top clothing item: shirt, t-shirt, sweater, or blouse',
  outerwear: 'outerwear garment: jacket, blazer, coat, or cardigan',
  bottoms: 'bottom garment: pants, jeans, trousers, shorts, or skirt',
  onepiece: 'one-piece garment covering torso and legs: dress, gown, jumpsuit, kimono, or robe',
  shoes: 'footwear shown as one matching left-and-right pair: shoes, sneakers, boots, or sandals',
  accessories: 'fashion accessories: necklace, watch, bag, hat, or glasses',
}

/** Món luôn đi theo đôi (giày dép, tất, hoa tai, găng tay): ảnh sản phẩm phải có đủ một đôi. */
const PAIRED_ITEM_PATTERN = /giày|giầy|dép|guốc|sandal|sneaker|boot|bốt|shoe|loafer|slipper|heel|tất|vớ|sock|hoa tai|khuyên|bông tai|earring|ear stud|găng|glove|mitten|(^|\s)đôi(\s|$)|\bpair\b/i
export const isPairedItem = (item: { category: GarmentCategory; name: string; description?: string; pair?: boolean }) =>
  item.pair === true || item.category === 'shoes' || PAIRED_ITEM_PATTERN.test(`${item.name} ${item.description ?? ''}`)

/** Hai món cùng loại có khung chồng nhau từ mức này trở lên là model liệt kê trùng một món. */
const DUPLICATE_BOX_IOU = 0.8

type Box2d = [number, number, number, number]

/** Tỉ lệ giao trên hợp (IoU) của hai khung [ymin, xmin, ymax, xmax]. */
export function boxIoU(a: Box2d, b: Box2d): number {
  const height = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const width = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (height <= 0 || width <= 0) return 0
  const intersection = height * width
  const area = (box: Box2d) => (box[2] - box[0]) * (box[3] - box[1])
  return intersection / (area(a) + area(b) - intersection)
}

const unionBox = (a: Box2d, b: Box2d): Box2d =>
  [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]

/** Tên so sánh được: bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ và số. */
const comparableName = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Lưới an toàn sau prompt: bỏ món model liệt kê trùng. Không còn giới hạn mỗi loại một món,
 * nên áo sơ mi mặc ngoài áo thun hay hai túi khác nhau vẫn được giữ.
 * - Cùng loại, khung gần như trùng khít (IoU ≥ 0.8): cùng một món.
 * - Cùng loại, không có khung để so: trùng tên (bỏ dấu) là cùng một món.
 * - Đồ theo đôi cùng loại, cùng tên (vd. chiếc giày trái và phải tách riêng): gộp thành một đôi, khung bao cả hai.
 * Món đứng trước (nổi bật hơn) được giữ.
 */
export function dedupeTargets(targets: GarmentTarget[]): GarmentTarget[] {
  const kept: GarmentTarget[] = []
  for (const target of targets) {
    const name = comparableName(target.name)
    const duplicate = kept.find((existing) => {
      if (existing.category !== target.category) return false
      if (existing.box_2d && target.box_2d && boxIoU(existing.box_2d, target.box_2d) >= DUPLICATE_BOX_IOU) return true
      const sameName = name !== '' && comparableName(existing.name) === name
      if (!sameName) return false
      return !existing.box_2d || !target.box_2d || isPairedItem(existing) || isPairedItem(target)
    })
    if (!duplicate) {
      kept.push(target)
      continue
    }
    if ((isPairedItem(duplicate) || isPairedItem(target)) && duplicate.box_2d && target.box_2d) {
      duplicate.box_2d = unionBox(duplicate.box_2d, target.box_2d)
      duplicate.pair = true
    }
  }
  return kept
}

const OPENROUTER_IMAGE_API_URL = 'https://openrouter.ai/api/v1/images'
const OPENROUTER_CHAT_API_URL = 'https://openrouter.ai/api/v1/chat/completions'
/** Trần kỹ thuật số món tách từ một ảnh (gói Max). Hạn mức từng gói nằm ở entitlements.extractItemsPerPhoto. */
export const MAX_DETECTED_TARGETS = 20
/** Số món FLUX chạy cùng lúc trong một lần tách; vẫn đi qua semaphore chung của máy chủ. */
const parsedExtractConcurrency = Number(process.env.AI_EXTRACT_CONCURRENCY ?? 2)
const EXTRACT_CONCURRENCY = Number.isInteger(parsedExtractConcurrency) && parsedExtractConcurrency > 0 ? parsedExtractConcurrency : 2
const MAX_GENERATED_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_GENERATED_BASE64_CHARS = Math.ceil(MAX_GENERATED_IMAGE_BYTES / 3) * 4

export type GarmentTarget = {
  category: GarmentCategory
  name: string
  names?: GarmentNames
  description: string
  box_2d?: [number, number, number, number] // [ymin, xmin, ymax, xmax] on 0-1000 scale
  /** Model vision báo món này đi theo đôi (giày, tất, khuyên tai, găng): ảnh sản phẩm phải có đủ hai chiếc. */
  pair?: boolean
  /** Món mặc định khi bước nhận diện không ra kết quả (không phải món AI thật sự thấy). */
  isFallback?: boolean
  /** Model vision được cấu hình nhưng lỗi lúc chạy (HTTP lỗi, trả rỗng, JSON hỏng): khác với "xem rồi không thấy gì". */
  visionFailed?: boolean
}

/** Mô tả từng trường thuộc tính (dùng cho cả tách đồ lẫn phân tích lại đồ cũ); phân tích lại chỉ gửi trường cần hỏi. */
const ATTRIBUTE_FIELD_INSTRUCTIONS: Record<AttributeField, string> = {
  styles: `- "styles": 1-3 of "casual","street","sport","office","formal","party","traditional","cosplay","loungewear" (e.g. a football jersey is "sport"; kimono, hakama, hanfu, áo dài are "traditional"; a suit jacket is "office"/"formal"). "traditional" is ONLY for ethnic/national dress. Single-occasion costumes and uniforms (graduation gowns, academic or judge robes, choir robes, mascot or stage costumes) are "cosplay", never "traditional".`,
  formality: `- "formality": 1 (gym/sleepwear) to 5 (black-tie / ceremonial).`,
  warmth: `- "warmth": 1 (tank top, shorts, sandals) to 5 (down jacket, heavy winter boots).`,
  colors: `- "colors": up to 3 simple English color names, dominant first (e.g. "black","red","navy","beige","white").`,
  pattern: `- "pattern": one of "solid","striped","checked","floral","graphic","print","other".`,
  seasons: `- "seasons": any of "spring","summer","autumn","winter" the item suits.`,
  coverage: `- "coverage": body zones the item occupies, from "head","neck","torso","arms","waist","legs","feet","hands","carry" (carry = bags held/worn). A dress or kimono is ["torso","arms","legs"]; a belt or obi is ["waist"]; a hat is ["head"].`,
  layer: `- "layer": for items covering the torso only: "base" (worn against the body: shirt, t-shirt, dress), "mid" (sweater, vest, cardigan worn over a base), "outer" (jacket, coat, haori). Use null for bottoms, shoes and accessories.`,
  subType: `- "subType": the single closest of ${GARMENT_SUBTYPES.map((value) => `"${value}"`).join(',')}. Use "other" only when nothing fits.`,
  fit: `- "fit": "tight","regular" or "loose" (how close it sits to the body).`,
  length: `- "length": for tops/outerwear/onepieces: "crop" (above the waist), "regular" (hip), "long" (past the hips/knees); for bottoms: "long" only when the hem reaches or drags on the floor, otherwise "regular" ("crop" for cropped/short legs).`,
  material: `- "material": one of "linen","cotton","denim","wool","leather","silk","synthetic","knit","fleece","other".`,
  waterproof: `- "waterproof": true only when the item is clearly water-resistant (rain jacket, rubber boots); otherwise false.`,
  patternScale: `- "patternScale": "solid", "small" (fine stripes, small dots) or "large" (big florals, bold graphics).`,
}

const attributeInstructions = (fields: readonly AttributeField[] = ALL_ATTRIBUTE_FIELDS) =>
  fields.map((field) => ATTRIBUTE_FIELD_INSTRUCTIONS[field]).join('\n')

/** Một món cần chấm thuộc tính trong lần gọi gộp. */
export type AttributeAnalysisInput = {
  buffer: Buffer
  mimeType: string
  category: GarmentCategory
  fields: AttributeField[]
}


/**
 * Model vision hay trả nhãn ngoài 5 loại của app (dress, kimono, robe, bag, hat…). Trước đây
 * các món này bị loại hết, nên ảnh váy liền/áo dài/kimono ra 0 món. Quy về loại gần nhất.
 */
const CATEGORY_ALIASES: Array<[RegExp, GarmentCategory]> = [
  [/^(top|tops|shirt|t-?shirt|blouse|sweater|hoodie|polo|tank)s?$/, 'tops'],
  [/^(onepiece|one-?piece|dress|gown|jumpsuit|romper|kimono|robe|hanfu|ao ?dai|áo dài|qipao|cheongsam|yukata|hanbok|sari|overall)s?$/, 'onepiece'],
  [/^(outerwear|jacket|coat|blazer|cardigan|vest|cape|cloak|haori|parka|trench)s?$/, 'outerwear'],
  [/^(bottom|bottoms|pants|trousers|jeans|shorts|skirt|leggings|hakama)s?$/, 'bottoms'],
  [/^(shoe|shoes|footwear|sneakers?|boots?|sandals?|heels?|loafers?|slippers?|geta|zori)$/, 'shoes'],
  [/^(accessory|accessories|bag|handbag|backpack|hat|cap|belt|obi|scarf|jewelry|jewellery|necklace|earrings?|bracelet|watch|glasses|sunglasses|hair ?accessory|tie|gloves?)s?$/, 'accessories'],
]

export const normalizeGarmentCategory = (raw: string | undefined): GarmentCategory | null => {
  const value = raw?.trim().toLowerCase().replace(/[_]+/g, ' ')
  if (!value) return null
  if (GARMENT_CATEGORIES.includes(value as GarmentCategory)) return value as GarmentCategory
  for (const [pattern, category] of CATEGORY_ALIASES) if (pattern.test(value)) return category
  return null
}

export async function cropGarmentBox(
  imageBuffer: Buffer,
  box: [number, number, number, number],
): Promise<Buffer> {
  const image = sharp(imageBuffer)
  const meta = await image.metadata()
  const width = meta.width ?? 1000
  const height = meta.height ?? 1000

  const rawTop = Math.floor((box[0] / 1000) * height)
  const rawLeft = Math.floor((box[1] / 1000) * width)
  const rawBottom = Math.ceil((box[2] / 1000) * height)
  const rawRight = Math.ceil((box[3] / 1000) * width)

  const rawW = Math.max(30, rawRight - rawLeft)
  const rawH = Math.max(30, rawBottom - rawTop)

  // Thêm 15% padding để không bị chém lẹm vào viền món đồ
  const padX = Math.round(rawW * 0.15)
  const padY = Math.round(rawH * 0.15)

  let left = Math.max(0, rawLeft - padX)
  let top = Math.max(0, rawTop - padY)
  let right = Math.min(width, rawRight + padX)
  let bottom = Math.min(height, rawBottom + padY)

  let cropW = Math.max(30, right - left)
  let cropH = Math.max(30, bottom - top)

  // Đảm bảo kích thước tối thiểu 256px để FLUX không từ chối vì ảnh quá nhỏ
  const MIN_DIM = 256
  if (cropW < MIN_DIM && width >= MIN_DIM) {
    const diff = MIN_DIM - cropW
    left = Math.max(0, left - Math.floor(diff / 2))
    right = Math.min(width, left + MIN_DIM)
    if (right - left < MIN_DIM) left = Math.max(0, right - MIN_DIM)
    cropW = right - left
  }
  if (cropH < MIN_DIM && height >= MIN_DIM) {
    const diff = MIN_DIM - cropH
    top = Math.max(0, top - Math.floor(diff / 2))
    bottom = Math.min(height, top + MIN_DIM)
    if (bottom - top < MIN_DIM) top = Math.max(0, bottom - MIN_DIM)
    cropH = bottom - top
  }

  return image
    .extract({ left, top, width: cropW, height: cropH })
    .png()
    .toBuffer()
}

function parseBox2d(val: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(val) || val.length !== 4) return undefined
  const y1 = Number(val[0])
  const x1 = Number(val[1])
  const y2 = Number(val[2])
  const x2 = Number(val[3])
  if (isNaN(y1) || isNaN(x1) || isNaN(y2) || isNaN(x2)) return undefined
  if (y2 <= y1 || x2 <= x1) return undefined
  // Nếu tọa độ ở thang 0..1 (float), đổi sang 0..1000
  if (y2 <= 1.0 && x2 <= 1.0 && (y2 > 0 || x2 > 0)) {
    return [Math.round(y1 * 1000), Math.round(x1 * 1000), Math.round(y2 * 1000), Math.round(x2 * 1000)]
  }
  return [Math.round(y1), Math.round(x1), Math.round(y2), Math.round(x2)]
}

/**
 * OpenRouter cũng trả 403 khi key hết hạn mức chi tiêu hoặc tài khoản hết credit ("Key limit
 * exceeded"). Đó là lỗi cấu hình của máy chủ, không phải ảnh bị kiểm duyệt: dừng cả lượt tách
 * (máy chủ hoàn lượt) và báo rõ, thay vì đánh dấu từng món là bị chặn.
 */
const QUOTA_ERROR_PATTERN = /key limit|limit exceeded|insufficient (credits|balance)|out of credits|credit limit|requires more credits/i

/** Model vision lỗi lúc chạy (cả hai luồng): lỗi tạm thời, máy chủ hoàn toàn bộ lượt đã giữ. */
const visionUnavailableError = () => new ImageProviderError(
  'provider_unavailable',
  503,
  'Chưa nhận diện được ảnh lúc này. Lượt của bạn đã được hoàn lại, vui lòng thử lại sau.',
)

const quotaError = (source: string, status: number, detail: string) => {
  console.error(`[AI Extract] ${source} quota exhausted (HTTP ${status}): ${detail}. Raise the OpenRouter key limit or add credits.`)
  return new ImageProviderError(
    'provider_unavailable',
    503,
    'Dịch vụ AI tạm thời hết hạn mức. Lượt của bạn đã được hoàn lại, vui lòng thử lại sau.',
    { cause: new Error(detail) },
  )
}

/** Lý do lỗi do nhà cung cấp trả về (rút gọn) để ghi log, không chứa dữ liệu ảnh. */
const readErrorDetail = async (response: Response): Promise<string> => {
  const text = await response.text().catch(() => '')
  if (!text) return ''
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; metadata?: { reasons?: unknown } }; message?: string }
    const reasons = parsed.error?.metadata?.reasons
    const message = parsed.error?.message ?? parsed.message ?? ''
    return `${message}${reasons ? ` ${JSON.stringify(reasons)}` : ''}`.slice(0, 300)
  } catch {
    return text.slice(0, 300)
  }
}

const REASONING_LEVELS = ['none', 'minimal', 'low', 'medium', 'high'] as const

/**
 * Tham số `reasoning` của OpenRouter cho mức đã cấu hình. Dòng Gemini 3.x thường bật suy luận mặc định,
 * token suy luận tính giá đầu ra; việc chấm thuộc tính không cần nên đặt thấp để tiết kiệm.
 * Giá trị lạ hoặc trống: không gửi (giữ mặc định của model).
 */
export const reasoningParam = (level: string | undefined): Record<string, unknown> | undefined => {
  const normalized = level?.trim().toLowerCase()
  if (!normalized || !(REASONING_LEVELS as readonly string[]).includes(normalized)) return undefined
  return normalized === 'none' ? { enabled: false, exclude: true } : { effort: normalized, exclude: true }
}

/** Đọc body tối đa `maxBytes`; vượt thì huỷ luồng và trả null (không giữ cả ảnh lớn trong RAM). */
const readBodyCapped = async (response: Response, maxBytes: number): Promise<Buffer | null> => {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }
  if (!response.body) return Buffer.from(await response.arrayBuffer())
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

export class GarmentExtractorService {
  /** Thời gian chờ trước khi thử lại; test thay bằng 0 để chạy nhanh. */
  retryDelay = () => new Promise<void>((resolve) => setTimeout(resolve, 2_500))
  private readonly fetchImpl: typeof fetch

  constructor(
    private readonly images: ImageStorage,
    private readonly options: GarmentExtractorOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async extractAndGenerate(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory = 'tops',
    extractOptions?: ExtractTargetsOptions,
  ): Promise<ExtractedGarment[]> {
    return (await this.extractWithReport(imageBuffer, mimeType, defaultCategory, extractOptions)).items
  }

  /**
   * Như extractAndGenerate, kèm danh sách món nhận ra được nhưng FLUX không tạo được ảnh.
   * Món lỗi bị bỏ hẳn (không lưu ảnh cắt thô) để máy chủ hoàn lượt và app báo cho người dùng.
   */
  async extractWithReport(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory = 'tops',
    extractOptions?: ExtractTargetsOptions,
  ): Promise<ExtractionReport> {
    // 1. Chế độ mock: trả về dữ liệu mẫu không tốn quota
    if (this.options.isMock) {
      return { items: await this.generateMockExtraction(imageBuffer, mimeType, defaultCategory, extractOptions?.language), failed: [] }
    }

    // 2. Tự động nhận diện chính xác các món đồ có trong ảnh (Quần, Áo, Vòng cổ, Đồng hồ...)
    // Nếu có chỉ định tùy chọn thủ công (legacy/tests), sử dụng getTargetGarments.
    // Người dùng chọn số món (trong hạn mức gói): model vision chỉ nhận diện chừng ấy món nổi bật nhất.
    const requestedLimit = extractOptions?.maxItems
    const language = extractOptions?.language ?? 'vi'
    const targetLimit = Number.isInteger(requestedLimit) && Number(requestedLimit) >= 0
      ? Math.min(MAX_DETECTED_TARGETS, Number(requestedLimit))
      : MAX_DETECTED_TARGETS

    let targets: GarmentTarget[]
    if (extractOptions?.single) {
      // Thêm đúng 1 món theo loại người dùng chọn: ảnh có lộ món khác (quần, giày…) cũng bỏ qua.
      // Vẫn nhận diện cả ảnh để lấy tên, mô tả và khung đúng của món thuộc loại đó.
      const detected = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, MAX_DETECTED_TARGETS, language)
      const seen = detected.filter((target) => !target.isFallback)
      // Model đã xem ảnh: chỉ nhận món đúng loại (hoặc loại gần, vd. áo ↔ áo khoác), giữ loại người dùng chọn.
      // Không thấy món nào phù hợp thì báo lại, không lấy cả ảnh để FLUX tự vẽ ra một món không có thật.
      // Model vision lỗi lúc chạy: dừng và hoàn lượt (người dùng thử lại), không lấy cả ảnh cho FLUX tự vẽ.
      // Chỉ khi máy chủ không cấu hình model vision (môi trường dev) mới dùng cả ảnh như trước.
      if (seen.length === 0 && detected.some((target) => target.visionFailed)) throw visionUnavailableError()
      const match = seen.find((target) => target.category === defaultCategory)
        ?? seen.find((target) => RELATED_CATEGORIES[defaultCategory]?.includes(target.category))
      if (!match && (detected.length === 0 || seen.length > 0)) {
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
      targets = [match ? { ...match, category: defaultCategory } : this.createFallbackTarget(defaultCategory, false, language)]
    } else if (extractOptions && (extractOptions.extractOutfit !== undefined || extractOptions.extractAccessories !== undefined)) {
      targets = this.getTargetGarments(defaultCategory, extractOptions)
    } else {
      targets = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, targetLimit, language)
      // Tách cả bộ mà AI không nhận ra món nào: đừng bịa một "Áo trong" từ cả ảnh (FLUX gần như
      // chắc chắn hỏng hoặc bị chặn vì ảnh có người). Báo lại để người dùng thử ảnh khác.
      if (targets.every((target) => target.isFallback)) {
        // Model vision lỗi lúc chạy: báo "thử lại sau" (lượt được hoàn), không nói nhầm là ảnh không có đồ.
        if (targets.some((target) => target.visionFailed)) throw visionUnavailableError()
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
    }

    targets = targets.slice(0, targetLimit)

    // 3. Gọi FLUX song song tối đa EXTRACT_CONCURRENCY món, mỗi món vẫn qua semaphore dùng chung để
    // bảo vệ RAM instance. Kết quả giữ đúng thứ tự model vision trả về.
    const outcomes: Array<{ generated?: ExtractedGarment; failure?: FailedExtraction }> = new Array(targets.length)
    let nextIndex = 0
    let fatalError: unknown = null

    const generateOne = async (item: GarmentTarget): Promise<{ generated?: ExtractedGarment; failure?: FailedExtraction }> => {
      try {
        let generated: ExtractedGarment
        try {
          generated = await aiImageSemaphore.run(() => this.generateWithFlux(item, imageBuffer, mimeType))
        } catch (err) {
          // Ảnh cắt (thường lẫn cả người) bị kiểm duyệt chặn: vẽ lại flat-lay chỉ từ mô tả của
          // model vision (màu, chất liệu, dáng). Giống món gốc kém hơn nhưng vẫn đúng món.
          if (!(err instanceof FluxRequestError && err.moderated)) throw err
          console.warn(`[AI Extract] Reference for "${item.name}" was moderated; regenerating from description only.`)
          generated = await aiImageSemaphore.run(() => this.generateWithFlux(item, imageBuffer, mimeType, true))
        }
        return { generated }
      } catch (err) {
        // No provider work started when the shared queue is saturated. Surface
        // a retryable error so the reserved credits are refunded.
        if (err instanceof AiQueueBusyError) throw err
        // Hết hạn mức: các món sau cũng sẽ lỗi y hệt, dừng luôn để hoàn toàn bộ lượt.
        if (err instanceof ImageProviderError) throw err
        const reason = err instanceof Error ? err.message : String(err)
        // Phân biệt rõ lỗi có tốn phí (HTTP 200 nhưng payload hỏng) vs không tốn phí (HTTP 4xx/5xx/timeout)
        const chargedLikely = reason.includes('invalid image payload') || reason.includes('empty image payload')
        console.warn(
          `[AI Extract] FLUX item generation failed for "${item.name}"; skipped.` +
          ` Reason: ${reason}` +
          (chargedLikely ? ' [WARNING: API may have charged for this request]' : ' [No charge expected]'),
        )
        // Không lưu ảnh cắt thô làm "món đồ": người dùng tưởng AI vẽ ra như vậy và mất lượt oan.
        return {
          failure: {
            category: item.category,
            name: item.name,
            reason: err instanceof FluxRequestError && err.moderated ? 'moderated' : 'failed',
          },
        }
      }
    }

    const worker = async () => {
      while (fatalError === null && nextIndex < targets.length) {
        const index = nextIndex++
        try {
          outcomes[index] = await generateOne(targets[index]!)
        } catch (err) {
          // Hàng đợi đầy hoặc hết hạn mức: dừng nhận món mới, báo lỗi để máy chủ hoàn toàn bộ lượt.
          fatalError ??= err
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(EXTRACT_CONCURRENCY, targets.length) }, worker))
    if (fatalError !== null) throw fatalError

    const results: ExtractedGarment[] = []
    const failed: FailedExtraction[] = []
    for (const outcome of outcomes) {
      if (outcome?.generated) results.push(outcome.generated)
      else if (outcome?.failure) failed.push(outcome.failure)
    }

    // Nhiều món từ cùng một ảnh outfit: gắn chung một mã bộ để bộ máy gợi ý ưu tiên mặc lại nguyên bộ.
    if (results.length > 1) {
      const setId = randomUUID()
      for (const result of results) result.attributes = { ...result.attributes, setId }
    }
    return { items: results, failed }
  }

  /**
   * Chấm thuộc tính cho nhiều món đã có trong tủ trong MỘT lần gọi model (ảnh sản phẩm đã tách nền,
   * đã thu nhỏ). Trả mảng cùng thứ tự đầu vào; phần tử null = không đọc được món đó.
   * Model chỉ nhìn ảnh: không đưa tên/loại người dùng đặt vào prompt vì chúng có thể sai;
   * `category` chỉ dùng để lấp trường model bỏ trống khi làm sạch kết quả.
   * Dùng model riêng cho việc chấm (OPENROUTER_TAGGING_MODEL, mặc định = model vision): việc này
   * đơn giản hơn tách đồ nhiều, model rẻ là đủ.
   */
  async analyzeGarments(inputs: AttributeAnalysisInput[]): Promise<Array<GarmentAttributes | null>> {
    if (!inputs.length) return []
    // Mock đánh dấu 'vision' như kết quả thật, để bộ chấm không chọn lại món này mãi (món 'inferred' là món chờ chấm).
    if (this.options.isMock) return inputs.map((input) => sanitizeGarmentAttributes(null, input.category, 'vision'))
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.taggingModel || process.env.OPENROUTER_TAGGING_MODEL || this.options.visionModel || process.env.OPENROUTER_VISION_MODEL
    if (!apiKey || !model) return inputs.map(() => null)
    const reasoning = reasoningParam(this.options.taggingReasoning ?? process.env.OPENROUTER_TAGGING_REASONING)

    // Cả lượt hỏi chung một danh sách trường (hợp của các món); khi gộp chỉ lấy trường từng món cần.
    const wanted = new Set(inputs.flatMap((input) => input.fields))
    const fields = ALL_ATTRIBUTE_FIELDS.filter((field) => wanted.has(field))
    const systemPrompt = `You are a fashion catalog tagger. You receive ${inputs.length} product image(s) from a user's wardrobe, labelled "Image 1", "Image 2"… in order. Each image shows ONE product.
Judge every attribute ONLY from what is visible in that image; never mix information between images.
For each image return "attributes" with these fields:
${attributeInstructions(fields)}
Return strictly a JSON object: { "items": [ { "index": 1, "attributes": { ... } } ] } with exactly one entry per image, in order.`

    const content: Array<Record<string, unknown>> = []
    inputs.forEach((input, index) => {
      content.push({ type: 'text', text: `Image ${index + 1}` })
      content.push({ type: 'image_url', image_url: { url: `data:${input.mimeType};base64,${input.buffer.toString('base64')}` } })
    })

    const res = await this.fetchImpl(OPENROUTER_CHAT_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://fitting-room.local',
        'X-Title': 'Fitting Room Garment Tagger',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content },
        ],
        response_format: { type: 'json_object' },
        ...(reasoning ? { reasoning } : {}),
      }),
      signal: AbortSignal.timeout(30_000 + inputs.length * 5_000),
    })
    if (!res.ok) {
      const detail = await readErrorDetail(res)
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
      console.warn(`[Vision AI] Tagging HTTP ${res.status}: ${detail}`)
      return inputs.map(() => null)
    }
    const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const text = json.choices?.[0]?.message?.content?.trim()
    if (!text) return inputs.map(() => null)
    let entries: unknown[]
    try {
      const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as unknown
      entries = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
          ? (parsed as { items: unknown[] }).items
          // Một ảnh mà model trả thẳng { attributes } thay vì mảng.
          : inputs.length === 1 ? [parsed] : []
    } catch {
      console.warn('[Vision AI] Tagging returned invalid JSON')
      return inputs.map(() => null)
    }
    const byIndex = new Map<number, unknown>()
    entries.forEach((entry, position) => {
      const record = entry && typeof entry === 'object' ? entry as { index?: unknown; attributes?: unknown } : null
      if (!record) return
      const index = typeof record.index === 'number' && Number.isInteger(record.index) ? record.index - 1 : position
      if (index >= 0 && index < inputs.length && !byIndex.has(index)) byIndex.set(index, record.attributes ?? record)
    })
    return inputs.map((input, index) => byIndex.has(index)
      ? sanitizeGarmentAttributes(byIndex.get(index), input.category, 'vision')
      : null)
  }

  private async detectGarmentsWithVision(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
    maxItems: number = MAX_DETECTED_TARGETS,
    language: NameLanguage = 'vi',
  ): Promise<GarmentTarget[]> {
    const limit = Math.max(1, Math.min(MAX_DETECTED_TARGETS, maxItems))
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.visionModel || process.env.OPENROUTER_VISION_MODEL

    if (!apiKey) {
      return [this.createFallbackTarget(defaultCategory, false, language)]
    }

    if (!model) {
      console.warn('[Vision AI] OPENROUTER_VISION_MODEL chưa được cấu hình trong file .env. Bỏ qua bước tự động nhận diện.')
      return [this.createFallbackTarget(defaultCategory, false, language)]
    }

    const systemPrompt = `You are an expert AI fashion catalog inspector and item locator.
Analyze this fashion image and detect the primary, clearly visible clothing items and prominent accessories.

Allowed categories (use ONLY these 6 values):
- "tops": upper garments (shirt, t-shirt, polo, hoodie, sweater, blouse).
- "onepiece": ONE garment that covers both torso and legs: dresses, gowns, jumpsuits, kimono, yukata, hanfu, áo dài, qipao, hanbok, robes. If a separate bottom (e.g. hakama, skirt) is worn under/over it, still detect that bottom separately as "bottoms".
- "outerwear": jackets, coats, blazers, cardigans.
- "bottoms": lower garments (pants, jeans, trousers, shorts, skirt, hakama).
- "shoes": footwear (sneakers, shoes, boots, sandals, loafers).
- "accessories": fashion accessories (bags, handbags, backpacks, watches/wristwatches, sunglasses, hats, scarves, necklaces, belts, obi sashes, hair ornaments).

CRITICAL RULES:
1. ONLY 1 ITEM RULE: If the photo shows ONLY a single standalone garment (e.g. flat lay of just one shirt or pants), return ONLY that 1 item.
2. OUTFIT PHOTOS: Detect the primary standalone outfit pieces and visible accessories (maximum ${limit} items total; if more are visible, keep only the ${limit} most prominent, ordered from most to least prominent):
   - The main top or outerwear. If an inner shirt is mostly hidden beneath a closed/buttoned jacket, ONLY detect the outerwear jacket! DO NOT detect a tiny sliver of an undershirt.
   - The bottom garment (skirt or pants).
   - The footwear (shoes) if clearly shown.
   - Visible fashion accessories (e.g. handbag/bag, wristwatch/watch, sunglasses, hat, necklace) if clearly worn or held.
   - DO NOT detect socks, underwear, phone cases, or tiny buttons.
3. FLAT-LAY COLLECTIONS: If the photo is a flat-lay of clothes or accessories, detect each distinct item (e.g. shirt, jeans, sunglasses, bag, scarf, watch, necklace), max ${limit} items, most prominent first.
   WARDROBE / CLOSET / RACK PHOTOS: If the photo shows a wardrobe, closet, clothing rack, shelves or a pile of clothes, detect each distinct garment, shoe pair and accessory, most clearly visible first, max ${limit} items. Skip items that are mostly hidden behind others, folded so tightly that the design cannot be seen, or too small to recognise. Hangers, boxes and furniture are not items.
4. NO DUPLICATES: List each physical item exactly ONCE. Never list the same item twice under different names (e.g. "Áo thun trắng" and "Áo phông trắng" for one shirt), and never split one item into parts (sleeves, collar, left/right halves).
   - Items that come as a PAIR (shoes, sandals, boots, socks, earrings, gloves) are ONE item: one entry with "pair": true, never one entry per piece.
   - Several identical copies of the same design (e.g. two identical rings) are ONE item.
   - Different items of the same category ARE separate items: e.g. an open shirt worn over a T-shirt, or a tote bag plus a clutch.
5. REAL HUMAN FASHION ONLY: Detect only clothing, shoes and accessories made for people — worn by a person, on a mannequin/hanger, or laid out as a product. IGNORE clothes on stuffed toys, plush animals, dolls, figurines and pets; patterns or prints on bedding, curtains, blinds, cushions, rugs, posters or screens; and furniture or household objects. If the photo has no such item (e.g. a room, a desk, a landscape), return {"items": []}.
6. DO NOT PAD: Return only items that are really in the photo. Returning fewer than ${limit} items is correct when the photo has fewer; never invent or repeat items to reach the maximum.
7. PRECISE BOUNDING BOXES (box_2d): For each item, provide its exact 2D bounding box as [ymin, xmin, ymax, xmax] normalized on a 0-1000 scale. For a pair whose two pieces are close together (shoes, socks, gloves, a flat-lay of earrings), the box must enclose BOTH pieces. For earrings worn on a person, box only the most clearly visible piece.
8. Name every item in BOTH languages, describing the same item: "name_vi" = concise Vietnamese name (e.g. "Áo khoác kẻ caro", "Chân váy đen", "Túi xách da nâu", "Giày loafer nâu"); "name_en" = concise English name in sentence case (e.g. "Plaid jacket", "Black skirt", "Brown leather handbag", "Brown loafers").
9. Provide precise English for "description" detailing color, pattern, material, and cut for studio product photography.

Return strictly a JSON object:
{
  "items": [
    {
      "category": "tops" | "onepiece" | "bottoms" | "outerwear" | "shoes" | "accessories",
      "name_vi": "concise Vietnamese name",
      "name_en": "concise English name",
      "description": "precise English description",
      "box_2d": [ymin, xmin, ymax, xmax],
      "pair": false
    }
  ]
}`

    const userPrompt = `Identify and locate up to ${limit} individual clothing items and fashion accessories in this photo with their box_2d, most prominent first. Each physical item once; a pair counts as one item; return fewer if the photo has fewer. The user is adding this under category: "${defaultCategory}". If only 1 item is shown, output only that 1 item. If there is no real clothing or accessory for people in the photo, return {"items": []}.`

    try {
      const res = await this.fetchImpl(OPENROUTER_CHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://fitting-room.local',
          'X-Title': 'Fitting Room Garment Extractor',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: systemPrompt,
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: userPrompt,
                },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${mimeType};base64,${imageBuffer.toString('base64')}`,
                  },
                },
              ],
            },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(30_000),
      })

      if (!res.ok) {
        const detail = await readErrorDetail(res)
        if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
        console.warn(`[Vision AI] HTTP ${res.status} from ${model}: ${detail}. Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory, true, language)]
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
      }
      const rawContent = json.choices?.[0]?.message?.content
      if (!rawContent) {
        console.warn(`[Vision AI] ${model} returned no content (finish_reason=${json.choices?.[0]?.finish_reason ?? 'unknown'}). Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory, true, language)]
      }

      let cleanJson = rawContent.trim()
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
      }

      const parsed = JSON.parse(cleanJson) as
        | { items?: Array<{ category?: string; name?: string; name_vi?: string; name_en?: string; description?: string; box_2d?: unknown; box?: unknown; pair?: unknown; attributes?: unknown }> }
        | Array<{ category?: string; name?: string; name_vi?: string; name_en?: string; description?: string; box_2d?: unknown; box?: unknown; pair?: unknown; attributes?: unknown }>
      const rawList = Array.isArray(parsed) ? parsed : parsed.items || []

      const validTargets: GarmentTarget[] = []

      for (const raw of rawList) {
        if (validTargets.length >= limit) break
        const cat = normalizeGarmentCategory(raw.category)
        if (!cat) {
          console.warn(`[Vision AI] Skipped item with unknown category "${raw.category ?? ''}"`)
          continue
        }

        // Không có cả tên lẫn mô tả: model không chắc đó là món đồ thật (vd. áo của thú bông), bỏ qua.
        if (!raw.name?.trim() && !raw.name_vi?.trim() && !raw.name_en?.trim() && !raw.description?.trim()) {
          console.warn(`[Vision AI] Skipped "${cat}" item without name or description`)
          continue
        }
        const names = parseGarmentNames({ vi: raw.name_vi ?? '', en: raw.name_en ?? '' }) ?? undefined
        const name = (names?.[language] || raw.name_vi || raw.name_en || raw.name || defaultName(cat, language)).trim()
        const description = (raw.description || DEFAULT_CATEGORY_DESCRIPTIONS[cat] || 'clothing item').trim()
        const box_2d = parseBox2d(raw.box_2d ?? raw.box)

        const candidate: GarmentTarget = {
          category: cat,
          name,
          ...(names ? { names } : {}),
          description,
          box_2d,
          ...(raw.pair === true ? { pair: true } : {}),
        }
        // Món trùng (hoặc chiếc còn lại của một đôi) không chiếm suất trong số món người dùng chọn.
        if (dedupeTargets([...validTargets, candidate]).length === validTargets.length) continue
        validTargets.push(candidate)
      }

      if (validTargets.length === 0) {
        // Model đã xem ảnh và không thấy món nào: trả rỗng để nơi gọi báo "không nhận ra", không bịa món.
        console.warn(`[Vision AI] No usable items in response (${rawList.length} raw).`)
        return []
      }

      // Reorder so that the target matching defaultCategory is placed at index 0 (primary item)
      const primaryIdx = validTargets.findIndex((t) => t.category === defaultCategory)
      if (primaryIdx > 0) {
        const [primary] = validTargets.splice(primaryIdx, 1)
        validTargets.unshift(primary!)
      }

      return validTargets
    } catch (error) {
      if (error instanceof ImageProviderError) throw error
      console.warn(`[AI Extract] Vision detection failed (${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'}); using default category`)
      return [this.createFallbackTarget(defaultCategory, true, language)]
    }
  }

  private createFallbackTarget(category: GarmentCategory, visionFailed = false, language: NameLanguage = 'vi'): GarmentTarget {
    return {
      category,
      isFallback: true,
      ...(visionFailed ? { visionFailed: true } : {}),
      name: defaultName(category, language),
      names: defaultNames(category),
      description: DEFAULT_CATEGORY_DESCRIPTIONS[category] || 'clothing item',
    }
  }

  private getTargetGarments(
    defaultCategory: GarmentCategory,
    options: ExtractTargetsOptions = {},
  ): GarmentTarget[] {
    const primaryTarget: GarmentTarget = {
      category: defaultCategory,
      name: DEFAULT_CATEGORY_NAMES[defaultCategory] || 'Món đồ chính',
      description: DEFAULT_CATEGORY_DESCRIPTIONS[defaultCategory] || 'clothing item',
    }

    const targets: GarmentTarget[] = [primaryTarget]

    // 1. Nếu chọn tách cả set đồ phối: Chỉ tách thêm đúng 1 món đồ phối tương ứng (Quần hoặc Áo)
    if (options.extractOutfit) {
      if (defaultCategory === 'tops') {
        targets.push({
          category: 'bottoms',
          name: 'Quần / Váy',
          description: 'bottom garment: pants, trousers, jeans, or skirt from the outfit',
        })
      } else if (defaultCategory === 'bottoms') {
        targets.push({
          category: 'tops',
          name: 'Áo trong',
          description: 'top garment: shirt, t-shirt, or blouse from the outfit',
        })
      } else if (defaultCategory === 'outerwear') {
        targets.push({
          category: 'tops',
          name: 'Áo trong',
          description: 'inner top garment: shirt or t-shirt from the outfit',
        })
      }
    }

    // 2. Nếu chọn tách phụ kiện: Bóc tách riêng trang sức/phụ kiện (Vòng cổ, Đồng hồ, Túi xách...)
    // Sử dụng prompt chuyên biệt về trang sức để FLUX không bao giờ sinh lại áo
    if (options.extractAccessories && defaultCategory !== 'accessories') {
      targets.push({
        category: 'accessories',
        name: 'Phụ kiện (Vòng cổ / Đồng hồ)',
        description: 'the jewelry accessories: necklace, chain, wristwatch, watch, or wearable accessories worn in the reference image',
      })
    }

    return targets
  }

  private async generateWithFlux(
    item: GarmentTarget,
    imageBuffer: Buffer,
    mimeType: string,
    /** Vẽ chỉ từ mô tả, không gửi ảnh tham chiếu (dùng khi ảnh cắt bị bộ lọc nội dung chặn). */
    textOnly = false,
  ): Promise<ExtractedGarment> {
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.fluxModel || process.env.OPENROUTER_IMAGE_MODEL

    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured in .env.')
    }

    if (!model) {
      throw new Error('OPENROUTER_IMAGE_MODEL is not configured in .env. Vui lòng cấu hình OPENROUTER_IMAGE_MODEL trong file .env.')
    }

    let referenceBuffer = imageBuffer
    let referenceMimeType = mimeType

    // Nếu đối tượng có bounding box phát hiện bởi Vision AI, crop riêng phần đó để FLUX không bị lẫn các món khác
    if (item.box_2d) {
      try {
        referenceBuffer = await cropGarmentBox(imageBuffer, item.box_2d)
        referenceMimeType = 'image/png'
      } catch {
        console.warn('[AI Extract] Crop failed; using validated source image')
      }
    }

    const basePrompt = isPairedItem(item)
      ? `Professional high-end commercial e-commerce studio product photograph of ONE MATCHING PAIR of this item: ${item.name} (${item.description}) isolated from the reference image. Show exactly two pieces that form one pair — the left one and the right one, mirrored versions of the same design, color and material — laid flat side by side as a flat-lay with BOTH pieces fully visible and not overlapping, on a pure solid white background, centered, ultra-sharp detail, soft commercial studio lighting, 8k resolution, no person, no feet, no legs, no body parts, no model, no other objects, never a single piece and never more than one pair.`
      : `Professional high-end commercial e-commerce studio product photograph of ONLY this single item: ${item.name} (${item.description}) isolated from the reference image. Clean product display laid completely flat on pure solid white background, front view, centered, ultra-sharp detail, soft commercial studio lighting, 8k resolution, no person, no body parts, no human face, no model, no other objects or accessories, strictly ONLY this one single ${item.name}.`

    // Không có ảnh tham chiếu thì bỏ cụm "isolated from the reference image" để model không đi tìm ảnh.
    const fluxPrompt = textOnly ? basePrompt.replace(' isolated from the reference image', '') : basePrompt
    const payload = {
      model,
      prompt: fluxPrompt,
      ...(textOnly ? {} : {
        input_references: [
          {
            type: 'image_url',
            image_url: {
              url: `data:${referenceMimeType};base64,${referenceBuffer.toString('base64')}`,
            },
          },
        ],
      }),
      resolution: '768',
      aspect_ratio: '1:1',
      n: 1,
    }

    // Lỗi tạm thời (429, 5xx, quá giờ, rớt mạng) thử lại một lần; lỗi 4xx khác (vd. 403 bị
    // kiểm duyệt chặn) thử lại cũng vô ích nên dừng ngay.
    let res: Response | null = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        res = await this.fetchImpl(OPENROUTER_IMAGE_API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120_000),
        })
      } catch (error) {
        if (attempt < 2) {
          console.warn(`[AI Extract] FLUX request failed (${error instanceof Error ? error.name : 'error'}); retrying once`)
          await this.retryDelay()
          continue
        }
        throw error
      }
      if (res.ok) break
      const retryable = res.status === 429 || res.status === 408 || res.status >= 500
      const detail = await readErrorDetail(res)
      if (retryable && attempt < 2) {
        console.warn(`[AI Extract] OpenRouter FLUX HTTP ${res.status}; retrying once. ${detail}`)
        await this.retryDelay()
        continue
      }
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('FLUX', res.status, detail)
      // OpenRouter trả 403 khi bộ lọc kiểm duyệt gắn cờ ảnh/prompt đầu vào.
      const moderated = res.status === 403 || /moderat|flagged|safety|content policy/i.test(detail)
      throw new FluxRequestError(`OpenRouter FLUX returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`, res.status, retryable, moderated)
    }

    if (!res || !res.ok) {
      throw new Error(`OpenRouter FLUX returned HTTP ${res?.status ?? 'unknown'}`)
    }

    const rawBody = await res.text()
    let data: { data?: Array<{ b64_json?: string; b64Json?: string }>; usage?: { cost?: number }; error?: { message?: string } }
    try {
      data = JSON.parse(rawBody) as typeof data
    } catch {
      throw new Error(`OpenRouter FLUX returned non-JSON response (HTTP ${res.status}).`)
    }

    // Log chi phí thực tế nếu có để debug billing
    if (data.usage?.cost !== undefined) {
      console.info(`[AI Extract] FLUX garment item cost=$${data.usage.cost.toFixed(6)}`)
    }

    // Nếu API trả về lỗi trong body (HTTP 200 nhưng có error field) thì throw ngay — không mất phí thực sự
    if (data.error?.message) {
      throw new Error(`OpenRouter FLUX error: ${data.error.message}`)
    }

    const firstItem = data.data?.[0] as { b64_json?: string; b64Json?: string; url?: string } | undefined
    const b64 = firstItem?.b64_json || firstItem?.b64Json
    let outputBuffer: Buffer | null = null

    if (b64 && b64.length <= MAX_GENERATED_BASE64_CHARS) {
      outputBuffer = Buffer.from(b64, 'base64')
    } else if (firstItem?.url && typeof firstItem.url === 'string') {
      try {
        const imgRes = await this.fetchImpl(firstItem.url, { signal: AbortSignal.timeout(30_000) })
        if (imgRes.ok) {
          outputBuffer = await readBodyCapped(imgRes, MAX_GENERATED_IMAGE_BYTES)
        }
      } catch (err) {
        console.warn(`[AI Extract] Failed to download image from OpenRouter URL: ${String(err)}`)
      }
    }

    if (!outputBuffer || outputBuffer.length === 0 || outputBuffer.length > MAX_GENERATED_IMAGE_BYTES) {
      throw new Error('OpenRouter FLUX returned empty or invalid image payload.')
    }

    // Dùng Sharp để validate và chuyển đổi bất kỳ định dạng nào (PNG/JPEG/WebP/AVIF) về PNG chuẩn
    // Tránh trường hợp FLUX trả về WebP hoặc định dạng khác làm code cũ ném lỗi dù ảnh hợp lệ
    let pngBuffer: Buffer
    try {
      const meta = await sharp(outputBuffer).metadata()
      if (!meta.width || !meta.height || meta.width < 4 || meta.height < 4) {
        throw new Error(`Image dimensions too small: ${meta.width}x${meta.height}`)
      }
      pngBuffer = await sharp(outputBuffer).png().toBuffer()
      console.info(`[AI Extract] FLUX image OK format=${meta.format} size=${outputBuffer.length} -> png`)
    } catch (sharpErr) {
      throw new Error(`OpenRouter FLUX returned an image Sharp cannot decode: ${sharpErr instanceof Error ? sharpErr.message : String(sharpErr)}`)
    }

    const key = await this.images.save(pngBuffer, 'image/png')

    return {
      id: randomUUID(),
      category: item.category,
      name: item.name,
      ...(item.names ? { names: item.names } : {}),
      description: item.description,
      studioImageUrl: this.images.publicUrl(key),
      isAiGenerated: true,
      // Tách đồ chỉ thêm món vào tủ: thuộc tính mặc định theo loại, AI chấm sau (GarmentAttributeAnalyzer)
      // khi người dùng đã cho phép phân tích tủ đồ.
      attributes: sanitizeGarmentAttributes(null, item.category, 'inferred'),
    }
  }

  private async generateMockExtraction(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
    language: NameLanguage = 'vi',
  ): Promise<ExtractedGarment[]> {
    const key = await this.images.save(imageBuffer, mimeType)
    const url = this.images.publicUrl(key)

    return [
      {
        id: randomUUID(),
        category: defaultCategory,
        name: `${defaultName(defaultCategory, language)} Studio`,
        names: { vi: `${defaultName(defaultCategory, 'vi')} Studio`, en: `${defaultName(defaultCategory, 'en')} Studio` },
        description: `Mock studio product for ${defaultCategory}`,
        studioImageUrl: url,
        isAiGenerated: true,
        attributes: sanitizeGarmentAttributes(null, defaultCategory, 'inferred'),
      },
    ]
  }
}
