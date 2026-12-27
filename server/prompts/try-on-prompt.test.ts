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
    expect(prompt).toContain('even if the reference shows only one shoe')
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

describe('buildTryOnPrompt – ảnh đầu vào và thay đồ', () => {
  it('góc sau: ảnh 1 là ảnh góc trước, ảnh gốc nằm cuối', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true, hasOriginalPersonImage: true })
    expect(prompt).toContain('Image 1: the previously generated FRONT view')
    expect(prompt).toContain('Image 3 (last): the original photo of the person')
    expect(prompt).not.toContain('FINAL INPUT IMAGE')
  })

  it('tay áo và độ dài theo ảnh món, không theo tên hay thuộc tính "t shirt"', () => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name: 'Striped t-shirt', category: 'tops', details: 't shirt; colors black, white' }] })
    expect(prompt).toContain('a long-sleeved item stays long-sleeved')
    expect(prompt).toContain('if they disagree with the image, follow the image')
  })

  it('góc trước: món thay đúng phần đồ tương ứng, có mô tả từ thuộc tính', () => {
    const prompt = buildTryOnPrompt({
      angle: 'front',
      hasReferenceImage: false,
      garmentCount: 2,
      garments: [{ name: 'Striped shirt', category: 'tops', details: 'shirt; colors navy, white' }, { name: 'Jeans', category: 'bottoms' }],
    })
    expect(prompt).toContain('Images 2 to 3: Garment References 1 to 2')
    expect(prompt).toContain('Each item replaces what the person wears in the same place')
    expect(prompt).toContain('Details: shirt; colors navy, white')
  })
})

describe('buildTryOnPrompt – dáng và khung hình', () => {
  const front = (preservePose: boolean, garments = base.garments) =>
    buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: garments.length, garments, preservePose })

  it('giữ dáng: giữ dáng và cỡ người của ảnh gốc, không bắt toàn thân', () => {
    const prompt = front(true)
    expect(prompt).toContain('Otherwise: keep the exact pose of Image 1')
    expect(prompt).toContain('do not zoom out to show more')
    expect(prompt).not.toContain('Full body visible from head to feet')
  })

  it('tắt giữ dáng: dáng thời trang, thấy toàn thân', () => {
    const prompt = front(false)
    expect(prompt).toContain('Otherwise: a natural, stylish fashion pose')
    expect(prompt).toContain('Full body visible from head to feet')
    expect(prompt).not.toContain('keep the exact pose')
  })

  it.each([true, false])('cầm hoặc ngồi lên vật thể: bỏ vật thể, về dáng mặc định, đầu giữ nguyên góc ảnh gốc (giữ dáng: %s)', (preservePose) => {
    const prompt = front(preservePose)
    expect(prompt).toContain('holds an object')
    expect(prompt).toContain('arms hanging naturally at the sides')
    expect(prompt).toContain('the head keeps the same angle, gaze and expression as in Image 1')
    expect(prompt).not.toContain('facing straight ahead')
    expect(prompt).toContain('Erase a removed object completely')
    expect(prompt.indexOf('use the default pose')).toBeLessThan(prompt.indexOf('Otherwise:'))
  })

  it('luật lùi máy và vẽ thêm chân chỉ có khi chọn giày', () => {
    const line = 'If Image 1 does not show the feet, zoom out by scaling the whole person down evenly'
    expect(front(true)).not.toContain(line)
    expect(front(true, [{ name: 'Sneakers', category: 'shoes' }])).toContain(line)
    expect(front(true, [{ name: 'Vớ cổ cao', category: 'accessories' }])).toContain(line)
    expect(front(true, [{ name: 'Bộ phối sẵn', category: 'outfit_set' }])).toContain(line)
  })

  it('vẽ thêm chân theo tỉ lệ người thật, không ép ngắn cho vừa khung', () => {
    const prompt = front(true, [{ name: 'Sneakers', category: 'shoes' }])
    expect(prompt).toContain('about 7.5 heads tall')
    expect(prompt).toContain('Never shorten the legs to fit the frame')
  })

  it('đồ đang đeo trên người không tính là vật thể cầm tay', () => {
    expect(front(true)).toContain('things worn on the body, such as a shoulder bag, do not count as objects')
  })

  it('không lật ngược món lệch hai bên', () => {
    expect(front(true)).toContain('Do not mirror an item')
  })

  it('canh người vào giữa khung', () => {
    expect(front(true)).toContain('Center the person horizontally')
  })

  it('phụ kiện nhỏ đeo trên người, không cầm tay; kẹp tóc thay kẹp tóc cũ', () => {
    const prompt = front(true, [{ name: 'Kẹp tóc nơ vàng', category: 'accessories' }])
    expect(prompt).toContain('Placement hint: hair, worn in the hair (never held in a hand)')
    expect(prompt).toContain('never held in a hand or floating')
    expect(prompt).toContain("replaces the person's own hair clip, bow or headband")
    expect(front(true)).not.toContain('never held in a hand or floating')
  })

  it('góc sau: theo dáng và khung của ảnh góc trước, không tự về dáng mặc định', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true, preservePose: true })
    expect(prompt).toContain('Same stance, hips, shoulders, head tilt and arm positions as Image 1')
    expect(prompt).toContain('Same camera distance, framing and crop as Image 1, the person centered horizontally')
    expect(prompt).not.toContain('default pose')
    expect(prompt).not.toContain('Full body visible')
  })
})

describe('buildTryOnPrompt – giữ khuôn mặt', () => {
  it('góc trước: luật giữ mặt đứng trước dáng và món đồ', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false })
    const face = prompt.indexOf('FACE & IDENTITY')
    expect(face).toBeGreaterThan(-1)
    expect(face).toBeLessThan(prompt.indexOf('POSE & FRAMING:'))
    expect(face).toBeLessThan(prompt.indexOf('- Garment Reference 1 (image 2)'))
    expect(prompt).toContain('This is an edit of the photo in Image 1, not a new portrait')
    expect(prompt).toContain('Keep the exact shape, size and spacing of every feature')
    expect(prompt).toContain('Keep the natural skin tone and lip color of Image 1')
    expect(prompt).toContain('on the face only soften hard shadows')
    expect(prompt).toContain('never from a model shown in an item photo')
    expect(prompt).toContain('the face has the same features, skin tone, expression and hair')
  })

  it.each([
    ['Black helmet with goggles', 'accessories', undefined, true],
    ['Panama', 'accessories', 'hat; colors white', true],
    ['Kính râm', 'accessories', undefined, false],
    ['Áo hoodie có mũ', 'tops', undefined, false],
  ])('luật đội mũ chỉ có khi chọn đồ đội đầu: %s', (name, category, details, expected) => {
    const garments = [{ name, category, ...(details ? { details } : {}) }]
    const front = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments })
    expect(front.includes('- Headwear:')).toBe(expected)
    const back = buildTryOnPrompt({ angle: 'back', hasReferenceImage: true, garmentCount: 1, garments })
    expect(back).not.toContain('- Headwear:')
  })

  it.each([true, false])('góc sau không đòi giữ mặt (có ảnh góc trước: %s)', (hasReferenceImage) => {
    expect(buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage })).not.toContain('FACE & IDENTITY')
  })
})

describe('buildTryOnPrompt – placement hint khớp nguyên từ', () => {
  it.each([
    ['String top', 'tops', 'upper body / torso'],
    ['Tie-dye shirt', 'tops', 'upper body / torso'],
    ['Capri pants', 'bottoms', 'lower body'],
    ['Áo phối với ren', 'tops', 'upper body / torso'],
    ['Silver rings', 'accessories', 'fingers'],
    ['Silk tie', 'accessories', 'neck / collar area'],
    ['Leather handbag', 'accessories', 'hand, forearm, shoulder, or torso'],
    ['Mũ len', 'accessories', 'head'],
    ['Black helmet with goggles', 'accessories', 'head'],
    ['Mũ bảo hiểm có kính', 'accessories', 'head'],
    ['Kính râm', 'accessories', 'face / eyes'],
    ['Vớ cổ cao', 'accessories', 'both feet / ankles'],
  ])('%s → %s', (name, category, hint) => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name, category }] })
    expect(prompt).toContain(`Placement hint: ${hint}`)
  })
})

describe('describeGarmentAttributes', () => {
  it('bỏ qua thuộc tính chỉ suy từ loại', async () => {
    const { describeGarmentAttributes } = await import('./try-on-prompt.js')
    const { sanitizeGarmentAttributes } = await import('../garments/garment-attributes.js')
    expect(describeGarmentAttributes(sanitizeGarmentAttributes(null, 'tops', 'inferred'))).toBeUndefined()
    const vision = sanitizeGarmentAttributes({ colors: ['navy'], pattern: 'striped', subType: 't_shirt', length: 'crop' }, 'tops', 'vision')
    expect(describeGarmentAttributes(vision)).toBe('t shirt; colors navy; striped pattern; crop length')
  })
})
