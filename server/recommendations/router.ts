import { Router } from 'express'
import type { GarmentRecord, GarmentResponse } from '../garments/garment.js'
import type { GarmentRepository } from '../garments/garment-repository.js'
import { toResponse } from '../garments/router.js'
import type { ImageStorage } from '../storage/image-storage.js'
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
export function createRecommendationRouter(garments: GarmentRepository, userData: UserDataRepository, images: ImageStorage): Router {
  const router = Router()

  const loadContext = async (userId: string, request: ParsedRequest) => {
    const records = request.sample ? SAMPLE_GARMENT_RECORDS : await garments.list(userId)
    const [profile, events, worn] = request.sample
      ? [null, [], []]
      : await Promise.all([
          userData.getStyleProfile(userId),
          userData.listFeedbackSince(userId, feedbackKeepSince(), MAX_FEEDBACK_EVENTS),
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

  const respond = (outfit: ScoredOutfit, byId: Map<string, GarmentRecord>): OutfitResponse => {
    const show = (item: EngineGarment) => toResponse(byId.get(item.id)!, images)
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
      const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed)
      const result = recommendOutfits(wardrobe, ctx, (rawLimit as number | undefined) ?? DEFAULT_LIMIT)
      response.setHeader('Cache-Control', 'private, no-store')
      response.json({ outfits: result.outfits.map((outfit) => respond(outfit, byId)), gaps: result.gaps, missingShoes: result.missingShoes })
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
      const { ctx, garments: wardrobe, byId } = await loadContext(request.authUser.id, parsed)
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
      response.json({ outfit: swapped ? respond(swapped, byId) : null })
    } catch (error) {
      next(error)
    }
  })

  return router
}
