import type { GarmentSubType } from '../garments/garment-attributes.js'
import { attrs, coreItems, itemViolation, LAYERABLE_ONEPIECES, outfitViolation } from './hard-rules.js'
import { colorScore, preferenceScore, proportionScore, targetWarmth, tierOf, totalScore, weatherScore } from './scoring.js'
import { VIBE_RULES, type EngineContext, type EngineGarment, type OutfitSlots, type ScoredOutfit, type ScoreParts, type SlotName } from './types.js'

export type ClosetGap = { slot: 'tops' | 'bottoms' | 'shoes'; message: string }

/** Số ứng viên giữ lại mỗi ô sau khi chấm sơ bộ: giới hạn tổ hợp cho tủ 1.000 món trên server 0.15 CPU. */
const CANDIDATE_CAPS = { tops: 20, bottoms: 20, onepiece: 15, outerwear: 8, shoes: 8, accessories: 20 } as const
/** Ghép quá thời gian này thì dừng và dùng các bộ đã có (server Render gói nhỏ). */
const TIME_BUDGET_MS = 300
const MAX_ACCESSORIES = 2
/** Bộ 55–69 chỉ hiện khi số bộ từ 70 điểm ít hơn mức này ("tủ thiếu lựa chọn"). */
const MIN_GOOD_OUTFITS = 3

const PART_PHRASES: Record<keyof ScoreParts, string> = {
  weather: 'hợp thời tiết',
  proportion: 'tỷ lệ cân đối',
  color: 'màu sắc hài hòa',
  preference: 'đúng gu của bạn',
}

const isSubType = (garment: EngineGarment, ...types: GarmentSubType[]) => {
  const subType = attrs(garment).subType
  return Boolean(subType && types.includes(subType))
}

type Evaluated = Omit<ScoredOutfit, 'tier'> & { tier: ScoredOutfit['tier'] | null }

function originalSet(slots: OutfitSlots): boolean {
  const core = coreItems(slots)
  const first = core[0]?.setId
  return core.length >= 2 && Boolean(first) && core.every((item) => item.setId === first)
}

function evaluate(slots: OutfitSlots, ctx: EngineContext): Evaluated | null {
  if (outfitViolation(slots, ctx)) return null
  const parts: ScoreParts = {
    weather: weatherScore(slots, ctx),
    proportion: proportionScore(slots, ctx),
    color: colorScore(slots),
    preference: preferenceScore(slots, ctx),
  }
  const isOriginalSet = originalSet(slots)
  const score = totalScore(parts, isOriginalSet)
  const { temperatureC } = ctx.weather
  const label = VIBE_RULES[ctx.vibe].label
  const best = (Object.keys(parts) as Array<keyof ScoreParts>).reduce((a, b) => (parts[b] > parts[a] ? b : a))
  const tags = [label, temperatureC >= 25 ? 'Mát mẻ' : temperatureC < 18 ? 'Ấm áp' : 'Dễ chịu']
  if (isOriginalSet) tags.push('Bộ gốc')
  return {
    id: coreItems(slots).map((item) => item.id).join(':'),
    slots,
    score,
    tier: tierOf(score),
    parts,
    isOriginalSet,
    tags,
    explanation: `${label}, ${PART_PHRASES[best]}, hợp ${Math.round(temperatureC)}°C.`,
  }
}

/** Điểm sơ bộ một món: gu (khi đứng một mình) và độ gần độ ấm mục tiêu với đồ thân trên. */
function prescore(item: EngineGarment, ctx: EngineContext): number {
  const slot = item.category === 'accessories' ? undefined : item.category
  const solo: OutfitSlots = { accessories: slot ? [] : [item], ...(slot ? { [slot]: item } : {}) }
  const warmthGap = item.category === 'tops' || item.category === 'onepiece' ? Math.abs(attrs(item).warmth - targetWarmth(ctx.weather.temperatureC)) * 10 : 0
  return preferenceScore(solo, ctx) - warmthGap
}

function topCandidates(garments: EngineGarment[], category: EngineGarment['category'], ctx: EngineContext): EngineGarment[] {
  return garments
    .filter((item) => item.category === category && !itemViolation(item, ctx))
    .map((item) => ({ item, score: prescore(item, ctx) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, CANDIDATE_CAPS[category])
    .map(({ item }) => item)
}

/** Phụ kiện theo thời tiết/bộ đồ: tối đa 2 món, chỉ khi bộ vẫn qua luật cấm. */
function withAccessories(slots: OutfitSlots, accessories: EngineGarment[], ctx: EngineContext): OutfitSlots {
  const { temperatureC, condition } = ctx.weather
  const wanted = (item: EngineGarment) =>
    (temperatureC <= 15 && isSubType(item, 'scarf', 'gloves'))
    || (condition === 'sunny' && temperatureC >= 25 && isSubType(item, 'sunglasses', 'hat'))
    || (condition === 'rainy' && isSubType(item, 'umbrella'))
    || (Boolean(slots.bottoms) && isSubType(slots.bottoms!, 'jeans', 'trousers') && isSubType(item, 'belt'))
  let result = slots
  for (const item of accessories) {
    if (result.accessories.length >= MAX_ACCESSORIES) break
    if (!wanted(item) || result.accessories.some((picked) => attrs(picked).subType === attrs(item).subType)) continue
    const next = { ...result, accessories: [...result.accessories, item] }
    if (!outfitViolation(next, ctx)) result = next
  }
  return result
}

function closetGaps(garments: EngineGarment[]): ClosetGap[] {
  const has = (category: EngineGarment['category']) => garments.some((item) => item.category === category)
  const gaps: ClosetGap[] = []
  if (!has('tops') && !has('onepiece')) gaps.push({ slot: 'tops', message: 'Thêm áo hoặc đồ một mảnh để có gợi ý trọn bộ.' })
  if (!has('bottoms') && !has('onepiece')) gaps.push({ slot: 'bottoms', message: 'Thêm quần hoặc váy để có gợi ý trọn bộ.' })
  if (!has('shoes')) gaps.push({ slot: 'shoes', message: 'Thêm giày để hoàn thiện bộ đồ.' })
  return gaps
}

const asResult = (outfit: Evaluated): ScoredOutfit => ({ ...outfit, tier: outfit.tier ?? 'acceptable' })

/**
 * Gợi ý các bộ theo bộ luật hai tầng. Lọc từng món theo luật cấm đơn lẻ, giữ vài chục ứng viên mỗi ô,
 * ghép thân bộ (áo + quần, đồ một mảnh, đồ một mảnh + quần cùng bộ gốc), thử áo khoác, chọn giày và
 * phụ kiện tốt nhất, rồi xếp hạng. Dừng sớm khi quá thời gian cho phép.
 */
export function recommendOutfits(
  garments: EngineGarment[],
  context: EngineContext,
  limit: number,
  options: { timeBudgetMs?: number } = {},
): { outfits: ScoredOutfit[]; gaps: ClosetGap[]; missingShoes: boolean } {
  const timeBudget = options.timeBudgetMs ?? TIME_BUDGET_MS
  const started = Date.now()
  const outOfTime = () => Date.now() - started > timeBudget
  const filterCtx: EngineContext = { ...context, wardrobeHasShoes: true }

  const tops = topCandidates(garments, 'tops', filterCtx)
  const bottoms = topCandidates(garments, 'bottoms', filterCtx)
  const onepieces = topCandidates(garments, 'onepiece', filterCtx)
  const outers = context.avoidHeavyLayers ? [] : topCandidates(garments, 'outerwear', filterCtx)
  const shoes = topCandidates(garments, 'shoes', filterCtx)
  const accessories = topCandidates(garments, 'accessories', filterCtx)
  // HC-04 chỉ bắt giày khi còn đôi dùng được; không còn thì gợi ý phần quần áo và nhắc thêm giày.
  const ctx: EngineContext = { ...context, wardrobeHasShoes: shoes.length > 0 }
  const shoelessCtx: EngineContext = { ...context, wardrobeHasShoes: false }

  // Thân bộ xếp theo điểm sơ bộ (tốt trước), để khi hết thời gian thì những bộ triển vọng nhất —
  // kể cả đồ một mảnh — đã được xét, thay vì chỉ vài chiếc áo đứng đầu danh sách.
  const score = new Map<string, number>()
  for (const item of [...tops, ...bottoms, ...onepieces]) score.set(item.id, prescore(item, ctx))
  const ranked: Array<{ base: OutfitSlots; rank: number }> = []
  const add = (base: OutfitSlots, items: EngineGarment[]) =>
    ranked.push({ base, rank: items.reduce((sum, item) => sum + (score.get(item.id) ?? 0), 0) / items.length })
  for (const top of tops) for (const bottom of bottoms) add({ tops: top, bottoms: bottom, accessories: [] }, [top, bottom])
  for (const onepiece of onepieces) {
    add({ onepiece, accessories: [] }, [onepiece])
    const layerable = isSubType(onepiece, ...LAYERABLE_ONEPIECES)
    for (const bottom of bottoms) {
      if ((onepiece.setId && bottom.setId === onepiece.setId) || (layerable && isSubType(onepiece, 'ao_dai'))) add({ onepiece, bottoms: bottom, accessories: [] }, [onepiece, bottom])
    }
    if (layerable && !isSubType(onepiece, 'ao_dai')) for (const top of tops) add({ onepiece, tops: top, accessories: [] }, [onepiece, top])
  }
  ranked.sort((a, b) => b.rank - a.rank)

  const candidates: Evaluated[] = []
  for (const { base } of ranked) {
    const body = (base.onepiece ?? base.tops)!
    const outerOptions: Array<EngineGarment | undefined> = [undefined]
    for (const outer of outers) {
      if (ctx.weather.temperatureC < 25 || (body.setId && outer.setId === body.setId) || ctx.vibe === 'smart' || ctx.vibe === 'elegant') outerOptions.push(outer)
    }
    for (const outerwear of outerOptions) {
      const draft: OutfitSlots = outerwear ? { ...base, outerwear } : base
      let best: Evaluated | null = null
      for (const shoe of shoes) {
        const evaluated = evaluate({ ...draft, shoes: shoe }, ctx)
        if (evaluated && (!best || evaluated.score > best.score)) best = evaluated
      }
      // Không đôi nào hợp bộ này (vd. trời mưa mà chỉ có giày da lộn): vẫn gợi ý phần quần áo.
      const bestCtx = best ? ctx : shoelessCtx
      if (!best) best = evaluate(draft, shoelessCtx)
      if (!best) continue
      candidates.push(evaluate(withAccessories(best.slots, accessories, bestCtx), bestCtx) ?? best)
    }
    if (outOfTime()) break
  }

  candidates.sort((a, b) => b.score - a.score)
  const ordered: Evaluated[] = []
  const usedBodies = new Set<string>()
  for (const candidate of candidates) {
    const bodyId = (candidate.slots.onepiece ?? candidate.slots.tops)!.id
    if (usedBodies.has(bodyId)) continue
    usedBodies.add(bodyId)
    ordered.push(candidate)
  }
  for (const candidate of candidates) if (!ordered.includes(candidate)) ordered.push(candidate)

  const good = ordered.filter((item) => item.score >= 70)
  const acceptable = good.length < MIN_GOOD_OUTFITS ? ordered.filter((item) => item.score >= 55 && item.score < 70) : []
  const outfits = [...good, ...acceptable].slice(0, limit).map(asResult)
  return {
    outfits,
    gaps: closetGaps(garments),
    missingShoes: shoes.length === 0 || (outfits.length > 0 && outfits.every((item) => !item.slots.shoes)),
  }
}

/** Đổi riêng một ô, giữ nguyên các món còn lại (kể cả phụ kiện); trả bộ hợp lệ điểm cao nhất hoặc null. */
export function swapOutfitSlot(garments: EngineGarment[], current: OutfitSlots, slot: SlotName, context: EngineContext): ScoredOutfit | null {
  const ctx: EngineContext = { ...context, wardrobeHasShoes: garments.some((item) => item.category === 'shoes') }
  const currentId = current[slot]?.id
  let best: Evaluated | null = null
  for (const item of garments) {
    if (item.category !== slot || item.id === currentId || itemViolation(item, ctx)) continue
    const options: OutfitSlots[] = [{ ...current, [slot]: item }]
    // Đồ một mảnh mới không cùng bộ gốc với quần đang mặc kèm: thử bỏ quần (và áo trong).
    if (slot === 'onepiece' && (current.bottoms || current.tops)) options.push({ ...current, onepiece: item, bottoms: undefined, tops: undefined })
    for (const option of options) {
      const evaluated = evaluate(option, ctx)
      if (evaluated && (!best || evaluated.score > best.score)) best = evaluated
    }
  }
  return best ? asResult(best) : null
}
