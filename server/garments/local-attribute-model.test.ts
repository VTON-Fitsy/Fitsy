// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { defaultAttributesFor } from './garment-attributes.js'
import { LocalAttributeModel, mergeLocalPrediction, needsLocalAttributes, pickLabels } from './local-attribute-model.js'

describe('local attribute model (không cần tải model)', () => {
  it('chỉ chọn nhãn vượt ngưỡng tin cậy', () => {
    const labels = new Map<string, number[]>([
      ['a photo of a pair of jeans', [1, 0]],
      ['a photo of a skirt', [0, 1]],
    ])
    const confident = pickLabels([1, 0], 'bottoms', labels)
    expect(confident.prediction.subType).toBe('jeans')
    // Ảnh không giống nhãn nào: xác suất chia đều, dưới ngưỡng, để trống.
    const unsure = pickLabels([0, 1], 'bottoms', new Map([['a photo of a pair of jeans', [1, 0]]]))
    expect(unsure.prediction.subType).toBeUndefined()
  })

  it('chỉ điền trường đang trống, giữ nguồn và trường người dùng đã chỉnh', () => {
    const user = { ...defaultAttributesFor('tops'), source: 'user' as const, fit: 'loose' as const }
    const merged = mergeLocalPrediction(user, 'tops', { subType: 't_shirt', fit: 'tight', material: 'cotton' })
    expect(merged).toMatchObject({ source: 'user', subType: 't_shirt', fit: 'loose', material: 'cotton' })
    expect(mergeLocalPrediction({ ...user, subType: 'shirt', material: 'linen' }, 'tops', { fit: 'tight' })).toBeNull()
    expect(mergeLocalPrediction(null, 'shoes', { subType: 'boots' })).toMatchObject({ source: 'inferred', subType: 'boots' })
  })

  it('không đụng món AI đã chấm', () => {
    expect(needsLocalAttributes({ category: 'tops', attributes: { ...defaultAttributesFor('tops'), source: 'vision' } })).toBe(false)
    expect(needsLocalAttributes({ category: 'tops', attributes: null })).toBe(true)
  })

  it('tắt mặc định: không xếp hàng việc nào', () => {
    const model = new LocalAttributeModel(null as never, null as never, () => true, { enabled: false })
    expect(() => model.enqueue('u1', [{ id: 'a', category: 'tops', attributes: null }])).not.toThrow()
  })
})
