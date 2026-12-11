import { describe, expect, it } from 'vitest'
import { EVENT_PRESETS, inferVibeFromEventText } from './schedule-assistant'
import { VIBE_IDS } from '../../../shared/recommendation/vibes'

describe('Schedule & Event Assistant', () => {
  it('đi biển: tính chất Bình thường, trời nóng, ưu tiên đồ mát, tránh áo khoác dày', () => {
    const result = inferVibeFromEventText('đi bơi tại biển nha trang')
    expect(result.vibe).toBe('everyday')
    expect(result.suggestedTemperatureC).toBeGreaterThanOrEqual(30)
    expect(result.preferShortsOrLight).toBe(true)
    expect(result.avoidHeavyLayers).toBe(true)
  })

  it('họp công ty là Lịch sự, tiệc cưới là Sang trọng, đi gym là Năng động', () => {
    expect(inferVibeFromEventText('họp với khách ở công ty').vibe).toBe('smart')
    expect(inferVibeFromEventText('đi tiệc cưới').vibe).toBe('elegant')
    expect(inferVibeFromEventText('tập gym buổi tối').vibe).toBe('active')
  })

  it('mọi sự kiện mẫu đều dùng tính chất hợp lệ', () => {
    for (const preset of EVENT_PRESETS) expect(VIBE_IDS).toContain(preset.vibe)
  })
})
