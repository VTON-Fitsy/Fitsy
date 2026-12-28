import { describe, expect, it } from 'vitest'
import { applyOutfitCustomization } from './outfit-customizations'

const outfit = {
  id: '1', garmentIds: [], createdAt: '2026-01-01', frontImageUrl: '/uploads/front.webp', backImageUrl: '/uploads/back.webp',
}

describe('Ảnh bộ đồ đã lưu', () => {
  it('dùng URL mới khi bản cũ chỉ giữ mặt sau và không lặp ảnh khi mở lại', () => {
    const legacy = { frontImageUrl: 'https://expired.example/old', backImageUrl: null }
    const resolved = applyOutfitCustomization(outfit, legacy)
    expect(resolved).toMatchObject({ frontImageUrl: outfit.backImageUrl, backImageUrl: null })
    expect(applyOutfitCustomization(resolved, legacy)).toEqual(resolved)
    expect(applyOutfitCustomization(outfit, { showBackAsFront: true })).toEqual(resolved)
  })

  it('không lấy lại URL cũ thay cho ảnh mới khi người dùng bỏ góc sau', () => {
    expect(applyOutfitCustomization(outfit, { backImageUrl: null })).toEqual({ ...outfit, backImageUrl: null })
    expect(applyOutfitCustomization(outfit, { backImageUrl: 'https://expired.example/old' })).toEqual(outfit)
  })

  it('hiển thị ảnh còn lại khi bộ đồ cũ chỉ có góc sau', () => {
    const resolved = applyOutfitCustomization({ ...outfit, frontImageUrl: '' })
    expect(resolved.frontImageUrl).toBe(outfit.backImageUrl)
    expect(resolved.backImageUrl).toBeNull()
  })
})
