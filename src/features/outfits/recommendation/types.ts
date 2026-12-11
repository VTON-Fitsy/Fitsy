export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'windy' | 'cold'

export type TemperatureBand =
  | 'freezing' // < 14°C
  | 'cold'     // 14°C - 19°C
  | 'cool'     // 20°C - 24°C
  | 'mild'     // 25°C - 29°C
  | 'hot'      // >= 30°C

export type GarmentColorGroup =
  | 'white'
  | 'black'
  | 'gray'
  | 'beige'
  | 'brown'
  | 'blue'
  | 'green'
  | 'red'
  | 'yellow'
  | 'pink'
  | 'other'

export type FormalityLevel = 1 | 2 | 3 | 4 // 1: Sporty, 2: Casual, 3: Smart-Casual, 4: Formal

export type InferredAttributes = {
  color: GarmentColorGroup
  warmth: 1 | 2 | 3 | 4 | 5 // 1: Rất mỏng/mát, 5: Rất dày/ấm
  formality: FormalityLevel
  isRainSafe: boolean
  isLayerable: boolean
  subType?: string
}

export type RecommendationWeatherInput = {
  temperatureC: number
  condition: WeatherCondition
  city?: string
}



/**
 * Gu học từ hành vi (máy chủ tính từ các lần áp dụng, lưu bộ, mặc, đổi món, bỏ qua).
 * items: điểm từng món; pairs: điểm cặp món, khoá "idA|idB" (sắp xếp tăng dần).
 */
export type OutfitAffinity = {
  items: Record<string, number>
  pairs: Record<string, number>
}



