import { describe, expect, it } from 'vitest'
import { isSampleImageKey, SAMPLE_GARMENT_RECORDS } from './sample-wardrobe.js'

describe('isSampleImageKey', () => {
  it('cho phép mọi ảnh của tủ đồ mẫu, không cho ảnh khác', () => {
    for (const record of SAMPLE_GARMENT_RECORDS) {
      expect(isSampleImageKey(record.frontOriginalKey)).toBe(true)
      expect(isSampleImageKey(record.frontProcessedKey)).toBe(true)
    }
    expect(isSampleImageKey('someone-else.png')).toBe(false)
  })
})
