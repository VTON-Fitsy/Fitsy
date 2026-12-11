import { describe, expect, it } from 'vitest'
import { buildTryOnPrompt } from './try-on-prompt.js'

const base = { garmentCount: 1, garments: [{ name: 'Áo thun', category: 'tops' }] }

describe('buildTryOnPrompt – background', () => {
  it('mặc định dùng nền studio xám trơn', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false })
    expect(prompt).toContain('Plain light-gray studio background')
    expect(prompt).not.toContain('Keep the original background')
  })

  it('ảnh sau cũng dùng nền studio', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true })
    expect(prompt).toContain('Plain light-gray studio background')
  })
})

describe('buildTryOnPrompt – footwear', () => {
  it('asks for a matching pair of shoes on both feet', () => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name: 'Sandal quai mảnh', category: 'shoes' }] })
    expect(prompt).toContain('both feet, worn as one matching left-and-right pair')
    expect(prompt).toContain('Never show a single shoe')
  })

  it('chỉ thêm dòng ảnh shop khi có món từ bài KOC', () => {
    const plain = buildTryOnPrompt({ angle: 'front', garmentCount: 1, hasReferenceImage: false, garments: [{ name: 'Áo thun', category: 'tops' }] })
    expect(plain).not.toMatch(/shop product photo/)
    const remix = buildTryOnPrompt({
      angle: 'front',
      garmentCount: 2,
      hasReferenceImage: false,
      garments: [{ name: 'Áo thun', category: 'tops' }, { name: 'Chân váy xếp ly', category: 'unknown', shopPhoto: true }],
    })
    expect(remix.match(/Source: shop product photo/g)).toHaveLength(1)
    expect(remix).toMatch(/never copy the model's face/)
  })
})
