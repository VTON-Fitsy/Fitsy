import type { Garment } from '../../../types/fitting-room'
import { inferGarmentAttributes } from './attribute-inferrer'
import type {
  InferredAttributes,
  Occasion,
  OutfitRecommendation,
  RecommendationCriteria,
  TemperatureBand,
  WeatherCondition,
} from './types'

export function getTemperatureBand(tempC: number): TemperatureBand {
  if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return 'mild'
  if (tempC < 14) return 'freezing'
  if (tempC < 20) return 'cold'
  if (tempC < 25) return 'cool'
  if (tempC < 30) return 'mild'
  return 'hot'
}

const NEUTRAL_COLORS = new Set(['white', 'black', 'gray', 'beige', 'blue', 'brown'])

/**
 * Tính điểm phối màu giữa các món đồ trong bộ outfit.
 * Kế thừa triết lý bảng màu của daily-fit: Ưu tiên tông trung tính, tương phản giá trị,
 * tối đa 1 màu nhấn (accent), và các cặp màu kinh điển.
 */
function scoreColorCombination(
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): { score: number; reason: string } {
  let score = 15 // Điểm cơ bản
  const reasons: string[] = []

  const topColor = topAttr.color
  const bottomColor = bottomAttr.color
  const outerColor = outerAttr?.color

  const isTopNeutral = NEUTRAL_COLORS.has(topColor)
  const isBottomNeutral = NEUTRAL_COLORS.has(bottomColor)

  // 1. Phối màu trung tính kinh điển
  if (isTopNeutral && isBottomNeutral) {
    score += 6
    reasons.push('tông màu trung tính tinh tế')
  }

  // 2. Tương phản sáng - tối (Sáng trên tối dưới hoặc ngược lại)
  const isLight = (c: string) => c === 'white' || c === 'beige' || c === 'yellow' || c === 'pink'
  const isDark = (c: string) => c === 'black' || c === 'blue' || c === 'gray' || c === 'brown'

  if ((isLight(topColor) && isDark(bottomColor)) || (isDark(topColor) && isLight(bottomColor))) {
    score += 5
    reasons.push('tương phản sáng - tối hài hòa')
  }

  // 3. Các cặp màu ăn ý kinh điển
  if ((topColor === 'white' && bottomColor === 'blue') || (topColor === 'blue' && bottomColor === 'white')) {
    score += 4
    reasons.push('cặp màu Trắng - Denim kinh điển')
  } else if ((topColor === 'beige' && bottomColor === 'white') || (topColor === 'white' && bottomColor === 'beige')) {
    score += 4
    reasons.push('tông Be - Trắng nhã nhặn')
  } else if (topColor === 'black' && bottomColor === 'black') {
    score += 3
    reasons.push('set đồ All-Black cá tính')
  }

  // 4. Áo khoác ngoài (nếu có)
  if (outerColor) {
    if (NEUTRAL_COLORS.has(outerColor)) {
      score += 3
    }
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'màu sắc hài hòa, dễ mặc',
  }
}

/**
 * Tính điểm phù hợp thời tiết & nhiệt độ.
 */
function scoreWeatherSuitability(
  band: TemperatureBand,
  condition: WeatherCondition,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): { score: number; reason: string; passedHardRules: boolean } {
  const hasOuter = Boolean(outerAttr)
  const totalWarmth = topAttr.warmth + bottomAttr.warmth + (outerAttr ? outerAttr.warmth : 0)

  // Hard rules (loại bỏ nếu vi phạm nghiêm trọng)
  if (band === 'hot') {
    // Trời nóng cấm áo khoác dày, cấm áo len/nỉ dày
    if (outerAttr && outerAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
    if (topAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
  }

  if (band === 'mild') {
    // Thời tiết dễ chịu: không mặc áo len cổ lọ dày hay áo phao/khoác đại hàn
    if (outerAttr && outerAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
    if (topAttr.warmth >= 4) return { score: 0, reason: '', passedHardRules: false }
  }

  // Quy tắc phối layer: Áo khoác ngoài không được mỏng hơn áo bên trong (ví dụ: cấm sơ mi mỏng đè lên áo len dày)
  if (outerAttr && topAttr.warmth > outerAttr.warmth && topAttr.warmth >= 3) {
    return { score: 0, reason: '', passedHardRules: false }
  }

  if (condition === 'rainy' && (topAttr.subType === 'tanktop' || bottomAttr.subType === 'shorts')) {
    // Trời mưa hạn chế mặc áo ba lỗ phong phanh
    return { score: 0, reason: '', passedHardRules: false }
  }

  let score = 15
  const reasons: string[] = []

  switch (band) {
    case 'hot':
      if (topAttr.warmth <= 2 && bottomAttr.warmth <= 2) {
        score += 10
        reasons.push('chất liệu mỏng nhẹ, thoáng mát cho ngày nắng nóng')
      } else {
        score += 4
      }
      break

    case 'mild':
      if (!hasOuter && topAttr.warmth <= 3) {
        score += 10
        reasons.push('độ dày vừa vặn, thoải mái cho thời tiết dịu nhẹ')
      } else {
        score += 6
      }
      break

    case 'cool':
      if (hasOuter || topAttr.warmth >= 3) {
        score += 10
        reasons.push('phối layer nhẹ nhàng giữ ấm vừa đủ khi trời se lạnh')
      } else {
        score += 5
      }
      break

    case 'cold':
    case 'freezing':
      if (hasOuter && (outerAttr?.warmth ?? 0) >= 3) {
        score += 10
        reasons.push('áo khoác ngoài giữ ấm tối ưu cho ngày thời tiết lạnh')
      } else if (totalWarmth >= 7) {
        score += 8
        reasons.push('trang phục dày dặn, giữ ấm cơ thể hiệu quả')
      } else {
        score += 2
      }
      break
  }

  if (condition === 'rainy' && outerAttr?.isRainSafe) {
    score += 5
    reasons.push('áo khoác chống gió mưa tiện lợi')
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'phù hợp với điều kiện nhiệt độ hiện tại',
    passedHardRules: true,
  }
}

/**
 * Tính điểm hoàn cảnh sử dụng (Occasion).
 */
function scoreOccasion(
  occasion: Occasion,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null,
  shoesAttr?: InferredAttributes | null
): { score: number; reason: string; passedHardRules: boolean } {
  // Hard rule: Không cọc cạch phong cách giữa áo và quần
  const topFormality = outerAttr ? Math.max(topAttr.formality, outerAttr.formality) : topAttr.formality
  const bottomFormality = bottomAttr.formality

  if (Math.abs(topFormality - bottomFormality) >= 3) {
    // Vest đi với quần nỉ thể thao -> loại
    return { score: 0, reason: '', passedHardRules: false }
  }

  let score = 14
  const reasons: string[] = []

  switch (occasion) {
    case 'work':
      // Ưu tiên đồ thanh lịch, công sở (formality >= 3)
      if (topFormality >= 3 && bottomFormality >= 3) {
        score += 11
        reasons.push('thanh lịch, chỉn chu công sở')
      } else if (topFormality >= 2 && bottomFormality >= 3) {
        score += 7
        reasons.push('gọn gàng, lịch sự cho ngày đi làm')
      }
      break

    case 'casual':
      // Thoải mái dạo phố, cà phê (formality 2)
      if (topFormality === 2 && bottomFormality === 2) {
        score += 11
        reasons.push('năng động, thoải mái dạo phố')
      } else {
        score += 8
        reasons.push('thoải mái, phù hợp dạo phố')
      }
      break

    case 'party':
      // Tiệc tùng, hẹn hò (formality 3-4)
      if (topFormality >= 3 || (outerAttr && outerAttr.formality >= 3)) {
        score += 11
        reasons.push('sang trọng, nổi bật cho buổi tiệc')
      } else {
        score += 6
        reasons.push('tinh tế, thanh lịch cho buổi hẹn')
      }
      break

    case 'sport':
      // Vận động, thể thao (formality 1)
      if (topFormality === 1 || bottomFormality === 1) {
        score += 11
        reasons.push('co giãn, năng động vận động thể thao')
      } else {
        score += 5
        reasons.push('thoải mái cho hoạt động thể thao')
      }
      break
  }

  if (shoesAttr) {
    if (occasion === 'work' && shoesAttr.formality >= 3) score += 3
    if (occasion === 'casual' && shoesAttr.formality <= 3) score += 3
    if (occasion === 'sport' && shoesAttr.formality === 1) score += 3
    if (occasion === 'party' && shoesAttr.formality >= 3) score += 3
  }

  return {
    score: Math.min(25, score),
    reason: reasons[0] ?? 'phù hợp hoàn cảnh sử dụng',
    passedHardRules: true,
  }
}

/**
 * Tính điểm phù hợp của một phụ kiện với thời tiết, hoàn cảnh và bộ đồ đang phối.
 * Chỉ phụ kiện có điểm > 0 mới được kèm vào bộ. Phụ kiện trái thời tiết (khăn len giữa trời nóng,
 * mũ/kính râm khi mưa, ô khi trời tạnh) luôn bị loại dù hợp hoàn cảnh. Phụ kiện không rõ công dụng
 * (túi, thắt lưng, trang sức, mặt nạ...) được 0 điểm nên không tự động kèm.
 */
function scoreAccessory(
  band: TemperatureBand,
  criteria: RecommendationCriteria,
  accAttr: InferredAttributes,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): number {
  const isRainy = criteria.weather.condition === 'rainy'
  const isWarm = band === 'hot' || band === 'mild'
  const occasion = criteria.occasion
  const isDressy = occasion === 'work' || occasion === 'party'

  // 1. Thời tiết (điểm âm là trái thời tiết -> loại ngay)
  let weatherFit = 0
  switch (accAttr.subType) {
    case 'umbrella':
      weatherFit = isRainy ? 3 : -1
      break
    case 'cold_accessory':
      if (criteria.eventContext?.avoidHeavyLayers) weatherFit = -2
      else weatherFit = band === 'freezing' || band === 'cold' ? 2 : band === 'cool' ? 0 : -2
      break
    case 'sun_accessory':
    case 'cap':
      weatherFit = isRainy ? -1 : isWarm ? 2 : 0
      break
  }
  if (weatherFit < 0) return weatherFit

  // 2. Hoàn cảnh & độ trang trọng của bộ đồ
  let occasionFit = 0
  switch (accAttr.subType) {
    case 'tie': {
      // Cà vạt chỉ hợp khi đi làm/dự tiệc với sơ mi hoặc blazer và quần tây/váy dài
      const hasDressTop = topAttr.subType === 'shirt' || outerAttr?.subType === 'blazer'
      occasionFit = isDressy && hasDressTop && bottomAttr.formality >= 3 ? 2 : -2
      break
    }
    case 'watch':
      occasionFit = isDressy ? 1 : 0
      break
    case 'cap':
    case 'sport_accessory':
      occasionFit = occasion === 'sport' ? 2 : isDressy ? -3 : 0
      break
    case 'sun_accessory':
      // Tiệc thường diễn ra trong nhà/buổi tối nên mũ, kính râm kém hợp hơn
      occasionFit = occasion === 'party' ? -1 : 0
      break
  }

  // Đi biển: ưu tiên mũ, kính che nắng
  if (criteria.eventContext?.preferShortsOrLight && (accAttr.subType === 'sun_accessory' || accAttr.subType === 'cap')) {
    occasionFit += 1
  }

  return weatherFit + occasionFit
}

/**
 * Chọn tối đa 1 phụ kiện hợp nhất với bộ đồ (điểm > 0). Không có món nào hợp thì không kèm.
 * Cùng điểm thì giữ món đứng trước trong tủ để kết quả ổn định với cùng đầu vào.
 */
function pickMatchingAccessories(
  accessories: Garment[],
  accessoryAttrs: Map<string, InferredAttributes>,
  band: TemperatureBand,
  criteria: RecommendationCriteria,
  topAttr: InferredAttributes,
  bottomAttr: InferredAttributes,
  outerAttr?: InferredAttributes | null
): Garment[] {
  let best: Garment | null = null
  let bestScore = 0
  for (const acc of accessories) {
    const accAttr = accessoryAttrs.get(acc.id) ?? inferGarmentAttributes(acc)
    const score = scoreAccessory(band, criteria, accAttr, topAttr, bottomAttr, outerAttr)
    if (score > bestScore) {
      bestScore = score
      best = acc
    }
  }
  return best ? [best] : []
}

/**
 * Bộ tạo văn bản giải thích tự nhiên, ngắn gọn súc tích (1 câu tinh gọn).
 */
function buildNaturalExplanation(
  criteria: RecommendationCriteria,
  _top: Garment,
  _bottom: Garment,
  _outer: Garment | null | undefined,
  colorReason: string,
  _weatherReason: string,
  occasionReason: string
): string {
  const eventName = criteria.eventContext?.eventName
  const temp = `${criteria.weather.temperatureC}°C`
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

  if (eventName) {
    return `${eventName} (${temp}): ${cap(colorReason)}, ${occasionReason}.`
  }

  if (criteria.weather.condition === 'cold' || criteria.weather.temperatureC <= 18) {
    return `Trời lạnh ${temp}: Phối layer giữ ấm tốt, ${colorReason}, ${occasionReason}.`
  }

  if (criteria.weather.condition === 'rainy') {
    return `Ngày mưa ${temp}: Gọn gàng dễ di chuyển, ${colorReason}, ${occasionReason}.`
  }

  if (criteria.weather.temperatureC >= 28) {
    return `Ngày nắng ${temp}: Thoáng mát, ${colorReason}, ${occasionReason}.`
  }

  return `Thời tiết ${temp}: ${cap(colorReason)}, ${occasionReason}.`
}

/**
 * Thuật toán sinh gợi ý Outfit dựa trên Rule-Based (Lấy cảm hứng từ daily-fit & FashApp).
 */
export function generateOutfitRecommendations(
  allGarments: Garment[],
  criteria: RecommendationCriteria,
  limit = 5
): OutfitRecommendation[] {
  if (!allGarments || allGarments.length === 0) return []

  // Lọc chỉ lấy các món hợp lệ
  const validGarments = allGarments.filter(
    (g) => g && typeof g.id === 'string' && typeof g.name === 'string' && typeof g.category === 'string'
  )

  const tops = validGarments.filter((g) => g.category === 'tops')
  const bottoms = validGarments.filter((g) => g.category === 'bottoms')
  const outers = validGarments.filter((g) => g.category === 'outerwear')
  const shoes = validGarments.filter((g) => g.category === 'shoes')
  const accessories = validGarments.filter((g) => g.category === 'accessories')

  if (tops.length === 0 || bottoms.length === 0) {
    return []
  }

  const band = getTemperatureBand(criteria.weather.temperatureC)
  const isColdOrRain = band === 'freezing' || band === 'cold' || band === 'cool' || criteria.weather.condition === 'rainy'

  // Phân tích thuộc tính từng món trước
  const topAttrs = new Map(tops.map((t) => [t.id, inferGarmentAttributes(t)]))
  const bottomAttrs = new Map(bottoms.map((b) => [b.id, inferGarmentAttributes(b)]))
  const outerAttrs = new Map(outers.map((o) => [o.id, inferGarmentAttributes(o)]))
  const shoeAttrs = new Map(shoes.map((s) => [s.id, inferGarmentAttributes(s)]))
  const accessoryAttrs = new Map(accessories.map((a) => [a.id, inferGarmentAttributes(a)]))

  const candidates: OutfitRecommendation[] = []

  // Vòng lặp tổ hợp các cặp Top x Bottom
  for (const top of tops) {
    const tAttr = topAttrs.get(top.id)!

    for (const bottom of bottoms) {
      const bAttr = bottomAttrs.get(bottom.id)!

      // Chọn áo khoác ngoài (nếu có và phù hợp với nhiệt độ & hoàn cảnh)
      const eligibleOuters: (Garment | null)[] = [null]
      const shouldAvoidOuter = criteria.eventContext?.avoidHeavyLayers || band === 'hot'
      if (!shouldAvoidOuter) {
        if (isColdOrRain && outers.length > 0) {
          eligibleOuters.push(...outers)
        } else if (outers.length > 0 && criteria.occasion === 'work') {
          // Phong cách công sở có thể phối thêm blazer / áo khoác nhẹ
          eligibleOuters.push(...outers.filter((o) => (outerAttrs.get(o.id)?.warmth ?? 0) <= 3))
        }
      }

      for (const outer of eligibleOuters) {
        const oAttr = outer ? outerAttrs.get(outer.id) : null

        // 0. Kiểm tra sự kiện đặc biệt (ví dụ: đi biển/đi bơi cấm áo len cổ lọ, áo dày)
        if (criteria.eventContext?.avoidHeavyLayers && (tAttr.warmth >= 4 || (oAttr && oAttr.warmth >= 4))) {
          continue
        }

        // 1. Kiểm tra Hard Rules thời tiết
        const weatherCheck = scoreWeatherSuitability(band, criteria.weather.condition, tAttr, bAttr, oAttr)
        if (!weatherCheck.passedHardRules) continue

        // 2. Kiểm tra Hard Rules hoàn cảnh
        const occasionCheck = scoreOccasion(criteria.occasion, tAttr, bAttr, oAttr)
        if (!occasionCheck.passedHardRules) continue

        // 3. Tính điểm phối màu
        const colorCheck = scoreColorCombination(tAttr, bAttr, oAttr)

        // 4. Chọn giày tương thích nhất (nếu có trong tủ)
        let bestShoe: Garment | null = null
        let bestShoeScore = 0
        const isBeach = Boolean(criteria.eventContext?.preferShortsOrLight)
        for (const s of shoes) {
          const sAttr = shoeAttrs.get(s.id)!
          let sScore = 5
          if (isBeach) {
            if (sAttr.subType === 'sandals') {
              sScore += 20 // Đi biển ưu tiên hàng đầu dép lê / sandals / flip-flops
            } else if (sAttr.subType === 'dress_shoes' || sAttr.subType === 'boots') {
              sScore = -100 // Cấm giày tây / boots đi biển
            } else {
              sScore = -10 // Đi biển ra bãi cát không bắt buộc/không nên mang sneaker
            }
          } else {
            if (criteria.occasion === 'work' && sAttr.formality >= 3) sScore += 5
            if (criteria.occasion === 'sport' && sAttr.formality === 1) sScore += 5
            if (criteria.occasion === 'party' && sAttr.formality >= 3) sScore += 5
            if (criteria.occasion === 'casual' && sAttr.formality <= 3) sScore += 4
            if (criteria.weather.condition === 'rainy' && sAttr.subType === 'sandals') sScore -= 10
          }
          if (sScore > bestShoeScore) {
            bestShoeScore = sScore
            bestShoe = s
          }
        }

        // Điểm occasion hoàn chỉnh kèm giày nếu có
        const finalOccasionCheck = scoreOccasion(
          criteria.occasion,
          tAttr,
          bAttr,
          oAttr,
          bestShoe ? shoeAttrs.get(bestShoe.id) : null
        )

        // 5. Thưởng điểm xoay tua (Rotation memory từ daily-fit)
        let varietyScore = 10
        if (criteria.recentWornIds?.includes(top.id)) varietyScore -= 5
        if (criteria.recentWornIds?.includes(bottom.id)) varietyScore -= 5

        // 6. Điểm Layering (nếu thời tiết cần layer và có khoác đẹp)
        let layeringScore = 10
        if (isColdOrRain && outer) layeringScore = 15
        else if (!isColdOrRain && !outer) layeringScore = 15

        // 7. Điểm sở thích cá nhân (Style Preference Affinity từ khảo sát Onboarding)
        let preferenceBonus = 0
        let matchesUserPreference = false
        if (criteria.preferences) {
          const userStyles = criteria.preferences.styles ?? []
          const userPalettes = criteria.preferences.palette ?? []

          if (userStyles.includes('minimal') && colorCheck.reason.includes('trung tính')) {
            preferenceBonus += 4
            matchesUserPreference = true
          }
          if (userStyles.includes('smart_casual') && (tAttr.formality >= 3 || bAttr.formality >= 3)) {
            preferenceBonus += 4
            matchesUserPreference = true
          }
          if (userStyles.includes('streetwear') && (bAttr.subType === 'jeans' || bAttr.subType === 'joggers')) {
            preferenceBonus += 4
            matchesUserPreference = true
          }
          if (userPalettes.includes('neutral') && colorCheck.reason.includes('trung tính')) {
            preferenceBonus += 3
            matchesUserPreference = true
          }
        }

        // 8. Điểm sự kiện đặc biệt (Event preference)
        let eventBonus = 0
        if (criteria.eventContext?.preferShortsOrLight) {
          if (bAttr.subType === 'shorts' || bAttr.subType === 'skirt') eventBonus += 15
          if (tAttr.warmth <= 2) eventBonus += 5
        }

        // Tổng điểm (tối đa 100)
        const totalScore = Math.min(
          100,
          Math.max(
            40,
            weatherCheck.score +
              colorCheck.score +
              finalOccasionCheck.score +
              layeringScore +
              varietyScore +
              preferenceBonus +
              eventBonus
          )
        )

        // Tạo thẻ tags
        const tags: string[] = []
        if (criteria.eventContext?.eventName) {
          tags.push(criteria.eventContext.eventName)
        }
        tags.push(band === 'hot' ? 'Mát mẻ ☀️' : band === 'cold' || band === 'freezing' ? 'Ấm áp ❄️' : 'Dễ chịu 🌤️')
        tags.push(
          criteria.occasion === 'work'
            ? 'Đi làm 💼'
            : criteria.occasion === 'party'
            ? 'Dự tiệc ✨'
            : criteria.occasion === 'sport'
            ? 'Thể thao 🏃'
            : 'Dạo phố ☕'
        )
        if (matchesUserPreference) tags.push('Đúng gu bạn ❤️')
        if (colorCheck.reason.includes('tương phản')) tags.push('Tương phản sáng - tối')
        if (colorCheck.reason.includes('trung tính')) tags.push('Tông trung tính')

        const explanation = buildNaturalExplanation(
          criteria,
          top,
          bottom,
          outer,
          colorCheck.reason,
          weatherCheck.reason,
          finalOccasionCheck.reason
        )

        const title = outer
          ? `${outer.name} + ${top.name} & ${bottom.name}`
          : `${top.name} phối ${bottom.name}`

        // Thêm tối đa 1 phụ kiện thật sự hợp thời tiết & hoàn cảnh (không có món hợp thì không kèm)
        const matchedAccessories = pickMatchingAccessories(
          accessories,
          accessoryAttrs,
          band,
          criteria,
          tAttr,
          bAttr,
          oAttr
        )

        candidates.push({
          id: `rec-${top.id}-${bottom.id}-${outer?.id ?? 'none'}`,
          slots: {
            tops: top,
            bottoms: bottom,
            outerwear: outer,
            shoes: bestShoe,
            accessories: matchedAccessories,
          },
          score: totalScore,
          title,
          explanation,
          tags,
          temperatureBand: band,
          occasion: criteria.occasion,
          breakdown: {
            weatherScore: weatherCheck.score,
            colorScore: colorCheck.score,
            occasionScore: finalOccasionCheck.score,
            layeringScore,
            varietyScore,
          },
        })
      }
    }
  }

  // Sắp xếp theo điểm số từ cao xuống thấp
  candidates.sort((a, b) => b.score - a.score)

  // Đảm bảo tính đa dạng (không trùng lặp toàn bộ cùng 1 chiếc áo ở 3 vị trí đầu tiên)
  const distinctOutfits: OutfitRecommendation[] = []
  const usedTopIds = new Set<string>()

  for (const cand of candidates) {
    if (distinctOutfits.length >= limit) break
    const topId = cand.slots.tops.id

    // Nếu đã có áo này rồi, chỉ cho phép nếu danh sách còn ít
    if (!usedTopIds.has(topId) || distinctOutfits.length < 2) {
      distinctOutfits.push(cand)
      usedTopIds.add(topId)
    }
  }

  // Nếu vẫn chưa đủ limit thì bổ sung tiếp
  for (const cand of candidates) {
    if (distinctOutfits.length >= limit) break
    if (!distinctOutfits.some((d) => d.id === cand.id)) {
      distinctOutfits.push(cand)
    }
  }

  return distinctOutfits
}

/**
 * Đổi một món đồ tại chỗ (In-Place Garment Swap từ daily-fit).
 * Giữ nguyên các món còn lại, tìm món thay thế tốt nhất trong tủ đồ cho vị trí chỉ định.
 */
export function swapGarmentInOutfit(
  currentOutfit: OutfitRecommendation,
  slotCategory: 'tops' | 'bottoms' | 'outerwear' | 'shoes',
  allGarments: Garment[],
  criteria: RecommendationCriteria
): OutfitRecommendation | null {
  if (!allGarments || allGarments.length === 0 || !currentOutfit?.slots?.tops || !currentOutfit?.slots?.bottoms) {
    return null
  }

  const currentSlotItem = currentOutfit.slots[slotCategory]
  const currentId = currentSlotItem?.id

  // Lấy các ứng viên khác cùng danh mục
  const candidates = allGarments.filter((g) => g && g.category === slotCategory && g.id !== currentId)
  if (candidates.length === 0) return null

  const band = getTemperatureBand(criteria.weather.temperatureC)
  const isColdOrRain = band === 'freezing' || band === 'cold' || band === 'cool' || criteria.weather.condition === 'rainy'

  let bestOutfit: OutfitRecommendation | null = null
  let bestScore = -1

  for (const cand of candidates) {
    // Đổi món không đụng tới phụ kiện: giữ nguyên phụ kiện người dùng đang xem
    const proposedSlots = {
      ...currentOutfit.slots,
      accessories: currentOutfit.slots.accessories ?? [],
      [slotCategory]: cand,
    }

    const top = proposedSlots.tops
    const bottom = proposedSlots.bottoms
    const outer = proposedSlots.outerwear
    const shoe = proposedSlots.shoes

    if (!top || !bottom) continue

    const tAttr = inferGarmentAttributes(top)
    const bAttr = inferGarmentAttributes(bottom)
    const oAttr = outer ? inferGarmentAttributes(outer) : null
    const sAttr = shoe ? inferGarmentAttributes(shoe) : null

    // Hard rules check
    if (criteria.eventContext?.avoidHeavyLayers && (tAttr.warmth >= 4 || (oAttr && oAttr.warmth >= 4))) {
      continue
    }

    // Đi biển cấm đổi sang giày tây, bốt hoặc sneaker đóng kín
    if (criteria.eventContext?.preferShortsOrLight && sAttr && sAttr.subType !== 'sandals') {
      continue
    }

    const weatherCheck = scoreWeatherSuitability(band, criteria.weather.condition, tAttr, bAttr, oAttr)
    if (!weatherCheck.passedHardRules) continue

    const occasionCheck = scoreOccasion(criteria.occasion, tAttr, bAttr, oAttr, sAttr)
    if (!occasionCheck.passedHardRules) continue

    const colorCheck = scoreColorCombination(tAttr, bAttr, oAttr)

    let layeringScore = 10
    if (isColdOrRain && outer) layeringScore = 15
    else if (!isColdOrRain && !outer) layeringScore = 15

    let preferenceBonus = 0
    let matchesUserPreference = false
    if (criteria.preferences) {
      const userStyles = criteria.preferences.styles ?? []
      const userPalettes = criteria.preferences.palette ?? []

      if (userStyles.includes('minimal') && colorCheck.reason.includes('trung tính')) {
        preferenceBonus += 4
        matchesUserPreference = true
      }
      if (userStyles.includes('smart_casual') && (tAttr.formality >= 3 || bAttr.formality >= 3)) {
        preferenceBonus += 4
        matchesUserPreference = true
      }
      if (userStyles.includes('streetwear') && (bAttr.subType === 'jeans' || bAttr.subType === 'joggers')) {
        preferenceBonus += 4
        matchesUserPreference = true
      }
      if (userPalettes.includes('neutral') && colorCheck.reason.includes('trung tính')) {
        preferenceBonus += 3
        matchesUserPreference = true
      }
    }

    // Điểm sự kiện đặc biệt
    let eventBonus = 0
    if (criteria.eventContext?.preferShortsOrLight) {
      if (bAttr.subType === 'shorts' || bAttr.subType === 'skirt') eventBonus += 15
      if (tAttr.warmth <= 2) eventBonus += 5
    }

    // Điểm xoay tua
    let varietyScore = 10
    if (criteria.recentWornIds?.includes(top.id)) varietyScore -= 5
    if (criteria.recentWornIds?.includes(bottom.id)) varietyScore -= 5

    // Phạt dép khi trời mưa
    let rainShoePenalty = 0
    if (criteria.weather.condition === 'rainy' && sAttr?.subType === 'sandals') {
      rainShoePenalty = 5
    }

    const totalScore = Math.min(
      100,
      Math.max(
        40,
        weatherCheck.score +
          colorCheck.score +
          occasionCheck.score +
          layeringScore +
          varietyScore +
          preferenceBonus +
          eventBonus -
          rainShoePenalty
      )
    )

    if (totalScore > bestScore) {
      bestScore = totalScore

      const tags: string[] = []
      tags.push(band === 'hot' ? 'Mát mẻ ☀️' : band === 'cold' || band === 'freezing' ? 'Ấm áp ❄️' : 'Dễ chịu 🌤️')
      tags.push(
        criteria.occasion === 'work'
          ? 'Đi làm 💼'
          : criteria.occasion === 'party'
          ? 'Dự tiệc ✨'
          : criteria.occasion === 'sport'
          ? 'Thể thao 🏃'
          : 'Dạo phố ☕'
      )
      if (matchesUserPreference) tags.push('Đúng gu bạn ❤️')
      if (colorCheck.reason.includes('tương phản')) tags.push('Tương phản sáng - tối')
      if (colorCheck.reason.includes('trung tính')) tags.push('Tông trung tính')

      const explanation = buildNaturalExplanation(
        criteria,
        top,
        bottom,
        outer,
        colorCheck.reason,
        weatherCheck.reason,
        occasionCheck.reason
      )

      const title = outer
        ? `${outer.name} + ${top.name} & ${bottom.name}`
        : `${top.name} phối ${bottom.name}`

      bestOutfit = {
        id: `rec-${top.id}-${bottom.id}-${outer?.id ?? 'none'}-${Date.now()}`,
        slots: proposedSlots,
        score: totalScore,
        title,
        explanation,
        tags,
        temperatureBand: band,
        occasion: criteria.occasion,
        breakdown: {
          weatherScore: weatherCheck.score,
          colorScore: colorCheck.score,
          occasionScore: occasionCheck.score,
          layeringScore,
          varietyScore,
        },
      }
    }
  }

  return bestOutfit
}
