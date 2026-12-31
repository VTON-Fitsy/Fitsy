import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fitBody, fitHead, parseBody, parseHead, type Gender, type Measurements } from './body-model'
import { bodyHandles, handleAt, pull } from './sculpt'
import { buildPattern, type PixelImage } from './garment-pattern'

const unzip = (name: string) => new Uint8Array(gunzipSync(readFileSync(`public/body3d/${name}.bin`))).buffer
const load = (gender: Gender) => parseBody(unzip(gender))

describe('khớp cơ thể theo số đo', () => {
  it.each<Measurements>([
    { gender: 'female', height: 158, weight: 50, chest: 84, waist: 66, hips: 90 },
    { gender: 'female', height: 160, weight: 72, chest: 100, waist: 86, hips: 106 },
    { gender: 'male', height: 175, weight: 90, chest: 110, waist: 100, hips: 108, shoulder: 46 },
  ])('$gender $height cm, vòng ngực $chest', (input) => {
    const { measured } = fitBody(load(input.gender), input)
    for (const key of ['height', 'chest', 'waist', 'hips'] as const) expect(Math.abs(measured[key] - input[key]!)).toBeLessThan(1)
    expect(Math.abs(measured.weight - input.weight!)).toBeLessThan(3)
  })

  it('cân nặng mâu thuẫn với ba vòng thì không dồn kí thừa vào tay chân', () => {
    const body = load('female')
    const usual = fitBody(body, { gender: 'female', height: 160, weight: 52, chest: 84, waist: 67, hips: 91 }).measured
    const heavy = fitBody(body, { gender: 'female', height: 160, weight: 80, chest: 84, waist: 67, hips: 91 }).measured
    for (const key of ['thigh', 'calf', 'upperArm'] as const) expect(heavy[key] / usual[key]).toBeLessThan(1.25)
    expect(Math.abs(heavy.waist - 67)).toBeLessThan(1)
  })
})

describe('đầu và tóc theo thân', () => {
  it.each<Measurements>([
    { gender: 'female', height: 150, weight: 44, chest: 80 },
    { gender: 'female', height: 172, weight: 85, chest: 112, waist: 98, hips: 116 },
    { gender: 'male', height: 160, weight: 52, chest: 86 },
    { gender: 'male', height: 188, weight: 100, chest: 118, waist: 106, neck: 42 },
  ])('$gender $height cm: đỉnh đầu đúng chiều cao, cổ dính vào thân', (input) => {
    const body = load(input.gender)
    const { positions } = fitBody(body, input)
    const head = parseHead(unzip(`${input.gender}-head`))
    const parts = fitHead(body, head, positions)
    const face = parts.find(({ part }) => part.name === 'face')!
    let top = 0
    let bottom = Infinity
    for (let i = 1; i < face.positions.length; i += 3) { top = Math.max(top, face.positions[i]); bottom = Math.min(bottom, face.positions[i]) }
    expect(Math.abs(top - input.height!)).toBeLessThan(input.height! * 0.02)
    // Mép dưới của đầu mới nằm sát mặt da của thân, không hở và không lòi ra.
    const { verts } = body.parts[0]
    for (let i = 0; i < face.positions.length; i += 3) {
      if (face.positions[i + 1] > bottom + 2) continue
      let near = Infinity
      for (const v of verts) near = Math.min(near, Math.hypot(positions[v * 3] - face.positions[i], positions[v * 3 + 1] - face.positions[i + 1], positions[v * 3 + 2] - face.positions[i + 2]))
      expect(near).toBeLessThan(2.5)
    }
    for (const { positions: p, normals } of parts) expect([...p, ...normals].every(Number.isFinite)).toBe(true)
  })
})

describe('kéo trực tiếp trên người', () => {
  it('nhận ra vùng dưới con trỏ và chỉ nắn vùng đó', () => {
    const body = load('female')
    const { positions, measured } = fitBody(body, { gender: 'female', height: 160, waist: 67 })
    const handles = bodyHandles(body, positions, measured)
    const waist = handles.find(handle => handle.key === 'waist')!
    const { center, radius } = waist.spots[0]
    expect(handleAt(handles, [radius, center[1], center[2]])?.handle.key).toBe('waist')
    expect(handleAt(handles, [0, 2, 10])).toBeNull()
    const from = Float32Array.from([radius, center[1], center[2], 0, 155, 0])
    const to = new Float32Array(6)
    pull(from, to, waist, 1.1, 1)
    expect(to[0] / from[0]).toBeCloseTo(1.1)
    expect(to[4]).toBeCloseTo(155)
  })
})

describe('cắt rập từ ảnh phẳng', () => {
  const body = { height: 160, weight: 52, chest: 84, waist: 67, hips: 91, shoulder: 38, neck: 31, upperArm: 26, armLength: 48, thigh: 53, calf: 35, inseam: 73 }
  const marks = { shoulderY: 131, neckY: 134, waistY: 98, hipY: 78, crotchY: 73, shoulderX: 18 }
  const draw = (inside: (x: number, y: number) => boolean): PixelImage => {
    const data = new Uint8ClampedArray(300 * 300 * 4)
    for (let y = 0; y < 300; y += 1) for (let x = 0; x < 300; x += 1) if (inside(x, y)) data[(y * 300 + x) * 4 + 3] = 255
    return { width: 300, height: 300, data }
  }

  it('áo thun: có hai tay áo, thân vừa vòng ngực, hở gấu và cổ', () => {
    const shirt = draw((x, y) => (Math.abs(x - 150) < 70 && y > 30 && y < 270) || (Math.abs(x - 150) < 130 && y > 30 + Math.abs(x - 150) * 0.4 && y < 95 + (Math.abs(x - 150) - 70) * 0.3))
    const pattern = buildPattern(shirt, { category: 'tops', itemType: 't-shirt' }, body, marks)
    expect(pattern.kind).toBe('top')
    expect(pattern.sleeves).not.toBeNull()
    expect(pattern.sleeves!.trunkHalf * 4).toBeGreaterThan(body.chest)
    expect(pattern.side.some((side) => side === 0)).toBe(true)
  })

  it('quần dài: tách hai ống dù ảnh chụp dính sát', () => {
    const pattern = buildPattern(draw((x, y) => Math.abs(x - 150) < 45 && y > 10 && y < 290), { category: 'bottoms', itemType: 'jeans' }, body, marks)
    expect(pattern.kind).toBe('pants')
    expect(pattern.legs).not.toBeNull()
  })

  it('ảnh trống thì báo lỗi', () => {
    expect(() => buildPattern(draw(() => false), { category: 'tops' }, body, marks)).toThrow()
  })
})
