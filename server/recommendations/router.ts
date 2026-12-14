import { Router } from 'express'
import type { GarmentNameLanguage, GarmentRecord, GarmentResponse } from '../garments/garment.js'
import type { GarmentRepository } from '../garments/garment-repository.js'
import { nameLanguage, toResponse } from '../garments/router.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { GarmentAttributeAnalyzer } from '../garments/attribute-analyzer.js'
import type { PlanService } from '../plans/plan-service.js'
import type { PublicUser } from '../auth/auth-store.js'
import { computeAffinity, feedbackKeepSince, MAX_FEEDBACK_EVENTS } from '../user-data/outfit-feedback.js'
import { utcDate } from '../user-data/saved-look.js'
import type { UserDataRepository } from '../user-data/user-data-repository.js'
import { recommendOutfits, swapOutfitSlot } from './engine.js'
import { SAMPLE_GARMENT_RECORDS } from './sample-wardrobe.js'
import {
  DEFAULT_STYLE_PROFILE,
  isVibe,
  WEATHER_CONDITIONS,
  type EngineContext,
  type EngineGarment,
  type OutfitSlots,
  type ScoredOutfit,
  type SlotName,
  type WeatherInput,
} from './types.js'

const SLOTS: readonly SlotName[] = ['tops', 'bottoms', 'onepiece', 'outerwear', 'shoes']
const DEFAULT_LIMIT = 5
const MAX_LIMIT = 6
/** Món mặc trong ngần này ngày gần nhất bị trừ điểm để gợi ý không lặp lại. */
const RECENT_WORN_DAYS = 3
const MAX_SWAP_IDS = 12

type OutfitResponse = Omit<ScoredOutfit, 'slots'> & {
  slots: Partial<Record<SlotName, GarmentResponse>> & { accessories: GarmentResponse[] }
}

type ParsedRequest = { vibe: EngineContext['vibe']; weather: WeatherInput; sample: boolean; avoidHeavyLayers: boolean; preferLight: boolean }

const finiteIn = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

function parseRequest(body: unknown): ParsedRequest | string {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  if (!isVibe(value.vibe)) return 'Tính chất không hợp lệ.'
  const weather = value.weather && typeof value.weather === 'object' ? value.weather as Record<string, unknown> : {}
  if (!finiteIn(weather.temperatureC, -40, 60)) return 'Nhiệt độ không hợp lệ.'
  if (typeof weather.condition !== 'string' || !(WEATHER_CONDITIONS as readonly string[]).includes(weather.condition)) return 'Tình trạng thời tiết không hợp lệ.'
  return {
    vibe: value.vibe,
    weather: {
      temperatureC: weather.temperatureC as number,
      condition: weather.condition as WeatherInput['condition'],
      ...(finiteIn(weather.humidity, 0, 100) ? { humidity: weather.humidity as number } : {}),
      ...(finiteIn(weather.windKph, 0, 300) ? { windKph: weather.windKph as number } : {}),
    },
    sample: value.sample === true,
    avoidHeavyLayers: value.avoidHeavyLayers === true,
    preferLight: value.preferLight === true,
  }
}

const toEngineGarment = (record: GarmentRecord): EngineGarment => ({
  id: record.id,
  name: record.name,
  category: record.category,
  attributes: record.attributes ?? null,
  setId: record.attributes?.setId ?? null,
})

/**
 * Gợi ý phối đồ theo bộ luật trên máy chủ. Client chỉ gửi tính chất và thời tiết (không gửi vị trí);
 * máy chủ tự đọc tủ đồ, hồ sơ gu, điểm gu học từ hành vi và các món vừa mặc.
 */
/** Chờ lượt chấm thuộc tính đầu tiên tối đa chừng này; quá thì gợi ý luôn, phần còn lại chạy nền. */
const ANALYSIS_WAIT_MS = 8_000

export type RecommendationRouterOptions = {
  /** Chấm thuộc tính AI cho đồ còn thiếu, chỉ khi người dùng xin gợi ý (không chạy khi mở tủ đồ). */
  analyzer?: GarmentAttributeAnalyzer
  /** Giới hạn số món được chấm theo gói (N món mới nhất = số món tủ đồ của gói). */
  plans?: PlanService
}

export function createRecommendationRouter(
  garments: GarmentRepository,
  userData: UserDataRepository,
  images: ImageStorage,
  options: RecommendationRouterOptions = {},
): Router {
  const router = Router()

  const analyzeIfNeeded = async (user: PublicUser) => {
    if (!options.analyzer) return
    try {
      const withinRecent = options.plans ? (await options.plans.status(user)).entitlements.wardrobeItems : undefined
      let timer: NodeJS.Timeout | undefined
      const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, ANALYSIS_WAIT_MS) })
      await Promise.race([options.analyzer.schedule(user.id, withinRecent), timeout])
      clearTimeout(timer)
    } catch {
      // Không chấm được: gợi ý vẫn chạy bằng thuộc tính mặc định theo loại.
    }
  }

  const loadContext = async (userId: string, request: ParsedRequest, analysisAllowed: boolean) => {
    const records = request.sample ? SAMPLE_GARMENT_RECORDS : await garments.list(userId)
    const [profile, events, worn] = request.sample
      ? [null, [], []]
      : await Promise.all([
          userData.getStyleProfile(userId),
          // Chưa cho phép phân tích tủ đồ thì không dùng gu học từ hành vi.
          analysisAllowed ? userData.listFeedbackSince(userId, feedbackKeepSince(), MAX_FEEDBACK_EVENTS) : [],
          userData.listWornLog(userId, utcDate(-RECENT_WORN_DAYS)),
        ])
    const ctx: EngineContext = {
      vibe: request.vibe,
      weather: request.weather,
      profile: profile ?? DEFAULT_STYLE_PROFILE,
      affinity: events.length ? computeAffinity(events) : null,
      recentWornIds: [...new Set(worn.flatMap((day) => day.garmentIds))],
      wardrobeHasShoes: records.some((record) => record.category === 'shoes'),
      avoidHeavyLayers: request.avoidHeavyLayers,
      preferLight: request.preferLight,
    }
    const byId = new Map(records.map((record) => [record.id, record]))
    return { ctx, garments: records.map(toEngineGarment), byId }
  }

  const respond = (outfit: ScoredOutfit, byId: Map<string, GarmentRecord>, language?: GarmentNameLanguage): OutfitResponse => {
    const show = (item: EngineGarment) => toResponse(byId.get(item.id)!, images, language)
    const slots: OutfitResponse['slots'] = { accessories: outfit.slots.accessories.map(show) }
    for (const slot of SLOTS) {
      const item = outfit.slots[slot]
      if (item) slots[slot] = show(item)
    }
    return { ...outfit, slots }
  }

  router.post('/', async (request, response, next) => {
    try {
      const parsed = parseRequest(request.body)
      if (typeof parsed === 'string') {
        response.status(400).json({ message: parsed })
        return
      }
      const rawLimit = (request.body as { limit?: unknown }).limit
      if (rawLimit !== undefined && (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_LIMIT)) {
        response.status(400).json({ message: `Số bộ gợi ý phải từ 1 đến ${MAX_LIMIT}.` })
        return
      }
      // null = chưa hỏi: gợi ý vẫn chạy (không AI, không học gu), client hỏi người dùng.
      const analysisConsent = parsed.sample ? null : await userData.getWardrobeAnalysisConsent(request.authUser.id)
      if (analysisConsent === true) await analyzeIfNeeded(request.authUser)
      const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed, analysisConsent === true)
      const result = recommendOutfits(wardrobe, ctx, (rawLimit as number | undefined) ?? DEFAULT_LIMIT)
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({
        outfits: result.outfits.map((outfit) => respond(outfit, byId, nameLanguage(request))),
        gaps: result.gaps,
        missingShoes: result.missingShoes,
        ...(parsed.sample ? {} : { analysisConsent }),
      })
    } catch (error) {
      next(error)
    }
  })

  router.post('/swap', async (request, response, next) => {
    try {
      const parsed = parseRequest(request.body)
      if (typeof parsed === 'string') {
        response.status(400).json({ message: parsed })
        return
      }
      const body = request.body as { slot?: unknown; garmentIds?: unknown }
      if (typeof body.slot !== 'string' || !(SLOTS as readonly string[]).includes(body.slot)) {
        response.status(400).json({ message: 'Ô cần đổi không hợp lệ.' })
        return
      }
      const ids = Array.isArray(body.garmentIds) ? body.garmentIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_SWAP_IDS) : []
      const analysisAllowed = !parsed.sample && await userData.getWardrobeAnalysisConsent(request.authUser.id) === true
      const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed, analysisAllowed)
      // Chỉ dựng bộ hiện tại từ món của chính người dùng; id lạ bị bỏ qua.
      const current: OutfitSlots = { accessories: [] }
      for (const id of ids) {
        const record = byId.get(id)
        if (!record) continue
        const item = toEngineGarment(record)
        if (item.category === 'accessories') current.accessories.push(item)
        else current[item.category] = item
      }
      const swapped = swapOutfitSlot(wardrobe, current, body.slot as SlotName, ctx)
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ outfit: swapped ? respond(swapped, byId, nameLanguage(request)) : null })
    } catch (error) {
      next(error)
    }
  })

  return router
}
