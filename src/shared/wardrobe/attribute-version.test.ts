import { describe, expect, it } from 'vitest'
import { needsAttributeAnalysis } from './attribute-version'

describe('needsAttributeAnalysis', () => {
  it('món chưa có thuộc tính hoặc thuộc tính bản cũ cần phân tích lại', () => {
    expect(needsAttributeAnalysis(null)).toBe(true)
    expect(needsAttributeAnalysis(undefined)).toBe(true)
    expect(needsAttributeAnalysis({})).toBe(true)
    expect(needsAttributeAnalysis({ version: 1 })).toBe(true)
  })

  it('thuộc tính phiên bản 2 không cần', () => {
    expect(needsAttributeAnalysis({ version: 2 })).toBe(false)
  })
})
