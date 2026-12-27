/**
 * Đo một model chấm thuộc tính đồ bằng ĐÚNG prompt/schema của app: gọi thẳng
 * GarmentExtractorService.analyzeGarments (ATTRIBUTE_FIELD_INSTRUCTIONS + SUBTYPES_BY_CATEGORY),
 * ảnh chuẩn bị như GarmentAttributeAnalyzer (384px webp, lô ANALYSIS_BATCH món).
 *
 * Mặc định gọi vilao.ai (OpenAI-compatible): fetch của service được chuyển từ OpenRouter sang
 * VILAO_BASE_URL. PROVIDER=openrouter thì gọi OpenRouter như máy chủ thật (để so với model hiện tại).
 *
 *   npx tsx experiments/vilao-attribute-test/run-attribute-benchmark.ts DATA_DIR OUT.json
 *   env: VILAO_API_KEY, VILAO_BASE_URL (mặc định https://api.vilao.ai/v1), MODEL (mặc định ktv/gpt-5.6-terra),
 *        PROVIDER=vilao|openrouter, OPENROUTER_API_KEY, CONCURRENCY (3), REASONING (none|minimal|low…),
 *        PRICE_IN_PER_M / PRICE_OUT_PER_M (đơn giá / 1M token, mặc định giá vilao: 200 / 1000 VND)
 * DATA_DIR có manifest.json + images/ (tạo bằng build_polyvore_sample.py). Không in khoá API.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { GarmentExtractorService, type AttributeAnalysisInput } from '../../server/garments/garment-extractor.js'
import { ANALYSIS_BATCH, ANALYSIS_IMAGE_SIZE } from '../../server/garments/attribute-analyzer.js'
import { ALL_ATTRIBUTE_FIELDS, GARMENT_FITS, GARMENT_LAYERS, GARMENT_LENGTHS, GARMENT_MATERIALS, GARMENT_PATTERNS, GARMENT_SEASONS, GARMENT_STYLES, GARMENT_SUBTYPES, BODY_ZONES, PATTERN_SCALES, SUBTYPES_BY_CATEGORY, type GarmentAttributes } from '../../server/garments/garment-attributes.js'
import type { GarmentCategory } from '../../server/garments/garment.js'
import type { ImageStorage } from '../../server/storage/image-storage.js'

type ManifestItem = { outfit_id: string; item_id: string; image: string; polyvore_category: string; category: GarmentCategory; url_name: string; title: string; description: string; label_subtypes?: string[] }
type CallLog = { batch: number; size: number; ms: number; status: number; jsonOk: boolean; promptTokens: number; completionTokens: number; reasoningTokens: number; billedUsd?: number; raw?: string; error?: string }

const [dataDir, outFile] = process.argv.slice(2)
if (!dataDir || !outFile) throw new Error('usage: run-attribute-benchmark.ts DATA_DIR OUT.json')
const PROVIDER = process.env.PROVIDER ?? 'vilao'
const MODEL = process.env.MODEL ?? 'ktv/gpt-5.6-terra'
const BASE = (process.env.VILAO_BASE_URL || 'https://api.vilao.ai/v1').replace(/\/+$/, '')
// Khoá chỉ đi trong header; khi chạy sau proxy tự chèn khoá, giá trị giữ chỗ là đủ.
const KEY = PROVIDER === 'vilao' ? process.env.VILAO_API_KEY || 'proxy-injected' : process.env.OPENROUTER_API_KEY
const CONCURRENCY = Number(process.env.CONCURRENCY) || 3
const PRICE_IN = Number(process.env.PRICE_IN_PER_M ?? 200)
const PRICE_OUT = Number(process.env.PRICE_OUT_PER_M ?? 1000)

const calls: CallLog[] = []
let currentBatch = -1
const loggingFetch = (batch: number): typeof fetch => async (url, init) => {
  const target = PROVIDER === 'vilao' ? `${BASE}/chat/completions` : String(url)
  const headers = { ...(init?.headers as Record<string, string>), Authorization: `Bearer ${KEY}` }
  const started = performance.now()
  const log: CallLog = { batch, size: 0, ms: 0, status: 0, jsonOk: false, promptTokens: 0, completionTokens: 0, reasoningTokens: 0 }
  log.size = (JSON.parse(String(init?.body)).messages[1].content as unknown[]).length / 2
  calls.push(log)
  try {
    const res = await fetch(target, { ...init, headers })
    const text = await res.text()
    log.ms = Math.round(performance.now() - started)
    log.status = res.status
    try {
      const json = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }>; usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } } }
      log.billedUsd = json.usage?.cost
      log.promptTokens = json.usage?.prompt_tokens ?? 0
      log.completionTokens = json.usage?.completion_tokens ?? 0
      log.reasoningTokens = json.usage?.completion_tokens_details?.reasoning_tokens ?? 0
      const content = json.choices?.[0]?.message?.content ?? ''
      log.raw = content
      try {
        const parsed = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as { items?: unknown }
        log.jsonOk = Array.isArray(parsed?.items)
      } catch { /* jsonOk = false */ }
    } catch {
      log.error = text.slice(0, 300)
    }
    return new Response(text, { status: res.status, headers: res.headers })
  } catch (error) {
    log.ms = Math.round(performance.now() - started)
    log.error = error instanceof Error ? error.message : String(error)
    throw error
  }
}

// ---------- Nhãn yếu suy ra từ tên/mô tả Polyvore (chỉ chấm khi văn bản có từ khoá) ----------
const words = (text: string, list: string[]) => list.some((word) => new RegExp(`\\b${word}\\b`, 'i').test(text))
const SUBTYPE_KEYWORDS: Array<[string, string[]]> = [
  ['jeans', ['jeans?', 'denim pants']], ['leggings', ['leggings?']], ['joggers', ['joggers?', 'sweatpants', 'track pants']],
  ['shorts', ['shorts?']], ['skirt', ['skirts?']], ['trousers', ['pants', 'trousers?', 'culottes?', 'chinos?', 'slacks']],
  ['jumpsuit', ['jumpsuits?']], ['romper', ['rompers?', 'playsuits?']], ['overalls', ['overalls?', 'dungarees']],
  ['dress', ['dress', 'dresses', 'gown']], ['slip_dress', ['slip dress']], ['swimsuit', ['swimsuit', 'bikini', 'swimwear']],
  ['hoodie', ['hoodie', 'hooded']], ['turtleneck', ['turtleneck', 'roll neck', 'polo neck', 'mock neck']],
  ['sweater', ['sweater', 'jumper', 'pullover', 'sweatshirt']], ['cardigan', ['cardigan']], ['tank_top', ['tank', 'cami', 'camisole']],
  ['polo', ['polo shirt']], ['t_shirt', ['t-shirt', 'tee', 'tshirt']], ['shirt', ['shirt', 'blouse', 'button-down']], ['bodysuit', ['bodysuit']],
  ['blazer', ['blazer']], ['trench', ['trench']], ['puffer', ['puffer', 'down jacket', 'quilted jacket', 'padded']],
  ['leather_jacket', ['leather jacket', 'biker jacket', 'moto jacket']], ['denim_jacket', ['denim jacket', 'jean jacket']],
  ['coat', ['coat', 'parka']], ['windbreaker', ['windbreaker', 'anorak']],
  ['sneakers', ['sneakers?', 'trainers?', 'low-tops?', 'high-tops?', 'plimsolls?', 'slip-ons?']], ['running_shoes', ['running']],
  ['loafers', ['loafers?']], ['oxfords', ['oxfords?']], ['derby', ['derby']], ['boots', ['boots?', 'booties?', 'ankle boot']],
  ['heels', ['heels?', 'pumps?', 'stilettos?', 'wedges?', 'heeled']], ['sandals', ['sandals?', 'slides?']], ['flip_flops', ['flip flops?', 'flip-flops?']],
  ['slippers', ['slippers?']], ['canvas_shoes', ['canvas']],
  ['backpack', ['backpacks?', 'rucksack']], ['bag', ['bag', 'bags', 'tote', 'clutch', 'satchel', 'purse', 'crossbody', 'handbag', 'shoulder', 'messenger', 'hobo', 'wallet', 'pouch', 'birkins?', 'kelly']],
  ['hat', ['hat', 'cap', 'beanie', 'fedora', 'beret']], ['scarf', ['scarf', 'scarves']], ['sunglasses', ['sunglasses', 'sunnies']],
  ['watch', ['watch']], ['belt', ['belt']], ['jewelry', ['earrings?', 'necklace', 'ring', 'bracelet', 'hoops?', 'pendant', 'choker', 'bangle', 'cuff', 'studs?', 'jewel\\w*']],
]
const COLOR_FAMILIES: Record<string, string[]> = {
  black: ['black', 'jet', 'onyx'], white: ['white', 'ivory', 'cream', 'off-white', 'optic white'], gray: ['gray', 'grey', 'charcoal', 'silver', 'heather'],
  blue: ['blue', 'navy', 'denim', 'cobalt', 'indigo', 'teal', 'turquoise', 'aqua'], red: ['red', 'burgundy', 'wine', 'maroon', 'scarlet', 'crimson', 'oxblood'],
  pink: ['pink', 'blush', 'rose', 'fuchsia', 'magenta', 'coral'], green: ['green', 'olive', 'khaki', 'mint', 'emerald', 'sage'],
  yellow: ['yellow', 'mustard', 'lemon'], orange: ['orange', 'rust', 'tangerine'], purple: ['purple', 'lilac', 'lavender', 'plum', 'violet', 'mauve'],
  brown: ['brown', 'tan', 'camel', 'cognac', 'chocolate', 'chestnut', 'mocha', 'coffee', 'tortoise'], beige: ['beige', 'nude', 'sand', 'taupe', 'stone', 'champagne', 'oatmeal'],
  gold: ['gold', 'golden', 'metallic'],
}
const colorFamily = (name: string) => Object.entries(COLOR_FAMILIES).find(([, list]) => list.some((word) => new RegExp(`\\b${word}\\b`, 'i').test(name)))?.[0]
const MATERIAL_KEYWORDS: Array<[string, string[]]> = [
  ['leather', ['leather', 'suede', 'pu', 'faux leather', 'patent', 'vegan leather', 'nubuck']], ['denim', ['denim', 'jeans?', 'chambray']],
  ['wool', ['wool', 'cashmere', 'merino', 'tweed', 'mohair', 'alpaca']], ['silk', ['silk']], ['linen', ['linen']],
  ['knit', ['knit', 'knitted', 'cable', 'ribbed knit']], ['cotton', ['cotton', 'canvas', 'poplin', 'twill', 'jersey', 'chino']],
  ['synthetic', ['polyester', 'nylon', 'satin', 'crepe', 'neoprene', 'mesh', 'sequin\\w*', 'chiffon', 'lace']], ['fleece', ['fleece', 'sherpa']],
]
const PATTERN_KEYWORDS: Array<[string, string[]]> = [
  ['striped', ['stripes?', 'striped', 'stripe', 'breton', 'pinstripe']], ['checked', ['plaid', 'check', 'checked', 'gingham', 'houndstooth', 'tartan']],
  ['floral', ['floral', 'flowers?', 'rose print', 'botanical']], ['print', ['leopard', 'polka', 'dots?', 'camo', 'paisley', 'snake', 'zebra', 'animal', 'printed', 'print']],
  ['graphic', ['graphic', 'logo', 'slogan', 'embroidered']],
]
// Vật liệu "satin, lace, chiffon" theo prompt có thể là silk hoặc synthetic: chấp nhận cả hai.
const MATERIAL_ALSO_OK: Record<string, string[]> = { synthetic: ['silk'], cotton: ['denim', 'synthetic'], knit: ['wool', 'cotton'], wool: ['knit'] }

type Labels = { subTypes: string[]; colors: string[]; materials: string[]; patterns: string[] }
const labelsFor = (item: ManifestItem): Labels => {
  const text = `${item.url_name} ${item.title} ${item.description}`.toLowerCase()
  const name = `${item.url_name} ${item.title}`.toLowerCase()
  const subTypes = SUBTYPE_KEYWORDS.filter(([, list]) => words(name, list)).map(([value]) => value)
  if (item.polyvore_category === 'jewellery') subTypes.push('jewelry')
  if (item.polyvore_category === 'bags' && !subTypes.includes('backpack')) subTypes.push('bag')
  if (subTypes.includes('dress')) subTypes.push('slip_dress')
  const colors = [...new Set(Object.keys(COLOR_FAMILIES).filter((family) => words(name, COLOR_FAMILIES[family])))]
  const materials = MATERIAL_KEYWORDS.filter(([, list]) => words(text, list)).map(([value]) => value)
  const patterns = PATTERN_KEYWORDS.filter(([, list]) => words(text, list)).map(([value]) => value)
  if (patterns.includes('print')) patterns.push('floral', 'graphic')
  return { subTypes: item.label_subtypes ?? [...new Set(subTypes)], colors, materials: [...new Set(materials.flatMap((m) => [m, ...(MATERIAL_ALSO_OK[m] ?? [])]))], patterns }
}

// ---------- Kiểm tra JSON thô có theo đúng schema không (trước khi app làm sạch) ----------
const ENUMS: Record<string, readonly string[]> = {
  styles: GARMENT_STYLES, pattern: GARMENT_PATTERNS, seasons: GARMENT_SEASONS, coverage: BODY_ZONES, layer: GARMENT_LAYERS,
  subType: GARMENT_SUBTYPES, fit: GARMENT_FITS, length: GARMENT_LENGTHS, material: GARMENT_MATERIALS, patternScale: PATTERN_SCALES,
}
const schemaIssues = (raw: Record<string, unknown> | undefined): string[] => {
  if (!raw) return ['missing entry']
  const issues: string[] = []
  for (const field of ALL_ATTRIBUTE_FIELDS) {
    const value = raw[field]
    if (value === undefined) { issues.push(`${field}: missing`); continue }
    if (field === 'layer' && value === null) continue
    if (field === 'formality' || field === 'warmth') { if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) issues.push(`${field}: ${JSON.stringify(value)}`); continue }
    if (field === 'waterproof') { if (typeof value !== 'boolean') issues.push(`${field}: ${JSON.stringify(value)}`); continue }
    if (field === 'colors') { if (!Array.isArray(value) || !value.length || value.length > 3) issues.push(`colors: ${JSON.stringify(value)}`); continue }
    const allowed = ENUMS[field]
    const values = Array.isArray(value) ? value : [value]
    const bad = values.filter((v) => !allowed.includes(String(v)))
    if (bad.length) issues.push(`${field}: ${JSON.stringify(bad)}`)
  }
  return issues
}

const main = async () => {
  if (!KEY) throw new Error(PROVIDER === 'vilao' ? 'VILAO_API_KEY missing' : 'OPENROUTER_API_KEY missing')
  const manifest = JSON.parse(await readFile(join(dataDir, 'manifest.json'), 'utf8')) as ManifestItem[]
  const inputs: AttributeAnalysisInput[] = await Promise.all(manifest.map(async (item) => ({
    buffer: await sharp(await readFile(join(dataDir, 'images', item.image)))
      .resize({ width: ANALYSIS_IMAGE_SIZE, height: ANALYSIS_IMAGE_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80, effort: 3 }).toBuffer(),
    mimeType: 'image/webp', category: item.category, fields: ALL_ATTRIBUTE_FIELDS,
  })))
  const batches: number[][] = []
  for (let i = 0; i < manifest.length; i += ANALYSIS_BATCH) batches.push(manifest.slice(i, i + ANALYSIS_BATCH).map((_, j) => i + j))
  const results: Array<GarmentAttributes | null> = new Array(manifest.length).fill(null)
  const started = performance.now()
  let next = 0
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < batches.length) {
      const b = next++
      currentBatch = b
      const service = new GarmentExtractorService({} as ImageStorage, { openrouterApiKey: KEY, taggingModel: MODEL, taggingReasoning: process.env.REASONING ?? '', fetchImpl: loggingFetch(b) })
      try {
        const out = await service.analyzeGarments(batches[b].map((index) => inputs[index]))
        out.forEach((value, j) => { results[batches[b][j]] = value })
      } catch (error) {
        console.warn(`batch ${b} failed: ${error instanceof Error ? error.message : error}`)
      }
      process.stdout.write(`batch ${b + 1}/${batches.length} done\n`)
    }
  }))
  const wallMs = Math.round(performance.now() - started)

  // Thuộc tính thô từng món, lấy từ JSON model trả.
  const rawByItem: Array<Record<string, unknown> | undefined> = new Array(manifest.length).fill(undefined)
  for (const call of calls) {
    if (!call.jsonOk || !call.raw) continue
    const parsed = JSON.parse(call.raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as { items: Array<{ index?: number; attributes?: Record<string, unknown> }> }
    parsed.items.forEach((entry, position) => {
      const index = typeof entry.index === 'number' ? entry.index - 1 : position
      const global = batches[call.batch][index]
      if (global !== undefined && !rawByItem[global]) rawByItem[global] = entry.attributes
    })
  }

  const rows = manifest.map((item, i) => {
    const labels = labelsFor(item)
    const pred = results[i]
    const raw = rawByItem[i]
    const predColors = (pred?.colors ?? []).map(colorFamily).filter(Boolean) as string[]
    const groupOk = pred?.subType ? (SUBTYPES_BY_CATEGORY[item.category] as readonly string[]).includes(pred.subType) : false
    return {
      ...item, labels, prediction: pred, schemaIssues: schemaIssues(raw),
      checks: {
        parsed: Boolean(pred),
        subTypeInCategory: pred ? groupOk : null,
        subType: labels.subTypes.length && pred ? labels.subTypes.includes(pred.subType ?? '') : null,
        colorTop1: labels.colors.length && pred ? labels.colors.includes(predColors[0] ?? '') : null,
        colorAny: labels.colors.length && pred ? predColors.some((c) => labels.colors.includes(c)) : null,
        material: labels.materials.length && pred ? labels.materials.includes(pred.material ?? '') : null,
        pattern: labels.patterns.length && pred ? labels.patterns.includes(pred.pattern) : null,
        layerConsistent: pred ? (['bottoms', 'shoes', 'accessories'].includes(item.category) ? pred.layer === null : item.category === 'outerwear' ? pred.layer === 'outer' : pred.layer !== null) : null,
      },
    }
  })

  const rate = (key: keyof (typeof rows)[number]['checks']) => {
    const scored = rows.filter((row) => row.checks[key] !== null)
    const ok = scored.filter((row) => row.checks[key] === true).length
    return { ok, n: scored.length, pct: scored.length ? +(100 * ok / scored.length).toFixed(1) : null }
  }
  const byCategory = Object.fromEntries(Object.keys(SUBTYPES_BY_CATEGORY).map((category) => {
    const subset = rows.filter((row) => row.category === category && row.checks.subTypeInCategory !== null)
    return [category, `${subset.filter((row) => row.checks.subTypeInCategory).length}/${subset.length}`]
  }))
  const promptTokens = calls.reduce((sum, call) => sum + call.promptTokens, 0)
  const completionTokens = calls.reduce((sum, call) => sum + call.completionTokens, 0)
  const cost = (promptTokens * PRICE_IN + completionTokens * PRICE_OUT) / 1e6
  const latencies = calls.filter((call) => call.status === 200).map((call) => call.ms).sort((a, b) => a - b)
  const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor(p * latencies.length))]
  const summary = {
    provider: PROVIDER, model: MODEL, items: manifest.length, outfits: new Set(manifest.map((m) => m.outfit_id)).size, batchSize: ANALYSIS_BATCH,
    calls: calls.length, httpOk: calls.filter((call) => call.status === 200).length,
    validJsonCalls: calls.filter((call) => call.jsonOk).length,
    itemsParsed: rate('parsed'),
    itemsSchemaClean: rows.filter((row) => !row.schemaIssues.length).length,
    accuracy: {
      subTypeInPolyvoreCategory: rate('subTypeInCategory'), subTypeVsTitle: rate('subType'), colorTop1VsTitle: rate('colorTop1'), colorAnyVsTitle: rate('colorAny'),
      materialVsText: rate('material'), patternVsText: rate('pattern'), layerConsistent: rate('layerConsistent'),
    },
    subTypeInCategoryByCategory: byCategory,
    latencyMsPerCall: { p50: pct(0.5), p90: pct(0.9), max: latencies.at(-1), mean: Math.round(latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1)) },
    wallClockMs: wallMs, concurrency: CONCURRENCY,
    tokens: { prompt: promptTokens, completion: completionTokens, reasoning: calls.reduce((sum, call) => sum + call.reasoningTokens, 0) },
    billedUsd: calls.some((call) => call.billedUsd !== undefined) ? calls.reduce((sum, call) => sum + (call.billedUsd ?? 0), 0) : undefined,
    cost: { total: +cost.toFixed(4), perItem: +(cost / manifest.length).toFixed(5), unit: `per 1M: in ${PRICE_IN}, out ${PRICE_OUT}` },
  }
  await writeFile(outFile, JSON.stringify({ summary, calls: calls.map(({ raw: _raw, ...rest }) => rest), rows }, null, 1))
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => { console.error(error); process.exit(1) })
