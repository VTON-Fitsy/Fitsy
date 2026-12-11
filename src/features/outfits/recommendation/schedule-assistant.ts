import type { Vibe } from '../../../shared/recommendation/vibes'
import type { WeatherCondition } from './types'
import { t as tx } from '../../../i18n'

export type ScheduledEventPreset = {
  id: string
  name: string
  icon: string
  vibe: Vibe
  hint: string
  suggestedTemperatureC?: number
  suggestedCondition?: WeatherCondition
  preferShortsOrLight?: boolean
  avoidHeavyLayers?: boolean
}

export type EventInferenceResult = {
  eventName: string
  vibe: Vibe
  hint: string
  suggestedTemperatureC?: number
  suggestedCondition?: WeatherCondition
  preferShortsOrLight?: boolean
  avoidHeavyLayers?: boolean
}

export const EVENT_PRESETS: ScheduledEventPreset[] = [
  {
    id: 'beach_trip',
    name: tx('Đi biển'),
    icon: '🏖️',
    vibe: 'everyday',
    hint: tx('Trang phục thoáng mát, quần short hoặc chân váy'),
    suggestedTemperatureC: 33,
    suggestedCondition: 'sunny',
    preferShortsOrLight: true,
    avoidHeavyLayers: true,
  },
  {
    id: 'work_meeting',
    name: tx('Đi làm'),
    icon: '💼',
    vibe: 'smart',
    hint: tx('Trang phục lịch sự, chỉn chu (sơ mi, quần âu, blazer)'),
    suggestedTemperatureC: 24,
    suggestedCondition: 'cloudy',
    avoidHeavyLayers: false,
  },
  {
    id: 'casual_walk',
    name: tx('Dạo phố'),
    icon: '☕',
    vibe: 'everyday',
    hint: tx('Trang phục thoải mái, trẻ trung, năng động'),
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'romantic_date',
    name: tx('Hẹn hò'),
    icon: '🌹',
    vibe: 'elegant',
    hint: tx('Phong cách thanh lịch, có điểm nhấn tinh tế'),
    suggestedTemperatureC: 24,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'evening_party',
    name: tx('Dự tiệc'),
    icon: '✨',
    vibe: 'elegant',
    hint: tx('Trang phục nổi bật, sang trọng, thanh lịch'),
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'gym_sport',
    name: tx('Thể thao'),
    icon: '🏃',
    vibe: 'active',
    hint: tx('Đồ co giãn, thấm hút mồ hôi, năng động'),
    suggestedTemperatureC: 26,
    suggestedCondition: 'sunny',
    preferShortsOrLight: true,
    avoidHeavyLayers: true,
  },
]

/**
 * Suy luận tính chất bộ đồ và thời tiết từ nội dung sự kiện do người dùng nhập tự do.
 */
export function inferVibeFromEventText(text: string): EventInferenceResult {
  const safeText = (text || '').trim()
  const t = safeText.toLowerCase()

  // 1. Đi biển, đi bơi, resort nhiệt đới
  if (
    t.includes(tx('bơi')) ||
    t.includes(tx('biển')) ||
    t.includes('beach') ||
    t.includes('swim') ||
    t.includes('nha trang') ||
    t.includes(tx('vũng tàu')) ||
    t.includes(tx('phú quốc')) ||
    t.includes(tx('đà nẵng')) ||
    t.includes(tx('quy nhơn')) ||
    t.includes(tx('hè'))
  ) {
    return {
      eventName: safeText,
      vibe: 'everyday',
      hint: tx('Đi biển / bơi: Trang phục thoáng mát, quần short/chân váy ngắn, không dùng đồ len hay áo khoác dày.'),
      suggestedTemperatureC: 33,
      suggestedCondition: 'sunny',
      preferShortsOrLight: true,
      avoidHeavyLayers: true,
    }
  }

  // 2. Đi Đà Lạt, Sa Pa, vùng lạnh, mùa đông
  if (
    t.includes(tx('đà lạt')) ||
    t.includes('sapa') ||
    t.includes(tx('mùa đông')) ||
    t.includes(tx('lạnh')) ||
    t.includes(tx('núi')) ||
    t.includes(tx('tuyết'))
  ) {
    return {
      eventName: safeText,
      vibe: 'everyday',
      hint: tx('Vùng lạnh: Ưu tiên áo ấm, áo khoác layer và quần dài giữ ấm.'),
      suggestedTemperatureC: 16,
      suggestedCondition: 'cold',
      avoidHeavyLayers: false,
    }
  }

  // 3. Công việc, họp, phỏng vấn
  if (
    t.includes(tx('họp')) ||
    t.includes(tx('công ty')) ||
    t.includes(tx('phỏng vấn')) ||
    t.includes(tx('gặp khách')) ||
    t.includes(tx('thuyết trình')) ||
    t.includes(tx('đi làm')) ||
    t.includes(tx('văn phòng')) ||
    t.includes(tx('hội thảo'))
  ) {
    return {
      eventName: safeText,
      vibe: 'smart',
      hint: tx('Công việc / Phỏng vấn: Phong cách công sở chỉn chu, lịch sự (sơ mi, quần âu, blazer).'),
      suggestedTemperatureC: 24,
      suggestedCondition: 'cloudy',
    }
  }

  // 4. Tiệc tùng, hẹn hò, sinh nhật, bar
  if (
    t.includes(tx('tiệc')) ||
    t.includes(tx('hẹn hò')) ||
    t.includes(tx('sinh nhật')) ||
    t.includes('bar') ||
    t.includes(tx('ăn tối')) ||
    t.includes(tx('cưới')) ||
    t.includes('gala')
  ) {
    return {
      eventName: safeText,
      vibe: 'elegant',
      hint: tx('Tiệc tùng / Hẹn hò: Trang phục sang trọng, nổi bật và tinh tế.'),
      suggestedTemperatureC: 25,
      suggestedCondition: 'cloudy',
    }
  }

  // 5. Thể thao, gym, chạy bộ
  if (
    t.includes(tx('chạy')) ||
    t.includes('gym') ||
    t.includes(tx('thể thao')) ||
    t.includes(tx('bóng')) ||
    t.includes(tx('cầu lông')) ||
    t.includes('yoga') ||
    t.includes(tx('vận động'))
  ) {
    return {
      eventName: safeText,
      vibe: 'active',
      hint: tx('Thể thao: Đồ co giãn, thấm hút tốt và giày thể thao chuyên dụng.'),
      suggestedTemperatureC: 26,
      suggestedCondition: 'sunny',
      preferShortsOrLight: true,
      avoidHeavyLayers: true,
    }
  }

  // Mặc định
  return {
    eventName: safeText,
    vibe: 'everyday',
    hint: tx('Dạo phố, sinh hoạt thường ngày thoải mái.'),
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  }
}
